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
const skillGroups = {
  programmingLanguages: /\b(?:JavaScript|TypeScript|Python|Java|Go|Rust|Ruby|PHP|C\+\+|C#|Kotlin|Swift|Scala|R)\b/gi,
  frameworks: /\b(?:React(?:\.js)?|Angular|Vue(?:\.js)?|Node\.js|Express(?:\.js)?|Django|Flask|Spring(?:\s+Boot)?|Next\.js|NestJS|FastAPI|\.NET|Laravel|Rails)\b/gi,
  databases: /\b(?:MySQL|PostgreSQL|MongoDB|Redis|SQLite|Oracle|SQL Server|DynamoDB|Cassandra|Firebase)\b/gi,
  tools: /\b(?:Git|Docker|Kubernetes|AWS|Azure|GCP|Jenkins|Terraform|Linux|Postman|Jira|Figma)\b/gi,
};

function uniqueMatches(text, pattern) {
  return [...new Set((text.match(pattern) || []).map((value) => value.trim()))];
}

function extractSection(text, headingPattern) {
  const match = text.match(headingPattern);
  if (!match || match.index === undefined) return [];
  const content = text.slice(match.index + match[0].length).split(/\n\s*(?:[A-Z][A-Z &/]{2,}|(?:projects?|education|certifications?|skills|experience|internships?)\s*[:\-])/i)[0];
  return content.split(/\r?\n/).map((line) => line.replace(/^[\s•*-\d.]+/, '').trim()).filter((line) => line.length > 3).slice(0, 8);
}

export function extractResumeData(rawText) {
  const programmingLanguages = uniqueMatches(rawText, skillGroups.programmingLanguages);
  const frameworks = uniqueMatches(rawText, skillGroups.frameworks);
  const databases = uniqueMatches(rawText, skillGroups.databases);
  const tools = uniqueMatches(rawText, skillGroups.tools);
  const skills = [...new Set([...uniqueMatches(rawText, skillPattern), ...programmingLanguages, ...frameworks, ...databases, ...tools])];

  let experienceLevel = 'Fresher';
  const lower = rawText.toLowerCase();
  if (lower.includes('lead')) {
    experienceLevel = 'Lead';
  } else if (lower.includes('senior') || lower.includes('sr.')) {
    experienceLevel = 'Senior';
  } else if (/\b(?:junior|entry[- ]level|jr\.)\b/i.test(rawText)) {
    experienceLevel = 'Junior';
  } else if (/\b(?:mid[- ]level|intermediate)\b/i.test(rawText)) {
    experienceLevel = 'Mid-level';
  } else if (/\b(?:years? of experience|years? experience)\b/i.test(rawText)) {
    const years = Number(rawText.match(/(\d+)\+?\s+years?\s+(?:of\s+)?experience/i)?.[1] || 0);
    experienceLevel = years >= 7 ? 'Senior' : years >= 3 ? 'Mid-level' : 'Junior';
  }

  const pastRoles = Array.from(new Set((rawText.match(rolePattern) || []).map((r) => r.trim()))).slice(0, 5);
  const inlineProjectLines = rawText.split(/\r?\n/).map((line) => line.trim())
    .filter((line) => /^(?:project|projects)\s*[:\-]\s*\S/i.test(line))
    .slice(0, 8);
  const projectLines = inlineProjectLines.length
    ? inlineProjectLines
    : extractSection(rawText, /\bprojects?\b[ \t]*[:\-]?/i).slice(0, 8);
  const projects = projectLines.map((line) => {
    const description = line.replace(/^(?:project|projects)\s*[:\-]\s*/i, '').trim();
    return {
      name: description.split(/[:|–—-]/)[0].trim(),
      description,
      technologies: uniqueMatches(description, skillPattern),
      contributions: [],
    };
  }).filter((project) => project.name);
  const summary   = rawText.split(/\n{2,}|\.\s+/).slice(0, 2).join('. ').trim();

  return {
    skills,
    programmingLanguages,
    frameworks,
    databases,
    tools,
    projects,
    workExperience: extractSection(rawText, /\b(?:work experience|professional experience|employment history)\b[ \t]*[:\-]?/i),
    internships: extractSection(rawText, /\binternships?\b[ \t]*[:\-]?/i),
    certifications: extractSection(rawText, /\bcertifications?\b[ \t]*[:\-]?/i),
    education: extractSection(rawText, /\beducation\b[ \t]*[:\-]?/i),
    areasOfSpecialization: [],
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
        prompt: `Extract structured candidate information from this resume. Use only explicit evidence in the text. Do not invent project names, technologies, employers, dates, responsibilities, credentials, or education. For each project, capture its name, a concise description, explicitly listed technologies, and explicit candidate contributions. Keep work experience, internships, certifications, education, and specialization separate. Combine all technical categories into skills as well.

Resume text:
${truncatedText}`,
        responseSchema: {
          type: 'object',
          properties: {
            skills:          { type: 'array', items: { type: 'string' } },
            programmingLanguages: { type: 'array', items: { type: 'string' } },
            frameworks: { type: 'array', items: { type: 'string' } },
            databases: { type: 'array', items: { type: 'string' } },
            tools: { type: 'array', items: { type: 'string' } },
            projects: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  description: { type: 'string' },
                  technologies: { type: 'array', items: { type: 'string' } },
                  contributions: { type: 'array', items: { type: 'string' } },
                },
                required: ['name', 'description', 'technologies', 'contributions'],
              },
            },
            workExperience: { type: 'array', items: { type: 'string' } },
            internships: { type: 'array', items: { type: 'string' } },
            certifications: { type: 'array', items: { type: 'string' } },
            education: { type: 'array', items: { type: 'string' } },
            areasOfSpecialization: { type: 'array', items: { type: 'string' } },
            experienceLevel: { type: 'string', enum: ['Fresher', 'Junior', 'Mid-level', 'Senior', 'Lead'] },
            pastRoles:       { type: 'array', items: { type: 'string' } },
            summary:         { type: 'string' },
          },
          required: ['skills', 'programmingLanguages', 'frameworks', 'databases', 'tools', 'projects', 'workExperience', 'internships', 'certifications', 'education', 'areasOfSpecialization', 'experienceLevel', 'pastRoles', 'summary'],
        },
        context: 'Resume parsing',
        validate: (d) => d && Array.isArray(d.skills) && Array.isArray(d.projects) &&
          ['Fresher', 'Junior', 'Mid-level', 'Senior', 'Lead'].includes(d.experienceLevel),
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
