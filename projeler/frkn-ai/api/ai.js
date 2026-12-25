import { handleAI } from '../lib/ai.mjs';
export default async function handler(req, res) { await handleAI(req, res); }
