import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { createClient } from '../../shared/client.js';

const host = Constants.expoConfig?.hostUri?.split(':')[0];
const GUESSES = process.env.EXPO_PUBLIC_API_URL
  ? [process.env.EXPO_PUBLIC_API_URL]
  : [...new Set([host, 'localhost', Platform.OS === 'android' && '10.0.2.2'].filter(Boolean))].map(name => `http://${name}:4200`);
export const DEFAULT_URL = GUESSES[0];

const read = key => AsyncStorage.getItem(key).catch(() => null);

export async function reach(url) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 6000);
  try {
    if (!(await connect(url).health(abort.signal)).providers) throw new Error('wrong server');
    return url;
  } finally { clearTimeout(timer); }
}

const findServer = () => (GUESSES.length > 1 ? Promise.any(GUESSES.map(reach)).catch(() => DEFAULT_URL) : DEFAULT_URL);
export const loadSettings = async () => ({ url: (await read('url')) || await findServer(), provider: await read('provider') });
export const saveSetting = (key, value) => AsyncStorage.setItem(key, value).catch(() => {});

export function cleanUrl(value) {
  const text = value.trim().replace(/\/+$/, '');
  const url = /^https?:\/\//i.test(text) ? text : `http://${text}`;
  return /^https?:\/\/[^\s/?#]+$/i.test(url) ? url : null;
}

export const connect = baseUrl => createClient({ baseUrl });
export const isStop = (e, signal) => signal?.aborted || e?.name === 'AbortError';
export const providerName = id => (id === 'claude' ? 'Claude API' : 'Local AI');
