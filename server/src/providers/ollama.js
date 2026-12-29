import { AppError } from '../errors.js';

export function createOllama({ url, model, contextTokens, maxTokens }) {
  const setup = `Local AI is not running. Start Ollama and run: ollama pull ${model}`;

  async function* lines(body) {
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of body) {
      buffer += decoder.decode(chunk, { stream: true });
      const parts = buffer.split('\n');
      buffer = parts.pop();
      for (const line of parts) if (line.trim()) yield JSON.parse(line);
    }
    if (buffer.trim()) yield JSON.parse(buffer);
  }

  return {
    id: 'ollama',
    label: 'Local AI (free)',
    model,
    contextChars: 14000,
    async status() {
      try {
        const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(1500) });
        const { models } = await res.json();
        if (models.some(m => m.name === model || m.name === `${model}:latest`)) return { ready: true };
        return { ready: false, reason: `Model missing. Run: ollama pull ${model}` };
      } catch {
        return { ready: false, reason: setup };
      }
    },
    async *stream({ system, messages, signal }) {
      let res;
      try {
        res = await fetch(`${url}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model, stream: true, think: false, keep_alive: '30m',
            options: { num_ctx: contextTokens, num_predict: maxTokens, temperature: 0.3 },
            messages: [{ role: 'system', content: system }, ...messages]
          }),
          signal
        });
      } catch (e) {
        if (signal?.aborted) throw e;
        throw new AppError(503, 'provider_unavailable', setup);
      }
      if (res.status === 404) throw new AppError(503, 'provider_unavailable', `Model missing. Run: ollama pull ${model}`);
      if (!res.ok) throw new AppError(502, 'provider_error', `Local AI failed (${res.status}). Try again.`);
      let end = null;
      for await (const part of lines(res.body)) {
        if (part.error) throw new AppError(502, 'provider_error', 'Local AI stopped with an error. Try again.');
        if (part.message?.content) yield part.message.content;
        if (part.done) end = part;
      }
      if (!end) throw new AppError(502, 'provider_error', 'Local AI closed the connection early. Try again.');
      return { model, truncated: end.done_reason === 'length' };
    }
  };
}
