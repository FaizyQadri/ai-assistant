import Anthropic from '@anthropic-ai/sdk';
import { AppError } from '../errors.js';

function explain(e) {
  if (e instanceof AppError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new AppError(502, 'provider_auth', 'Claude rejected the credentials. Check the API key on the server.');
  if (e instanceof Anthropic.PermissionDeniedError) return new AppError(502, 'provider_auth', 'This API key has no access to the selected Claude model.');
  if (e instanceof Anthropic.NotFoundError) return new AppError(502, 'provider_model', 'Claude model not found. Check CLAUDE_MODEL on the server.');
  if (e instanceof Anthropic.RateLimitError) return new AppError(503, 'provider_busy', 'Claude rate limit reached. Wait a little and try again.');
  if (e instanceof Anthropic.BadRequestError) return new AppError(502, 'provider_rejected', `Claude did not accept the request: ${e.error?.error?.message || 'check the account and settings'}`);
  if (e instanceof Anthropic.APIConnectionError) return new AppError(503, 'provider_unavailable', 'Could not reach Claude. Check the internet connection.');
  if (e instanceof Anthropic.InternalServerError) return new AppError(503, 'provider_busy', 'Claude is busy right now. Try again.');
  if (e instanceof Anthropic.APIError) return new AppError(502, 'provider_error', 'The Claude connection failed. Try again.');
  return e;
}

export function createClaude({ apiKey, authToken, baseURL, useLogin, model, effort, maxTokens }) {
  const configured = Boolean(apiKey || authToken || useLogin);
  let client;
  const connect = () => client ??= new Anthropic({
    ...(apiKey ? { apiKey } : authToken ? { authToken } : {}),
    ...(baseURL ? { baseURL } : {})
  });

  return {
    id: 'claude',
    label: 'Claude API',
    model,
    contextChars: 1200000,
    async status() {
      return configured ? { ready: true } : { ready: false, reason: 'No Claude API key on the server. Add ANTHROPIC_API_KEY to .env and restart.' };
    },
    async *stream({ system, messages, signal }) {
      try {
        const stream = connect().beta.messages.stream({
          model,
          max_tokens: maxTokens,
          system,
          messages,
          cache_control: { type: 'ephemeral' },
          output_config: { effort },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default'
        }, { signal });
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield event.delta.text;
        }
        const message = await stream.finalMessage();
        if (message.stop_reason === 'refusal') throw new AppError(422, 'refused', 'Claude declined to answer this request. Try asking it differently.');
        return { model: message.model, truncated: message.stop_reason === 'max_tokens' };
      } catch (e) {
        if (signal?.aborted) throw e;
        throw explain(e);
      }
    }
  };
}
