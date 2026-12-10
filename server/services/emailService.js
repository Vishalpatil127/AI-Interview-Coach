/**
 * emailService.js
 *
 * Handles all outbound transactional email via Nodemailer.
 * Credentials are read exclusively from environment variables — never hardcoded.
 *
 * Supported transports:
 *   - SMTP (Gmail, custom SMTP, etc.) via SMTP_* env vars
 *   - Ethereal (auto-created test account) when EMAIL_TEST_MODE=true
 *
 * Usage:
 *   import { sendPasswordResetEmail } from './services/emailService.js';
 *   await sendPasswordResetEmail({ to, resetUrl });
 */

import nodemailer from 'nodemailer';

let _transporter = null;

async function getTransporter() {
  if (_transporter) return _transporter;

  // ── Test / development mode: use Ethereal (fake SMTP, no real emails sent) ──
  if (process.env.EMAIL_TEST_MODE === 'true') {
    const testAccount = await nodemailer.createTestAccount();
    _transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: { user: testAccount.user, pass: testAccount.pass },
    });
    console.log('[emailService] Test mode — using Ethereal. Preview at https://ethereal.email');
    return _transporter;
  }

  // ── Production: use real SMTP credentials from .env ──
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE } = process.env;

  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    throw new Error(
      'Email not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS in your .env file, ' +
      'or set EMAIL_TEST_MODE=true for development.'
    );
  }

  _transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 587,
    secure: SMTP_SECURE === 'true',   // true = port 465, false = STARTTLS
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });

  return _transporter;
}

/**
 * sendPasswordResetEmail
 * @param {object} opts
 * @param {string} opts.to        — recipient email address
 * @param {string} opts.resetUrl  — full reset link including raw token as query param
 */
export async function sendPasswordResetEmail({ to, resetUrl }) {
  const transporter = await getTransporter();

  const fromName  = process.env.EMAIL_FROM_NAME  || 'AI Interview Coach';
  const fromEmail = process.env.EMAIL_FROM_EMAIL || process.env.SMTP_USER || 'noreply@aiinterviewcoach.com';

  const info = await transporter.sendMail({
    from: `"${fromName}" <${fromEmail}>`,
    to,
    subject: 'Reset your AI Interview Coach password',
    text: [
      'You requested a password reset for your AI Interview Coach account.',
      '',
      'Click the link below to set a new password. This link expires in 30 minutes.',
      '',
      resetUrl,
      '',
      'If you did not request this, you can safely ignore this email.',
      'Your password will not be changed.',
    ].join('\n'),
    html: `
      <!DOCTYPE html>
      <html lang="en">
      <head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
      <body style="margin:0;padding:0;background:#070614;font-family:Inter,system-ui,sans-serif;color:#e2e8f0;">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:40px auto;">
          <tr>
            <td style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:24px;padding:40px;">

              <!-- Logo -->
              <div style="display:flex;align-items:center;gap:10px;margin-bottom:32px;">
                <div style="width:36px;height:36px;border-radius:12px;background:linear-gradient(135deg,#6366f1,#8b5cf6);display:inline-flex;align-items:center;justify-content:center;color:white;font-weight:700;font-size:13px;">AI</div>
                <span style="color:white;font-weight:600;font-size:16px;letter-spacing:-0.3px;">Interview Coach</span>
              </div>

              <h1 style="color:white;font-size:22px;font-weight:700;margin:0 0 12px;">Reset your password</h1>
              <p style="color:#94a3b8;font-size:14px;line-height:1.6;margin:0 0 28px;">
                We received a request to reset the password for your account. Click the button below to choose a new password.
                This link expires in <strong style="color:#e2e8f0;">30 minutes</strong>.
              </p>

              <!-- CTA button -->
              <a href="${resetUrl}"
                style="display:inline-block;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:white;font-weight:600;font-size:14px;padding:14px 28px;border-radius:14px;text-decoration:none;letter-spacing:-0.2px;">
                Reset Password →
              </a>

              <p style="color:#475569;font-size:12px;margin:28px 0 0;line-height:1.6;">
                If you did not request this, you can safely ignore this email — your password will not change.<br/>
                This link can only be used once.
              </p>

              <hr style="border:none;border-top:1px solid rgba(255,255,255,0.08);margin:28px 0 20px;"/>
              <p style="color:#334155;font-size:11px;margin:0;">
                © ${new Date().getFullYear()} AI Interview Coach &nbsp;·&nbsp;
                <a href="${resetUrl}" style="color:#6366f1;text-decoration:none;">Reset link</a>
              </p>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `,
  });

  // In test mode, log the Ethereal preview URL so you can inspect the email
  if (process.env.EMAIL_TEST_MODE === 'true') {
    console.log('[emailService] Preview URL:', nodemailer.getTestMessageUrl(info));
  }

  return info;
}
