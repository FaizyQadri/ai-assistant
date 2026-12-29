import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url).pathname;
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const svg = readFileSync(join(root, 'web/public/icon.svg'), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'assistant-icon-'));
const draw = (name, size, body, background) => {
  const page = join(dir, `${name}.html`);
  writeFileSync(page, `<style>*{margin:0}body{width:${size}px;height:${size}px;display:grid;place-items:center;background:${background};overflow:hidden}</style>${body}`);
  execFileSync(chrome, ['--headless', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${join(dir, 'profile')}`, '--default-background-color=00000000', '--force-device-scale-factor=1', `--window-size=${size},${size}`, `--screenshot=${join(root, 'mobile/assets', name)}`, pathToFileURL(page).href], { stdio: 'ignore', timeout: 60000 });
};
const art = size => svg.replace('<svg ', `<svg width="${size}" height="${size}" `).replace(/<rect width="32"[^>]*>/, '');
draw('icon.png', 1024, art(880), '#1b1d22');
draw('android-icon-foreground.png', 512, art(300), 'transparent');
rmSync(dir, { recursive: true, force: true });
