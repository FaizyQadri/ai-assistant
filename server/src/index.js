import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { ROOT, readConfig } from './config.js';
import { build } from './build.js';

const envFile = join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
for (const name of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL']) if (!process.env[name]?.trim()) delete process.env[name];

const config = readConfig();
const { app, store } = build(config);
const server = app.listen(config.port, config.host, error => {
  if (error) {
    console.error(error.code === 'EADDRINUSE' ? `Port ${config.port} is busy. Set another PORT in .env` : error.message);
    process.exit(1);
  }
  console.log(`AI Assistant: http://localhost:${config.port}`);
  if (config.host === '0.0.0.0') {
    for (const list of Object.values(networkInterfaces())) for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`On your phone: http://${a.address}:${config.port}`);
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  server.close(() => { store.close(); process.exit(0); });
  server.closeAllConnections();
});
