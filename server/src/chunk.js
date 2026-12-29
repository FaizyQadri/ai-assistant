export function splitText(text, size) {
  const units = text.split(/(?<=\n\n)|(?<=\n)|(?<=[.!?।]\s)/).flatMap(unit => {
    const parts = [];
    let rest = unit;
    while (rest.length > size) {
      const space = rest.lastIndexOf(' ', size);
      const cut = space > size / 2 ? space + 1 : size;
      parts.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    return rest ? [...parts, rest] : parts;
  });
  const out = [];
  let current = '';
  for (const unit of units) {
    if (current && current.length + unit.length > size) {
      out.push(current);
      current = '';
    }
    current += unit;
  }
  if (current) out.push(current);
  return out;
}

function windows(text, size, overlap) {
  const parts = splitText(text, size - overlap);
  return parts.map((part, i) => {
    if (!i || !overlap) return part.trim();
    const tail = parts[i - 1].slice(-overlap);
    const start = tail.search(/(?<=[\s])\S/);
    return ((start < 0 ? '' : tail.slice(start)) + part).trim();
  }).filter(Boolean);
}

function sections(markdown) {
  const out = [];
  let heading = null;
  let lines = [];
  let fenced = false;
  const flush = () => {
    const text = lines.join('\n').trim();
    if (text) out.push({ heading, text });
    lines = [];
  };
  for (const line of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const match = !fenced && line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (match) {
      flush();
      heading = match[1];
    } else lines.push(line);
  }
  flush();
  return out.length ? out : [{ heading: null, text: markdown }];
}

export function chunkDocument({ type, text, pages }, { size = 600, overlap = 100 } = {}) {
  if (pages) return pages.flatMap((page, i) => windows(page, size, overlap).map(content => ({ content, page: i + 1 })));
  if (type === 'md') return sections(text).flatMap(s => windows(s.text, size, overlap).map(content => ({ content, heading: s.heading })));
  return windows(text, size, overlap).map(content => ({ content }));
}
