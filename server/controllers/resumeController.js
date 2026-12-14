import pdf from 'pdf-parse';
import Resume from '../models/Resume.js';
import { generateJSON, isGeminiConfigured } from '../services/geminiClient.js';

// Maximum characters we store / send to AI — prevents cost abuse and MongoDB bloat
const MAX_RAW_TEXT_LENGTH = 15_000;
// Minimum characters — fewer than this means the PDF had no selectable text
const MIN_RAW_TEXT_LENGTH = 50;
/* ── Local regex fallback ─────────────────────────────────────────────────── */
const rolePattern  = /\b(?:Senior|Lead|Manager|Engineer|Developer|Architect|Product)\b[^\n\r]*/gi;
const skillPattern = /\b(?:JavaScript|TypeScript|Python|Java|Go|Rust|Ruby|PHP|SQL|HTML|CSS|React|Angular|Vue|Node\.js|Express|Django|Flask|Spring|AWS|Azure|GCP|Docker|Kubernetes|Git)\b|C\+\+|C#/gi;

export function extractResumeData(rawText) {
  const skills = Array.from(new Set((rawText.match(skillPattern) || []).map((s) => s.trim())));

  let experienceLevel = 'Mid-level';
  const lower = rawText.toLowerCase();
  if (lower.includes('junior') || lower.includes('entry level') || lower.includes('jr.')) {
    experienceLevel = 'Junior';
  } else if (lower.includes('senior') || lower.includes('sr.') || lower.includes('lead')) {
    experienceLevel = lower.includes('lead') ? 'Lead' : 'Senior';
  }

  const pastRoles = Array.from(new Set((rawText.match(rolePattern) || []).map((r) => r.trim()))).slice(0, 5);
  const summary   = rawText.split(/\n{2,}|\.\s+/).slice(0, 2).join('. ').trim();

  return {
    skills,
    experienceLevel,
    pastRoles,
    summary: summary.length ? summary : 'Parsed resume summary unavailable.',
  };
}

/* ── Controllers ──────────────────────────────────────────────────────────── */

export const uploadResume = async (req, res, next) => {
  try {
    return await processResumeUpload(req, res);
  } catch (error) {
    return next(error);
  }
};

async function processResumeUpload(req, res) {
  // req.file is guaranteed by validatePdfBuffer middleware to exist and be a valid PDF
  const buffer = req.file.buffer;

  /* ── PDF text extraction ── */
  let rawText;
  try {
    const parsedPdf = await pdf(buffer, {
      // Prevent pdf-parse from rendering every page — text only
      max: 0,
    });
    rawText = (parsedPdf.text || '').trim();
  } catch (parseErr) {
    console.error('PDF parsing error:', parseErr?.message);
    return res.status(422).json({
      message: 'Could not parse this PDF. The file may be corrupted, password-protected, or contain only scanned images without selectable text.',
    });
  }

  /* ── Minimum text guard ── */
  if (rawText.length < MIN_RAW_TEXT_LENGTH) {
    return res.status(422).json({
      message: 'No readable text could be extracted from this PDF. Please ensure the resume is not a scanned image or password-protected.',
    });
  }

  /* ── Truncate to safe length before storing / sending to AI ── */
  const truncatedText = rawText.length > MAX_RAW_TEXT_LENGTH
    ? rawText.slice(0, MAX_RAW_TEXT_LENGTH)
    : rawText;

  /* ── AI or local parsing ── */
  let parsedData = null;

  if (isGeminiConfigured) {
    try {
      parsedData = await generateJSON({
        prompt: `Parse this resume text and extract structured data:\n\n${truncatedText}`,
        responseSchema: {
          type: 'object',
          properties: {
            skills:          { type: 'array', items: { type: 'string' } },
            experienceLevel: { type: 'string', enum: ['Junior', 'Mid-level', 'Senior', 'Lead'] },
            pastRoles:       { type: 'array', items: { type: 'string' } },
            summary:         { type: 'string' },
          },
          required: ['skills', 'experienceLevel', 'pastRoles', 'summary'],
        },
        context: 'Resume parsing',
        validate: (d) => d && Array.isArray(d.skills) && typeof d.experienceLevel === 'string',
      });
    } catch (aiErr) {
      console.warn(`[resumeController] Gemini parsing failed, using local fallback: ${aiErr.message}`);
      parsedData = null;
    }
  }

  if (!parsedData) {
    parsedData = extractResumeData(truncatedText);
  }

  /* ── Duplicate upload guard ──
     If the user uploaded within the last 60 seconds with the same text, skip saving.
     This prevents accidental double-uploads without blocking intentional re-uploads. */
  const recentResume = await Resume.findOne({ userId: req.user.id })
    .sort({ createdAt: -1 })
    .select('rawText createdAt')
    .lean();

  const sixtySecondsAgo = new Date(Date.now() - 60_000);
  if (
    recentResume &&
    recentResume.createdAt > sixtySecondsAgo &&
    recentResume.rawText === truncatedText
  ) {
    // Return the existing parsed data — no duplicate document created
    return res.status(200).json({ parsedData, duplicate: true });
  }

  /* ── Persist ── */
  const resume = await Resume.create({
    userId:  req.user.id,
    rawText: truncatedText,   // truncated — never the full raw dump
    parsedData,
  });

  // Return only parsedData — never send rawText back to the client
  return res.status(201).json({ parsedData: resume.parsedData });
};

export const getLatestResume = async (req, res) => {
  try {
    const resume = await Resume.findOne({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .select('parsedData createdAt')   // rawText excluded — not needed by client
      .lean();

    if (!resume) {
      return res.status(404).json({ message: 'No resume found for this user.' });
    }

    // Return only parsedData + metadata — never the full raw text
    return res.json({ parsedData: resume.parsedData, createdAt: resume.createdAt });
  } catch (error) {
    console.error('Failed to fetch latest resume:', error);
    return res.status(500).json({ message: 'Failed to fetch latest resume.' });
  }
};
