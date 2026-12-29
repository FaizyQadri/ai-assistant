import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';

test('Claude streams through the official SDK with the expected request', async t => {
  const s = await start(t, { claude: {} });
  const out = await s.chat({ message: 'Hi', provider: 'claude' });
  assert.equal(out.text, 'Namaste from Claude');
  assert.equal(out.done.provider, 'claude');
  const { headers, body, url } = s.claude.requests[0];
  assert.match(url, /^\/v1\/messages/);
  assert.equal(headers.authorization, 'Bearer test-key');
  assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(body.stream, true);
  assert.equal(body.model, 'claude-test');
  assert.equal(body.fallbacks, 'default');
  assert.deepEqual(body.output_config, { effort: 'medium' });
  assert.deepEqual(body.messages, [{ role: 'user', content: 'Hi' }]);
  for (const removed of ['temperature', 'thinking', 'top_p']) assert.equal(body[removed], undefined);
});

test('the model that really answered is shown', async t => {
  const s = await start(t, { claude: { model: 'claude-fallback' } });
  assert.equal((await s.chat({ message: 'Hi', provider: 'claude' })).done.model, 'claude-fallback');
});

test('a refusal is not saved as an answer', async t => {
  const s = await start(t, { claude: { stop: 'refusal' } });
  await assert.rejects(s.chat({ message: 'Hi', provider: 'claude' }), { code: 'refused' });
  assert.deepEqual(await s.api.conversations(), []);
});

test('max_tokens is shown as a cut answer', async t => {
  const s = await start(t, { claude: { stop: 'max_tokens' } });
  assert.equal((await s.chat({ message: 'Hi', provider: 'claude' })).done.status, 'truncated');
});

test('Claude errors become clear messages', async t => {
  for (const [status, code] of [[401, 'provider_auth'], [403, 'provider_auth'], [404, 'provider_model'], [400, 'provider_rejected'], [429, 'provider_busy'], [529, 'provider_busy']]) {
    await t.test(String(status), async t => {
      const s = await start(t, { claude: { status } });
      await assert.rejects(s.chat({ message: 'Hi', provider: 'claude' }), { code });
    });
  }
});

test('without a key Claude is off, and the key never reaches the client', async t => {
  const off = await start(t);
  await assert.rejects(off.chat({ message: 'Hi', provider: 'claude' }), { status: 503 });
  assert.equal((await off.api.health()).providers[1].ready, false);
  const on = await start(t, { claude: {} });
  const health = JSON.stringify(await on.api.health());
  assert.match(health, /claude-test/);
  assert.doesNotMatch(health, /test-key/);
});

test('both providers share one conversation', async t => {
  const s = await start(t, { claude: {} });
  const { meta } = await s.chat({ message: 'One' });
  await s.chat({ message: 'Two', provider: 'claude', conversationId: meta.conversationId });
  assert.deepEqual(s.claude.requests[0].body.messages.map(m => m.content), ['One', 'Hello there', 'Two']);
});
