import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, readConfig } from '../server/src/config.js';
import { htmlToPdf } from './chrome.js';

const { limits, claude, ollama, embed } = readConfig({});
const esc = s => String(s).replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`);
const code = s => `<pre>${esc(s.trim())}</pre>`;
const table = (heads, rows) => `<table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const image = (file, alt) => `<img src="${pathToFileURL(join(ROOT, 'docs', file)).href}" alt="${alt}">`;

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>AI Assistant guide</title><style>
@page { size: A4; margin: 16mm 15mm 17mm; @bottom-right { content: counter(page) " / " counter(pages); font: 9pt system-ui; color: #565b66; } @bottom-left { content: "AI Assistant"; font: 9pt system-ui; color: #565b66; } }
* { box-sizing: border-box; }
body { font: 10.4pt/1.5 -apple-system, 'Segoe UI', Roboto, sans-serif; color: #1b1d22; margin: 0; }
h1 { font-size: 29pt; line-height: 1.15; margin: 0 0 6pt; }
h2 { font-size: 18pt; margin: 0 0 8pt; break-after: avoid; }
h2 span { background: linear-gradient(transparent 58%, #ffd83d 58%); }
h3 { font-size: 12.5pt; margin: 14pt 0 4pt; break-after: avoid; }
section { break-before: page; }
.shots { display: grid; grid-template-columns: 1fr 118pt; gap: 10pt; align-items: start; break-inside: avoid; }
p { margin: 0 0 7pt; }
.lead { font-size: 13pt; color: #3d424d; }
img { width: 100%; border: 1px solid #d9dce3; border-radius: 6px; margin: 8pt 0; break-inside: avoid; }
table { width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; font-size: 9.4pt; }
th { text-align: left; background: #fff3bf; font-weight: 600; }
th, td { padding: 4.5pt 6pt; border-bottom: 1px solid #d9dce3; vertical-align: top; }
tr { break-inside: avoid; }
pre { background: #1b1d22; color: #f2f3f5; padding: 8pt 10pt; border-radius: 6px; font: 9pt/1.45 ui-monospace, Menlo, monospace; white-space: pre-wrap; break-inside: avoid; margin: 5pt 0 9pt; }
code { font: 9pt ui-monospace, Menlo, monospace; background: #eef0f3; padding: 1pt 3pt; border-radius: 3px; }
.note { background: #fff8db; border: 1px solid #e0bd2f; border-radius: 6px; padding: 8pt 10pt; margin: 8pt 0; break-inside: avoid; }
.flow { margin: 10pt 0; break-inside: avoid; text-align: center; }
.box { border: 1.2px solid #1b1d22; border-radius: 6px; padding: 6pt 8pt; }
.box small { display: block; color: #565b66; }
.main { background: #ffd83d; } .main small { color: #1b1d22; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 10pt; }
.three { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10pt; }
.arrow { color: #565b66; line-height: 1.6; }
ol, ul { margin: 0 0 8pt; padding-left: 16pt; } li { margin-bottom: 3pt; }
</style></head><body>

<h1>AI Assistant</h1>
<p class="lead">Chat, document summaries and semantic search. One backend, two apps: web and phone. Runs on a free local AI with no key, or on the Claude API if you prefer.</p>
${image('screen-search.jpg', 'Search screen')}
${table(['Feature', 'What it does'], [
  ['Chat', 'The reply appears as it is written (streaming). It remembers the conversation, and chats are saved'],
  ['Document summary', 'Add a PDF, TXT or MD file. You get an overview, key points and important dates'],
  ['Semantic search', 'Finds text by meaning, not by exact words. Ask in Hinglish and get an answer from an English document, with its page or section']
])}

<section><h2><span>Set up on your computer</span></h2>
<h3>Step 1: Node.js 24</h3>${code('node -v')}<p>You need version 24 or newer. Get it from nodejs.org.</p>
<h3>Step 2: Ollama and two free models</h3><p>Install Ollama from ollama.com. Then run:</p>${code(`ollama pull ${ollama.model}`)}${code(`ollama pull ${embed.model}`)}
<p>The first model (about 4 GB) writes chats and summaries. The second (622 MB) powers search. You download them once, and after that no internet is needed. 16 GB of RAM is recommended.</p>
<h3>Step 3: Start the app</h3>${code('cd ai-assistant\nnpm run setup\nnpm start')}
<p>You need <code>npm run setup</code> only the first time. Then open <b>http://localhost:4200</b> in a browser. "Local AI (free)" should be selected in the sidebar.</p>
<h3>Step 4: Check it</h3>${code('npm test')}${code('npm run check')}
<p><code>npm test</code> does not need an AI. <code>npm run check</code> tests chat, summary, search and answers with the real local AI, and takes about 1 to 2 minutes.</p>
<h3>On a phone</h3>
<ol><li>Put the phone and the computer on the same Wi-Fi. Install the Expo Go app on the phone.</li>
<li>Copy <code>.env.example</code> to <code>.env</code>, set <code>HOST=0.0.0.0</code> in it, and run <code>npm start</code>.</li>
<li>In a second terminal, run <code>npm --prefix mobile ci</code>, then <code>npm run mobile</code>. Scan the QR code.</li>
<li>The app finds the computer by itself. If it does not, open Settings in the app and enter the address shown after "On your phone" in the server terminal.</li></ol>
<div class="note"><b>Keep in mind:</b> the demo has no login. With <code>HOST=0.0.0.0</code>, anyone on the same Wi-Fi can open the app. Use it only on a network you trust.</div>
</section>

<section><h2><span>Architecture</span></h2>
<div class="flow">
<div class="two"><div class="box"><b>Web app</b><small>React, Vite</small></div><div class="box"><b>Phone app</b><small>React Native, Expo</small></div></div><div class="arrow">↓ both use one shared API client ↓</div>
<div class="box main"><b>Express server, port ${readConfig({}).port}</b><small>Input checks, limits, streaming, API key</small></div><div class="arrow">↓</div>
<div class="three"><div class="box"><b>AI provider</b><small>Local AI or Claude API</small></div><div class="box"><b>Embeddings</b><small>${embed.model}, always local</small></div><div class="box"><b>SQLite</b><small>Chats, documents, passages</small></div></div>
</div>
<h3>Chat</h3><p>Your message goes to the server. The server sends it to the AI with the earlier conversation, and the reply comes back in small pieces through Server-Sent Events. Pressing Stop also stops the AI.</p>
<h3>Summary</h3><p>A short document is read in one go. A long one is read in parts: the AI takes notes on each part, then writes one summary from the notes. The summary is saved, so it opens instantly next time.</p>
<h3>Semantic search</h3>
<ol><li>Each document is split into passages of about 600 characters.</li>
<li>The embedding model turns every passage into a list of numbers. Passages with similar meaning get similar numbers.</li>
<li>Your question is turned into numbers too, and the 5 closest passages are picked.</li>
<li>The AI answers only from those passages and shows the source as <b>[1]</b>. Click it to see the original passage.</li></ol>
<h3>Folders</h3>
${table(['Folder', 'Contents'], [['<code>server/</code>', 'Express API, both AI providers, database, tests'], ['<code>shared/</code>', 'API client used by the web and phone apps'], ['<code>web/</code>', 'React app'], ['<code>mobile/</code>', 'React Native app'], ['<code>samples/</code>', 'Sample documents'], ['<code>scripts/</code>', 'Real AI check, this guide, icons']])}
</section>

<section><h2><span>Local AI or Claude API</span></h2>
${table(['', 'Local AI', 'Claude API'], [
  ['Cost', 'Free', 'Paid, by tokens used'],
  ['Key', 'Not needed', 'Needed, kept only in the server\'s <code>.env</code>'],
  ['Model', ollama.model, claude.model],
  ['Quality', 'A small model that sometimes makes mistakes', 'Much better understanding and writing'],
  ['Data', 'Stays on your computer', 'Chat and document text is sent to Anthropic and kept for 30 days']
])}
<h3>Turn on Claude</h3><p>Add these two lines to <code>.env</code> and restart the server. You can then choose "Claude API" on the screen.</p>${code('ANTHROPIC_API_KEY=your-key-here\nAI_PROVIDER=claude')}
<div class="note"><b>Search is local with both.</b> The Claude API does not offer embeddings. So <code>${embed.model}</code> always finds the passages, for free, and Claude only writes the answer.</div>
<div class="note"><b>Not tested:</b> the app has not been run with a real Claude key. The Claude code was tested with Anthropic's official SDK against a mock server.</div>
</section>

<section><h2><span>Demo script (about 6 minutes)</span></h2>
<p>Send one message before the demo so that the model is loaded. The AI's wording changes a little each time.</p>
${table(['Do this', 'You will see', 'Tell the audience'], [
  ['Chat: <b>My name is Asha. Write a payment reminder for a client</b>', 'The reply appears piece by piece', 'This is streaming. The label below shows which AI replied'],
  ['Chat: <b>What is my name?</b>', 'Asha', 'It remembers the conversation'],
  ['Documents: <b>Add sample documents</b>', 'Three documents', 'PDF, Markdown and text all work'],
  ['Open the rental agreement and <b>summarise</b> it', '₹1,45,000 rent, 36 months, 90 days\' notice', 'A 3-page agreement in about a minute'],
  ['Search: <b>Laptop chori ho jaye to kya karna hai?</b> (What if my laptop is stolen?)', 'Tell IT within 4 hours, with the source', 'The question is Hinglish, the document is English. It matched the meaning, not the words'],
  ['Click <b>[1]</b> in the answer', 'The original passage', 'You can check the AI\'s answer yourself'],
  ['Search: <b>I cannot drink milk, what can I order?</b>', 'Black tea, lemon tea, green tea', 'The other way round: English question, Hinglish document'],
  ['Search: <b>What is the CEO\'s phone number?</b>', 'Not in the documents', 'It does not guess when it does not know'],
  ['Open the phone app', 'The same chats and documents', 'One backend, two apps']
])}
<div class="shots">${image('screen-summary.jpg', 'Summary screen')}${image('screen-phone.jpg', 'Phone app')}</div>
</section>

<section><h2><span>Sample documents</span></h2>
<p>All three are made up. The company, the cafe and the people are not real.</p>
${table(['File', 'What it is', 'Questions to try'], [
  ['<code>employee-handbook.md</code>', 'Nimbus Studio rules: leave, working from home, laptops, expenses', 'How much can I spend on courses? (₹25,000 a year)<br>How much leave do I get? (18 paid, 8 sick, 10 public holidays)'],
  ['<code>office-rental-agreement.pdf</code>', 'A 3-page office rental agreement', 'How much is the rent? (₹1,45,000 plus GST)<br>Can the tenant leave early? (12-month lock-in, then 90 days\' notice)'],
  ['<code>chai-junction-faq.txt</code>', 'A cafe\'s questions and answers, in Hinglish', 'How long does a refund take? (3 to 5 days)<br>When should I place a party order? (2 days before, 50% advance)']
])}
<h3>Limits</h3>
${table(['Item', 'Limit'], [['File', `${limits.fileBytes / 1024 / 1024} MB. PDF, TXT, MD`], ['Document', `${limits.documentChars.toLocaleString('en-US')} characters`], ['Chat message', `${limits.messageChars.toLocaleString('en-US')} characters`], ['Search question', `${limits.queryChars} characters`], ['Speed', `${limits.requestsPerMinute} POST requests a minute`]])}
<p>Scanned PDFs that contain only images do not work. The app tells you so.</p>
<h3>If something goes wrong</h3>
${table(['Problem', 'What to do'], [
  ['"Local AI" is off', `Open Ollama and run <code>ollama pull ${ollama.model}</code>`],
  ['Search is off', `Run <code>ollama pull ${embed.model}</code>, then press "Check again"`],
  ['The first reply is slow', 'The model is loading into memory. The next reply is faster'],
  ['A long document is slow', 'The local AI needs 30 to 40 seconds for each part. The screen shows progress'],
  ['The port is in use', 'Set <code>PORT=4300</code> in <code>.env</code>, and change the address in the phone app too'],
  ['The phone does not connect', 'Is it on the same Wi-Fi? Is <code>HOST=0.0.0.0</code> set? Does the Mac firewall allow Node?'],
  ['You want to erase all data', 'Stop the server and delete the <code>data</code> folder']
])}
</section>
</body></html>`;

htmlToPdf(html, join(ROOT, 'docs/ai-assistant-guide.pdf'));
console.log('docs/ai-assistant-guide.pdf');
