# AI Assistant

An AI assistant that does three things: **streaming chat**, **document summaries** and **semantic search**. The backend is Node.js/Express, the web client is React, and the phone app is React Native (Expo).

It runs on either of two AI providers:

| | Local AI (default) | Claude API |
|---|---|---|
| Cost | Free | Paid, by token |
| API key | Not needed | Needed |
| Model | `qwen3.5:4b` on Ollama | `claude-opus-5-6` |
| Data | Stays on your computer | Chat and document text is sent to Anthropic |

Both apps show which AI is in use, and every chat reply is labelled with the model that wrote it.

**Full guide:** [docs/ai-assistant-guide.pdf](docs/ai-assistant-guide.pdf) covers setup, architecture, a demo script and the sample documents.

![Search screen](docs/screen-search.jpg)

## Getting started

You need Node.js 24 or later and [Ollama](https://ollama.com).

```bash
ollama pull qwen3.5:4b
ollama pull embeddinggemma
npm run setup
npm start
```

Then open **http://localhost:4200**. The first model is about 4 GB and the second is 622 MB. Each is downloaded once.

In `Documents`, press **Add sample documents**. Then go to `Search` and ask: *What should I do if my laptop is stolen?*

## Using the Claude API

Copy `.env.example` to `.env`, set `ANTHROPIC_API_KEY`, and restart the server. "Claude API" can then be picked on screen. To make it the default, set `AI_PROVIDER=claude`.

On your own computer you can use a browser sign-in instead of a key. Set `CLAUDE_USE_LOGIN=1` in `.env` and run:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

- The key stays on the server. It is never sent to the web or phone app.
- Anthropic keeps `claude-opus-5-6` data for 30 days. An organization with zero data retention needs a different `CLAUDE_MODEL`.
- If Claude declines a request, the server lets Anthropic retry it on a fallback model (`fallbacks: "default"`).
- **Search is always local.** The Claude API does not offer embeddings, so `embeddinggemma` finds the passages for both providers, free of charge. Claude only writes the answer from them. Search therefore needs Ollama even when you use Claude.

## Phone app

Put the phone and the computer on the same Wi-Fi. Set `HOST=0.0.0.0` in `.env` and run `npm start`. The terminal prints the address after "On your phone".

```bash
npm --prefix mobile ci
npm run mobile
```

Scan the QR code with Expo Go. The app looks for the server by itself. If it does not find it, type the address in the app's **Settings** and press "Test and save", or set `EXPO_PUBLIC_API_URL` in `mobile/.env`.

> This demo has no login. With `HOST=0.0.0.0`, anyone on the same Wi-Fi can open the app, read the documents and spend your Claude credit. Use it only on a network you trust, and do not put it on the internet without adding a login.

## How it works

```
server/   Express API, SQLite, both AI providers, tests
shared/   API client used by the web and phone apps
web/      React + Vite
mobile/   React Native + Expo
samples/  Three sample documents
scripts/  End-to-end check, PDF guide, icons
```

- **Chat:** replies stream over Server-Sent Events. History is saved in SQLite.
- **Summaries:** a short document is read in one go. A long one is split into parts, notes are taken on each part, and the summary is written from the notes.
- **Search:** documents are split into short passages, and an embedding of each is stored in SQLite. A question is matched to the passages closest in meaning. Click `[1]` in an answer to see the passage behind it.

| API | Purpose |
|---|---|
| `GET /api/health` | Which providers are ready |
| `POST /api/chat` | Streaming chat |
| `GET /api/conversations`, `GET` / `DELETE /api/conversations/:id` | Saved chats |
| `GET` / `POST /api/documents`, `DELETE /api/documents/:id` | Documents |
| `POST /api/samples` | Add the sample documents |
| `POST /api/documents/:id/summary` | Streaming summary |
| `POST /api/search` | Matching passages only |
| `POST /api/ask` | Passages and a streaming answer |

Limits: files up to 10 MB (PDF, TXT, MD), documents up to 400,000 characters, messages up to 8,000 characters, and 60 POST requests a minute. Scanned PDFs that contain only images are not supported.

## Testing

```bash
npm test
```

```bash
npm run check
```

`npm test` needs no AI and no key: it uses fake Ollama and Claude servers. `npm run check` tests chat, summaries, search and answers on the real local model. To run it on Claude, use `npm run check -- claude` (this costs money).

**Not tested:** a real Claude API key. The Claude code has been tested with Anthropic's own SDK against a fake server.
