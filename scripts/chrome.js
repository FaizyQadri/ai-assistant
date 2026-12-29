import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export function htmlToPdf(html, output) {
  const dir = mkdtempSync(join(tmpdir(), 'assistant-pdf-'));
  try {
    const file = join(dir, 'page.html');
    writeFileSync(file, html);
    execFileSync(CHROME, ['--headless', '--disable-gpu', `--user-data-dir=${join(dir, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${output}`, pathToFileURL(file).href], { stdio: 'ignore', timeout: 60000 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
