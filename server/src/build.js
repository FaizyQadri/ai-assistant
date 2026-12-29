import { createApp } from './app.js';
import { openStore } from './db.js';
import { createEmbedder } from './embeddings.js';
import { createProviders } from './providers/index.js';
import { createSearch } from './search.js';

export function build(config, overrides = {}) {
  const store = openStore(config.dataFile);
  const embedder = createEmbedder(config.embed);
  const search = createSearch({ store, embedder });
  const app = createApp({ config, store, embedder, search, providers: createProviders(config), ...overrides });
  return { app, store };
}
