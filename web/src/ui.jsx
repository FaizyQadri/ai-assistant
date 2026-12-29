import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const PATHS = {
  chat: 'M4 5h16v11H9l-5 4z',
  documents: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  plus: 'M12 5v14M5 12h14',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  send: 'M12 19V5M6 11l6-6 6 6',
  stop: 'M7 7h10v10H7z',
  back: 'M15 5l-7 7 7 7',
  list: 'M4 7h16M4 12h16M4 17h10',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14'
};

export function Icon({ name }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

export function Rich({ children, onCite }) {
  const text = onCite ? children.replace(/\[(\d{1,2})\](?!\()/g, '[$1](#source-$1)') : children;
  return (
    <div className="rich">
      <Markdown remarkPlugins={[remarkGfm]} components={{
        img: ({ alt }) => <span>{alt}</span>,
        table: ({ node, ...props }) => <div className="scroll-x"><table {...props} /></div>,
        a({ node, href = '', children: label, ...props }) {
          const cite = onCite && href.match(/^#source-(\d+)$/);
          if (cite) return <button type="button" className="cite" aria-label={`Show source ${cite[1]}`} onClick={() => onCite(Number(cite[1]))}>{label}</button>;
          return <a {...props} href={href} target="_blank" rel="noopener noreferrer">{label}</a>;
        }
      }}>{text}</Markdown>
    </div>
  );
}

export function Notice({ children, kind = 'error', onClose }) {
  if (!children) return null;
  return (
    <div className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <div>{children}</div>
      {onClose && <button type="button" className="text-button" onClick={onClose}>Dismiss</button>}
    </div>
  );
}

export const Working = ({ children }) => <p className="working" role="status"><span className="pulse" aria-hidden="true" />{children}</p>;

export const providerName = id => (id === 'claude' ? 'Claude API' : 'Local AI');

export function Confirm({ label, question, onConfirm, open, setOpen }) {
  if (!open) return <button type="button" className="icon-button" aria-label={label} title={label} onClick={() => setOpen(true)}><Icon name="trash" /></button>;
  return (
    <span className="confirm">
      <span>{question}</span>
      <button type="button" className="danger" onClick={onConfirm}>Delete</button>
      <button type="button" autoFocus onClick={() => setOpen(false)}>Keep</button>
    </span>
  );
}
