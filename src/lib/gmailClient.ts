export class GmailAuthError extends Error {
  constructor(message = 'Gmail access expired. Please reconnect your Gmail inbox.') {
    super(message);
    this.name = 'GmailAuthError';
  }
}

export interface GmailMessageItem {
  id: string;
  threadId: string;
  from: string;
  replyToEmail: string;
  subject: string;
  date: string;
  messageIdHeader: string;
  snippet: string;
  bodyText: string;
  unread: boolean;
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}

interface GmailMessageResponse {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  payload?: {
    mimeType?: string;
    headers?: GmailHeader[];
    body?: { data?: string };
    parts?: GmailPart[];
  };
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractBodyFromPayload(payload?: GmailMessageResponse['payload']): string {
  if (!payload) return '';

  const findPart = (parts: GmailPart[] | undefined, targetMime: string): string | null => {
    if (!parts) return null;
    for (const part of parts) {
      if (part.mimeType === targetMime && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
      if (part.parts) {
        const nested = findPart(part.parts, targetMime);
        if (nested) return nested;
      }
    }
    return null;
  };

  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }

  const plain = findPart(payload.parts, 'text/plain');
  if (plain) return plain.trim();

  const html =
    findPart(payload.parts, 'text/html') ??
    (payload.mimeType === 'text/html' && payload.body?.data
      ? decodeBase64Url(payload.body.data)
      : null);

  if (html) return stripHtmlTags(html);

  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }

  return '';
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const match = headers.find((h) => h.name?.toLowerCase() === target);
  return match?.value?.trim() ?? '';
}

function extractEmailAddress(fromHeader: string): string {
  const angleMatch = fromHeader.match(/<([^>]+@[^>]+)>/);
  if (angleMatch?.[1]) return angleMatch[1].trim();
  const plainMatch = fromHeader.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return plainMatch?.[0] ?? fromHeader.trim();
}

function formatShortDate(dateHeader: string): string {
  if (!dateHeader) return '';
  const parsed = new Date(dateHeader);
  if (Number.isNaN(parsed.getTime())) return dateHeader;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function buildReplyRawMessage(params: {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
}): string {
  const cleanTo = sanitizeHeaderValue(params.to);
  const rawSubject = sanitizeHeaderValue(params.subject || 'Client Reply');
  const replySubject = /^re:/i.test(rawSubject) ? rawSubject : `Re: ${rawSubject}`;
  const cleanReplyTo = sanitizeHeaderValue(params.inReplyTo || '');

  const headers = [
    `To: ${cleanTo}`,
    `Subject: ${replySubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
  ];

  if (cleanReplyTo) {
    headers.push(`In-Reply-To: ${cleanReplyTo}`);
    headers.push(`References: ${cleanReplyTo}`);
  }

  const mimeMessage = `${headers.join('\r\n')}\r\n\r\n${params.body}`;
  return encodeBase64Url(mimeMessage);
}

async function gmailFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new GmailAuthError();
  }

  const data = await res.json();
  if (!res.ok) {
    const errMsg =
      (data as { error?: { message?: string } })?.error?.message ||
      'Gmail request failed.';
    throw new Error(errMsg);
  }

  return data as T;
}

export async function listInboxMessages(
  accessToken: string,
  searchQuery = '',
  maxResults = 12
): Promise<GmailMessageItem[]> {
  const params = new URLSearchParams({
    labelIds: 'INBOX',
    maxResults: String(maxResults),
  });
  if (searchQuery.trim()) {
    params.set('q', searchQuery.trim());
  }

  const listData = await gmailFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    accessToken
  );

  const refs = listData.messages ?? [];
  if (refs.length === 0) return [];

  const detailed = await Promise.all(
    refs.map((ref) =>
      gmailFetch<GmailMessageResponse>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
        accessToken
      )
    )
  );

  return detailed.map((msg) => {
    const headers = msg.payload?.headers;
    const from = getHeader(headers, 'From') || 'Unknown sender';
    const replyToHeader = getHeader(headers, 'Reply-To');
    const subject = getHeader(headers, 'Subject') || '(No subject)';
    const date = formatShortDate(getHeader(headers, 'Date'));
    const messageIdHeader = getHeader(headers, 'Message-ID');
    const bodyText = extractBodyFromPayload(msg.payload) || msg.snippet || '';

    return {
      id: msg.id,
      threadId: msg.threadId,
      from,
      replyToEmail: extractEmailAddress(replyToHeader || from),
      subject,
      date,
      messageIdHeader,
      snippet: msg.snippet ?? '',
      bodyText: bodyText.slice(0, 4000),
      unread: Boolean(msg.labelIds?.includes('UNREAD')),
    };
  });
}

export async function sendGmailReply(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    body: string;
    threadId?: string;
    inReplyTo?: string;
  }
): Promise<{ id: string; threadId: string }> {
  const raw = buildReplyRawMessage(params);
  return gmailFetch<{ id: string; threadId: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        raw,
        ...(params.threadId ? { threadId: params.threadId } : {}),
      }),
    }
  );
}

export async function createGmailDraft(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    body: string;
    threadId?: string;
    inReplyTo?: string;
  }
): Promise<{ id: string }> {
  const raw = buildReplyRawMessage(params);
  return gmailFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        message: {
          raw,
          ...(params.threadId ? { threadId: params.threadId } : {}),
        },
      }),
    }
  );
}
