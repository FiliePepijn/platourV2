export interface Env {
  /** JMAP session URL. Defaults to Fastmail's. */
  JMAP_SESSION_URL?: string;
  /** Fastmail API token (Settings > Privacy & Security > API tokens). Sent as a Bearer token. */
  JMAP_API_TOKEN?: string;
  /** Legacy Basic auth for other JMAP servers; ignored when JMAP_API_TOKEN is set. */
  JMAP_USERNAME?: string;
  JMAP_APP_PASSWORD?: string;
  JMAP_MAIL_FROM: string;
  JMAP_MAIL_FROM_NAME: string;
  FROM_EMAIL: string;
  CONTACT_EMAIL: string;
  TURNSTILE_SECRET_KEY?: string;
  CONTACT_RATE_LIMITER: { limit: (options: { key: string }) => Promise<{ success: boolean }> };
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

type JmapSession = {
    apiUrl: string;
    primaryAccounts: Record<string, string>;
};

type JmapMethodResponse = [string, Record<string, unknown>, string?];

const JMAP_CORE_CAP = 'urn:ietf:params:jmap:core';
const JMAP_MAIL_CAP = 'urn:ietf:params:jmap:mail';
// Identity/get and EmailSubmission/set need this capability; Fastmail rejects them without it.
const JMAP_SUBMISSION_CAP = 'urn:ietf:params:jmap:submission';
const FASTMAIL_SESSION_URL = 'https://api.fastmail.com/jmap/session';

// Form values appear inside email HTML, so turn special characters into safe text.
const escapeHtml = (value: string) => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const getJmapAuthorizationHeader = (env: Env) => {
    if (env.JMAP_API_TOKEN) {
        return `Bearer ${env.JMAP_API_TOKEN}`;
    }

    const username = env.JMAP_USERNAME;
    const appPassword = env.JMAP_APP_PASSWORD;

    if (username && appPassword) {
        return `Basic ${btoa(`${username}:${appPassword}`)}`;
    }

    throw new Error('Configure JMAP_API_TOKEN (or JMAP_USERNAME and JMAP_APP_PASSWORD)');
};

const getJmapSender = (env: Env) => {
    const email = env.JMAP_MAIL_FROM || env.FROM_EMAIL;
    const name = env.JMAP_MAIL_FROM_NAME || 'Pepijn Latour';

    if (!email) {
        throw new Error('JMAP_MAIL_FROM is not configured');
    }

    return { email, name };
};

const getJmapSession = async (env: Env) => {
    const sessionUrl = env.JMAP_SESSION_URL || FASTMAIL_SESSION_URL;
    const authorization = getJmapAuthorizationHeader(env);

    const response = await fetch(sessionUrl, {
        headers: {
            Authorization: authorization,
            Accept: 'application/json',
        },
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to fetch JMAP session: ${response.status} ${response.statusText} - ${errorText.slice(0, 300)}`);
    }

    // The session tells us which mailbox account and API URL to use for sending.
    const session = await response.json() as JmapSession;
    const accountId = session.primaryAccounts[JMAP_MAIL_CAP];

    if (!session.apiUrl || !accountId) {
        throw new Error('JMAP session is missing apiUrl or the mail accountId');
    }

    return {
        apiUrl: session.apiUrl,
        accountId,
        authorization,
    };
};

const createMultipartAlternativeBody = (text: string, html: string) => ({
    bodyStructure: {
        type: 'multipart/alternative',
        subParts: [
            {
                partId: 'text',
                type: 'text/plain',
            },
            {
                partId: 'html',
                type: 'text/html',
            },
        ],
    },
    bodyValues: {
        text: {
            value: text,
        },
        html: {
            value: html,
        },
    },
});

const postJmapMethodCalls = async (apiUrl: string, authorization: string, methodCalls: Array<[string, unknown, string?]>) => {
    const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
            Authorization: authorization,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            using: [JMAP_CORE_CAP, JMAP_MAIL_CAP, JMAP_SUBMISSION_CAP],
            methodCalls,
        }),
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`JMAP request failed: ${response.status} ${response.statusText} - ${errorText}`);
    }

    return response.json() as Promise<{ methodResponses?: JmapMethodResponse[] }>;
};

const resolveJmapIdentityId = async (apiUrl: string, authorization: string, accountId: string, senderEmail: string) => {
    const response = await postJmapMethodCalls(apiUrl, authorization, [[
        'Identity/get',
        {
            accountId,
            ids: null,
        },
        'c0',
    ]]);

    const identityResult = response.methodResponses?.find(([method]) => method === 'Identity/get')?.[1];
    const identities = (Array.isArray(identityResult?.list) ? identityResult.list : []) as Array<{ id?: string; email?: string }>;
    const matchingIdentity = identities.find((identity: { id?: string; email?: string }) => {
        if (!identity?.email) {
            return false;
        }

        const normalizedIdentityEmail = identity.email.toLowerCase();
        const normalizedSenderEmail = senderEmail.toLowerCase();

        if (normalizedIdentityEmail.startsWith('*@')) {
            return normalizedSenderEmail.endsWith(normalizedIdentityEmail.slice(1));
        }

        return normalizedIdentityEmail === normalizedSenderEmail;
    });

    if (!matchingIdentity?.id) {
        throw new Error(`No JMAP identity found for ${senderEmail}`);
    }

    return matchingIdentity.id as string;
};

const resolveDraftMailboxId = async (apiUrl: string, authorization: string, accountId: string) => {
    const response = await postJmapMethodCalls(apiUrl, authorization, [[
        'Mailbox/get',
        {
            accountId,
            ids: null,
        },
        'm0',
    ]]);

    const mailboxResult = response.methodResponses?.find(([method]) => method === 'Mailbox/get')?.[1];
    const mailboxes = (Array.isArray(mailboxResult?.list) ? mailboxResult.list : []) as Array<{ id?: string; role?: string; name?: string }>;

    const draftMailbox = mailboxes.find((mailbox: { id?: string; role?: string; name?: string }) => mailbox?.role === 'drafts')
        || mailboxes.find((mailbox: { id?: string; role?: string; name?: string }) => mailbox?.name?.toLowerCase() === 'drafts');

    if (!draftMailbox?.id) {
        throw new Error('No drafts mailbox found for this JMAP account');
    }

    return draftMailbox.id as string;
};

const sendEmailViaJmap = async (env: Env, {
    to,
    subject,
    text,
    html,
    replyTo,
}: {
    to: string;
    subject: string;
    text: string;
    html: string;
    replyTo?: string;
}) => {
    const { apiUrl, accountId, authorization } = await getJmapSession(env);
    const sender = getJmapSender(env);
    const identityId = await resolveJmapIdentityId(apiUrl, authorization, accountId, sender.email);
    const draftsMailboxId = await resolveDraftMailboxId(apiUrl, authorization, accountId);

    const multipartBody = createMultipartAlternativeBody(text, html);

    // JMAP sends in two steps: create a draft, then submit that draft for delivery.
    const createResponse = await postJmapMethodCalls(apiUrl, authorization, [[
        'Email/set',
        {
            accountId,
            create: {
                draft: {
                    mailboxIds: {
                        [draftsMailboxId]: true,
                    },
                    from: [{ name: sender.name, email: sender.email }],
                    to: [{ email: to }],
                    ...(replyTo ? { replyTo: [{ email: replyTo }] } : {}),
                    subject,
                    bodyStructure: multipartBody.bodyStructure,
                    bodyValues: multipartBody.bodyValues,
                },
            },
        },
        'c1',
    ]]);

    const createdEmailResponse = createResponse.methodResponses?.find(([method]) => method === 'Email/set')?.[1];
    const createdEmailRecord = createdEmailResponse?.created ? Object.values(createdEmailResponse.created as Record<string, { id: string } | undefined>)[0] : undefined;
    const createdEmailId = createdEmailRecord?.id;

    if (!createdEmailId) {
        throw new Error(`JMAP did not return a created email id: ${JSON.stringify(createdEmailResponse)}`);
    }

    const submissionResponse = await postJmapMethodCalls(apiUrl, authorization, [[
        'EmailSubmission/set',
        {
            accountId,
            onSuccessDestroyEmail: [createdEmailId],
            create: {
                submission: {
                    identityId,
                    emailId: createdEmailId,
                    envelope: {
                        mailFrom: { email: sender.email },
                        rcptTo: [{ email: to }],
                    },
                },
            },
        },
        'c2',
    ]]);

    const submissionError = submissionResponse.methodResponses?.find(([method, result]) => method === 'EmailSubmission/set' && (result?.notCreated || result?.error));

    if (submissionError) {
        throw new Error(`JMAP submission failed: ${JSON.stringify(submissionError[1])}`);
    }
};

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);

    // The form's /api/send request lands here; other requests reach preflight or static assets below.
    if (url.pathname === '/api/send' && request.method === 'POST') {
      try {
        const origin = request.headers.get('Origin');
        if (origin && origin !== 'https://platour.net' && origin !== url.origin) {
          return Response.json({ success: false, error: 'Origin not allowed' }, { status: 403 });
        }
        if (Number(request.headers.get('Content-Length') || 0) > 12000) {
          return Response.json({ success: false, error: 'Message too long' }, { status: 413 });
        }
        const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
        const { success: allowed } = await env.CONTACT_RATE_LIMITER.limit({ key: ip });
        if (!allowed) return Response.json({ success: false, error: 'Too many requests. Try again later.' }, { status: 429 });
        const rawBody = await request.text();
        if (rawBody.length > 12000) return Response.json({ success: false, error: 'Message too long' }, { status: 413 });
        const body = JSON.parse(rawBody) as Record<string, unknown>;
        const name = body.name;
        const email = body.email;
        const message = body.message;
        const token = body.turnstileToken;
        if (typeof name !== 'string' || typeof email !== 'string' || typeof message !== 'string'
          || name.length > 100 || email.length > 254 || message.length > 5000) {
          return Response.json({ success: false, error: 'Invalid form fields' }, { status: 400 });
        }
        if (!env.TURNSTILE_SECRET_KEY || typeof token !== 'string' || !token || token.length > 2048) {
          return Response.json({ success: false, error: 'Verification unavailable' }, { status: 503 });
        }
        const verification = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip }),
        });
        if (!verification.ok || !(await verification.json() as { success: boolean }).success) {
          return Response.json({ success: false, error: 'Verification failed. Please try again.' }, { status: 403 });
        }
        const safeName = escapeHtml(String(name ?? ''));
        const safeEmail = escapeHtml(String(email ?? ''));
        const safeMessage = escapeHtml(String(message ?? ''));

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!email || !emailRegex.test(email)) {
          return new Response(JSON.stringify({ success: false, error: 'Valid email is required' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        if (!name || !message) {
          return new Response(JSON.stringify({ success: false, error: 'Missing required fields' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        const adminSubject = 'SYSTEM_ALERT // NEW_TRANSMISSION';
        const adminHtmlBody = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; background-color: #121212; font-family: monospace, sans-serif; color: #ffffff;">
    <table role="presentation" style="width: 100%; border-collapse: collapse;">
        <tr>
            <td style="padding: 40px 20px;">
                <table role="presentation" style="max-width: 600px; margin: 0 auto; background-color: #121212; border: 4px solid #FF7A00; border-collapse: collapse;">
                    <tr>
                        <td style="background-color: #FF7A00; padding: 10px 20px;">
                            <h1 style="margin: 0; font-size: 16px; font-weight: bold; color: #121212; text-transform: uppercase; letter-spacing: 2px;">SYSTEM_ALERT // NEW_TRANSMISSION</h1>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding: 30px 40px;">
                            <table role="presentation" style="width: 100%; border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 12px 0; border-bottom: 1px solid rgba(255,122,0,0.3);">
                                        <span style="font-size: 10px; color: #FF7A00; text-transform: uppercase; letter-spacing: 0.1em;">[IDENTIFIER]</span><br>
                                        <span style="font-size: 16px; font-weight: bold; text-transform: uppercase;">${safeName}</span>
                                    </td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px 0; border-bottom: 1px solid rgba(255,122,0,0.3);">
                                        <span style="font-size: 10px; color: #FF7A00; text-transform: uppercase; letter-spacing: 0.1em;">[ENDPOINT]</span><br>
                                        <a href="mailto:${safeEmail}" style="font-size: 16px; color: #ffffff; text-decoration: none; border-bottom: 1px solid #FF7A00;">${safeEmail}</a>
                                    </td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px 0; border-bottom: 1px solid rgba(255,122,0,0.3);">
                                        <span style="font-size: 10px; color: #FF7A00; text-transform: uppercase; letter-spacing: 0.1em;">[MESSAGE_PAYLOAD]</span><br>
                                        <p style="font-size: 14px; line-height: 1.6; margin: 8px 0 0 0; white-space: pre-wrap;">${safeMessage}</p>
                                    </td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px 0;">
                                        <span style="font-size: 10px; color: #FF7A00; text-transform: uppercase; letter-spacing: 0.1em;">[TIMESTAMP]</span><br>
                                        <span style="font-size: 14px; opacity: 0.7;">${new Date().toISOString()}</span>
                                    </td>
                                </tr>
                            </table>
                            <a href="mailto:${safeEmail}" style="display: block; margin-top: 30px; background-color: #FF7A00; color: #121212; text-decoration: none; padding: 15px; font-weight: bold; text-transform: uppercase; text-align: center; font-size: 18px; letter-spacing: 1px;">INITIATE_REPLY</a>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`;

        const adminTextBody = `
SYSTEM_ALERT // NEW_TRANSMISSION

[IDENTIFIER]: ${name}
[ENDPOINT]: ${email}
[TIMESTAMP]: ${new Date().toISOString()}

[MESSAGE_PAYLOAD]:
${message}

---
Initiate Reply: ${email}
`;

        // With no mail credentials, report simulated success without sending email.
        const hasJmapAuth = Boolean(env.JMAP_API_TOKEN || (env.JMAP_USERNAME && env.JMAP_APP_PASSWORD));
        const hasJmapConfig = Boolean(hasJmapAuth && (env.JMAP_MAIL_FROM || env.FROM_EMAIL));

        if (!hasJmapConfig) {
          throw new Error('Mail service is not configured');
        }

        const adminRecipient = env.CONTACT_EMAIL;
        if (!adminRecipient) throw new Error('CONTACT_EMAIL is not configured');

        // Send admin notification
        await sendEmailViaJmap(env, {
            to: adminRecipient,
            replyTo: email,
            subject: adminSubject,
            text: adminTextBody,
            html: adminHtmlBody,
        });

        return new Response(JSON.stringify({ success: true }), {
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (error: unknown) {
        console.error('Email API error:', error);
        return new Response(JSON.stringify({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    // Handle OPTIONS for CORS
    if (url.pathname === '/api/send' && request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': 'https://platour.net',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }

    // This is a one-page site; unknown paths must not look like successful pages.
    const asset = await env.ASSETS.fetch(request);
    if (request.method === 'GET' && url.pathname !== '/' && asset.headers.get('Content-Type')?.includes('text/html')) {
      return new Response('Not found', { status: 404 });
    }
    return asset;
  },
};
