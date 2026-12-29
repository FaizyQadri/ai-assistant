import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';

const HANDBOOK = '# Remote work\nYou can work from home three days.\n# Leave\nYou get 18 days of leave.\n# Laptop\nA laptop is given to all.';

test('ranks passages by vector similarity and returns their source', async t => {
  const s = await start(t);
  await s.upload('handbook.md', HANDBOOK);
  await s.upload('rent.txt', 'The rent and deposit are due.');
  const results = await s.api.search({ query: 'ghar se kaam' });
  assert.equal(results[0].heading, 'Remote work');
  assert.equal(results[0].documentName, 'handbook.md');
  assert.ok(results[0].score > results[1].score);
  assert.equal(results[0].vector, undefined);
  assert.equal((await s.api.search({ query: 'deposit', limit: 1 }))[0].documentName, 'rent.txt');
});

test('answers with numbered sources in the prompt', async t => {
  const s = await start(t);
  await s.upload('handbook.md', HANDBOOK);
  let sources;
  let text = '';
  await s.api.ask({ query: 'leave kitni hai?', limit: 2 }, { sources: d => { sources = d.results; }, delta: d => { text += d.text; } });
  assert.equal(text, 'Hello there');
  assert.equal(sources.length, 2);
  const prompt = s.ollama.chats[0].messages[1].content;
  assert.match(prompt, /<document source="1" name="handbook.md" section="Leave">/);
  assert.match(prompt, /Question: leave kitni hai\?/);
});

test('no documents gives an empty search and a clear ask error', async t => {
  const s = await start(t);
  assert.deepEqual(await s.api.search({ query: 'x' }), []);
  await assert.rejects(s.api.ask({ query: 'x' }), { code: 'no_documents' });
  await assert.rejects(s.api.search({ query: '' }), { status: 400 });
  await assert.rejects(s.api.search({ query: 'x', limit: 99 }), { status: 400 });
});

test('uploads work without the embedding model and are indexed later', async t => {
  const s = await start(t, { ollama: { models: ['chat:1'] } });
  const { indexed, warning } = await s.upload('handbook.md', HANDBOOK);
  assert.equal(indexed, false);
  assert.match(warning, /ollama pull embed/);
  await assert.rejects(s.api.search({ query: 'home' }), { status: 503, code: 'embeddings_unavailable' });
  s.ollama.models.push('embed:latest');
  assert.equal((await s.api.search({ query: 'home' }))[0].heading, 'Remote work');
  const { embeddings } = await s.api.health();
  assert.equal(embeddings.indexed, embeddings.chunks);
});

test('deleted documents disappear from search', async t => {
  const s = await start(t);
  const { document } = await s.upload('handbook.md', HANDBOOK);
  await s.api.deleteDocument(document.id);
  assert.deepEqual(await s.api.search({ query: 'home' }), []);
  await assert.rejects(s.api.deleteDocument(document.id), { status: 404 });
});

test('each passage is embedded once', async t => {
  const s = await start(t);
  await Promise.all([s.upload('a.md', HANDBOOK), s.upload('b.txt', 'rent text')]);
  await s.api.search({ query: 'home' });
  const embedded = s.ollama.embeds.flatMap(e => e.input);
  assert.equal(embedded.length, 5);
});
