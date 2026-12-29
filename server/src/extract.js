import { extname } from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';
import { AppError } from './errors.js';

const TYPES = { '.pdf': 'pdf', '.txt': 'txt', '.md': 'md', '.markdown': 'md' };
const clean = text => text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export function fileType(name) {
  const type = TYPES[extname(name).toLowerCase()];
  if (!type) throw new AppError(415, 'unsupported_type', 'Only PDF, TXT and MD files are supported.');
  return type;
}

async function readPdf(buffer) {
  if (!buffer.subarray(0, 1024).includes('%PDF-')) throw new AppError(415, 'invalid_file', 'This file is not a valid PDF.');
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    return text.map(clean);
  } catch (e) {
    if (e?.name === 'PasswordException') throw new AppError(422, 'locked_pdf', 'This PDF is password protected. Remove the password and try again.');
    throw new AppError(422, 'unreadable_pdf', 'This PDF could not be read. It may be damaged.');
  } finally {
    await pdf?.destroy?.();
  }
}

function readText(buffer) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    if (text.includes('\0')) throw new Error('binary');
    return clean(text);
  } catch {
    throw new AppError(415, 'invalid_file', 'This is not a UTF-8 text file.');
  }
}

export async function extract(name, buffer, maxChars) {
  const type = fileType(name);
  const pages = type === 'pdf' ? await readPdf(buffer) : null;
  const text = pages ? pages.filter(Boolean).join('\n\n') : readText(buffer);
  if (!text) throw new AppError(422, 'no_text', type === 'pdf' ? 'No text found in this PDF. Scanned images need OCR, which is not supported.' : 'This file is empty.');
  if (text.length > maxChars) throw new AppError(413, 'document_too_long', `This document has ${text.length.toLocaleString('en-US')} characters. The limit is ${maxChars.toLocaleString('en-US')}.`);
  return { type, text, pages };
}
