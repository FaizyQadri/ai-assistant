import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const DEFAULTS = {
  PORT: '4200',
  HOST: '127.0.0.1',
  AI_PROVIDER: 'ollama',
  OLLAMA_URL: 'http://127.0.0.1:11434',
  OLLAMA_MODEL: 'qwen3.5:4b',
  EMBED_MODEL: 'embeddinggemma',
  CLAUDE_MODEL: 'claude-opus-5-6',
  CLAUDE_EFFORT: 'medium',
  CLAUDE_MAX_TOKENS: '16000',
  DATA_FILE: `${ROOT}data/assistant.db`,
  WEB_DIR: `${ROOT}web/dist`,
  SAMPLES_DIR: `${ROOT}samples`
};

export function readConfig(env = process.env) {
  const get = name => env[name]?.trim() || DEFAULTS[name] || '';
  return {
    port: Number(get('PORT')),
    host: get('HOST'),
    provider: get('AI_PROVIDER'),
    dataFile: get('DATA_FILE'),
    webDir: get('WEB_DIR'),
    samplesDir: get('SAMPLES_DIR'),
    ollama: { url: get('OLLAMA_URL').replace(/\/$/, ''), model: get('OLLAMA_MODEL'), contextTokens: 8192, maxTokens: 1500 },
    embed: { url: get('OLLAMA_URL').replace(/\/$/, ''), model: get('EMBED_MODEL') },
    claude: {
      apiKey: get('ANTHROPIC_API_KEY'),
      authToken: get('ANTHROPIC_AUTH_TOKEN'),
      baseURL: get('ANTHROPIC_BASE_URL'),
      useLogin: ['1', 'true', 'yes'].includes(get('CLAUDE_USE_LOGIN').toLowerCase()),
      model: get('CLAUDE_MODEL'),
      effort: get('CLAUDE_EFFORT'),
      maxTokens: Number(get('CLAUDE_MAX_TOKENS'))
    },
    limits: {
      messageChars: 8000,
      queryChars: 500,
      fileBytes: 10 * 1024 * 1024,
      documentChars: 400000,
      requestsPerMinute: 60
    }
  };
}
