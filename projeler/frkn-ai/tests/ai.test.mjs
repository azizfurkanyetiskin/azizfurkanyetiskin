import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { compareCode, validateRequest, instructionsFor, statusPayload, handleAI, handleStatus } from '../lib/ai.mjs';

const baseEnv = { ...process.env };
function resetEnv() {
  for (const key of ['AI_PROVIDER','OPENROUTER_API_KEY','OPENROUTER_MODEL','OPENROUTER_API_URL','OPENAI_API_KEY','OPENAI_MODEL','AI_REASONING_EFFORT','AI_MAX_OUTPUT_TOKENS','OPENAI_API_URL','AI_DEMO_ACCESS_CODE','VERCEL','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN']) {
    if (Object.hasOwn(baseEnv,key)) process.env[key] = baseEnv[key]; else delete process.env[key];
  }
}
async function start(server) { server.listen(0,'127.0.0.1'); await once(server,'listening'); return `http://127.0.0.1:${server.address().port}`; }
async function stop(server) { server.closeAllConnections(); server.close(); await once(server, 'close'); }
function app() { return createServer((req,res)=> { if(req.url === '/api/ai') return handleAI(req,res); if(req.url === '/api/status') return handleStatus(req,res); res.writeHead(404).end(); }); }
const body = { mode:'chat', prompt:'Hello FRKN', history:[], language:'en', tone:'professional' };

test('five modes, languages, history and safe constraints are validated',()=>{
  for (const mode of ['chat','write','summarize','translate','strategy']) {
    const data=validateRequest({...body,mode});
    assert.equal(data.mode,mode);
    assert.ok(instructionsFor(data).length > 80);
  }
  assert.throws(()=>validateRequest({...body,mode:'hack'}),{code:'INVALID_MODE'});
  assert.throws(()=>validateRequest({...body,prompt:' '}),{code:'INVALID_PROMPT'});
  assert.throws(()=>validateRequest({...body,prompt:'x'.repeat(7001)}),{code:'INVALID_PROMPT'});
  assert.throws(()=>validateRequest({...body,history:[{role:'system',content:'wrong'}]}),{code:'INVALID_HISTORY'});
  assert.throws(()=>validateRequest({...body,history:[{role:'user',content:'x'.repeat(5001)}]}),{code:'INVALID_HISTORY'});
  assert.equal(validateRequest({...body,language:'unknown'}).language,'tr');
  assert.equal(compareCode('secure','secure'),true);
  assert.equal(compareCode('secure','not-secure'),false);
});

test('no API key reports disconnected and refuses generating synthetic text', async t=>{
  resetEnv(); delete process.env.OPENAI_API_KEY;
  const server=app();const url=await start(server);t.after(async()=>{await stop(server);resetEnv()});
  const status=await (await fetch(url+'/api/status')).json();assert.equal(status.ready,false);
  const r=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal(r.status,503);assert.equal((await r.json()).error,'AI_NOT_CONFIGURED');
});

test('public Vercel deployment requires protection and returns no fake success', async t=>{
  resetEnv();process.env.VERCEL='1';process.env.OPENAI_API_KEY='sk-test-a-private-token-for-mocks';
  const server=app();const url=await start(server);t.after(async()=>{await stop(server);resetEnv()});
  assert.equal((await(await fetch(url+'/api/status')).json()).ready,false);
  const r=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal(r.status,503);assert.equal((await r.json()).error,'DEMO_PROTECTION_REQUIRED');
});

test('invalid demo code is rejected before requesting AI', async t=>{
  resetEnv();process.env.OPENAI_API_KEY='sk-test-a-private-token-for-mocks';process.env.AI_DEMO_ACCESS_CODE='private-demo';
  const server=app();const url=await start(server);t.after(async()=>{await stop(server);resetEnv()});
  const s=await(await fetch(url+'/api/status')).json();assert.equal(s.ready,true);assert.equal(s.protected,true);
  const r=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json','X-Demo-Code':'wrong'},body:JSON.stringify(body)});
  assert.equal(r.status,401);assert.equal((await r.json()).error,'INVALID_DEMO_CODE');
});

test('real SSE streaming proxy uses Responses API payload and emits delta/done', async t=>{
  resetEnv();process.env.OPENAI_API_KEY='sk-test-a-private-token-for-mocks';process.env.OPENAI_MODEL='gpt-6.1-sol';process.env.AI_DEMO_ACCESS_CODE='private-demo';
  let received;
  const mock=createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c);
    received=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    assert.equal(req.headers.authorization,'Bearer sk-test-a-private-token-for-mocks');
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    res.write('event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"Hello, "}\n\n');
    res.write('data: {"type":"response.output_text.delta","delta":"world!"}\n\n');
    res.end('data: {"type":"response.completed"}\n\n');
  });
  const mockUrl=await start(mock);process.env.OPENAI_API_URL=mockUrl;
  const server=app();const url=await start(server);
  t.after(async()=>{await stop(server);await stop(mock);resetEnv()});
  const response=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json','X-Demo-Code':'private-demo'},body:JSON.stringify({...body,history:[{role:'user',content:'Previous'},{role:'assistant',content:'Earlier'}]})});
  assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/text\/event-stream/);
  const stream=await response.text();assert.match(stream,/event: delta/);assert.match(stream,/Hello, /);assert.match(stream,/world!/);assert.match(stream,/event: done/);
  assert.equal(received.model,'gpt-6.1-sol');assert.equal(received.stream,true);assert.equal(received.store,false);
  assert.equal(received.input.length,3);assert.equal(received.input[0].content,'Previous');
  assert.equal(received.input[2].content,'Hello FRKN');
  assert.equal(received.max_output_tokens,5000);
  assert.equal(received.reasoning.effort,'medium');
});

test('provider auth and billing errors return safe codes, not raw upstream errors', async t=>{
  resetEnv();process.env.OPENAI_API_KEY='sk-test-a-private-token-for-mocks';
  const mock=createServer((req,res)=>{res.writeHead(429,{'Content-Type':'application/json'});res.end('{"error":"private credentials or sensitive data"}')});
  const mockUrl=await start(mock);process.env.OPENAI_API_URL=mockUrl;
  const server=app();const url=await start(server);
  t.after(async()=>{await stop(server);await stop(mock);resetEnv()});
  const response=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-for':'198.51.100.234'},body:JSON.stringify(body)});
  assert.equal(response.status,429);
  const text=await response.text();assert.equal(JSON.parse(text).error,'AI_QUOTA_OR_RATE_LIMIT');assert.doesNotMatch(text,/private credentials/);
});

test('HTTP method, content type, invalid JSON and oversized prompt are rejected',async t=>{
  resetEnv();process.env.OPENAI_API_KEY='sk-test-a-private-token-for-mocks';
  const server=app();const url=await start(server);t.after(async()=>{await stop(server);resetEnv()});
  let r=await fetch(url+'/api/ai');assert.equal(r.status,405);
  r=await fetch(url+'/api/ai',{method:'POST',body:'hello'});assert.equal(r.status,415);
  r=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"broken"'});assert.equal(r.status,400);assert.equal((await r.json()).error,'INVALID_JSON');
  r=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,prompt:'x'.repeat(7001)})});
  assert.equal(r.status,400);assert.equal((await r.json()).error,'INVALID_PROMPT');
});

test('in-memory rate limiting allows 12 requests and denies subsequent bursts',async()=>{
  resetEnv();
  const {checkRateLimit}=await import('../lib/ai.mjs');
  const ip='203.0.113.47';
  for(let i=0;i<12;i++) assert.equal(await checkRateLimit(ip),true);
  assert.equal(await checkRateLimit(ip),false);
});

test('failure event in upstream stream is exposed as safe error, not false completion',async t=>{
  resetEnv();process.env.OPENAI_API_KEY='sk-test-a-private-token-for-mocks';
  const mock=createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/event-stream'});res.end('data: {"type":"response.failed","response":{"error":{"message":"private"}}}\n\n')});
  const mockUrl=await start(mock);process.env.OPENAI_API_URL=mockUrl;
  const server=app();const url=await start(server);t.after(async()=>{await stop(server);await stop(mock);resetEnv()});
  const r=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal(r.status,200);const txt=await r.text();assert.match(txt,/event: error/);assert.match(txt,/AI_GENERATION_FAILED/);assert.doesNotMatch(txt,/private/);
});


test('OpenRouter free chat stream sends real delta and completion', async t=>{
  resetEnv(); process.env.AI_PROVIDER='openrouter'; process.env.OPENROUTER_API_KEY='sk-or-v1-mocked-free-example-key'; process.env.OPENROUTER_MODEL='openrouter/free';
  let received;
  const mock=createServer(async(req,res)=>{
    assert.equal(req.headers.authorization,'Bearer sk-or-v1-mocked-free-example-key');
    const parts=[];for await(const part of req)parts.push(part);
    received=JSON.parse(Buffer.concat(parts).toString('utf8'));
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    res.write('data: {"choices":[{"delta":{"content":"Merhaba "}}]}\n\n');
    res.write('data: {"choices":[{"delta":{"content":"Reis!"}}]}\n\n');
    res.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  });
  const mockUrl=await start(mock);process.env.OPENROUTER_API_URL=mockUrl;
  const server=app();const url=await start(server);
  t.after(async()=>{await stop(server);await stop(mock);resetEnv()});
  const status=await(await fetch(url+'/api/status')).json();assert.equal(status.ready,true);assert.equal(status.provider,'openrouter');assert.equal(status.model,'openrouter/free');
  const response=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,history:[{role:'user',content:'once'},{role:'assistant',content:'reply'}]})});
  assert.equal(response.status,200);const txt=await response.text();assert.match(txt,/event: delta/);assert.match(txt,/Merhaba/);assert.match(txt,/Reis!/);assert.match(txt,/event: done/);
  assert.equal(received.model,'openrouter/free');assert.equal(received.stream,true);assert.equal(received.messages[0].role,'system');assert.equal(received.messages.length,4);assert.equal(received.messages[3].content,'Hello FRKN');
  assert.equal(received.max_tokens,2000);
});

test('OpenRouter API failure and blank stream never claim success',async t=>{
  resetEnv();process.env.AI_PROVIDER='openrouter';process.env.OPENROUTER_API_KEY='sk-or-v1-mocked-free-example-key';
  const mock=createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/event-stream'});res.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n')});
  const mockUrl=await start(mock);process.env.OPENROUTER_API_URL=mockUrl;
  const server=app();const url=await start(server);t.after(async()=>{await stop(server);await stop(mock);resetEnv()});
  const response=await fetch(url+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const txt=await response.text();assert.doesNotMatch(txt,/event: done/);assert.match(txt,/event: error/);
});
