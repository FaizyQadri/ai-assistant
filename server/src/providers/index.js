import { AppError } from '../errors.js';
import { createClaude } from './claude.js';
import { createOllama } from './ollama.js';

export function createProviders(config) {
  const list = [createOllama(config.ollama), createClaude(config.claude)];
  const byId = Object.fromEntries(list.map(p => [p.id, p]));
  if (!byId[config.provider]) throw new Error(`AI_PROVIDER must be one of: ${Object.keys(byId).join(', ')}`);

  return {
    default: config.provider,
    async pick(id = config.provider) {
      const provider = byId[id];
      const { ready, reason } = await provider.status();
      if (!ready) throw new AppError(503, 'provider_unavailable', reason);
      return provider;
    },
    describe: () => Promise.all(list.map(async p => ({ id: p.id, label: p.label, model: p.model, ...await p.status() })))
  };
}
