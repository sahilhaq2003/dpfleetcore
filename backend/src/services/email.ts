import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.ts';

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE === 'true',
    ...(env.SMTP_USER && env.SMTP_PASS ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
    tls: { rejectUnauthorized: false },
  });
  return transporter;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function wrapBrandedLayout(opts: {
  preheader: string;
  badge: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const appUrl = env.APP_URL.replace(/\/$/, '');
  const appHost = appUrl.replace(/^https?:\/\//, '');
  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `<table role="presentation" cellspacing="0" cellpadding="0" class="cta" style="margin:28px 0 4px">
          <tr>
            <td style="border-radius:8px;background:#2563EB">
              <a href="${escapeHtml(opts.ctaUrl)}" class="cta-link" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;line-height:20px;color:#FFFFFF;text-decoration:none;border-radius:8px">${escapeHtml(opts.ctaLabel)}</a>
            </td>
          </tr>
        </table>`
      : '';

  // Mobile-first: everything stacks and fills the width by default; the media query only
  // trims padding on small screens. Inline styles remain for clients that drop <style>.
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(opts.heading)}</title>
<style>
  body { margin:0 !important; padding:0 !important; width:100% !important; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table { border-collapse:collapse; }
  img { border:0; line-height:100%; outline:none; text-decoration:none; }
  a { word-break:break-word; }
  @media only screen and (max-width:620px) {
    .outer { padding:0 !important; }
    .card { border-radius:0 !important; border-left:0 !important; border-right:0 !important; }
    .px { padding-left:20px !important; padding-right:20px !important; }
    .body-pad { padding-top:24px !important; padding-bottom:24px !important; }
    .h1 { font-size:20px !important; }
    .cta { width:100% !important; }
    .cta-link { display:block !important; text-align:center !important; }
    .code { font-size:28px !important; letter-spacing:0.18em !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A">
  <div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F1F5F9">
    <tr>
      <td align="center" class="outer" style="padding:32px 12px">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="card" style="width:100%;max-width:560px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden">
          <tr>
            <td class="px" style="background:#0F172A;padding:20px 32px">
              <div style="font-size:17px;font-weight:700;color:#FFFFFF;letter-spacing:-0.01em">DP <span style="color:#60A5FA">FleetCore</span></div>
              <div style="font-size:12px;color:#94A3B8;margin-top:2px">Fleet &amp; Dispatch Operating System</div>
            </td>
          </tr>
          <tr>
            <td class="px body-pad" style="padding:32px 32px 28px">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#2563EB;margin:0 0 8px">${escapeHtml(opts.badge)}</div>
              <h1 class="h1" style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0F172A;font-weight:700">${escapeHtml(opts.heading)}</h1>
              <div style="font-size:15px;line-height:1.6;color:#334155">
                ${opts.bodyHtml}
              </div>
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td class="px" style="background:#F8FAFC;padding:20px 32px;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;line-height:1.6">
              ${opts.footerNote ? `<p style="margin:0 0 10px">${escapeHtml(opts.footerNote)}</p>` : ''}
              <p style="margin:0">Sent by DP FleetCore · Dulan Progiciel (Pvt) Ltd</p>
              <p style="margin:0">
                <a href="mailto:info@dpfleetcore.com" style="color:#2563EB;text-decoration:none">info@dpfleetcore.com</a>
                &nbsp;·&nbsp;
                <a href="${escapeHtml(appUrl)}" style="color:#2563EB;text-decoration:none">${escapeHtml(appHost)}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}): Promise<boolean> {
  const tx = getTransporter();
  if (!tx) return false;
  try {
    await tx.sendMail({
      // A blank SMTP_FROM in .env must still send from the info address.
      from: env.SMTP_FROM.trim() || 'DP FleetCore <info@dpfleetcore.com>',
      to: opts.to,
      replyTo: opts.replyTo ?? 'info@dpfleetcore.com',
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    });
    return true;
  } catch (err) {
    console.error('[email] send failed:', err);
    return false;
  }
}

export async function sendApplicationSubmittedEmail(opts: {
  to: string;
  ownerName: string;
  companyName: string;
  applicationReference: string;
}): Promise<boolean> {
  const statusUrl = `${env.APP_URL.replace(/\/$/, '')}/application-status`;
  const html = wrapBrandedLayout({
    preheader: `Application ${opts.applicationReference} received by DP FleetCore`,
    badge: 'Application Received',
    heading: 'We received your workspace application',
    bodyHtml: `
      <p style="margin:0 0 12px">Hello <strong>${escapeHtml(opts.ownerName)}</strong>,</p>
      <p style="margin:0 0 16px">Thank you for registering <strong>${escapeHtml(opts.companyName)}</strong> on DP FleetCore. Our platform review team is reviewing your request.</p>
      <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;margin:16px 0">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#64748B;font-weight:700">Application Reference</div>
        <div style="font-family:monospace;font-size:16px;font-weight:800;color:#0F172A;margin-top:4px">${escapeHtml(opts.applicationReference)}</div>
      </div>
      <p style="margin:0">You can track your approval status at any time using your reference number and email address.</p>
    `,
    ctaLabel: 'Check Application Status',
    ctaUrl: statusUrl,
    footerNote: 'Once approved, you will receive your single-use workspace activation key.',
  });
  return sendEmail({
    to: opts.to,
    subject: `[DP FleetCore] Application Received — ${opts.applicationReference}`,
    html,
    text: `Hello ${opts.ownerName},\n\nWe received your DP FleetCore application for ${opts.companyName}.\nApplication Reference: ${opts.applicationReference}\nCheck status: ${statusUrl}\n\n— DP FleetCore (info@dpfleetcore.com)`,
  });
}

export async function sendApplicationApprovedEmail(opts: {
  to: string;
  ownerName: string;
  companyName: string;
  activationToken: string;
  activationLink: string;
  reissued?: boolean;
}): Promise<boolean> {
  const fullLink = opts.activationLink.startsWith('http')
    ? opts.activationLink
    : `${env.APP_URL.replace(/\/$/, '')}${opts.activationLink}`;
  const html = wrapBrandedLayout({
    preheader: opts.reissued
      ? `New DP FleetCore activation key for ${opts.companyName}`
      : `Your DP FleetCore workspace for ${opts.companyName} is approved!`,
    badge: opts.reissued ? 'New Activation Key' : 'Workspace Approved',
    heading: opts.reissued ? 'Your new workspace activation key' : 'Welcome to DP FleetCore!',
    bodyHtml: `
      <p style="margin:0 0 12px">Hello <strong>${escapeHtml(opts.ownerName)}</strong>,</p>
      <p style="margin:0 0 16px">${
        opts.reissued
          ? `A Platform Administrator has issued a new single-use activation key for <strong>${escapeHtml(opts.companyName)}</strong>. Any previous key is now invalidated.`
          : `Congratulations! Your company workspace for <strong>${escapeHtml(opts.companyName)}</strong> has been approved and provisioned.`
      }</p>
      <div style="background:#0F172A;color:#FFFFFF;border-radius:12px;padding:16px;margin:16px 0">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#F59E0B;font-weight:700">Single-Use Activation Key</div>
        <div style="font-family:monospace;font-size:14px;word-break:break-all;margin-top:6px;color:#F8FAFC">${escapeHtml(opts.activationToken)}</div>
      </div>
      <p style="margin:0">Click the button below to set your administrator password and launch your fleet dashboard.</p>
    `,
    ctaLabel: 'Activate Your Workspace',
    ctaUrl: fullLink,
    footerNote: 'For security, this activation key is single-use and expires in 7 days.',
  });
  return sendEmail({
    to: opts.to,
    subject: opts.reissued
      ? `[DP FleetCore] New Activation Key — ${opts.companyName}`
      : `[DP FleetCore] Workspace Approved — Activate ${opts.companyName}`,
    html,
    text: `Hello ${opts.ownerName},\n\nYour DP FleetCore workspace for ${opts.companyName} is ready.\nActivation Key: ${opts.activationToken}\nActivate here: ${fullLink}\n\n— DP FleetCore (info@dpfleetcore.com)`,
  });
}

export async function sendApplicationStatusUpdateEmail(opts: {
  to: string;
  ownerName: string;
  companyName: string;
  applicationReference: string;
  kind: 'rejected' | 'info_required';
  message: string;
}): Promise<boolean> {
  const statusUrl = `${env.APP_URL.replace(/\/$/, '')}/application-status`;
  const isRejected = opts.kind === 'rejected';
  const html = wrapBrandedLayout({
    preheader: `Update on DP FleetCore application ${opts.applicationReference}`,
    badge: isRejected ? 'Application Update' : 'Action Needed',
    heading: isRejected ? 'Application Review Update' : 'Additional Information Requested',
    bodyHtml: `
      <p style="margin:0 0 12px">Hello <strong>${escapeHtml(opts.ownerName)}</strong>,</p>
      <p style="margin:0 0 14px">There is an update regarding your DP FleetCore application for <strong>${escapeHtml(opts.companyName)}</strong> (<span style="font-family:monospace">${escapeHtml(opts.applicationReference)}</span>):</p>
      <div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:14px 16px;margin:14px 0;color:#78350F">
        ${escapeHtml(opts.message)}
      </div>
      <p style="margin:0">If you have any questions, simply reply to this email (<a href="mailto:info@dpfleetcore.com" style="color:#2563EB">info@dpfleetcore.com</a>).</p>
    `,
    ctaLabel: 'View Application Status',
    ctaUrl: statusUrl,
  });
  return sendEmail({
    to: opts.to,
    subject: `[DP FleetCore] ${isRejected ? 'Application Update' : 'Information Required'} — ${opts.applicationReference}`,
    html,
    text: `Hello ${opts.ownerName},\n\nUpdate for ${opts.companyName} (${opts.applicationReference}):\n${opts.message}\n\nStatus page: ${statusUrl}\n— DP FleetCore (info@dpfleetcore.com)`,
  });
}

export async function sendDriverWelcomeEmail(opts: {
  to: string;
  driverName: string;
  companyName: string;
  password: string;
  isReset?: boolean;
  /** Set when the admin moved this login to a new email address (this one). */
  emailChanged?: boolean;
}): Promise<boolean> {
  const loginUrl = `${env.APP_URL.replace(/\/$/, '')}/login`;
  const intro = opts.emailChanged
    ? `Your administrator at <strong>${escapeHtml(opts.companyName)}</strong> has changed the login email of your DP FleetCore driver account to this address and issued a new temporary password.`
    : opts.isReset
      ? `Your administrator at <strong>${escapeHtml(opts.companyName)}</strong> has issued new login credentials for your DP FleetCore driver account.`
      : `Your administrator at <strong>${escapeHtml(opts.companyName)}</strong> has created your DP FleetCore driver account. Use the credentials below to sign in to the Driver App.`;
  const steps = [
    'Open the DP FleetCore app (or the link below) and sign in with the username and temporary password above.',
    'Tap <strong>Profile</strong> in the bottom menu, then <strong>Change password</strong>.',
    'Tap <strong>Send verification code</strong>. A 6-digit code will be emailed to this address.',
    'Enter the code, choose a new password (at least 8 characters) and tap <strong>Update password</strong>.',
  ];
  const stepsText = steps.map((step) => step.replace(/<\/?strong>/g, ''));
  const html = wrapBrandedLayout({
    preheader: opts.emailChanged
      ? `Your DP FleetCore driver login email was changed to this address`
      : opts.isReset
        ? `Your DP FleetCore driver login was updated by your administrator`
        : `Your DP FleetCore driver account for ${opts.companyName} has been created`,
    badge: opts.emailChanged ? 'Login Email Changed' : opts.isReset ? 'Login Updated' : 'Account Created',
    heading: opts.emailChanged
      ? 'Your login email was updated'
      : opts.isReset
        ? 'Your driver login was updated'
        : 'Your driver account has been created',
    bodyHtml: `
      <p style="margin:0 0 12px">Hello <strong>${escapeHtml(opts.driverName)}</strong>,</p>
      <p style="margin:0 0 16px">${intro}</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;margin:20px 0">
        <tr>
          <td style="padding:14px 16px 0">
            <div style="font-size:12px;color:#64748B;margin:0 0 2px">Username</div>
            <div style="font-family:'SFMono-Regular',Consolas,Menlo,monospace;font-size:15px;font-weight:600;color:#0F172A;word-break:break-all">${escapeHtml(opts.to)}</div>
          </td>
        </tr>
        <tr>
          <td style="padding:12px 16px 14px">
            <div style="font-size:12px;color:#64748B;margin:0 0 2px">Temporary password</div>
            <div style="font-family:'SFMono-Regular',Consolas,Menlo,monospace;font-size:15px;font-weight:600;color:#0F172A;word-break:break-all">${escapeHtml(opts.password)}</div>
          </td>
        </tr>
      </table>
      <p style="margin:24px 0 6px;font-weight:600;color:#0F172A">Change your password after you sign in</p>
      <p style="margin:0 0 10px">This password was set by your administrator. For your security, replace it with your own right after your first sign-in:</p>
      <ol style="margin:0 0 20px;padding-left:20px">
        ${steps.map((step) => `<li style="margin:0 0 8px;padding-left:4px">${step}</li>`).join('')}
      </ol>
      <div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;padding:12px 14px;margin:20px 0 0;font-size:12px;line-height:1.6;color:#7F1D1D">
        <strong>CONFIDENTIAL</strong> — This email contains login credentials intended only for ${escapeHtml(opts.driverName)}. Do not forward, share or print it. DP FleetCore and your administrator will never ask you for your password. If you received this email by mistake, please delete it immediately and notify <a href="mailto:info@dpfleetcore.com" style="color:#7F1D1D">info@dpfleetcore.com</a>.
      </div>
    `,
    ctaLabel: 'Sign in to the Driver App',
    ctaUrl: loginUrl,
    footerNote: 'Once you have changed your password, you can delete this email.',
  });
  return sendEmail({
    to: opts.to,
    subject: opts.emailChanged
      ? `[DP FleetCore] Your driver login email was changed — ${opts.companyName}`
      : opts.isReset
        ? `[DP FleetCore] Your driver login was updated — ${opts.companyName}`
        : `[DP FleetCore] Your driver account has been created — ${opts.companyName}`,
    html,
    text: [
      `Hello ${opts.driverName},`,
      '',
      intro.replace(/<\/?strong>/g, ''),
      '',
      `Username: ${opts.to}`,
      `Temporary password: ${opts.password}`,
      `Sign in: ${loginUrl}`,
      '',
      'Change your password after you sign in:',
      ...stepsText.map((step, i) => `${i + 1}. ${step}`),
      '',
      `CONFIDENTIAL: This email contains login credentials intended only for ${opts.driverName}. Do not forward, share or print it. DP FleetCore and your administrator will never ask you for your password. If you received this email by mistake, delete it and notify info@dpfleetcore.com.`,
      '',
      '— DP FleetCore (info@dpfleetcore.com)',
    ].join('\n'),
  });
}

/**
 * Welcome email for a company user created by an administrator (supervisor, dispatcher, admin…):
 * username, temporary password, what the account can access, and how to install the mobile app.
 */
export async function sendStaffWelcomeEmail(opts: {
  to: string;
  name: string;
  companyName: string;
  password: string;
  /** Readable role, e.g. "Fleet & Maintenance Supervisor". */
  roleLabel: string;
  /** One sentence on what the account gives access to. */
  accessSummary?: string;
}): Promise<boolean> {
  const loginUrl = `${env.APP_URL.replace(/\/$/, '')}/login`;
  const intro = `Your administrator at <strong>${escapeHtml(opts.companyName)}</strong> has created your DP FleetCore account as <strong>${escapeHtml(opts.roleLabel)}</strong>.`;
  const steps = [
    'Open the link below and sign in with the username and temporary password above.',
    'Open <strong>Account</strong> (on a phone) or your profile menu, then <strong>Change password</strong>, and choose your own password.',
    'On your phone, open <strong>Account → Install the app</strong> to add DP FleetCore to your home screen.',
  ];
  const stepsText = steps.map((step) => step.replace(/<\/?strong>/g, ''));
  const html = wrapBrandedLayout({
    preheader: `Your DP FleetCore account for ${opts.companyName} has been created`,
    badge: 'Account Created',
    heading: 'Your account has been created',
    bodyHtml: `
      <p style="margin:0 0 12px">Hello <strong>${escapeHtml(opts.name)}</strong>,</p>
      <p style="margin:0 0 12px">${intro}</p>
      ${opts.accessSummary ? `<p style="margin:0 0 16px;color:#475569">${escapeHtml(opts.accessSummary)}</p>` : ''}
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;margin:20px 0">
        <tr>
          <td style="padding:14px 16px 0">
            <div style="font-size:12px;color:#64748B;margin:0 0 2px">Username</div>
            <div style="font-family:'SFMono-Regular',Consolas,Menlo,monospace;font-size:15px;font-weight:600;color:#0F172A;word-break:break-all">${escapeHtml(opts.to)}</div>
          </td>
        </tr>
        <tr>
          <td style="padding:12px 16px 14px">
            <div style="font-size:12px;color:#64748B;margin:0 0 2px">Temporary password</div>
            <div style="font-family:'SFMono-Regular',Consolas,Menlo,monospace;font-size:15px;font-weight:600;color:#0F172A;word-break:break-all">${escapeHtml(opts.password)}</div>
          </td>
        </tr>
      </table>
      <p style="margin:24px 0 6px;font-weight:600;color:#0F172A">Getting started</p>
      <ol style="margin:0 0 20px;padding-left:20px">
        ${steps.map((step) => `<li style="margin:0 0 8px;padding-left:4px">${step}</li>`).join('')}
      </ol>
      <div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;padding:12px 14px;margin:20px 0 0;font-size:12px;line-height:1.6;color:#7F1D1D">
        <strong>CONFIDENTIAL</strong> — This email contains login credentials intended only for ${escapeHtml(opts.name)}. Do not forward, share or print it. DP FleetCore and your administrator will never ask you for your password. If you received this email by mistake, please delete it immediately and notify <a href="mailto:info@dpfleetcore.com" style="color:#7F1D1D">info@dpfleetcore.com</a>.
      </div>
    `,
    ctaLabel: 'Sign in to DP FleetCore',
    ctaUrl: loginUrl,
    footerNote: 'Once you have changed your password, you can delete this email.',
  });
  return sendEmail({
    to: opts.to,
    subject: `[DP FleetCore] Your ${opts.roleLabel} account has been created — ${opts.companyName}`,
    html,
    text: [
      `Hello ${opts.name},`,
      '',
      intro.replace(/<\/?strong>/g, ''),
      ...(opts.accessSummary ? ['', opts.accessSummary] : []),
      '',
      `Username: ${opts.to}`,
      `Temporary password: ${opts.password}`,
      `Sign in: ${loginUrl}`,
      '',
      'Getting started:',
      ...stepsText.map((step, i) => `${i + 1}. ${step}`),
      '',
      `CONFIDENTIAL: This email contains login credentials intended only for ${opts.name}. Do not forward, share or print it. If you received this email by mistake, delete it and notify info@dpfleetcore.com.`,
      '',
      '— DP FleetCore (info@dpfleetcore.com)',
    ].join('\n'),
  });
}

/**
 * A company user's account was changed by an administrator: lists the changes, and includes the new
 * temporary password when one was set (sent to the account's current — possibly new — address).
 */
export async function sendAccountUpdatedEmail(opts: {
  to: string;
  name: string;
  companyName: string;
  changes: Array<{ label: string; value: string }>;
  newPassword?: string | null;
}): Promise<boolean> {
  const loginUrl = `${env.APP_URL.replace(/\/$/, '')}/login`;
  const rows = opts.changes.map((c) => `
        <tr>
          <td style="padding:8px 16px;font-size:12px;color:#64748B;width:40%;border-bottom:1px solid #E2E8F0">${escapeHtml(c.label)}</td>
          <td style="padding:8px 16px;font-size:14px;font-weight:600;color:#0F172A;border-bottom:1px solid #E2E8F0;word-break:break-all">${escapeHtml(c.value)}</td>
        </tr>`).join('');
  const html = wrapBrandedLayout({
    preheader: `Your DP FleetCore account at ${opts.companyName} was updated`,
    badge: 'Account Updated',
    heading: 'Your account was updated',
    bodyHtml: `
      <p style="margin:0 0 12px">Hello <strong>${escapeHtml(opts.name)}</strong>,</p>
      <p style="margin:0 0 16px">Your administrator at <strong>${escapeHtml(opts.companyName)}</strong> made the following changes to your DP FleetCore account:</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;margin:0 0 20px">${rows}
        ${opts.newPassword ? `
        <tr>
          <td style="padding:8px 16px;font-size:12px;color:#64748B">New temporary password</td>
          <td style="padding:8px 16px;font-family:'SFMono-Regular',Consolas,Menlo,monospace;font-size:15px;font-weight:600;color:#0F172A;word-break:break-all">${escapeHtml(opts.newPassword)}</td>
        </tr>` : ''}
      </table>
      ${opts.newPassword ? '<p style="margin:0 0 12px">You were signed out on all devices. Sign in with the new password, then choose your own password (<strong>Account</strong> or profile menu → <strong>Change password</strong>).</p>' : ''}
      <p style="margin:0">If you did not expect these changes, please contact your administrator right away.</p>
      ${opts.newPassword ? `<div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;padding:12px 14px;margin:20px 0 0;font-size:12px;line-height:1.6;color:#7F1D1D"><strong>CONFIDENTIAL</strong> — This email contains a password intended only for ${escapeHtml(opts.name)}. Do not forward or share it.</div>` : ''}
    `,
    ctaLabel: 'Sign in to DP FleetCore',
    ctaUrl: loginUrl,
    footerNote: opts.newPassword ? 'Once you have changed your password, you can delete this email.' : 'This is an automatic notice from DP FleetCore.',
  });
  return sendEmail({
    to: opts.to,
    subject: `[DP FleetCore] Your account was updated — ${opts.companyName}`,
    html,
    text: [
      `Hello ${opts.name},`,
      '',
      `Your administrator at ${opts.companyName} made the following changes to your DP FleetCore account:`,
      ...opts.changes.map((c) => `- ${c.label}: ${c.value}`),
      ...(opts.newPassword ? [`- New temporary password: ${opts.newPassword}`, '', 'You were signed out on all devices. Sign in with the new password, then choose your own password.'] : []),
      '',
      `Sign in: ${loginUrl}`,
      'If you did not expect these changes, please contact your administrator right away.',
      '',
      '— DP FleetCore (info@dpfleetcore.com)',
    ].join('\n'),
  });
}

/** Account deactivated / reactivated / removed by an administrator. No credentials. */
export async function sendAccountStatusEmail(opts: {
  to: string;
  name: string;
  companyName: string;
  status: 'deactivated' | 'reactivated' | 'deleted';
}): Promise<boolean> {
  const loginUrl = `${env.APP_URL.replace(/\/$/, '')}/login`;
  const copy = {
    deactivated: {
      badge: 'Account Deactivated', heading: 'Your account was deactivated',
      body: `Your administrator at <strong>${escapeHtml(opts.companyName)}</strong> deactivated your DP FleetCore account. You were signed out and can no longer sign in until it is reactivated.`,
    },
    reactivated: {
      badge: 'Account Reactivated', heading: 'Your account is active again',
      body: `Your administrator at <strong>${escapeHtml(opts.companyName)}</strong> reactivated your DP FleetCore account. You can sign in again with your usual password.`,
    },
    deleted: {
      badge: 'Account Removed', heading: 'Your account was removed',
      body: `Your administrator at <strong>${escapeHtml(opts.companyName)}</strong> removed your DP FleetCore account from the company. You can no longer sign in to this company’s workspace.`,
    },
  }[opts.status];
  const html = wrapBrandedLayout({
    preheader: copy.heading,
    badge: copy.badge,
    heading: copy.heading,
    bodyHtml: `
      <p style="margin:0 0 12px">Hello <strong>${escapeHtml(opts.name)}</strong>,</p>
      <p style="margin:0 0 16px">${copy.body}</p>
      <p style="margin:0">If you have questions, please contact your administrator.</p>
    `,
    ...(opts.status === 'reactivated' ? { ctaLabel: 'Sign in to DP FleetCore', ctaUrl: loginUrl } : {}),
    footerNote: 'This is an automatic notice from DP FleetCore.',
  });
  return sendEmail({
    to: opts.to,
    subject: `[DP FleetCore] ${copy.heading} — ${opts.companyName}`,
    html,
    text: `Hello ${opts.name},\n\n${copy.body.replace(/<\/?strong>/g, '')}\n\nIf you have questions, please contact your administrator.\n\n— DP FleetCore (info@dpfleetcore.com)`,
  });
}

/** Security notice to the OLD address when an admin moves a login to a new email. No credentials. */
export async function sendLoginEmailChangedNoticeEmail(opts: {
  to: string;
  driverName: string;
  companyName: string;
  newEmail: string;
}): Promise<boolean> {
  const [local = '', domain = ''] = opts.newEmail.split('@');
  const maskedNew = `${local.slice(0, 2)}${'•'.repeat(Math.max(1, local.length - 2))}@${domain}`;
  const html = wrapBrandedLayout({
    preheader: 'Your DP FleetCore login email was changed',
    badge: 'Security Notice',
    heading: 'Your login email was changed',
    bodyHtml: `
      <p style="margin:0 0 12px">Hello <strong>${escapeHtml(opts.driverName)}</strong>,</p>
      <p style="margin:0 0 16px">Your administrator at <strong>${escapeHtml(opts.companyName)}</strong> changed the login email of your DP FleetCore account to <strong>${escapeHtml(maskedNew)}</strong>. This address can no longer be used to sign in.</p>
      <p style="margin:0">If you did not expect this change, please contact your administrator right away.</p>
    `,
    footerNote: 'This is an automatic security notice. No action is needed if you expected this change.',
  });
  return sendEmail({
    to: opts.to,
    subject: `[DP FleetCore] Your login email was changed — ${opts.companyName}`,
    html,
    text: `Hello ${opts.driverName},\n\nYour administrator at ${opts.companyName} changed the login email of your DP FleetCore account to ${maskedNew}. This address can no longer be used to sign in.\n\nIf you did not expect this change, please contact your administrator right away.\n\n— DP FleetCore (info@dpfleetcore.com)`,
  });
}

export async function sendPasswordResetOtpEmail(opts: {
  to: string;
  displayName?: string | null;
  otp: string;
  expiresMinutes?: number;
  /** 'change' = a signed-in user changing their password from the app. */
  purpose?: 'reset' | 'change';
}): Promise<boolean> {
  const mins = opts.expiresMinutes ?? 10;
  const isChange = opts.purpose === 'change';
  const label = isChange ? 'password change' : 'password reset';
  const greeting = opts.displayName ? `Hello <strong>${escapeHtml(opts.displayName)}</strong>,` : 'Hello,';
  const html = wrapBrandedLayout({
    preheader: `Your DP FleetCore ${label} code is ${opts.otp} (valid for ${mins} minutes)`,
    badge: isChange ? 'Password Change' : 'Password Reset',
    heading: isChange ? 'Your Password Change Verification Code' : 'Your Password Reset Verification Code',
    bodyHtml: `
      <p style="margin:0 0 12px">${greeting}</p>
      <p style="margin:0 0 16px">${
        isChange
          ? 'You asked to change your DP FleetCore password from the app. Enter the 6-digit verification code below to confirm the change:'
          : 'We received a request to reset your DP FleetCore password. Enter the 6-digit verification code below to create a new password:'
      }</p>
      <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:14px;padding:20px;margin:20px 0;text-align:center">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#64748B;margin-bottom:8px">One-Time Verification Code</div>
        <div class="code" style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:0.22em;color:#0F172A;padding-left:0.22em;white-space:nowrap">${escapeHtml(opts.otp)}</div>
        <div style="font-size:12px;color:#64748B;margin-top:10px">This code expires in <strong>${mins} minutes</strong> and can only be used once.</div>
      </div>
      <p style="margin:0;font-size:13px;color:#64748B">If you did not request this, you can safely ignore this email — your password will not change.</p>
    `,
    footerNote: 'For your security, never share this verification code with anyone.',
  });
  return sendEmail({
    to: opts.to,
    subject: `[DP FleetCore] ${isChange ? 'Password Change' : 'Password Reset'} Code: ${opts.otp}`,
    html,
    text: `Your DP FleetCore ${label} code is: ${opts.otp}\n\nThis code expires in ${mins} minutes. If you did not request this, please ignore this email.\n\n— DP FleetCore (info@dpfleetcore.com)`,
  });
}

export async function sendTestEmail(to: string, companyName: string): Promise<boolean> {
  const html = wrapBrandedLayout({
    preheader: 'DP FleetCore live email delivery test succeeded',
    badge: 'SMTP Verified',
    heading: 'DP FleetCore Email System is Live',
    bodyHtml: `
      <p style="margin:0 0 12px">This is a live test email sent from <strong>info@dpfleetcore.com</strong> for <strong>${escapeHtml(companyName)}</strong>.</p>
      <p style="margin:0">Your automated system emails (company registration, workspace approval, activation keys, and driver portal credentials) are active and delivering properly.</p>
    `,
    ctaLabel: 'Open DP FleetCore',
    ctaUrl: env.APP_URL,
  });
  return sendEmail({
    to,
    subject: `[DP FleetCore] Test Email Verification — info@dpfleetcore.com`,
    html,
    text: `DP FleetCore email system test succeeded for ${companyName}.\nSent from info@dpfleetcore.com.`,
  });
}

/** Job sent to a driver by email, with the client's original dispatch message verbatim. */
export async function sendJobAssignedEmail(opts: {
  to: string;
  locale: 'fr' | 'en';
  driverName: string;
  companyName: string;
  reassigned?: boolean;
  job: {
    jobNumber: string;
    title: string | null;
    serviceDate: string;
    startTime: string | null;
    endTime: string | null;
    clientName: string | null;
    location: string | null;
    pickupLocation: string | null;
    dumpLocation: string | null;
    truck: string | null;
    instructions: string | null;
    googleMapsUrl: string | null;
  };
  /** Sent exactly as the client wrote it — never the translation. */
  clientMessage: string | null;
}): Promise<boolean> {
  const fr = opts.locale === 'fr';
  const j = opts.job;
  const time = [j.startTime, j.endTime].filter(Boolean).join(' – ');
  const rows: Array<[string, string | null]> = [
    [fr ? 'Travail' : 'Job', `${j.jobNumber}${j.title ? ` · ${j.title}` : ''}`],
    [fr ? 'Date' : 'Date', j.serviceDate],
    [fr ? 'Heure' : 'Time', time || null],
    [fr ? 'Client' : 'Client', j.clientName],
    [fr ? 'Lieu' : 'Location', j.location],
    [fr ? 'Chargement' : 'Pickup', j.pickupLocation],
    [fr ? 'Décharge' : 'Dump', j.dumpLocation],
    [fr ? 'Camion' : 'Truck', j.truck],
    [fr ? 'Instructions' : 'Instructions', j.instructions],
  ];
  const shown = rows.filter((row): row is [string, string] => Boolean(row[1]?.trim()));
  const rowsHtml = shown
    .map(([label, value]) => `<tr><td style="padding:6px 12px 6px 0;color:#64748B;font-size:13px;vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td><td style="padding:6px 0;color:#0F172A;font-size:14px;font-weight:600;word-break:break-word">${escapeHtml(value)}</td></tr>`)
    .join('');
  const messageBlock = (label: string, text: string) => `
      <div style="font-size:12px;font-weight:700;color:#64748B;text-transform:uppercase;letter-spacing:0.06em;margin:20px 0 6px">${escapeHtml(label)}</div>
      <div style="white-space:pre-wrap;word-break:break-word;font-family:'SFMono-Regular',Consolas,Menlo,monospace;font-size:13px;line-height:1.5;color:#0F172A;background:#FFFBEB;border:1px solid #FDE68A;border-radius:8px;padding:12px 14px">${escapeHtml(text)}</div>`;
  const message = opts.clientMessage?.trim();
  const html = wrapBrandedLayout({
    preheader: `${j.jobNumber} · ${j.serviceDate}${time ? ` ${time}` : ''}${j.location ? ` · ${j.location}` : ''}`,
    badge: opts.reassigned ? (fr ? 'Travail réassigné' : 'Job Reassigned') : (fr ? 'Nouveau travail' : 'New Job'),
    heading: fr ? `Nouveau travail pour vous · ${j.jobNumber}` : `New job for you · ${j.jobNumber}`,
    bodyHtml: `
      <p style="margin:0 0 12px">${fr ? 'Bonjour' : 'Hello'} <strong>${escapeHtml(opts.driverName)}</strong>,</p>
      <p style="margin:0 0 12px">${fr
        ? `<strong>${escapeHtml(opts.companyName)}</strong> vous a assigné le travail suivant.`
        : `<strong>${escapeHtml(opts.companyName)}</strong> has assigned you the following job.`}</p>
      <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-top:1px solid #E2E8F0;margin:8px 0 0">${rowsHtml}</table>
      ${message ? messageBlock(fr ? 'Message du client (original)' : 'Client message (original)', message) : ''}
      ${j.googleMapsUrl ? `<p style="margin:16px 0 0"><a href="${escapeHtml(j.googleMapsUrl)}" style="color:#2563EB;font-weight:600">${fr ? 'Ouvrir dans Google Maps' : 'Open in Google Maps'}</a></p>` : ''}
    `,
    ctaLabel: fr ? 'Ouvrir l’app chauffeur' : 'Open the Driver App',
    ctaUrl: `${env.APP_URL.replace(/\/$/, '')}/login`,
    footerNote: fr ? 'Vous recevez ce courriel parce qu’un travail vous a été assigné.' : 'You are receiving this email because a job was assigned to you.',
  });
  const text = [
    fr ? `Nouveau travail · ${j.jobNumber}` : `New job · ${j.jobNumber}`,
    '',
    ...shown.map(([label, value]) => `${label}: ${value}`),
    ...(message ? ['', fr ? 'Message du client (original) :' : 'Client message (original):', message] : []),
    '',
    `${env.APP_URL.replace(/\/$/, '')}/login`,
  ].join('\n');
  return sendEmail({
    to: opts.to,
    subject: fr
      ? `[DP FleetCore] Nouveau travail ${j.jobNumber} · ${j.serviceDate}${time ? ` ${time}` : ''}`
      : `[DP FleetCore] New job ${j.jobNumber} · ${j.serviceDate}${time ? ` ${time}` : ''}`,
    html,
    text,
  });
}
