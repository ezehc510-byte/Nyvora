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

export function isEmailServiceConfigured(): boolean {
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '';
  return Boolean(pass.trim());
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
  const fromHeader = `"Nyvora" <${senderEmail}>`;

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
                <a href="${params.oneTimeSetupLink}" target="_blank" style="display: inline-block; padding: 14px 28px; background-color: #F59E0B; color: #090B10; font-size: 14px; font-weight: 800; text-decoration: none; border-radius: 12px; box-shadow: 0 4px 14px rgba(245, 158, 11, 0.3);">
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
