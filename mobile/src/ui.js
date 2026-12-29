import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from './theme';

const MONO = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

export function Button({ label, onPress, disabled, kind, style }) {
  const c = useTheme();
  const primary = kind === 'primary';
  const color = primary ? c.onMarker : kind === 'danger' ? c.error : c.ink;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: primary ? c.marker : c.page, borderColor: primary ? c.marker : kind === 'danger' ? c.error : c.line, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }, style]}>
      <Text style={[s.buttonText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function Working({ children }) {
  const c = useTheme();
  return <View style={s.working} accessibilityLiveRegion="polite"><ActivityIndicator color={c.soft} /><Text style={{ color: c.soft, fontSize: 16 }}>{children}</Text></View>;
}

export function Notice({ children, kind = 'error', action, onAction }) {
  const c = useTheme();
  if (!children) return null;
  const error = kind === 'error';
  return (
    <View accessibilityRole={error ? 'alert' : undefined} style={[s.notice, { backgroundColor: error ? c.errorSoft : c.markerSoft }]}>
      <Text style={[s.noticeText, { color: error ? c.error : c.ink }]}>{children}</Text>
      {action && <Pressable accessibilityRole="button" hitSlop={10} onPress={onAction}><Text style={[s.link, { color: error ? c.error : c.ink }]}>{action}</Text></Pressable>}
    </View>
  );
}

const openLink = url => { if (/^https?:\/\//i.test(url)) Linking.openURL(url).catch(() => {}); };

function Inline({ text, onCite, style }) {
  const c = useTheme();
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:[^)\s]+\)|\[\d{1,2}\])/g);
  return (
    <Text selectable style={[s.text, { color: c.ink }, style]}>
      {parts.map((p, i) => {
        if (/^\*\*[^*]+\*\*$/.test(p)) return <Text key={i} style={s.bold}>{p.slice(2, -2)}</Text>;
        if (/^`[^`]+`$/.test(p)) return <Text key={i} style={{ fontFamily: MONO, fontSize: 14.5, backgroundColor: c.panel }}>{p.slice(1, -1)}</Text>;
        const link = p.match(/^\[([^\]]+)\]\((https?:[^)\s]+)\)$/);
        if (link) return <Text key={i} accessibilityRole="link" style={s.link} onPress={() => openLink(link[2])}>{link[1]}</Text>;
        const cite = onCite && p.match(/^\[(\d{1,2})\]$/);
        if (cite) return <Text key={i} accessibilityRole="button" onPress={() => onCite(Number(cite[1]))} style={[s.bold, { backgroundColor: c.marker, color: c.onMarker }]}>{` ${cite[1]} `}</Text>;
        return p;
      })}
    </Text>
  );
}

function blocks(source) {
  const out = [];
  let code = null;
  for (const line of source.split('\n')) {
    if (/^\s*```/.test(line)) {
      if (code) { out.push({ type: 'code', text: code.join('\n') }); code = null; } else code = [];
      continue;
    }
    if (code) { code.push(line); continue; }
    if (!line.trim()) continue;
    const heading = line.match(/^#{1,6}\s+(.*)/);
    const item = line.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)/);
    if (heading) out.push({ type: 'heading', text: heading[1] });
    else if (item) out.push({ type: 'item', depth: Math.min(3, Math.floor(item[1].length / 2)), mark: /\d/.test(item[2]) ? item[2] : '•', text: item[3] });
    else if (!/^\s*([-*_]\s*){3,}$/.test(line)) out.push({ type: 'text', text: line });
  }
  if (code) out.push({ type: 'code', text: code.join('\n') });
  return out;
}

export function Rich({ children, onCite }) {
  const c = useTheme();
  return (
    <View style={s.rich}>
      {blocks(children).map((b, i) => {
        if (b.type === 'code') return <Text key={i} selectable style={[s.code, { backgroundColor: c.panel, color: c.ink }]}>{b.text}</Text>;
        if (b.type === 'item') return <View key={i} style={[s.item, { paddingLeft: b.depth * 16 }]}><Text style={[s.text, { color: c.soft }]}>{b.mark}</Text><View style={s.flex}><Inline text={b.text} onCite={onCite} /></View></View>;
        return <Inline key={i} text={b.text} onCite={onCite} style={b.type === 'heading' && s.heading} />;
      })}
    </View>
  );
}

export const s = StyleSheet.create({
  flex: { flex: 1 },
  screen: { padding: 16, gap: 14, paddingBottom: 32 },
  title: { fontSize: 27, fontWeight: '700', letterSpacing: -0.4 },
  subtitle: { fontSize: 19, fontWeight: '600' },
  small: { fontSize: 14, lineHeight: 20 },
  text: { fontSize: 16.5, lineHeight: 25 },
  bold: { fontWeight: '700' },
  heading: { fontWeight: '700', fontSize: 18, marginTop: 4 },
  link: { textDecorationLine: 'underline', fontWeight: '600' },
  rich: { gap: 9 },
  item: { flexDirection: 'row', gap: 9 },
  code: { fontFamily: MONO, fontSize: 13.5, lineHeight: 20, padding: 12, borderRadius: 8, overflow: 'hidden' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  button: { minHeight: 46, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, minHeight: 50 },
  notice: { borderRadius: 9, padding: 12, gap: 8 },
  noticeText: { fontSize: 15, lineHeight: 21 },
  working: { flexDirection: 'row', gap: 10, alignItems: 'center' }
});
