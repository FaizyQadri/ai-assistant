import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { readConfig } from '../src/config.js';
import { build } from '../src/build.js';
import { createClient } from '../../shared/client.js';

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await pause(10);
  }
  throw new Error('Condition not reached in time');
}

async function listen(handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); return new Promise(r => server.close(r)); } };
}

const body = async req => JSON.parse(Buffer.concat(await Array.fromAsync(req)).toString() || '{}');

const TOPICS = [/remote|home|ghar/i, /leave|holiday|chhutti/i, /rent|deposit/i, /laptop|computer/i];
export const fakeVector = text => [...TOPICS.map(t => text.match(new RegExp(t, 'gi'))?.length ?? 0), 0.1];

export async function fakeOllama(options = {}) {
  const state = { models: ['chat:1', 'embed:latest'], chats: [], embeds: [], reply: () => ['Hello', ' there'], aborted: 0, ...options };
  const server = await listen(async (req, res) => {
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: state.models.map(name => ({ name })) }));
    const input = await body(req);
    if (!state.models.some(m => m === input.model || m === `${input.model}:latest`)) { res.statusCode = 404; return res.end('{"error":"missing"}'); }
    if (req.url === '/api/embed') {
      state.embeds.push(input);
      return res.end(JSON.stringify({ embeddings: input.input.map(fakeVector) }));
    }
    state.chats.push(input);
    if (state.status) { res.statusCode = state.status; return res.end('{"error":"private detail"}'); }
    res.on('close', () => { if (!res.writableFinished) state.aborted++; });
    for (const part of state.reply(input)) {
      if (part === 'HANG') return;
      if (part === 'CUT') return res.end();
      if (part === 'FAIL') return res.end('{"error":"private detail"}\n');
      const line = Buffer.from(JSON.stringify({ message: { content: part }, done: false }) + '\n');
      res.write(line.subarray(0, line.length - 7));
      await pause(2);
      res.write(line.subarray(line.length - 7));
    }
    res.end(JSON.stringify({ message: { content: '' }, done: true, done_reason: state.doneReason ?? 'stop' }) + '\n');
  });
  return { ...server, state };
}

export async function fakeClaude(options = {}) {
  const state = { requests: [], text: ['Namaste', ' from Claude'], stop: 'end_turn', status: 200, ...options };
  const server = await listen(async (req, res) => {
    state.requests.push({ url: req.url, headers: req.headers, body: await body(req) });
    if (state.status !== 200) {
      res.writeHead(state.status, { 'content-type': 'application/json', 'x-should-retry': 'false' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'some_error', message: 'upstream message' } }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = data => res.write(`event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`);
    send({ type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: state.model ?? 'claude-test', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1 } } });
    send({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
    send({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'abc' } });
    send({ type: 'content_block_stop', index: 0 });
    send({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
    for (const text of state.text) send({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text } });
    send({ type: 'content_block_stop', index: 1 });
    send({ type: 'message_delta', delta: { stop_reason: state.stop, stop_sequence: null }, usage: { output_tokens: 9 } });
    send({ type: 'message_stop' });
    res.end();
  });
  return { ...server, state };
}

export async function start(t, { env = {}, ollama, claude, limits = {}, log = () => {} } = {}) {
  const local = await fakeOllama(ollama);
  const cloud = claude && await fakeClaude(claude);
  const config = readConfig({
    DATA_FILE: ':memory:', WEB_DIR: '/nonexistent', OLLAMA_URL: local.url, OLLAMA_MODEL: 'chat:1', EMBED_MODEL: 'embed',
    ...(cloud ? { ANTHROPIC_BASE_URL: cloud.url, ANTHROPIC_API_KEY: 'test-key', CLAUDE_MODEL: 'claude-test' } : {}), ...env
  });
  Object.assign(config.limits, limits);
  const { app, store } = build(config, { log });
  const web = await listen(app);
  t.after(async () => { await web.close(); await local.close(); await cloud?.close(); store.close(); });
  const api = createClient({ baseUrl: web.url });
  const upload = (name, content) => {
    const form = new FormData();
    form.append('file', new Blob([content]), name);
    return api.upload(form);
  };
  const chat = async (body, on = {}) => {
    const out = { text: '' };
    out.done = await api.chat(body, { meta: m => { out.meta = m; }, delta: d => { out.text += d.text; }, ...on });
    return out;
  };
  return { url: web.url, api, store, upload, chat, ollama: local.state, claude: cloud?.state };
}

export const sample = name => fileURLToPath(new URL(`../../samples/${name}`, import.meta.url));
