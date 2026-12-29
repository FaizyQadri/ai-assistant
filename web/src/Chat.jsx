import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, isStop } from './api.js';
import { Confirm, Icon, Notice, Rich, Working, providerName } from './ui.jsx';

const STARTERS = [
  'Explain semantic search in simple words',
  'Client ko payment reminder ka polite message likho',
  'Plan a one-week study schedule for React'
];
const STATUS = { stopped: 'Stopped by you', truncated: 'Cut at the length limit. Ask it to continue.' };

function Conversations({ items, current, onOpen, onNew, onDelete }) {
  const [confirming, setConfirming] = useState(null);
  return (
    <div className="conversations">
      <button type="button" className="new-chat" onClick={onNew}><Icon name="plus" />New chat</button>
      {items?.length === 0 && <p className="quiet">Your chats will be listed here.</p>}
      <ul>
        {items?.map(c => (
          <li key={c.id} className={c.id === current ? 'current' : ''}>
            {confirming !== c.id && <button type="button" className="open" aria-current={c.id === current ? 'true' : undefined} onClick={() => onOpen(c.id)}>{c.title}</button>}
            <Confirm label={`Delete chat: ${c.title}`} question="Delete this chat?" open={confirming === c.id} setOpen={v => setConfirming(v ? c.id : null)} onConfirm={() => { setConfirming(null); onDelete(c.id); }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Chat({ provider, health, visible }) {
  const [items, setItems] = useState(null);
  const [current, setCurrent] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [omitted, setOmitted] = useState(0);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [slot, setSlot] = useState(null);
  const run = useRef(null);
  const opening = useRef(0);
  const scroller = useRef(null);
  const pinned = useRef(true);
  const input = useRef(null);

  const loadList = useCallback(() => api.conversations().then(setItems, () => {}), []);
  useEffect(() => {
    setSlot(document.getElementById('rail-slot'));
    loadList();
    return () => run.current?.abort();
  }, [loadList]);

  useLayoutEffect(() => {
    if (pinned.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [messages, visible]);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft, visible]);

  const leave = () => {
    run.current?.abort();
    run.current = null;
    setRunning(false);
    setError('');
    setOmitted(0);
    setDrawer(false);
    pinned.current = true;
  };

  const startNew = () => {
    opening.current++;
    leave();
    setLoading(false);
    setCurrent(null);
    setMessages([]);
    input.current?.focus();
  };

  const open = async id => {
    location.hash = 'chat';
    if (id === current) return setDrawer(false);
    const ticket = ++opening.current;
    leave();
    setCurrent(id);
    setMessages([]);
    setLoading(true);
    try {
      const data = await api.conversation(id);
      if (ticket === opening.current) setMessages(data.messages);
    } catch (e) {
      if (ticket === opening.current) setError(e.message);
    }
    if (ticket === opening.current) setLoading(false);
  };

  const remove = async id => {
    if (id === current) startNew();
    try {
      await api.deleteConversation(id);
    } catch (e) {
      if (e.status !== 404) setError(e.message);
    }
    loadList();
  };

  const send = async text => {
    const message = text.trim();
    if (!message || running || loading || !provider?.ready) return;
    const abort = new AbortController();
    run.current = abort;
    const mine = () => run.current === abort;
    const before = messages;
    let answer = '';
    setDraft('');
    setError('');
    setRunning(true);
    pinned.current = true;
    const show = extra => setMessages([...before, { role: 'user', content: message }, { role: 'assistant', content: answer, provider: provider.id, model: provider.model, ...extra }]);
    show({ status: 'writing' });
    try {
      const done = await api.chat({ message, conversationId: current ?? undefined, provider: provider.id }, {
        signal: abort.signal,
        meta: m => { if (mine()) { setCurrent(m.conversationId); setOmitted(m.omitted); } },
        delta: d => { answer += d.text; if (mine()) show({ status: 'writing' }); }
      });
      if (mine()) show({ status: done.status, model: done.model, provider: done.provider });
    } catch (e) {
      if (mine()) {
        if (isStop(e, abort.signal) && answer.trim()) show({ status: 'stopped' });
        else {
          setMessages(before);
          setDraft(d => d || message);
          if (!before.length) setCurrent(null);
          if (!isStop(e, abort.signal)) setError(e.message);
        }
      }
    }
    if (mine()) {
      run.current = null;
      setRunning(false);
    }
    setTimeout(loadList, abort.signal.aborted ? 300 : 0);
  };

  const max = health?.limits.messageChars ?? 8000;
  const list = <Conversations items={items} current={current} onOpen={open} onNew={() => { location.hash = 'chat'; startNew(); }} onDelete={remove} />;

  return (
    <div className="chat">
      {slot && createPortal(list, slot)}
      <div className="chat-tools">
        <button type="button" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}><Icon name="list" />Chats</button>
        <button type="button" onClick={startNew}><Icon name="plus" />New chat</button>
      </div>
      {drawer && <div className="drawer">{list}</div>}
      <div className="thread" ref={scroller} onScroll={e => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        <div className="column">
          {loading && <Working>Opening chat</Working>}
          {!loading && !messages.length && (
            <div className="start">
              <h1>What do you want to work on?</h1>
              <p>Ask in English, Hindi or Hinglish. The reply comes in the same language.</p>
              <div className="starters">{STARTERS.map(s => <button type="button" key={s} disabled={!provider?.ready} onClick={() => send(s)}>{s}</button>)}</div>
            </div>
          )}
          {messages.map((m, i) => (
            <article key={i} className={`message ${m.role}`} aria-label={m.role === 'user' ? 'You' : 'Assistant'}>
              {m.role === 'user' ? <p>{m.content}</p> : (
                <>
                  {m.content ? <Rich>{m.content}</Rich> : <Working>Thinking</Working>}
                  {m.status !== 'writing' && <footer>{providerName(m.provider)} · {m.model}{STATUS[m.status] && <span> · {STATUS[m.status]}</span>}</footer>}
                </>
              )}
            </article>
          ))}
        </div>
      </div>
      <div className="column composer-wrap">
        {omitted > 0 && <Notice kind="warn">The local model has a small memory. The oldest {omitted} messages were not included in this reply.</Notice>}
        <Notice onClose={() => setError('')}>{error}</Notice>
        <form className="composer" onSubmit={e => { e.preventDefault(); send(draft); }}>
          <textarea ref={input} rows="1" value={draft} maxLength={max} placeholder="Write a message" aria-label="Message"
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
          {running
            ? <button type="button" className="round" aria-label="Stop reply" onClick={() => run.current?.abort()}><Icon name="stop" /></button>
            : <button type="submit" className="round" aria-label="Send message" disabled={!draft.trim() || !provider?.ready || loading}><Icon name="send" /></button>}
        </form>
      </div>
    </div>
  );
}
