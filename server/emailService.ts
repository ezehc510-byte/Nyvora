import nodemailer from 'nodemailer';

export interface StaffInvitationEmailParams {
  recipientEmail: string;
  recipientName: string;
  roleLabel: string;
  badgeEmoji: string;
  jobDescription?: string;
  teamConditions: string;
  workSchedule?: string;
  salaryNgn: number;
  salaryCurrency: string;
  paydayRule: string;
  firstMonthRule: string;
  oneTimeSetupLink: string;
  expiresAtFormatted: string;
}

function getTransporter() {
  const user = process.env.SMTP_USER || process.env.GMAIL_USER || 'nyvoraapp@gmail.com';
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '';
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);

  if (!pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass,
    },
  });
}


function forcePublicInviteLink(link: string): string {
  try {
    const u = new URL(link);
    u.protocol = 'https:';
    u.host = 'nyvora.com.ng';
    return u.toString();
  } catch {
    return link;
  }
}

export function isEmailServiceConfigured(): boolean {
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '';
  return Boolean(pass.trim());
}

const NYVORA_SITE_URL = (process.env.APP_URL || 'https://nyvora.com.ng').trim().replace(/\/+$/, '');

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The From header every Nyvora email uses.
 *
 * `MAIL_FROM` wins so a verified sender can be configured independently of the
 * SMTP login (Brevo, for example, authenticates with an SMTP user but sends
 * from the verified domain address).
 */
export function getMailFromHeader(): string {
  const explicit = (process.env.MAIL_FROM || process.env.SMTP_FROM || '').trim();
  // Replace any stale/cached sender (old "Nyvora <no-reply@nyvora.com.ng>")
  // with the authenticated, branded Brevo sender.
  if (explicit && /Nyvora\s*<no-reply@nyvora\.com\.ng>/i.test(explicit) && !/Nyvora Support/i.test(explicit)) {
    return '"Nyvora Support" <no-reply@nyvora.com.ng>';
  }
  if (explicit) return explicit;
  // Authenticated Brevo sender domain (nyvora.com.ng) — branded sender.
  return '"Nyvora Support" <no-reply@nyvora.com.ng>';
}

export interface PasswordResetEmailParams {
  recipientEmail: string;
  resetLink: string;
  recipientName?: string;
  expiresMinutes?: number;
}

/**
 * Nyvora-branded password reset email.
 *
 * The token is only ever in the link, never in the subject or body text. The
 * template is a table layout with inline styles because that is what survives
 * Gmail and Outlook without a stylesheet, and every link points at the Nyvora
 * domain — there is no Firebase or provider page anywhere in the flow.
 */
export async function sendPasswordResetEmail(
  params: PasswordResetEmailParams
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const transporter = getTransporter();
  if (!transporter) {
    return {
      ok: false,
      error: 'SMTP credentials (SMTP_PASS or GMAIL_APP_PASSWORD) are not configured in environment variables.',
    };
  }

  const expiresMinutes = Math.max(1, Math.round(params.expiresMinutes ?? 30));
  const link = params.resetLink;
  const logoUrl = `${NYVORA_SITE_URL}/icons/nyvora-logo-email.png`;
  const greetName = (params.recipientName || '').trim();
  const greeting = greetName ? `Hi ${escapeHtml(greetName)},` : 'Hello,';
  const subject = 'Reset your Nyvora password';

  const htmlContent = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark light" />
    <title>${subject}</title>
  </head>
  <body style="margin:0;padding:0;background:#090B10;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
      Choose a new password for your Nyvora account. This link expires in ${expiresMinutes} minutes.
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#090B10;padding:36px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#11151E;border:1px solid #232A3B;border-radius:18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
            <tr>
              <td style="padding:30px 36px 22px;border-bottom:1px solid #232A3B;">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="padding-right:12px;">
                      <img src="${logoUrl}" alt="Nyvora" width="44" height="44" style="display:block;border:0;outline:none;text-decoration:none;border-radius:12px;" />
                    </td>
                    <td>
                      <span style="display:block;font-size:20px;font-weight:800;letter-spacing:0.18em;color:#FFFFFF;text-transform:uppercase;">Nyvora</span>
                      <span style="display:block;font-size:11px;font-weight:600;letter-spacing:0.14em;color:#F59E0B;text-transform:uppercase;">Account security</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:30px 36px 0;">
                <h1 style="margin:0 0 14px;font-size:24px;line-height:32px;font-weight:800;color:#FFFFFF;">Reset your password</h1>
                <p style="margin:0 0 12px;font-size:15px;line-height:23px;color:#CBD5E1;">${greeting}</p>
                <p style="margin:0;font-size:15px;line-height:23px;color:#CBD5E1;">
                  We received a request to reset the password for your Nyvora account. Choose a new password using the button below.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 36px 0;">
                <a href="${escapeHtml(link)}" target="_blank" style="display:inline-block;background:#F59E0B;color:#090B10;font-size:15px;font-weight:800;text-decoration:none;padding:15px 30px;border-radius:12px;">
                  Choose a new password
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 36px 0;">
                <p style="margin:0;font-size:13px;line-height:20px;color:#94A3B8;">
                  This link expires in <strong style="color:#E2E8F0;">${expiresMinutes} minutes</strong> and can only be used once.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 36px 0;"><div style="height:1px;background:#232A3B;"></div></td>
            </tr>
            <tr>
              <td style="padding:20px 36px 0;">
                <p style="margin:0 0 8px;font-size:13px;line-height:20px;color:#94A3B8;">
                  <strong style="color:#E2E8F0;">Didn't request this?</strong> You can ignore this email — your password stays exactly as it is and nobody can use the link without it.
                </p>
                <p style="margin:0;font-size:12px;line-height:19px;color:#64748B;word-break:break-all;">
                  If the button doesn't work, copy this link into your browser:<br />
                  <a href="${escapeHtml(link)}" target="_blank" style="color:#F59E0B;text-decoration:none;word-break:break-all;">${escapeHtml(link)}</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 36px 30px;">
                <div style="height:1px;background:#232A3B;margin-bottom:18px;"></div>
                <p style="margin:0 0 6px;font-size:12px;line-height:18px;color:#64748B;">
                  Nyvora will never ask for your password by email, chat or phone. If someone does, it is not us.
                </p>
                <p style="margin:0;font-size:12px;line-height:18px;color:#475569;">
                  Nyvora · <a href="${NYVORA_SITE_URL}" target="_blank" style="color:#94A3B8;text-decoration:none;">nyvora.com.ng</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
  `;

  const textContent = [
    'NYVORA — reset your password',
    '',
    greeting,
    '',
    'We received a request to reset the password for your Nyvora account.',
    `Choose a new password here: ${link}`,
    '',
    `This link expires in ${expiresMinutes} minutes and can only be used once.`,
    '',
    "If you didn't request this, ignore this email — your password stays the same.",
    'Nyvora will never ask for your password by email, chat or phone.',
    '',
    'Nyvora · https://nyvora.com.ng',
  ].join('\n');

  try {
    const info = await transporter.sendMail({
      from: getMailFromHeader(),
      to: params.recipientEmail,
      subject,
      html: htmlContent,
      text: textContent,
    });
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function sendStaffInvitationEmail(params: StaffInvitationEmailParams): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const transporter = getTransporter();
  if (!transporter) {
    return {
      ok: false,
      error: 'SMTP credentials (SMTP_PASS or GMAIL_APP_PASSWORD) are not configured in environment variables.',
    };
  }

  const senderEmail = process.env.SMTP_USER || process.env.GMAIL_USER || 'nyvoraapp@gmail.com';
  const fromHeader = getMailFromHeader();

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Nyvora Team Invitation</title>
</head>
<body style="margin: 0; padding: 0; background-color: #090B10; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #E2E8F0;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #090B10; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" max-width="600" cellpadding="0" cellspacing="0" style="background-color: #11151E; border: 1px solid #232A3B; border-radius: 16px; overflow: hidden; max-width: 600px; padding: 32px;">
          <tr>
            <td>
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <span style="font-size: 22px; font-weight: 900; color: #FFFFFF; letter-spacing: -0.5px;">Nyvora<span style="color: #F59E0B;">FD53</span></span>
                    <span style="display: inline-block; margin-left: 8px; padding: 3px 8px; background-color: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.4); border-radius: 6px; color: #FCD34D; font-size: 11px; font-weight: 800; text-transform: uppercase;">Staff Invitation</span>
                  </td>
                </tr>
              </table>

              <div style="margin-top: 24px; padding-bottom: 24px; border-bottom: 1px solid #232A3B;">
                <h1 style="font-size: 20px; font-weight: 800; color: #FFFFFF; margin: 0 0 8px 0;">You're Invited to Join the Nyvora Team!</h1>
                <p style="font-size: 14px; color: #94A3B8; margin: 0; line-height: 1.5;">
                  Hello <strong style="color: #FFFFFF;">${params.recipientName}</strong>, you have been invited to join NyvoraFD53 as a <strong style="color: #FCD34D;">${params.badgeEmoji} ${params.roleLabel}</strong>.
                </p>
              </div>

              <div style="margin-top: 24px; padding: 20px; background-color: #0D1017; border: 1px solid #232A3B; border-radius: 12px;">
                <h3 style="font-size: 12px; font-weight: 800; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.5px; margin: 0 0 12px 0;">Position & Compensation Summary</h3>
                <table width="100%" cellpadding="0" cellspacing="0" style="font-size: 13px; color: #CBD5E1;">
                  <tr>
                    <td style="padding: 6px 0; color: #94A3B8; width: 140px;">Assigned Role:</td>
                    <td style="padding: 6px 0; font-weight: 700; color: #FFFFFF;">${params.badgeEmoji} ${params.roleLabel}</td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #94A3B8;">Monthly Salary:</td>
                    <td style="padding: 6px 0; font-weight: 700; color: #FCD34D;">${params.salaryCurrency} ${Number(params.salaryNgn || 0).toLocaleString()}</td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #94A3B8;">Schedule & Payday:</td>
                    <td style="padding: 6px 0; color: #FFFFFF;">${params.workSchedule || 'Standard'} (${params.paydayRule})</td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; color: #94A3B8;">First Month Rule:</td>
                    <td style="padding: 6px 0; color: #FFFFFF;">${params.firstMonthRule === 'next_cycle' ? 'Starts next cycle' : 'Pro-rated 1st month'}</td>
                  </tr>
                </table>
                ${params.jobDescription ? `<p style="font-size: 12px; color: #94A3B8; margin: 12px 0 0 0; line-height: 1.4; border-top: 1px dashed #232A3B; pt: 12px;">${params.jobDescription}</p>` : ''}
              </div>

              ${params.teamConditions ? `
              <div style="margin-top: 16px; padding: 16px; background-color: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.3); border-radius: 12px;">
                <p style="font-size: 12px; font-weight: 800; color: #FCD34D; margin: 0 0 6px 0;">Team Terms & Guidelines Summary</p>
                <p style="font-size: 11px; color: #CBD5E1; margin: 0; line-height: 1.5; white-space: pre-wrap;">${params.teamConditions.slice(0, 450)}${params.teamConditions.length > 450 ? '...' : ''}</p>
              </div>
              ` : ''}

              <div style="margin-top: 32px; text-align: center;">
                <a href="${forcePublicInviteLink(params.oneTimeSetupLink)}" target="_blank" style="display: inline-block; padding: 14px 28px; background-color: #F59E0B; color: #090B10; font-size: 14px; font-weight: 800; text-decoration: none; border-radius: 12px; box-shadow: 0 4px 14px rgba(245, 158, 11, 0.3);">
                  Accept Invitation & Setup Account
                </a>
                <p style="font-size: 11px; color: #64748B; margin-top: 12px;">
                  This invitation link expires on <strong style="color: #94A3B8;">${params.expiresAtFormatted}</strong> and can only be used once.
                </p>
              </div>

              <div style="margin-top: 32px; pt: 20px; border-top: 1px solid #232A3B; text-align: center;">
                <p style="font-size: 10px; color: #64748B; margin: 0; line-height: 1.4;">
                  Security Notice: If you did not expect this invitation or are not intended for this role, please ignore this email. Never share your setup token or password with anyone.<br>
                  Sent securely via NyvoraFD53 Platform from ${senderEmail}
                </p>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </body>
</html>
  `;

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: params.recipientEmail,
      subject: `[NyvoraFD53] You are invited to join Nyvora as ${params.roleLabel}`,
      html: htmlContent,
    });
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
