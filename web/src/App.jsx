import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { Icon, Notice } from './ui.jsx';
import Chat from './Chat.jsx';
import Documents from './Documents.jsx';
import Search from './Search.jsx';

const TABS = [['chat', 'Chat'], ['documents', 'Documents'], ['search', 'Search']];
const readTab = () => TABS.find(([id]) => `#${id}` === location.hash)?.[0] ?? 'chat';

function ProviderPicker({ health, provider, onPick, name }) {
  return (
    <fieldset className="providers">
      <legend>AI in use</legend>
      {health.providers.map(p => (
        <label key={p.id} className={p.ready ? '' : 'off'}>
          <input type="radio" name={name} checked={provider === p.id} disabled={!p.ready} onChange={() => onPick(p.id)} />
          <span><b>{p.label}</b><small>{p.ready ? p.model : p.reason}</small></span>
        </label>
      ))}
    </fieldset>
  );
}

export default function App() {
  const [tab, setTab] = useState(readTab);
  const [health, setHealth] = useState(null);
  const [offline, setOffline] = useState('');
  const [choice, setChoice] = useState(() => localStorage.getItem('provider'));
  const [showAi, setShowAi] = useState(false);
  const [documents, setDocuments] = useState(null);
  const [documentsError, setDocumentsError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setHealth(await api.health());
      setOffline('');
    } catch (e) {
      setOffline(e.message);
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    try {
      setDocuments(await api.documents());
      setDocumentsError('');
    } catch (e) {
      setDocumentsError(e.message);
    }
  }, []);

  useEffect(() => {
    refresh();
    loadDocuments();
    const onHash = () => setTab(readTab());
    const onFocus = () => { refresh(); loadDocuments(); };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh, loadDocuments]);

  const usable = health?.providers.find(p => p.id === choice && p.ready);
  const active = usable ?? health?.providers.find(p => p.id === health.defaultProvider);
  const pick = id => {
    localStorage.setItem('provider', id);
    setChoice(id);
    setShowAi(false);
  };
  const retry = () => { refresh(); loadDocuments(); };

  return (
    <div className="app">
      <aside className="rail">
        <div className="brand"><img src="/icon.svg" alt="" width="28" height="28" />AI Assistant</div>
        <nav aria-label="Main">
          {TABS.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}><Icon name={id} /><span>{label}</span></a>
          ))}
        </nav>
        <div id="rail-slot" />
        {health && <ProviderPicker name="rail-provider" health={health} provider={active?.id} onPick={pick} />}
      </aside>

      <header className="topbar">
        <div className="brand"><img src="/icon.svg" alt="" width="26" height="26" />AI Assistant</div>
        {active && (
          <button type="button" className="ai-chip" aria-expanded={showAi} onClick={() => setShowAi(!showAi)}>
            <span className={`dot ${active.ready ? 'on' : ''}`} />{active.id === 'claude' ? 'Claude API' : 'Local AI'}
          </button>
        )}
        {showAi && health && <div className="ai-sheet"><ProviderPicker name="sheet-provider" health={health} provider={active?.id} onPick={pick} /></div>}
      </header>

      <main>
        {offline && <Notice><span>{offline}</span> <button type="button" className="text-button" onClick={retry}>Try again</button></Notice>}
        {active && !active.ready && !offline && <Notice kind="warn"><span>{active.reason}</span> <button type="button" className="text-button" onClick={refresh}>Check again</button></Notice>}
        <section hidden={tab !== 'chat'} aria-label="Chat"><Chat provider={active} health={health} visible={tab === 'chat'} /></section>
        <section hidden={tab !== 'documents'} aria-label="Documents">
          <Documents provider={active} health={health} documents={documents} error={documentsError} reload={loadDocuments} refreshHealth={refresh} />
        </section>
        <section hidden={tab !== 'search'} aria-label="Search">
          <Search provider={active} health={health} documents={documents} refreshHealth={refresh} />
        </section>
      </main>
    </div>
  );
}
