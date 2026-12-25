import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';

async function getEphemeralPort() {
  const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
  const port=server.address().port;server.close();await once(server,'close');return port;
}

test('local server serves landing, studio, styles, scripts and disconnected AI status',async t=>{
  const port=await getEphemeralPort();
  const env={...process.env,PORT:String(port)};
  delete env.OPENAI_API_KEY;
  const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env,stdio:['ignore','pipe','pipe']});
  t.after(()=>{if(child.exitCode===null)child.kill('SIGTERM')});
  let started=false;
  for(let i=0;i<40;i++){
    try{const r=await fetch(`http://127.0.0.1:${port}/api/status`);if(r.ok){started=true;break}}catch{}
    await new Promise(r=>setTimeout(r,50));
  }
  assert.equal(started,true,'server starts and status route responds');
  for(const [path,type] of [['/','text/html'],['/index.html','text/html'],['/studio','text/html'],['/styles.css','text/css'],['/app.js','text/javascript'],['/assets/favicon.svg','image/svg+xml']]){
    const res=await fetch(`http://127.0.0.1:${port}${path}`);
    assert.equal(res.status,200,path);
    assert.ok(res.headers.get('content-type').includes(type),path);
    assert.ok((await res.text()).length>50,path);
  }
  const status=await (await fetch(`http://127.0.0.1:${port}/api/status`)).json();assert.equal(status.ready,false);
  const denied=await fetch(`http://127.0.0.1:${port}/api/ai`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'chat',prompt:'test'})});
  assert.equal(denied.status,503);
  assert.equal((await denied.json()).error,'AI_NOT_CONFIGURED');
  const missing=await fetch(`http://127.0.0.1:${port}/unlisted.html`);assert.equal(missing.status,404);
});
