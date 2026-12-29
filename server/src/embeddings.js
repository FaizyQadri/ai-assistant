import { AppError } from './errors.js';

const PROMPTS = [
  [/^embeddinggemma/, { query: q => `task: search result | query: ${q}`, document: (t, title) => `title: ${title || 'none'} | text: ${t}` }],
  [/^nomic-embed-text/, { query: q => `search_query: ${q}`, document: t => `search_document: ${t}` }],
  [/./, { query: q => q, document: t => t }]
];

function normalise(values) {
  const vector = Float32Array.from(values);
  const length = Math.hypot(...vector) || 1;
  return vector.map(v => v / length);
}

export function createEmbedder({ url, model }) {
  const prompts = PROMPTS.find(([pattern]) => pattern.test(model))[1];
  const missing = () => new AppError(503, 'embeddings_unavailable', `Semantic search needs the free Ollama model "${model}". Start Ollama and run: ollama pull ${model}`);

  async function embed(input, signal) {
    let res;
    try {
      res = await fetch(`${url}/api/embed`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, input, keep_alive: '30m' }),
        signal: AbortSignal.any([AbortSignal.timeout(120000), ...(signal ? [signal] : [])])
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw missing();
    }
    if (res.status === 404) throw missing();
    if (!res.ok) throw new AppError(502, 'embeddings_failed', `The embedding model failed (${res.status}). Try again.`);
    const { embeddings } = await res.json();
    if (embeddings?.length !== input.length) throw new AppError(502, 'embeddings_failed', 'The embedding model gave an incomplete answer. Try again.');
    return embeddings.map(normalise);
  }

  return {
    model,
    async ready() {
      try {
        const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(1500) });
        const { models } = await res.json();
        return models.some(m => m.name === model || m.name === `${model}:latest`);
      } catch {
        return false;
      }
    },
    query: async (text, signal) => (await embed([prompts.query(text)], signal))[0],
    documents: (chunks, signal) => embed(chunks.map(c => prompts.document(c.content, [c.name, c.heading].filter(Boolean).join(' - '))), signal)
  };
}
