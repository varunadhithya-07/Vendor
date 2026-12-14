
export interface OtpEmailResult {
  deliveredVia: 'gmail-api' | 'sandbox';
  recipient: string;
  sandboxOtp?: string;
  note: string;
}

export class EmailDeliveryError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.statusCode = statusCode;
  }
}

function cleanEnvValue(value?: string): string {
  if (!value) return '';
  const trimmed = value.trim();

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }

  return trimmed;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[char];
  });
}

function encodeBase64(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') || '';
}

export async function sendRegistrationOtpEmail(params: {
  to: string;
  otp: string;
  portalRole: 'COMPANY' | 'VENDOR';
  entityName: string;
}): Promise<OtpEmailResult> {
  const clientId = cleanEnvValue(process.env['GMAIL_CLIENT_ID']);
  const clientSecret = cleanEnvValue(process.env['GMAIL_CLIENT_SECRET']);
  const refreshToken = cleanEnvValue(process.env['GMAIL_REFRESH_TOKEN']);
  const sender = cleanEnvValue(process.env['GMAIL_SENDER']);

  const roleLabel =
    params.portalRole === 'COMPANY' ? 'Company Portal' : 'Vendor Portal';

  const subject = `VendorPulse Verification Code: ${params.otp}`;
  const safeName = escapeHtml(params.entityName || 'Partner');

  const textBody = [
    `Hello ${params.entityName || 'Partner'},`,
    '',
    `Your VendorPulse (${roleLabel}) registration verification code is: ${params.otp}`,
    '',
    'This 6-digit OTP expires in 10 minutes. Do not share this code with anyone.',
    '',
    '— VendorPulse Platform',
  ].join('\n');

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px; color: #0f172a;">
      <h2>VendorPulse Email Verification</h2>
      <p>
        Use the 6-digit verification code below to complete your
        <strong>${roleLabel}</strong> registration for
        <strong>${safeName}</strong>:
      </p>
      <div style="padding: 16px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; text-align: center; font-size: 28px; font-weight: 700; letter-spacing: 6px; font-family: monospace;">
        ${params.otp}
      </div>
      <p style="margin-top: 16px; font-size: 12px; color: #64748b;">
        This code expires in 10 minutes. If you did not request this registration, ignore this email.
      </p>
    </div>
  `;

  const configured = [clientId, clientSecret, refreshToken, sender].filter(Boolean).length;

  if (configured === 0) {
    console.log(
      `[VendorPulse OTP Sandbox] ${params.portalRole} registration OTP for ${params.to}: ${params.otp}`,
    );

    return {
      deliveredVia: 'sandbox',
      recipient: params.to,
      sandboxOtp: params.otp,
      note: 'Gmail API is not configured. Using sandbox email delivery.',
    };
  }

  if (configured !== 4) {
    throw new EmailDeliveryError(
      'Gmail email configuration is incomplete. Check all four GMAIL environment variables.',
      500,
    );
  }

  if (/[\r\n]/.test(params.to) || /[\r\n]/.test(sender)) {
    throw new EmailDeliveryError('Invalid email address.', 400);
  }

  try {
    // Obtain a Gmail API access token using the refresh token.
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!tokenResponse.ok) {
      throw new EmailDeliveryError(
        'Gmail authorization failed. Check your Gmail OAuth credentials and refresh token.',
        502,
      );
    }

    const tokenData = await tokenResponse.json() as {
      access_token?: string;
    };

    if (!tokenData.access_token) {
      throw new EmailDeliveryError(
        'Gmail did not provide an access token.',
        502,
      );
    }

    // Create the email message.
    const boundary = `VendorPulse_${Date.now()}`;

    const emailMessage = [
      `From: ${sender}`,
      `To: ${params.to}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      encodeBase64(textBody),
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      encodeBase64(htmlBody),
      `--${boundary}--`,
    ].join('\r\n');

    const rawMessage = Buffer.from(emailMessage, 'utf8').toString('base64url');

    // Send the email through the Gmail API.
    const sendResponse = await fetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          raw: rawMessage,
        }),
      },
    );

    if (!sendResponse.ok) {
      throw new EmailDeliveryError(
        'Gmail could not send the verification email. Check Gmail API permissions and sender configuration.',
        502,
      );
    }

    return {
      deliveredVia: 'gmail-api',
      recipient: params.to,
      note: `Verification code sent to ${params.to}.`,
    };
  } catch (err: unknown) {
    if (err instanceof EmailDeliveryError) {
      throw err;
    }

    throw new EmailDeliveryError(
      'Unable to connect to Gmail email service. Please try again.',
      502,
    );
  }
}
