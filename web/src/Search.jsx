import { useEffect, useRef, useState } from 'react';
import { api, isStop } from './api.js';
import { Icon, Notice, Rich, Working, providerName } from './ui.jsx';

const EXAMPLES = ['Can I work from my home town for a month?', 'Kharab saaman aaya to paisa wapas milega?', 'What happens if we leave the office in the first year?'];

export default function Search({ provider, health, documents, refreshHealth }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [answer, setAnswer] = useState('');
  const [author, setAuthor] = useState(null);
  const [state, setState] = useState('');
  const [error, setError] = useState('');
  const [cited, setCited] = useState(null);
  const run = useRef(null);
  useEffect(() => () => run.current?.abort(), []);

  const go = async (text, mode) => {
    const question = text.trim();
    if (!question || state) return;
    const abort = new AbortController();
    run.current = abort;
    setQuery(question);
    setResults(null);
    setAnswer('');
    setAuthor(null);
    setError('');
    setCited(null);
    setState('searching');
    let out = '';
    try {
      if (mode === 'find') setResults(await api.search({ query: question, limit: 5 }, abort.signal));
      else {
        setAuthor(await api.ask({ query: question, limit: 5, provider: provider.id }, {
          signal: abort.signal,
          sources: d => { setResults(d.results); setState('writing'); },
          delta: d => { out += d.text; setAnswer(out); }
        }));
      }
    } catch (e) {
      if (!isStop(e, abort.signal)) {
        setError(e.message);
        setAnswer('');
      }
    }
    setState('');
    refreshHealth();
  };

  const cite = n => {
    setCited(n);
    document.getElementById(`source-${n}`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  const none = documents?.length === 0;
  const off = health && !health.embeddings.ready;

  return (
    <div className="search column">
      <h1>Search your documents</h1>
      <p className="quiet">Search works by meaning, so your words do not have to match the document.</p>
      <form onSubmit={e => { e.preventDefault(); go(query, 'ask'); }}>
        <input type="search" value={query} maxLength={health?.limits.queryChars ?? 500} placeholder="Ask a question" aria-label="Question" onChange={e => setQuery(e.target.value)} />
        <div className="actions">
          {state
            ? <button type="button" onClick={() => run.current?.abort()}>Stop</button>
            : <>
                <button type="submit" className="primary" disabled={!query.trim() || none || off || !provider?.ready}>Get an answer</button>
                <button type="button" disabled={!query.trim() || none || off} onClick={() => go(query, 'find')}>Only find passages</button>
              </>}
        </div>
      </form>
      {off && <Notice kind="warn"><span>Search needs a free local model. Run <code>ollama pull {health.embeddings.model}</code></span> <button type="button" className="text-button" onClick={refreshHealth}>Check again</button></Notice>}
      <Notice onClose={() => setError('')}>{error}</Notice>
      {none && <div className="empty"><p>There is nothing to search yet.</p><a className="button" href="#documents">Go to Documents</a></div>}
      {!none && !off && !state && !results && !error && (
        <div className="starters">{EXAMPLES.map(q => <button type="button" key={q} disabled={!provider?.ready} onClick={() => go(q, 'ask')}>{q}</button>)}</div>
      )}
      {state === 'searching' && <Working>Searching</Working>}
      {(answer || state === 'writing') && (
        <section className="answer" aria-label="Answer">
          {answer ? <Rich onCite={cite}>{answer}</Rich> : <Working>Writing the answer from {results.length} passages</Working>}
          {author && <footer>{providerName(author.provider)} · {author.model}{author.status === 'truncated' ? ' · Cut at the length limit' : ''}</footer>}
        </section>
      )}
      {results && (results.length ? (
        <section aria-label="Passages">
          <h2>Closest passages</h2>
          <ol className="passages">
            {results.map((r, i) => (
              <li key={r.id} id={`source-${i + 1}`} className={cited === i + 1 ? 'cited' : ''}>
                <header><span className="number">{i + 1}</span><b>{r.documentName}</b>
                  {(r.page || r.heading) && <span>{r.page ? `Page ${r.page}` : r.heading}</span>}
                  <span className="score">Similarity {r.score.toFixed(2)}</span></header>
                <p>{r.content}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : <p className="quiet">No passages found.</p>)}
    </div>
  );
}
