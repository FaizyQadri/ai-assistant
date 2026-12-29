import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { isStop, providerName } from './api';
import { Button, Notice, Rich, Working, s } from './ui';
import { useTheme } from './theme';

const STARTERS = ['Explain semantic search in simple words', 'Client ko payment reminder ka polite message likho'];
const STATUS = { stopped: ' · Stopped by you', truncated: ' · Cut at the length limit' };

export default function Chat({ api, provider, limits }) {
  const c = useTheme();
  const [messages, setMessages] = useState([]);
  const [current, setCurrent] = useState(null);
  const [draft, setDraft] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [omitted, setOmitted] = useState(0);
  const [list, setList] = useState(null);
  const run = useRef(null);
  const scroller = useRef(null);
  const pinned = useRef(true);
  useEffect(() => () => run.current?.abort(), []);

  const reset = () => {
    run.current?.abort();
    run.current = null;
    setRunning(false);
    setError('');
    setOmitted(0);
    setList(null);
    setCurrent(null);
    setMessages([]);
    pinned.current = true;
  };

  const showList = useCallback(async () => {
    try { setList(await api.conversations()); } catch (e) { setError(e.message); }
  }, [api]);

  const open = async id => {
    reset();
    try {
      const data = await api.conversation(id);
      setCurrent(id);
      setMessages(data.messages);
    } catch (e) { setError(e.message); }
  };

  const remove = item => Alert.alert('Delete this chat?', item.title, [
    { text: 'Keep', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      if (item.id === current) reset();
      try { await api.deleteConversation(item.id); } catch (e) { setError(e.message); }
      showList();
    } }
  ]);

  const send = async text => {
    const message = text.trim();
    if (!message || running || !provider?.ready) return;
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
  };

  if (list) {
    return (
      <ScrollView contentContainerStyle={s.screen}>
        <View style={s.row}><Button label="Back" onPress={() => setList(null)} /><Button label="New chat" onPress={reset} /></View>
        <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>Your chats</Text>
        {!list.length && <Text style={[s.text, { color: c.soft }]}>No chats yet.</Text>}
        {list.map(item => (
          <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderColor: c.line }}>
            <Pressable accessibilityRole="button" style={[s.flex, { paddingVertical: 14 }]} onPress={() => open(item.id)}><Text numberOfLines={1} style={[s.text, { color: c.ink }]}>{item.title}</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Delete chat: ${item.title}`} hitSlop={8} style={{ padding: 10 }} onPress={() => remove(item)}><Text style={{ color: c.error, fontWeight: '600' }}>Delete</Text></Pressable>
          </View>
        ))}
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 110 : 0}>
      <View style={[s.row, { justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 10 }]}>
        <Button label="Chats" onPress={showList} />
        <Button label="New chat" onPress={reset} />
      </View>
      <ScrollView ref={scroller} style={s.flex} contentContainerStyle={[s.screen, { gap: 20 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" scrollEventThrottle={50}
        onScroll={({ nativeEvent: n }) => { pinned.current = n.contentSize.height - n.contentOffset.y - n.layoutMeasurement.height < 80; }}
        onContentSizeChange={() => { if (pinned.current && messages.length) scroller.current?.scrollToEnd({ animated: false }); }}>
        {!messages.length && (
          <View style={{ gap: 12, paddingTop: 24 }}>
            <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>What do you want to work on?</Text>
            <Text style={[s.text, { color: c.soft }]}>Ask in English, Hindi or Hinglish. The reply comes in the same language.</Text>
            {STARTERS.map(q => <Button key={q} label={q} disabled={!provider?.ready} onPress={() => send(q)} />)}
          </View>
        )}
        {messages.map((m, i) => m.role === 'user'
          ? <View key={i} style={{ alignSelf: 'flex-end', maxWidth: '86%', backgroundColor: c.panel, borderRadius: 14, borderBottomRightRadius: 3, paddingHorizontal: 14, paddingVertical: 10 }}><Text selectable style={[s.text, { color: c.ink }]}>{m.content}</Text></View>
          : <View key={i} style={{ gap: 8 }}>
              {m.content ? <Rich>{m.content}</Rich> : <Working>Thinking</Working>}
              {m.status !== 'writing' && <Text style={[s.small, { color: c.soft }]}>{providerName(m.provider)} · {m.model}{STATUS[m.status] ?? ''}</Text>}
            </View>)}
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}>
        {omitted > 0 && <Notice kind="warn">{`The local model has a small memory. The oldest ${omitted} messages were not included in this reply.`}</Notice>}
        <Notice action="Dismiss" onAction={() => setError('')}>{error}</Notice>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <TextInput accessibilityLabel="Message" autoCorrect={false} value={draft} onChangeText={setDraft} multiline maxLength={limits?.messageChars ?? 8000} placeholder="Write a message" placeholderTextColor={c.soft}
            style={[s.input, s.flex, { color: c.ink, borderColor: c.field, maxHeight: 140 }]} />
          {running ? <Button label="Stop" onPress={() => run.current?.abort()} style={{ minHeight: 50 }} />
            : <Button kind="primary" label="Send" disabled={!draft.trim() || !provider?.ready} onPress={() => send(draft)} style={{ minHeight: 50 }} />}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
