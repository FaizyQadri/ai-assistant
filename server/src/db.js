import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL, content TEXT NOT NULL, provider TEXT, model TEXT, status TEXT NOT NULL DEFAULT 'complete', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, bytes INTEGER NOT NULL, chars INTEGER NOT NULL, pages INTEGER,
  hash TEXT NOT NULL UNIQUE, content TEXT NOT NULL, summary TEXT, summary_provider TEXT, summary_model TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  position INTEGER NOT NULL, page INTEGER, heading TEXT, content TEXT NOT NULL, embed_model TEXT, vector BLOB
);
CREATE INDEX IF NOT EXISTS messages_by_conversation ON messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS chunks_by_document ON chunks(document_id);
`;

const toBlob = vector => new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength);
const toVector = blob => new Float32Array(blob.slice().buffer);

export function openStore(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const transaction = fn => {
    db.exec('BEGIN');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };
  const DOCUMENT = `SELECT d.id, d.name, d.type, d.bytes, d.chars, d.pages, d.summary, d.summary_provider AS summaryProvider,
    d.summary_model AS summaryModel, d.created_at AS createdAt,
    (SELECT COUNT(*) FROM chunks c WHERE c.document_id = d.id) AS chunks FROM documents d`;

  return {
    close: () => db.close(),

    conversations: () => all('SELECT id, title, updated_at AS updatedAt FROM conversations ORDER BY updated_at DESC, rowid DESC'),
    conversation: id => get('SELECT id, title, updated_at AS updatedAt FROM conversations WHERE id = ?', id),
    createConversation(title) {
      const id = randomUUID();
      run('INSERT INTO conversations VALUES (?, ?, ?, ?)', id, title, Date.now(), Date.now());
      return id;
    },
    deleteConversation: id => run('DELETE FROM conversations WHERE id = ?', id).changes > 0,
    messages: id => all('SELECT id, role, content, provider, model, status, created_at AS createdAt FROM messages WHERE conversation_id = ? ORDER BY id', id),
    addMessage(conversationId, { role, content, provider = null, model = null, status = 'complete' }) {
      if (!get('SELECT 1 FROM conversations WHERE id = ?', conversationId)) return null;
      const { lastInsertRowid } = run('INSERT INTO messages (conversation_id, role, content, provider, model, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        conversationId, role, content, provider, model, status, Date.now());
      run('UPDATE conversations SET updated_at = ? WHERE id = ?', Date.now(), conversationId);
      return Number(lastInsertRowid);
    },
    deleteMessage: id => run('DELETE FROM messages WHERE id = ?', id),

    documents: () => all(`${DOCUMENT} ORDER BY d.created_at DESC, d.rowid DESC`),
    document: id => get(`${DOCUMENT} WHERE d.id = ?`, id),
    documentText: id => get('SELECT content FROM documents WHERE id = ?', id)?.content,
    documentByHash(hash) {
      const row = get('SELECT id FROM documents WHERE hash = ?', hash);
      return row && this.document(row.id);
    },
    addDocument({ name, type, bytes, pages, hash, content, chunks }) {
      const id = randomUUID();
      transaction(() => {
        run('INSERT INTO documents (id, name, type, bytes, chars, pages, hash, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          id, name, type, bytes, content.length, pages, hash, content, Date.now());
        const insert = db.prepare('INSERT INTO chunks (document_id, position, page, heading, content) VALUES (?, ?, ?, ?, ?)');
        chunks.forEach((c, i) => insert.run(id, i, c.page ?? null, c.heading ?? null, c.content));
      });
      return this.document(id);
    },
    deleteDocument: id => run('DELETE FROM documents WHERE id = ?', id).changes > 0,
    saveSummary: (id, { summary, provider, model }) => run('UPDATE documents SET summary = ?, summary_provider = ?, summary_model = ? WHERE id = ?', summary, provider, model, id),

    chunksToEmbed: model => all(`SELECT c.id, c.content, c.heading, d.name FROM chunks c JOIN documents d ON d.id = c.document_id
      WHERE c.embed_model IS NOT ? ORDER BY c.id`, model),
    saveVectors(model, rows) {
      transaction(() => {
        const update = db.prepare('UPDATE chunks SET embed_model = ?, vector = ? WHERE id = ?');
        for (const { id, vector } of rows) update.run(model, toBlob(vector), id);
      });
    },
    indexedChunks: model => all(`SELECT c.id, c.document_id AS documentId, d.name AS documentName, c.position, c.page, c.heading, c.content, c.vector
      FROM chunks c JOIN documents d ON d.id = c.document_id WHERE c.embed_model = ?`, model).map(c => ({ ...c, vector: toVector(c.vector) })),
    counts: model => get('SELECT COUNT(*) AS chunks, COALESCE(SUM(embed_model IS ?), 0) AS indexed FROM chunks', model)
  };
}
