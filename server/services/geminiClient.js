/**
 * geminiClient.js
 *
 * Single source of truth for the @google/genai SDK.
 * Exports one pre-initialized GoogleGenAI instance and a robust
 * generateJSON() helper with retry, timeout, and quota handling.
 *
 * Environment variables:
 *   GEMINI_API_KEY   — required for real AI calls (also accepts GENAI_API_KEY as fallback)
 *   GEMINI_MODEL     — optional, defaults to 'gemini-3.5-flash-lite'
 */

import { GoogleGenAI, ApiError } from '@google/genai';
import { childLogger } from '../utils/logger.js';
import AIUsageEvent from '../models/AIUsageEvent.js';

const log = childLogger('geminiClient');

// Accept both names — GEMINI_API_KEY is the canonical one going forward
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GENAI_API_KEY || '';
const GEMINI_MODEL   = process.env.GEMINI_MODEL   || process.env.GENAI_MODEL   || 'gemini-3.5-flash-lite';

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
  log.info({ model: GEMINI_MODEL }, 'Gemini SDK initialized');
} else {
  log.warn('GEMINI_API_KEY not set — Gemini-backed generation and evaluation are unavailable');
}

/**
 * sleep — simple promise-based delay
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function recordUsage({ model, context, outcome, metadata, startedAt }) {
  const promptTokens = Number(metadata?.promptTokenCount) || 0;
  const outputTokens = Number(metadata?.candidatesTokenCount ?? metadata?.outputTokenCount) || 0;
  const feature = String(context).replace(/\s+Q[^\s]+$/i, '').slice(0, 100);
  AIUsageEvent.create({
    model,
    feature,
    outcome,
    promptTokens,
    outputTokens,
    totalTokens: Number(metadata?.totalTokenCount) || promptTokens + outputTokens,
    durationMs: Math.max(0, Date.now() - startedAt),
    expiresAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
  }).catch((error) => {
    log.warn({ err: error, feature }, 'Could not persist AI usage metrics');
  });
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
    const startedAt = Date.now();
    let usageMetadata = null;
    let timeoutId;
    try {
      // ── Timeout race ────────────────────────────────────────────────────
      const timeoutPromise = new Promise((_, reject) =>
        timeoutId = setTimeout(() => reject(new Error(`[${context}] Request timed out after ${REQUEST_TIMEOUT_MS}ms`)), REQUEST_TIMEOUT_MS)
      );

      const callPromise = genai.models.generateContent({
        model:    usedModel,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.7,   // enough variety across sessions while keeping structured output
        },
      });

      const response = await Promise.race([callPromise, timeoutPromise]);
      usageMetadata = response.usageMetadata || null;

      // ── Extract text from response ──────────────────────────────────────
      const rawText = typeof response.text === 'function'
        ? response.text()
        : (typeof response.text === 'string' ? response.text : '');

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

      recordUsage({ model: usedModel, context, outcome: 'success', metadata: usageMetadata, startedAt });
      log.debug({ context, attempt }, 'Gemini call succeeded');
      return parsed;

    } catch (err) {
      recordUsage({ model: usedModel, context, outcome: 'failure', metadata: usageMetadata, startedAt });
      lastError = err;

      // ── Quota / rate limit ──────────────────────────────────────────────
      if (err instanceof ApiError && err.status === 429) {
        log.warn({ context, attempt, status: 429 }, 'Gemini quota/rate-limit hit');
        if (attempt <= MAX_RETRIES) { await sleep(RETRY_DELAY_MS * attempt * 2); continue; }
        throw new Error(`[${context}] Gemini API quota exhausted. Please retry later.`);
      }

      // ── Retryable transient errors ──────────────────────────────────────
      if (err instanceof ApiError && RETRYABLE_STATUSES.has(err.status)) {
        log.warn({ context, attempt, status: err.status }, 'Gemini transient error');
        if (attempt <= MAX_RETRIES) { await sleep(RETRY_DELAY_MS * attempt); continue; }
      }

      // ── Timeout retry ───────────────────────────────────────────────────
      if (err.message?.includes('timed out') && attempt <= MAX_RETRIES) {
        log.warn({ context, attempt }, 'Gemini request timeout, retrying');
        await sleep(RETRY_DELAY_MS);
        continue;
      }

      // ── Non-retryable or exhausted retries ─────────────────────────────
      log.error(
        { context, attempt, errType: err instanceof ApiError ? 'ApiError' : 'Error', status: err.status, msg: err.message },
        'Gemini call failed'
      );
      throw err;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  throw lastError;
}
