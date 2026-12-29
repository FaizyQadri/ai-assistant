import multer from 'multer';
import { AppError } from './errors.js';

export function guardOrigin(req, res, next) {
  const { origin, host } = req.headers;
  if (origin && req.method !== 'GET') {
    let same = false;
    try { same = new URL(origin).host === host; } catch {}
    if (!same) throw new AppError(403, 'wrong_origin', 'Requests from other websites are not allowed.');
  }
  next();
}

export function limitRate(perMinute) {
  const seen = new Map();
  return (req, res, next) => {
    if (req.method === 'GET') return next();
    const now = Date.now();
    for (const [ip, entry] of seen) if (entry.until <= now) seen.delete(ip);
    const entry = seen.get(req.ip) ?? { count: 0, until: now + 60000 };
    seen.set(req.ip, entry);
    if (++entry.count > perMinute) {
      res.set('Retry-After', String(Math.ceil((entry.until - now) / 1000)));
      throw new AppError(429, 'too_many_requests', 'Too many requests. Wait a minute and try again.');
    }
    next();
  };
}

export function secureHeaders(req, res, next) {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  });
  next();
}

export function toPublicError(e, limits) {
  if (e instanceof AppError) return e;
  if (e instanceof multer.MulterError) {
    if (e.code === 'LIMIT_FILE_SIZE') return new AppError(413, 'file_too_large', `This file is too large. The limit is ${limits.fileBytes / 1024 / 1024} MB.`);
    return new AppError(400, 'invalid_upload', 'Upload one file in the "file" field.');
  }
  if (e?.type === 'entity.too.large') return new AppError(413, 'body_too_large', 'The request is too large.');
  if (e?.type === 'entity.parse.failed') return new AppError(400, 'invalid_json', 'The request is not valid JSON.');
  if (e?.status >= 400 && e.status < 500) return new AppError(e.status, 'bad_request', 'The request is not valid.');
  return new AppError(500, 'server_error', 'Something went wrong on the server. Try again.');
}

export function openStream(req, res) {
  const abort = new AbortController();
  let beat;
  res.on('close', () => {
    clearInterval(beat);
    if (!res.writableFinished) abort.abort();
  });
  return {
    signal: abort.signal,
    send(event, data) {
      if (res.destroyed) return;
      if (!res.headersSent) {
        res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
        beat = setInterval(() => res.write(': wait\n\n'), 15000);
      }
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    end() {
      clearInterval(beat);
      if (!res.destroyed) res.end();
    }
  };
}
