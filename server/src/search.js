const BATCH = 16;

function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

export function createSearch({ store, embedder }) {
  let running = null;

  async function indexAll() {
    const pending = store.chunksToEmbed(embedder.model);
    for (let i = 0; i < pending.length; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      const vectors = await embedder.documents(batch);
      store.saveVectors(embedder.model, batch.map((c, j) => ({ id: c.id, vector: vectors[j] })));
    }
  }

  async function index() {
    while (store.chunksToEmbed(embedder.model).length) {
      running ??= indexAll().finally(() => { running = null; });
      await running;
    }
  }

  return {
    index,
    async find(query, { limit = 5, signal } = {}) {
      await index();
      const chunks = store.indexedChunks(embedder.model);
      if (!chunks.length) return [];
      const vector = await embedder.query(query, signal);
      return chunks
        .map(({ vector: v, ...chunk }) => ({ ...chunk, score: Number(dot(vector, v).toFixed(4)) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    }
  };
}
