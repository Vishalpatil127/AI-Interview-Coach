/**
 * geminiClient.js
 *
 * Single source of truth for the @google/genai SDK.
 * Exports one pre-initialized GoogleGenAI instance and a robust
 * generateJSON() helper with retry, timeout, and quota handling.
 *
 * Environment variables:
 *   GEMINI_API_KEY   — required for real AI calls (also accepts GENAI_API_KEY as fallback)
 *   GEMINI_MODEL     — optional, defaults to 'gemini-2.0-flash'
 */

import { GoogleGenAI, ApiError } from '@google/genai';

// Accept both names — GEMINI_API_KEY is the canonical one going forward
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GENAI_API_KEY || '';
const GEMINI_MODEL   = process.env.GEMINI_MODEL   || process.env.GENAI_MODEL   || 'gemini-2.0-flash';

// Retry configuration
const MAX_RETRIES       = 2;
const RETRY_DELAY_MS    = 1500;
const REQUEST_TIMEOUT_MS = 25_000;

// HTTP status codes that are worth retrying (transient errors)
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

/** True when a real API key is configured */
export const isGeminiConfigured = Boolean(GEMINI_API_KEY);

/** The model name in use — logged at startup, never sent to client */
export { GEMINI_MODEL };

/** Shared GoogleGenAI instance — null when not configured */
export const genai = isGeminiConfigured
  ? new GoogleGenAI({ apiKey: GEMINI_API_KEY })
  : null;

if (isGeminiConfigured) {
  console.log(`[Gemini] SDK initialized — model: ${GEMINI_MODEL}`);
} else {
  console.warn('[Gemini] GEMINI_API_KEY not set — AI features will use fallback data');
}

/**
 * sleep — simple promise-based delay
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * generateJSON
 *
 * Calls Gemini with structured JSON output mode, retries on transient errors,
 * enforces a timeout, and validates the parsed result with an optional validator.
 *
 * @param {object}   opts
 * @param {string}   opts.prompt         — full prompt text
 * @param {object}   opts.responseSchema — JSON schema for structured output
 * @param {function} [opts.validate]     — optional fn(parsed) → boolean; throws if invalid
 * @param {string}   [opts.model]        — overrides default model
 * @param {string}   [opts.context]      — label for log messages (e.g. 'MCQ generation')
 *
 * @returns {object} parsed JSON object/array
 * @throws  {Error}  on all failures including quota exhaustion
 */
export async function generateJSON({ prompt, responseSchema, validate, model, context = 'Gemini' }) {
  if (!genai) {
    throw new Error('Gemini API key not configured');
  }

  const usedModel = model || GEMINI_MODEL;
  let lastError;

  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    try {
      // ── Timeout race ────────────────────────────────────────────────────
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`[${context}] Request timed out after ${REQUEST_TIMEOUT_MS}ms`)), REQUEST_TIMEOUT_MS)
      );

      const callPromise = genai.models.generateContent({
        model:    usedModel,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.4,   // slight creativity while keeping structure consistent
        },
      });

      const response = await Promise.race([callPromise, timeoutPromise]);

      // ── Extract text from response ──────────────────────────────────────
      const rawText = response.text();

      if (!rawText || !rawText.trim()) {
        throw new Error(`[${context}] Gemini returned an empty response`);
      }

      // ── Parse JSON ──────────────────────────────────────────────────────
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // Sometimes Gemini wraps JSON in markdown fences — strip them
        const stripped = rawText.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '').trim();
        try {
          parsed = JSON.parse(stripped);
        } catch {
          throw new Error(`[${context}] Gemini response was not valid JSON: ${rawText.slice(0, 200)}`);
        }
      }

      // ── Optional validation ─────────────────────────────────────────────
      if (validate && !validate(parsed)) {
        throw new Error(`[${context}] Gemini response failed schema validation`);
      }

      console.log(`[Gemini] ${context} succeeded (attempt ${attempt})`);
      return parsed;

    } catch (err) {
      lastError = err;

      // ── Quota / rate limit ──────────────────────────────────────────────
      if (err instanceof ApiError && err.status === 429) {
        console.warn(`[Gemini] ${context} quota/rate-limit hit (attempt ${attempt})`);
        if (attempt <= MAX_RETRIES) {
          await sleep(RETRY_DELAY_MS * attempt * 2); // exponential back-off
          continue;
        }
        throw new Error(`[${context}] Gemini API quota exhausted. Please retry later.`);
      }

      // ── Retryable transient errors ──────────────────────────────────────
      if (err instanceof ApiError && RETRYABLE_STATUSES.has(err.status)) {
        console.warn(`[Gemini] ${context} transient error ${err.status} (attempt ${attempt})`);
        if (attempt <= MAX_RETRIES) {
          await sleep(RETRY_DELAY_MS * attempt);
          continue;
        }
      }

      // ── Timeout retry ───────────────────────────────────────────────────
      if (err.message?.includes('timed out') && attempt <= MAX_RETRIES) {
        console.warn(`[Gemini] ${context} timeout (attempt ${attempt}), retrying...`);
        await sleep(RETRY_DELAY_MS);
        continue;
      }

      // ── Non-retryable or exhausted retries ─────────────────────────────
      // Log the error class and message — but never the API key
      console.error(
        `[Gemini] ${context} failed (attempt ${attempt}):`,
        err instanceof ApiError ? `ApiError ${err.status} — ${err.message?.slice(0, 120)}` : err.message
      );
      throw err;
    }
  }

  throw lastError;
}
