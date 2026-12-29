import { useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, Text, TextInput, View } from 'react-native';
import { isStop, providerName } from './api';
import { Button, Notice, Rich, Working, s } from './ui';
import { useTheme } from './theme';

const EXAMPLES = ['Can I work from my home town for a month?', 'Kharab saaman aaya to paisa wapas milega?', 'What happens if we leave the office in the first year?'];

export default function Search({ api, provider, health, documents, refreshHealth }) {
  const c = useTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [answer, setAnswer] = useState('');
  const [author, setAuthor] = useState(null);
  const [state, setState] = useState('');
  const [error, setError] = useState('');
  const [cited, setCited] = useState(null);
  const run = useRef(null);
  const scroller = useRef(null);
  const listTop = useRef(0);
  const tops = useRef({});
  useEffect(() => () => run.current?.abort(), []);

  const go = async (text, mode) => {
    const question = text.trim();
    if (!question || state) return;
    Keyboard.dismiss();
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
      if (!isStop(e, abort.signal)) { setError(e.message); setAnswer(''); }
    }
    setState('');
    refreshHealth();
  };

  const cite = n => {
    setCited(n);
    if (tops.current[n] !== undefined) scroller.current?.scrollTo({ y: listTop.current + tops.current[n] - 20, animated: true });
  };
  const none = documents?.length === 0;
  const off = health && !health.embeddings.ready;

  return (
    <ScrollView ref={scroller} contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>Search your documents</Text>
      <Text style={[s.text, { color: c.soft }]}>Search works by meaning, so your words do not have to match the document.</Text>
      <TextInput accessibilityLabel="Question" autoCorrect={false} value={query} onChangeText={setQuery} maxLength={health?.limits.queryChars ?? 500} placeholder="Ask a question" placeholderTextColor={c.soft} returnKeyType="search"
        onSubmitEditing={() => { if (!none && !off && provider?.ready) go(query, 'ask'); }} style={[s.input, { color: c.ink, borderColor: c.field }]} />
      <View style={s.row}>
        {state ? <Button label="Stop" onPress={() => run.current?.abort()} /> : <>
          <Button kind="primary" label="Get an answer" disabled={!query.trim() || none || off || !provider?.ready} onPress={() => go(query, 'ask')} />
          <Button label="Only find passages" disabled={!query.trim() || none || off} onPress={() => go(query, 'find')} />
        </>}
      </View>
      {off && <Notice kind="warn" action="Check again" onAction={refreshHealth}>{`Search needs a free local model. On the server, run: ollama pull ${health.embeddings.model}`}</Notice>}
      <Notice action="Dismiss" onAction={() => setError('')}>{error}</Notice>
      {none && <Text style={[s.text, { color: c.soft }]}>There is nothing to search yet. Add a file in Documents first.</Text>}
      {!none && !off && !state && !results && !error && EXAMPLES.map(q => <Button key={q} label={q} disabled={!provider?.ready} onPress={() => go(q, 'ask')} />)}
      {state === 'searching' && <Working>Searching</Working>}
      {state === 'writing' && !answer && <Working>{`Writing the answer from ${results?.length ?? 0} passages`}</Working>}
      {Boolean(answer) && <Rich onCite={cite}>{answer}</Rich>}
      {author && <Text style={[s.small, { color: c.soft }]}>{providerName(author.provider)} · {author.model}{author.status === 'truncated' ? ' · Cut at the length limit' : ''}</Text>}
      {results && (
        <View onLayout={e => { listTop.current = e.nativeEvent.layout.y; }}>
          <Text accessibilityRole="header" style={[s.subtitle, { color: c.ink, marginBottom: 6 }]}>{results.length ? 'Closest passages' : 'No passages found'}</Text>
          {results.map((r, i) => (
            <View key={r.id} onLayout={e => { tops.current[i + 1] = e.nativeEvent.layout.y; }}
              style={{ paddingVertical: 14, paddingHorizontal: cited === i + 1 ? 10 : 0, borderTopWidth: 1, borderColor: c.line, gap: 5, backgroundColor: cited === i + 1 ? c.markerSoft : 'transparent' }}>
              <Text style={[s.small, { color: c.ink }]}><Text style={[s.bold, { backgroundColor: c.marker, color: c.onMarker }]}>{` ${i + 1} `}</Text>  <Text style={s.bold}>{r.documentName}</Text></Text>
              <Text style={[s.small, { color: c.soft }]}>{[r.page ? `Page ${r.page}` : r.heading, `Similarity ${r.score.toFixed(2)}`].filter(Boolean).join(' · ')}</Text>
              <Text selectable style={[s.text, { color: c.ink, fontSize: 15.5, lineHeight: 23 }]}>{r.content}</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}
