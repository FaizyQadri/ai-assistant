import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '../shared/client.js';
import { build } from '../server/src/build.js';
import { ROOT, readConfig } from '../server/src/config.js';

const QUESTIONS = [
  ['Laptop chori ho jaye to kya karna hai?', 'employee-handbook.md', /4 hours/],
  ['How many holidays do I get in a year?', 'employee-handbook.md', /18 days/],
  ['Can I spend company money on a course?', 'employee-handbook.md', /25,000/],
  ['Agreement beech mein todna ho to kitne din pehle batana hai?', 'office-rental-agreement.pdf', /90 days/],
  ['What happens if we pay the rent late?', 'office-rental-agreement.pdf', /7th/],
  ['Who fixes a broken lift?', 'office-rental-agreement.pdf', /lift/i],
  ['Refund kitne din mein milega?', 'chai-junction-faq.txt', /3 se 5 din/],
  ['I cannot drink milk, what can I order?', 'chai-junction-faq.txt', /nimbu chai/i]
];

const envFile = join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
for (const name of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL']) if (!process.env[name]?.trim()) delete process.env[name];

const dir = mkdtempSync(join(tmpdir(), 'assistant-check-'));
const { app, store } = build({ ...readConfig(), dataFile: join(dir, 'check.db') });
const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
const api = createClient({ baseUrl: `http://127.0.0.1:${server.address().port}` });
const provider = process.argv[2] ?? process.env.AI_PROVIDER ?? 'ollama';
let failed = 0;

async function step(name, run) {
  const started = Date.now();
  let ok = false;
  let note = '';
  try {
    [ok, note = ''] = await run();
  } catch (e) {
    note = e.message;
  }
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${((Date.now() - started) / 1000).toFixed(1)}s)${note ? `\n      ${note.replace(/\s+/g, ' ').slice(0, 300)}` : ''}`);
}

async function read(call) {
  const out = { text: '', pieces: 0, results: [] };
  out.done = await call({
    meta: m => { out.id = m.conversationId; },
    sources: s => { out.results = s.results; },
    delta: d => { out.text += d.text; out.pieces++; }
  });
  return out;
}

try {
  console.log(`Provider: ${provider}`);
  let conversationId;
  await step('Chat streams', async () => {
    const r = await read(on => api.chat({ provider, message: 'Mera naam Asha hai. Mujhe chai ke baare mein do line batao.' }, on));
    conversationId = r.id;
    return [r.pieces > 3 && !/[\u0900-\u097F]/.test(r.text), r.text];
  });
  await step('Chat remembers', async () => {
    const r = await read(on => api.chat({ provider, conversationId, message: 'Mera naam kya hai?' }, on));
    return [/asha/i.test(r.text), r.text];
  });
  const { documents } = await api.loadSamples();
  await step('Summary has the right facts', async () => {
    const pdf = documents.find(d => d.name.endsWith('.pdf'));
    const r = await read(on => api.summarise(pdf.id, { provider }, on));
    return [/1,45,000/.test(r.text) && /36/.test(r.text), r.text];
  });
  let first = 0;
  await step('Search finds the right passage', async () => {
    const notes = [];
    let found = 0;
    for (const [query, name, fact] of QUESTIONS) {
      const results = await api.search({ query, limit: 5 });
      const rank = results.findIndex(r => r.documentName === name && fact.test(r.content)) + 1;
      if (rank) found++;
      if (rank === 1) first++;
      notes.push(`${rank || '-'}:${results[0].score.toFixed(2)}`);
    }
    return [found === QUESTIONS.length, `${found}/${QUESTIONS.length} in top 5, ${first} first. rank:best score ${notes.join(' ')}`];
  });
  await step('Answer uses and cites a source', async () => {
    const r = await read(on => api.ask({ provider, query: 'Laptop chori ho jaye to kitne ghante mein batana hai?' }, on));
    return [/\b4\b/.test(r.text) && /\[\d\]/.test(r.text), r.text];
  });
  await step('Says so when documents do not cover it', async () => {
    const r = await read(on => api.ask({ provider, query: 'What is the CEO\'s phone number?' }, on));
    return [/not|n't|no /i.test(r.text) && !/\d{5}/.test(r.text), `best score ${r.results[0]?.score}: ${r.text}`];
  });
} finally {
  server.close();
  server.closeAllConnections();
  store.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exitCode = failed ? 1 : 0;
