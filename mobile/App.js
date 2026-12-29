import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { connect, loadSettings, saveSetting } from './src/api';
import { Notice, s } from './src/ui';
import { useTheme } from './src/theme';
import Chat from './src/Chat';
import Documents from './src/Documents';
import Search from './src/Search';
import Settings from './src/Settings';

const TABS = [['chat', 'Chat'], ['documents', 'Documents'], ['search', 'Search'], ['settings', 'Settings']];

function Main({ settings }) {
  const c = useTheme();
  const [url, setUrl] = useState(settings.url);
  const [choice, setChoice] = useState(settings.provider);
  const [tab, setTab] = useState('chat');
  const [health, setHealth] = useState(null);
  const [offline, setOffline] = useState('');
  const [documents, setDocuments] = useState(null);
  const [documentsError, setDocumentsError] = useState('');
  const api = useMemo(() => connect(url), [url]);

  const refresh = useCallback(async () => {
    try { setHealth(await api.health()); setOffline(''); } catch (e) { setHealth(null); setOffline(e.message); }
  }, [api]);
  const reload = useCallback(async () => {
    try { setDocuments(await api.documents()); setDocumentsError(''); } catch (e) { setDocumentsError(e.message); }
  }, [api]);

  useEffect(() => {
    refresh();
    reload();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') { refresh(); reload(); } });
    return () => sub.remove();
  }, [refresh, reload]);

  const provider = health?.providers.find(p => p.id === choice && p.ready) ?? health?.providers.find(p => p.id === health.defaultProvider);
  const saveUrl = next => { setDocuments(null); setHealth(null); setUrl(next); saveSetting('url', next); if (next === url) { refresh(); reload(); } };
  const shared = { api, provider, health, documents, refreshHealth: refresh };
  const pages = {
    chat: <Chat key={url} api={api} provider={provider} limits={health?.limits} />,
    documents: <Documents key={url} {...shared} error={documentsError} reload={reload} />,
    search: <Search key={url} {...shared} />,
    settings: <Settings url={url} onUrl={saveUrl} health={health} provider={provider} onProvider={id => { setChoice(id); saveSetting('provider', id); }} />
  };

  return (
    <SafeAreaView style={[s.flex, { backgroundColor: c.page }]}>
      <StatusBar style="auto" />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line }}>
        <Text style={{ color: c.ink, fontSize: 18, fontWeight: '700' }}>AI Assistant</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`AI in use: ${provider?.label ?? 'not connected'}`} hitSlop={8} onPress={() => setTab('settings')}>
          <Text style={{ color: c.soft, fontSize: 14, fontWeight: '600' }}>{provider ? `${provider.id === 'claude' ? 'Claude API' : 'Local AI'} · ${provider.ready ? provider.model : 'off'}` : 'Not connected'}</Text>
        </Pressable>
      </View>
      {(offline || (provider && !provider.ready)) && tab !== 'settings' && (
        <View style={{ padding: 12 }}><Notice kind={offline ? 'error' : 'warn'} action="Try again" onAction={() => { refresh(); reload(); }}>{offline ? `${offline} You can change the address in Settings.` : provider.reason}</Notice></View>
      )}
      {TABS.map(([id]) => <View key={id} style={[s.flex, tab !== id && { display: 'none' }]}>{pages[id]}</View>)}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: c.line, padding: 6, gap: 4 }}>
        {TABS.map(([id, label]) => (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} onPress={() => { setTab(id); if (id === 'documents' || id === 'search') reload(); }}
            style={[s.flex, { minHeight: 46, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === id ? c.marker : 'transparent' }]}>
            <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: tab === id ? c.onMarker : c.ink }}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  const [settings, setSettings] = useState(null);
  useEffect(() => { loadSettings().then(setSettings); }, []);
  return <SafeAreaProvider>{settings && <Main settings={settings} />}</SafeAreaProvider>;
}
