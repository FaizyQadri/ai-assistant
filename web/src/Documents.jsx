import { useEffect, useRef, useState } from 'react';
import { api, isStop } from './api.js';
import { Confirm, Icon, Notice, Rich, Working, providerName } from './ui.jsx';

const size = bytes => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${Number((bytes / 1024 / 1024).toFixed(1))} MB`);
const details = d => [d.type.toUpperCase(), d.pages && `${d.pages} ${d.pages === 1 ? 'page' : 'pages'}`, size(d.bytes)].filter(Boolean).join(' · ');

function Detail({ document, provider, onBack, onDelete, onSaved }) {
  const [text, setText] = useState(document.summary ?? '');
  const [author, setAuthor] = useState({ provider: document.summaryProvider, model: document.summaryModel });
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const run = useRef(null);
  useEffect(() => () => run.current?.abort(), []);

  const summarise = async () => {
    const abort = new AbortController();
    run.current = abort;
    let out = '';
    setError('');
    setText('');
    setProgress(null);
    setRunning(true);
    try {
      const done = await api.summarise(document.id, { provider: provider.id, refresh: true }, {
        signal: abort.signal,
        progress: setProgress,
        delta: d => { out += d.text; setText(out); }
      });
      setAuthor(done);
      onSaved();
    } catch (e) {
      setText(document.summary ?? '');
      if (!isStop(e, abort.signal)) setError(e.message);
    }
    setRunning(false);
  };

  return (
    <div className="detail">
      <button type="button" className="text-button back" onClick={onBack}><Icon name="back" />All documents</button>
      <header>
        <div><h2>{document.name}</h2><p className="quiet">{details(document)} · {document.chunks} searchable {document.chunks === 1 ? 'passage' : 'passages'}</p></div>
        <Confirm label="Delete document" question="Delete this document?" open={confirming} setOpen={setConfirming} onConfirm={onDelete} />
      </header>
      <Notice onClose={() => setError('')}>{error}</Notice>
      {text && <Rich>{text}</Rich>}
      {running && !text && <Working>{progress ? `Reading part ${progress.step} of ${progress.total}` : 'Reading the document'}</Working>}
      {!running && !text && <p className="quiet">No summary yet. The AI reads the whole document and lists its key points.</p>}
      <div className="actions">
        {running
          ? <button type="button" onClick={() => run.current?.abort()}>Stop</button>
          : <button type="button" className={text ? '' : 'primary'} disabled={!provider?.ready} onClick={summarise}>{text ? 'Write a new summary' : 'Summarise'}</button>}
        {!running && text && <span className="quiet">Written by {providerName(author.provider)} · {author.model}</span>}
      </div>
    </div>
  );
}

export default function Documents({ provider, health, documents, error: loadError, reload, refreshHealth }) {
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [drag, setDrag] = useState(false);
  const file = useRef(null);
  const document = documents?.find(d => d.id === selected);
  const max = health?.limits.fileBytes ?? 10 * 1024 * 1024;

  const act = async (label, fn) => {
    setBusy(label);
    setError('');
    setInfo('');
    try { await fn(); } catch (e) { setError(e.message); }
    setBusy('');
    await reload();
    refreshHealth();
  };

  const upload = files => {
    if (!files.length || busy) return;
    if (files.length > 1) return setError('Add one file at a time.');
    const [f] = files;
    if (!/\.(pdf|txt|md|markdown)$/i.test(f.name)) return setError('Only PDF, TXT and MD files are supported.');
    if (f.size > max) return setError(`This file is too large. The limit is ${size(max)}.`);
    act(`Adding ${f.name}`, async () => {
      const form = new FormData();
      form.append('file', f);
      const out = await api.upload(form);
      setSelected(out.document.id);
      if (out.duplicate) setInfo(`This file was already added as "${out.document.name}".`);
    });
  };

  return (
    <div className={`documents ${document ? 'has-detail' : ''}`}>
      <div className="list-pane" onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}
        onDrop={e => { e.preventDefault(); setDrag(false); upload([...e.dataTransfer.files]); }}>
        <h1>Documents</h1>
        <div className={`drop ${drag ? 'over' : ''}`}>
          <button type="button" className="primary" disabled={Boolean(busy)} onClick={() => file.current.click()}><Icon name="upload" />Add a file</button>
          <span className="quiet">or drop it here. PDF, TXT or MD, up to {size(max)}.</span>
          <input ref={file} type="file" hidden accept=".pdf,.txt,.md,.markdown" onChange={e => { upload([...e.target.files]); e.target.value = ''; }} />
        </div>
        {busy && <Working>{busy}</Working>}
        <Notice onClose={() => setError('')}>{error}</Notice>
        <Notice kind="info" onClose={() => setInfo('')}>{info}</Notice>
        {health && !health.embeddings.ready && <Notice kind="warn">Summaries work, but search is off. Run <code>ollama pull {health.embeddings.model}</code> to turn it on.</Notice>}
        {loadError ? <Notice>{loadError}</Notice> : !documents && <Working>Loading documents</Working>}
        {documents?.length === 0 && !busy && (
          <div className="empty">
            <p>Nothing here yet. Add your own file, or try the three sample documents: a handbook, a cafe FAQ and a rental agreement.</p>
            <button type="button" onClick={() => act('Adding samples', api.loadSamples)}>Add sample documents</button>
          </div>
        )}
        <ul className="files">
          {documents?.map(d => (
            <li key={d.id}><button type="button" aria-current={d.id === selected ? 'true' : undefined} onClick={() => setSelected(d.id)}>
              <b>{d.name}</b><small>{details(d)}{d.summary ? ' · Summary ready' : ''}</small>
            </button></li>
          ))}
        </ul>
      </div>
      {document
        ? <Detail key={document.id} document={document} provider={provider} onBack={() => setSelected(null)} onSaved={reload}
            onDelete={() => { setSelected(null); act('Deleting', () => api.deleteDocument(document.id)); }} />
        : documents?.length > 0 && <p className="pick quiet">Choose a document to see its summary.</p>}
    </div>
  );
}
