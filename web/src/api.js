import { createClient } from '../../shared/client.js';

export const api = createClient();
export const isStop = (e, signal) => signal?.aborted || e?.name === 'AbortError';
