import test from 'node:test';
import assert from 'node:assert/strict';
import { start, until } from './helpers.js';

test('streams a reply, saves it and sends history on the next turn', async t => {
  const s = await start(t);
  const first = await s.chat({ message: ' My name is Asha ' });
  assert.equal(first.text, 'Hello there');
  assert.equal(first.done.status, 'complete');
  const id = first.meta.conversationId;
  await s.chat({ message: 'What is my name?', conversationId: id });
  assert.deepEqual(s.ollama.chats[1].messages.slice(1), [
    { role: 'user', content: 'My name is Asha' },
    { role: 'assistant', content: 'Hello there' },
    { role: 'user', content: 'What is my name?' }
  ]);
  const { messages, conversation } = await s.api.conversation(id);
  assert.equal(messages.length, 4);
  assert.equal(messages[1].provider, 'ollama');
  assert.equal(conversation.title, 'My name is Asha');
});

test('text arrives while the model is still writing', async t => {
  const s = await start(t, { ollama: { reply: () => ['first', 'HANG'] } });
  const stop = new AbortController();
  let seen = '';
  await assert.rejects(s.chat({ message: 'hi' }, { signal: stop.signal, delta: d => { seen += d.text; stop.abort(); } }));
  assert.equal(seen, 'first');
  await until(() => s.ollama.aborted === 1);
  const [{ id }] = await s.api.conversations();
  await until(async () => (await s.api.conversation(id)).messages.length === 2);
  assert.equal((await s.api.conversation(id)).messages[1].status, 'stopped');
});

test('a failed turn leaves nothing behind and hides internal details', async t => {
  for (const [name, setup, code] of [['http', { status: 500 }, 'provider_error'], ['mid stream', { reply: () => ['half', 'FAIL'] }, 'provider_error'], ['cut', { reply: () => ['half', 'CUT'] }, 'provider_error'], ['empty', { reply: () => [] }, 'empty_answer']]) {
    await t.test(name, async t => {
      const s = await start(t, { ollama: setup });
      await assert.rejects(s.chat({ message: 'hi' }), e => e.code === code && !e.message.includes('private'));
      assert.deepEqual(await s.api.conversations(), []);
    });
  }
});

test('a failed turn keeps earlier messages', async t => {
  const s = await start(t);
  const { meta } = await s.chat({ message: 'one' });
  s.ollama.status = 500;
  await assert.rejects(s.chat({ message: 'two', conversationId: meta.conversationId }));
  assert.equal((await s.api.conversation(meta.conversationId)).messages.length, 2);
});

test('marks an answer that reached the length limit', async t => {
  const s = await start(t, { ollama: { doneReason: 'length' } });
  assert.equal((await s.chat({ message: 'hi' })).done.status, 'truncated');
});

test('reports old messages that no longer fit the local model', async t => {
  const s = await start(t, { ollama: { reply: () => ['x'.repeat(7900)] } });
  const { meta } = await s.chat({ message: 'a' });
  await s.chat({ message: 'b', conversationId: meta.conversationId });
  const third = await s.chat({ message: 'c', conversationId: meta.conversationId });
  assert.equal(third.meta.omitted, 2);
  assert.equal(s.ollama.chats[2].messages[1].content, 'b');
});

test('blocks two replies in one conversation at the same time', async t => {
  const s = await start(t);
  const { meta } = await s.chat({ message: 'one' });
  s.ollama.reply = () => ['x', 'HANG'];
  const stop = new AbortController();
  let tried;
  await assert.rejects(s.chat({ message: 'two', conversationId: meta.conversationId }, {
    signal: stop.signal,
    delta: () => { tried = assert.rejects(s.chat({ message: 'three', conversationId: meta.conversationId }), { code: 'busy' }).finally(() => stop.abort()); }
  }));
  await tried;
});

test('rejects invalid input', async t => {
  const s = await start(t);
  for (const body of [{}, { message: '   ' }, { message: 5 }, { message: 'x'.repeat(8001) }, { message: 'a', conversationId: 'nope' }, { message: 'a', provider: 'other' }]) {
    await assert.rejects(s.chat(body), { status: 400, code: 'invalid_input' });
  }
  await assert.rejects(s.chat({ message: 'a', conversationId: '7d444840-9dc0-41d1-b245-5ffdce74fad2' }), { status: 404 });
  const broken = await fetch(`${s.url}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(broken.status, 400);
  assert.equal((await broken.json()).error.code, 'invalid_json');
});

test('deletes a conversation with its messages', async t => {
  const s = await start(t);
  const { meta } = await s.chat({ message: 'one' });
  await s.api.deleteConversation(meta.conversationId);
  await assert.rejects(s.api.conversation(meta.conversationId), { status: 404 });
  await assert.rejects(s.api.deleteConversation(meta.conversationId), { status: 404 });
});

test('blocks other websites and too many requests', async t => {
  const s = await start(t, { limits: { requestsPerMinute: 3 } });
  const post = headers => fetch(`${s.url}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}' });
  assert.equal((await post({ origin: 'https://evil.example' })).status, 403);
  assert.equal((await post({ origin: s.url })).status, 400);
  await post({});
  await post({});
  const limited = await post({});
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
});

test('says what to do when local AI or its model is missing', async t => {
  const s = await start(t, { ollama: { models: [] } });
  await assert.rejects(s.chat({ message: 'hi' }), e => e.status === 503 && /ollama pull chat:1/.test(e.message));
  const health = await s.api.health();
  assert.equal(health.providers[0].ready, false);
  assert.equal(health.embeddings.ready, false);
});

test('asks for Latin letters only when the message is Hinglish', async t => {
  const s = await start(t);
  await s.chat({ message: 'Mera naam kya hai?' });
  await s.chat({ message: 'मेरा नाम क्या है?' });
  await s.chat({ message: 'What is the capital of France?' });
  await s.chat({ message: 'Chai par ek lambi kahani likho' });
  await s.chat({ message: 'Chai par ek kahani Hindi mein likho' });
  assert.deepEqual(s.ollama.chats.map(c => c.messages.at(-1).content.includes('English letters')), [true, false, false, true, false]);
  assert.deepEqual(s.ollama.chats.map(c => c.messages[0].content.includes('Devanagari')), [true, false, false, true, false]);
  const [first] = (await s.api.conversations()).slice(-1);
  assert.equal((await s.api.conversation(first.id)).messages[0].content, 'Mera naam kya hai?');
});
