/**
 * uploadValidation.js
 *
 * Secure Multer configuration + post-upload file validation for PDF resumes.
 *
 * Layer 1 — Multer fileFilter: rejects non-PDF MIME types before buffering.
 * Layer 2 — Multer limits:     rejects files larger than MAX_FILE_BYTES.
 * Layer 3 — Magic byte check:  reads first 4 bytes to verify real PDF signature.
 * Layer 4 — Multer error handler: turns MulterError into clean 400 responses.
 */

import multer from 'multer';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

// PDF magic bytes: every valid PDF starts with %PDF- (hex 25 50 44 46 2D)
const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]);

/**
 * Multer instance — memory storage, PDF-only, 5 MB cap.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
  fileFilter(_req, file, cb) {
    // Layer 1: reject non-PDF MIME types immediately
    const allowed = ['application/pdf', 'application/x-pdf'];
    if (!allowed.includes(file.mimetype)) {
      return cb(
        Object.assign(new Error('Only PDF files are accepted.'), { code: 'INVALID_MIME' }),
        false
      );
    }
    cb(null, true);
  },
});

/**
 * validatePdfBuffer
 *
 * Runs after Multer has buffered the file.
 * Checks the actual file bytes — MIME can be spoofed, bytes cannot.
 */
export function validatePdfBuffer(req, res, next) {
  const file = req.file;

  if (!file) {
    return res.status(400).json({ message: 'No file uploaded. Please attach a PDF resume.' });
  }

  // Empty file check
  if (!file.buffer || file.buffer.length === 0) {
    return res.status(400).json({ message: 'The uploaded file is empty.' });
  }

  // Magic byte verification — first 5 bytes must be %PDF-
  if (
    file.buffer.length < PDF_MAGIC.length ||
    !file.buffer.slice(0, PDF_MAGIC.length).equals(PDF_MAGIC)
  ) {
    return res.status(400).json({
      message: 'The uploaded file does not appear to be a valid PDF. Please upload a real PDF file.',
    });
  }

  next();
}

/**
 * handleMulterError
 *
 * Express error-handling middleware specifically for Multer errors.
 * Must be placed directly after the multer().single() call in the route.
 */
export function handleMulterError(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        message: 'File too large. Maximum allowed size is 5 MB.',
      });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ message: 'Only one file can be uploaded at a time.' });
    }
    return res.status(400).json({ message: `Upload error: ${err.message}` });
  }

  // Custom errors set in fileFilter (INVALID_MIME)
  if (err?.code === 'INVALID_MIME') {
    return res.status(400).json({ message: err.message });
  }

  next(err);
}

/**
 * Composable single-file upload chain.
 * Usage in route:
 *   router.post('/upload', authMiddleware, ...resumeUpload, uploadResume);
 */
export const resumeUpload = [
  (req, res, next) => upload.single('resume')(req, res, (err) => {
    if (err) return handleMulterError(err, req, res, next);
    next();
  }),
  validatePdfBuffer,
];
