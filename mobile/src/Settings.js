import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { DEFAULT_URL, cleanUrl, reach } from './api';
import { Button, Notice, Working, s } from './ui';
import { useTheme } from './theme';

export default function Settings({ url, onUrl, health, provider, onProvider }) {
  const c = useTheme();
  const [value, setValue] = useState(url);
  const [state, setState] = useState(null);

  const save = async () => {
    const next = cleanUrl(value);
    if (!next) return setState({ error: 'Write an address like http://192.168.1.10:4200' });
    setState({ testing: true });
    try {
      await reach(next);
      setValue(next);
      setState({ ok: true });
      onUrl(next);
    } catch {
      setState({ error: 'No AI Assistant server answered at this address. The old address is still in use.' });
    }
  };

  return (
    <ScrollView contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>Settings</Text>
      <Text style={[s.subtitle, { color: c.ink }]}>Server address</Text>
      <TextInput accessibilityLabel="Server address" value={value} onChangeText={v => { setValue(v); setState(null); }} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder={DEFAULT_URL} placeholderTextColor={c.soft}
        style={[s.input, { color: c.ink, borderColor: c.field }]} />
      <Text style={[s.small, { color: c.soft }]}>On a real phone, use the computer's Wi-Fi address, not localhost.</Text>
      <Button kind="primary" label="Test and save" disabled={state?.testing} onPress={save} />
      {state?.testing && <Working>Checking the server</Working>}
      <Notice>{state?.error}</Notice>
      {state?.ok && <Notice kind="info">Connected and saved.</Notice>}
      <Text style={[s.subtitle, { color: c.ink, marginTop: 12 }]}>AI in use</Text>
      {!health && <Text style={[s.text, { color: c.soft }]}>Connect to the server to see the choices.</Text>}
      {health?.providers.map(p => {
        const on = provider?.id === p.id;
        return (
          <Pressable key={p.id} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !p.ready }} disabled={!p.ready} onPress={() => onProvider(p.id)}
            style={{ borderWidth: on ? 2 : 1, borderColor: on ? c.ink : c.line, borderRadius: 10, padding: 14, gap: 3 }}>
            <Text style={[s.text, s.bold, { color: p.ready ? c.ink : c.soft }]}>{p.label}{on ? '  ✓' : ''}</Text>
            <Text style={[s.small, { color: c.soft }]}>{p.ready ? p.model : p.reason}</Text>
          </Pressable>
        );
      })}
      <View />
    </ScrollView>
  );
}
