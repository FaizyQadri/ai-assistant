import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { isStop, providerName } from './api';
import { Button, Notice, Rich, Working, s } from './ui';
import { useTheme } from './theme';

const size = bytes => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${Number((bytes / 1024 / 1024).toFixed(1))} MB`);
const details = d => [d.type.toUpperCase(), d.pages && `${d.pages} ${d.pages === 1 ? 'page' : 'pages'}`, size(d.bytes)].filter(Boolean).join(' · ');

function Detail({ api, document, provider, onBack, onDelete, onSaved }) {
  const c = useTheme();
  const [text, setText] = useState(document.summary ?? '');
  const [author, setAuthor] = useState({ provider: document.summaryProvider, model: document.summaryModel });
  const [progress, setProgress] = useState(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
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
    <ScrollView contentContainerStyle={s.screen}>
      <Button label="Back" onPress={onBack} />
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={[s.title, { color: c.ink, fontSize: 23 }]}>{document.name}</Text>
        <Text style={[s.small, { color: c.soft }]}>{details(document)} · {document.chunks} searchable {document.chunks === 1 ? 'passage' : 'passages'}</Text>
      </View>
      <Notice>{error}</Notice>
      {text ? <Rich>{text}</Rich>
        : running ? <Working>{progress ? `Reading part ${progress.step} of ${progress.total}` : 'Reading the document'}</Working>
        : <Text style={[s.text, { color: c.soft }]}>No summary yet. The AI reads the whole document and lists its key points.</Text>}
      {!running && Boolean(text) && <Text style={[s.small, { color: c.soft }]}>Written by {providerName(author.provider)} · {author.model}</Text>}
      <View style={s.row}>
        {running ? <Button label="Stop" onPress={() => run.current?.abort()} />
          : <Button kind={text ? undefined : 'primary'} label={text ? 'Write a new summary' : 'Summarise'} disabled={!provider?.ready} onPress={summarise} />}
        <Button kind="danger" label="Delete" onPress={() => Alert.alert('Delete this document?', document.name, [{ text: 'Keep', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: onDelete }])} />
      </View>
    </ScrollView>
  );
}

export default function Documents({ api, provider, health, documents, error: loadError, reload, refreshHealth }) {
  const c = useTheme();
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const document = documents?.find(d => d.id === selected);

  const act = useCallback(async (label, fn) => {
    setBusy(label);
    setError('');
    setInfo('');
    try { await fn(); } catch (e) { setError(e.message); }
    setBusy('');
    await reload();
    refreshHealth();
  }, [reload, refreshHealth]);

  const pick = async () => {
    setError('');
    let result;
    try {
      result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'text/plain', 'text/markdown', 'text/x-markdown', 'net.daringfireball.markdown'], copyToCacheDirectory: true });
    } catch { return setError('The file picker could not open.'); }
    if (result.canceled) return;
    const asset = result.assets[0];
    const max = health?.limits.fileBytes ?? 10 * 1024 * 1024;
    if (asset.size > max) return setError(`This file is too large. The limit is ${size(max)}.`);
    act(`Adding ${asset.name}`, async () => {
      const file = new File(asset.uri);
      const form = new FormData();
      form.append('file', { name: asset.name, type: asset.mimeType || 'application/octet-stream', bytes: () => file.bytes() });
      const out = await api.upload(form);
      setSelected(out.document.id);
      if (out.duplicate) setInfo(`This file was already added as "${out.document.name}".`);
    });
  };

  if (document) {
    return <Detail key={document.id} api={api} document={document} provider={provider} onBack={() => setSelected(null)} onSaved={reload}
      onDelete={() => { setSelected(null); act('Deleting', () => api.deleteDocument(document.id)); }} />;
  }

  return (
    <ScrollView contentContainerStyle={s.screen} refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={c.soft} />}>
      <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>Documents</Text>
      <Button kind="primary" label="Add a file" disabled={Boolean(busy)} onPress={pick} />
      <Text style={[s.small, { color: c.soft }]}>PDF, TXT or MD, up to {size(health?.limits.fileBytes ?? 10 * 1024 * 1024)}.</Text>
      {Boolean(busy) && <Working>{busy}</Working>}
      <Notice action="Dismiss" onAction={() => setError('')}>{error}</Notice>
      <Notice kind="info" action="Dismiss" onAction={() => setInfo('')}>{info}</Notice>
      {health && !health.embeddings.ready && <Notice kind="warn">{`Summaries work, but search is off. On the server, run: ollama pull ${health.embeddings.model}`}</Notice>}
      {loadError ? <Notice>{loadError}</Notice> : !documents && <Working>Loading documents</Working>}
      {documents?.length === 0 && !busy && (
        <View style={{ gap: 12 }}>
          <Text style={[s.text, { color: c.ink }]}>Nothing here yet. Add your own file, or try the three sample documents.</Text>
          <Button label="Add sample documents" onPress={() => act('Adding samples', api.loadSamples)} />
        </View>
      )}
      <View>
        {documents?.map(d => (
          <Pressable key={d.id} accessibilityRole="button" onPress={() => setSelected(d.id)} style={({ pressed }) => ({ paddingVertical: 14, borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}>
            <Text style={[s.text, s.bold, { color: c.ink, fontWeight: '600' }]}>{d.name}</Text>
            <Text style={[s.small, { color: c.soft }]}>{details(d)}{d.summary ? ' · Summary ready' : ''}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
