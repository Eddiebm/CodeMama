import Anthropic from '@anthropic-ai/sdk';

// Create a fresh client each time so env vars are always current
export function getAI(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set in .env');
  return new Anthropic({ apiKey });
}

// Retry wrapper for overloaded_error (529) — up to 3 attempts with exponential backoff
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 2000,
): Promise<T> {
  let lastError: any;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const isOverloaded =
        err?.status === 529 ||
        err?.error?.type === 'overloaded_error' ||
        (err?.message && err.message.includes('overloaded'));

      if (isOverloaded && attempt < maxAttempts) {
        const delay = baseDelayMs * Math.pow(2, attempt - 1); // 2s, 4s
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}
