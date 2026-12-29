import express from 'express';
import multer from 'multer';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { AppError, notFound } from './errors.js';
import { chunkDocument } from './chunk.js';
import { extract, fileType } from './extract.js';
import { ANSWER, CHAT, asSources, withScript } from './prompts.js';
import { summarise } from './summarise.js';
import { guardOrigin, limitRate, openStream, secureHeaders, toPublicError } from './http.js';

function fileName(raw) {
  let name = raw;
  if (/%[0-9a-f]{2}/i.test(raw)) try { name = decodeURIComponent(raw); } catch {}
  return name.split(/[\\/]/).pop().slice(-150);
}

export function createApp({ config, store, providers, embedder, search, log = console.error }) {
  const { limits } = config;
  const app = express();
  const busy = new Set();
  const provider = z.enum(['ollama', 'claude']).optional();
  const text = (name, max) => z.string({ error: `${name} is required.` }).trim().min(1, `${name} is required.`).max(max, `${name} can have at most ${max} characters.`);
  const Chat = z.object({ message: text('Message', limits.messageChars), conversationId: z.uuid().optional(), provider });
  const Query = z.object({ query: text('Question', limits.queryChars), limit: z.number().int().min(1).max(10).default(5), provider });
  const Summary = z.object({ provider, refresh: z.boolean().default(false) });

  const parse = (schema, body) => {
    const result = schema.safeParse(body ?? {});
    if (!result.success) throw new AppError(400, 'invalid_input', result.error.issues[0].message);
    return result.data;
  };
  const find = id => store.document(id) ?? (() => { throw notFound('Document'); })();

  async function exclusive(key, message, fn) {
    if (busy.has(key)) throw new AppError(409, 'busy', message);
    busy.add(key);
    try { return await fn(); } finally { busy.delete(key); }
  }

  async function relay(req, res, fn) {
    const stream = openStream(req, res);
    try {
      await fn(stream);
    } catch (e) {
      if (stream.signal.aborted) return;
      if (!res.headersSent) throw e;
      const shown = toPublicError(e, limits);
      if (shown.status === 500) log(e);
      stream.send('error', { code: shown.code, message: shown.message });
    }
    stream.end();
  }

  async function generate(source, stream, onText = () => {}) {
    let output = '';
    let step = await source.next();
    while (!step.done) {
      output += step.value;
      onText(output);
      stream.send('delta', { text: step.value });
      step = await source.next();
    }
    stream.signal.throwIfAborted();
    if (!output.trim()) throw new AppError(502, 'empty_answer', 'The AI gave an empty answer. Try again.');
    return { output: output.trim(), ...step.value };
  }

  function recent(messages, maxChars) {
    let used = 0;
    let start = messages.length;
    while (start > 0 && (start === messages.length || used + messages[start - 1].content.length <= maxChars)) used += messages[--start].content.length;
    while (start < messages.length - 1 && messages[start].role !== 'user') start++;
    return messages.slice(start).map(({ role, content }) => ({ role, content }));
  }

  async function ingest(name, buffer) {
    const hash = createHash('sha256').update(buffer).digest('hex');
    const existing = store.documentByHash(hash);
    if (existing) return { document: existing, duplicate: true };
    const content = await extract(name, buffer, limits.documentChars);
    const again = store.documentByHash(hash);
    if (again) return { document: again, duplicate: true };
    const document = store.addDocument({ name, type: content.type, bytes: buffer.length, pages: content.pages?.length ?? null, hash, content: content.text, chunks: chunkDocument(content) });
    return { document, duplicate: false };
  }

  async function tryIndex() {
    try {
      await search.index();
      return { indexed: true };
    } catch (e) {
      const shown = toPublicError(e, limits);
      if (shown.status === 500) log(e);
      return { indexed: false, warning: shown.message };
    }
  }

  const upload = multer({
    storage: multer.memoryStorage(),
    defParamCharset: 'utf8',
    limits: { fileSize: limits.fileBytes, files: 1, fields: 0 },
    fileFilter(req, file, done) {
      try { fileType(file.originalname); done(null, true); } catch (e) { done(e); }
    }
  });

  app.disable('x-powered-by');
  app.use(secureHeaders);
  app.use('/api', guardOrigin, limitRate(limits.requestsPerMinute), express.json({ limit: '100kb' }));

  app.get('/api/health', async (req, res) => {
    const [list, ready] = await Promise.all([providers.describe(), embedder.ready()]);
    res.json({ status: 'ok', defaultProvider: providers.default, providers: list, embeddings: { model: embedder.model, ready, ...store.counts(embedder.model) }, limits: { messageChars: limits.messageChars, queryChars: limits.queryChars, fileBytes: limits.fileBytes } });
  });

  app.get('/api/conversations', (req, res) => res.json({ conversations: store.conversations() }));
  app.get('/api/conversations/:id', (req, res) => {
    const conversation = store.conversation(req.params.id);
    if (!conversation) throw notFound('Conversation');
    res.json({ conversation, messages: store.messages(conversation.id) });
  });
  app.delete('/api/conversations/:id', (req, res) => {
    if (busy.has(req.params.id)) throw new AppError(409, 'busy', 'Stop the reply before deleting this conversation.');
    if (!store.deleteConversation(req.params.id)) throw notFound('Conversation');
    res.status(204).end();
  });

  app.post('/api/chat', async (req, res) => {
    const input = parse(Chat, req.body);
    const ai = await providers.pick(input.provider);
    if (input.conversationId && !store.conversation(input.conversationId)) throw notFound('Conversation');
    if (busy.has(input.conversationId)) throw new AppError(409, 'busy', 'This conversation is still getting a reply.');
    const id = input.conversationId ?? store.createConversation(input.message.replace(/\s+/g, ' ').slice(0, 60));
    await exclusive(id, 'This conversation is still getting a reply.', () => relay(req, res, async stream => {
      const userMessage = store.addMessage(id, { role: 'user', content: input.message });
      const history = store.messages(id);
      const messages = recent(history, ai.contextChars);
      let partial = '';
      try {
        stream.send('meta', { conversationId: id, provider: ai.id, model: ai.model, omitted: history.length - messages.length });
        const { output, model, truncated } = await generate(ai.stream({ ...withScript(CHAT, messages, input.message), signal: stream.signal }), stream, t => { partial = t; });
        const status = truncated ? 'truncated' : 'complete';
        store.addMessage(id, { role: 'assistant', content: output, provider: ai.id, model, status });
        stream.send('done', { conversationId: id, provider: ai.id, model, status });
      } catch (e) {
        if (stream.signal.aborted && partial.trim()) {
          store.addMessage(id, { role: 'assistant', content: partial.trim(), provider: ai.id, model: ai.model, status: 'stopped' });
        } else {
          store.deleteMessage(userMessage);
          if (!input.conversationId) store.deleteConversation(id);
        }
        throw e;
      }
    }));
  });

  app.get('/api/documents', (req, res) => res.json({ documents: store.documents() }));
  app.get('/api/documents/:id', (req, res) => {
    const document = find(req.params.id);
    res.json({ document, text: store.documentText(document.id) });
  });
  app.post('/api/documents', upload.single('file'), async (req, res) => {
    if (!req.file) throw new AppError(400, 'no_file', 'Choose a PDF, TXT or MD file.');
    const name = fileName(req.file.originalname);
    const result = await ingest(name, req.file.buffer);
    res.status(result.duplicate ? 200 : 201).json({ ...result, ...await tryIndex() });
  });
  app.post('/api/samples', async (req, res) => {
    const names = (await readdir(config.samplesDir)).filter(n => /\.(pdf|txt|md)$/.test(n)).sort();
    for (const name of names) await ingest(name, await readFile(join(config.samplesDir, name)));
    const state = await tryIndex();
    res.status(201).json({ documents: store.documents(), ...state });
  });
  app.delete('/api/documents/:id', (req, res) => {
    if (!store.deleteDocument(req.params.id)) throw notFound('Document');
    res.status(204).end();
  });

  app.post('/api/documents/:id/summary', async (req, res) => {
    const input = parse(Summary, req.body);
    const document = find(req.params.id);
    if (document.summary && !input.refresh) {
      return relay(req, res, async stream => {
        stream.send('meta', { provider: document.summaryProvider, model: document.summaryModel, cached: true });
        stream.send('delta', { text: document.summary });
        stream.send('done', { provider: document.summaryProvider, model: document.summaryModel, cached: true });
      });
    }
    const ai = await providers.pick(input.provider);
    await exclusive(`summary:${document.id}`, 'This document is already being summarised.', () => relay(req, res, async stream => {
      stream.send('meta', { provider: ai.id, model: ai.model, cached: false });
      const source = summarise({ provider: ai, name: document.name, text: store.documentText(document.id), signal: stream.signal, onProgress: p => stream.send('progress', p) });
      const { output, model, truncated } = await generate(source, stream);
      if (truncated) throw new AppError(502, 'summary_cut', 'The summary was cut off before the end. Try again.');
      store.saveSummary(document.id, { summary: output, provider: ai.id, model });
      stream.send('done', { provider: ai.id, model, cached: false });
    }));
  });

  app.post('/api/search', async (req, res) => {
    const { query, limit } = parse(Query, req.body);
    res.json({ query, results: await search.find(query, { limit }) });
  });

  app.post('/api/ask', async (req, res) => {
    const { query, limit, provider: id } = parse(Query, req.body);
    const ai = await providers.pick(id);
    await relay(req, res, async stream => {
      const results = await search.find(query, { limit, signal: stream.signal });
      if (!results.length) throw new AppError(409, 'no_documents', 'Add a document first, then ask a question.');
      stream.send('sources', { provider: ai.id, model: ai.model, results });
      const { model, truncated } = await generate(ai.stream({
        ...withScript(ANSWER, [{ role: 'user', content: `${asSources(results)}\n\nQuestion: ${query}` }], query),
        signal: stream.signal
      }), stream);
      stream.send('done', { provider: ai.id, model, status: truncated ? 'truncated' : 'complete' });
    });
  });

  app.use('/api', () => { throw new AppError(404, 'not_found', 'This API route does not exist.'); });

  if (existsSync(join(config.webDir, 'index.html'))) app.use(express.static(config.webDir));
  else app.get('/', (req, res) => res.type('text').send('API is running. Build the web app with: npm run setup'));

  app.use((e, req, res, next) => {
    if (res.headersSent) return next(e);
    const shown = toPublicError(e, limits);
    if (shown.status === 500) log(e);
    res.status(shown.status).json({ error: { code: shown.code, message: shown.message } });
  });

  return app;
}
