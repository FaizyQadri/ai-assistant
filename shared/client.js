export class ApiError extends Error {
  constructor(message, code, status) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export async function* readEvents(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop();
      for (const block of blocks) {
        let event = 'message';
        let data = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event: ')) event = line.slice(7);
          if (line.startsWith('data: ')) data += line.slice(6);
        }
        if (data) yield { event, data: JSON.parse(data) };
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

export function createClient({ baseUrl = '', fetch: send = (...args) => fetch(...args), upload: sendFile = send } = {}) {
  const root = baseUrl.replace(/\/+$/, '');

  async function request(path, options = {}, via = send) {
    let res;
    try {
      res = await via(`${root}/api${path}`, options);
    } catch (e) {
      if (options.signal?.aborted) throw e;
      throw new ApiError('Cannot reach the server. Check that it is running.', 'offline', 0);
    }
    if (res.ok) return res;
    const body = await res.json().catch(() => null);
    throw new ApiError(body?.error?.message || `Server error (${res.status}).`, body?.error?.code || 'server_error', res.status);
  }

  const json = async (path, options) => (await request(path, options)).json();
  const post = (path, body = {}, signal) => request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });

  async function stream(path, body, { signal, ...on } = {}) {
    const res = await post(path, body, signal);
    for await (const { event, data } of readEvents(res.body)) {
      if (event === 'error') throw new ApiError(data.message, data.code, res.status);
      on[event]?.(data);
      if (event === 'done') return data;
    }
    if (signal?.aborted) throw new ApiError('Stopped.', 'stopped', 0);
    throw new ApiError('The connection closed before the answer was complete.', 'cut_off', 0);
  }

  return {
    health: signal => json('/health', { signal }),
    conversations: async () => (await json('/conversations')).conversations,
    conversation: id => json(`/conversations/${id}`),
    deleteConversation: id => request(`/conversations/${id}`, { method: 'DELETE' }),
    chat: (body, on) => stream('/chat', body, on),
    documents: async () => (await json('/documents')).documents,
    upload: async form => (await request('/documents', { method: 'POST', body: form }, sendFile)).json(),
    loadSamples: async () => (await post('/samples')).json(),
    deleteDocument: id => request(`/documents/${id}`, { method: 'DELETE' }),
    summarise: (id, body, on) => stream(`/documents/${id}/summary`, body, on),
    search: async (body, signal) => (await (await post('/search', body, signal)).json()).results,
    ask: (body, on) => stream('/ask', body, on)
  };
}
