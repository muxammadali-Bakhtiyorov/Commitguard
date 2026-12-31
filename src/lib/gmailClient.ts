import type { AppLang } from '../shared/types.ts';
import { tr } from './i18n.tsx';

export class GmailAuthError extends Error {
  constructor(
    message = 'Gmail access expired. Please reconnect your mailbox.'
  ) {
    super(message);
    this.name = 'GmailAuthError';
  }
}

export type EmailPriorityLevel = 'high' | 'normal' | 'low';

export interface GmailMessageItem {
  id: string;
  threadId: string;
  from: string;
  replyToEmail: string;
  subject: string;
  date: string;
  internalDateMs: number;
  messageIdHeader: string;
  snippet: string;
  bodyText: string;
  unread: boolean;
  important: boolean;
  starred: boolean;
  priority: EmailPriorityLevel;
  priorityScore: number;
  priorityReason: string | null;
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
  internalDate?: string;
  labelIds?: string[];
  snippet?: string;
  payload?: {
    mimeType?: string;
    headers?: GmailHeader[];
    body?: { data?: string };
    parts?: GmailPart[];
  };
}

const HIGH_SIGNAL_TERMS = [
  'urgent',
  'asap',
  'deadline',
  'rush',
  'refund',
  'invoice',
  'payment',
  'quote',
  'pricing',
  'budget',
  'contract',
  'proposal',
  'scope',
  'deliver',
  'approve',
  'sla',
  'friday',
  'today',
  'tomorrow',
  'срочно',
  'дедлайн',
  'возврат',
  'счет',
  'оплата',
  'бюджет',
  'договор',
  'согласование',
  'пятница',
  'сегодня',
  'завтра',
  'цена',
  'стоимость',
];

function scoreMessageImportance(
  params: {
    labelIds: string[];
    from: string;
    subject: string;
    snippet: string;
  },
  lang: AppLang = 'en'
): { priority: EmailPriorityLevel; score: number; reason: string | null } {
  const labels = params.labelIds;
  const unread = labels.includes('UNREAD');
  const important = labels.includes('IMPORTANT');
  const starred = labels.includes('STARRED');
  const isPromoOrSocial =
    labels.includes('CATEGORY_PROMOTIONS') ||
    labels.includes('CATEGORY_SOCIAL') ||
    labels.includes('CATEGORY_FORUMS');

  const combinedText = `${params.subject} ${params.snippet}`.toLowerCase();
  const isAutomated =
    /no-?reply|noreply|notifications@|newsletter|digest|mailer-daemon/i.test(params.from);

  let score = 0;
  const reasons: string[] = [];

  if (starred) {
    score += 45;
    reasons.push(tr(lang, { en: 'Starred', ru: 'Со звездочкой', uz: 'Yulduzchali' }));
  }
  if (important) {
    score += 30;
    reasons.push(tr(lang, { en: 'Marked Important', ru: 'Отмечено важным', uz: 'Muhim belgilangan' }));
  }
  if (unread) {
    score += 20;
    if (!isPromoOrSocial && !isAutomated) {
      reasons.push(tr(lang, { en: 'Unread', ru: 'Непрочитанное', uz: 'O‘qilmagan' }));
    }
  }

  let keywordHits = 0;
  for (const term of HIGH_SIGNAL_TERMS) {
    if (combinedText.includes(term)) {
      keywordHits += 1;
    }
  }
  if (keywordHits > 0) {
    score += Math.min(35, keywordHits * 15);
    reasons.push(
      tr(lang, {
        en: 'Action / commitment signal',
        ru: 'Требует решения или условий',
        uz: 'Qaror yoki shart talab qiladi',
      })
    );
  }

  if (isPromoOrSocial) {
    score -= 40;
  }
  if (isAutomated) {
    score -= 25;
  }

  const priority: EmailPriorityLevel =
    score >= 40 ? 'high' : score >= 10 ? 'normal' : 'low';

  return {
    priority,
    score,
    reason: reasons.length > 0 && priority === 'high' ? reasons[0] : null,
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

function formatShortDate(dateHeader: string, lang: AppLang = 'en'): string {
  if (!dateHeader) return '';
  const parsed = new Date(dateHeader);
  if (Number.isNaN(parsed.getTime())) return dateHeader;
  const locale = lang === 'ru' ? 'ru-RU' : lang === 'uz' ? 'uz-UZ' : 'en-US';
  return parsed.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
  });
}

function sanitizeHeaderValue(value: string): string {
  // Strip CR, LF, NUL and ASCII control characters to prevent header injection
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\x00-\x1f\x7f]+/g, ' ').trim();
}

function encodeMimeSubject(subject: string): string {
  const clean = sanitizeHeaderValue(subject).slice(0, 240);
  if (!/[^\x20-\x7e]/.test(clean)) return clean;
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function buildReplyRawMessage(params: {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
}): string {
  const cleanTo = sanitizeHeaderValue(params.to);
  if (!OUTREACH_EMAIL_REGEX.test(cleanTo)) {
    throw new Error('Valid recipient email address is required.');
  }
  const rawSubject = sanitizeHeaderValue(params.subject || 'Client reply');
  const replySubject = /^re:/i.test(rawSubject) ? rawSubject : `Re: ${rawSubject}`;
  const cleanReplyTo = sanitizeHeaderValue(params.inReplyTo || '').slice(0, 240);

  const headers = [
    `To: ${cleanTo}`,
    `Subject: ${encodeMimeSubject(replySubject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
  ];

  if (cleanReplyTo) {
    headers.push(`In-Reply-To: ${cleanReplyTo}`);
    headers.push(`References: ${cleanReplyTo}`);
  }

  const mimeMessage = `${headers.join('\r\n')}\r\n\r\n${params.body.slice(0, 50_000)}`;
  return encodeBase64Url(mimeMessage);
}

async function gmailFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit,
  lang: AppLang = 'en'
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new GmailAuthError(
      tr(lang, {
        en: 'Gmail access expired. Please reconnect your mailbox.',
        ru: 'Доступ к Gmail истек. Подключите почту заново.',
        uz: 'Gmail ruxsati muddati tugadi. Pochtani qayta ulang.',
      })
    );
  }

  const data = await res.json();
  if (!res.ok) {
    const errMsg =
      (data as { error?: { message?: string } })?.error?.message ||
      tr(lang, {
        en: 'Gmail request failed.',
        ru: 'Не удалось выполнить запрос к Gmail.',
        uz: 'Gmail so‘rovini bajarib bo‘lmadi.',
      });
    throw new Error(errMsg);
  }

  return data as T;
}

export async function listInboxMessages(
  accessToken: string,
  searchQuery = '',
  maxResults = 18,
  lang: AppLang = 'en'
): Promise<GmailMessageItem[]> {
  const safeMax = Math.max(1, Math.min(50, Math.round(maxResults || 18)));
  const params = new URLSearchParams({
    labelIds: 'INBOX',
    maxResults: String(safeMax),
  });
  if (searchQuery.trim()) {
    params.set('q', searchQuery.trim().slice(0, 200));
  }

  const listData = await gmailFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    accessToken,
    undefined,
    lang
  );

  const refs = listData.messages ?? [];
  if (refs.length === 0) return [];

  const detailed = await Promise.all(
    refs.map((ref) =>
      gmailFetch<GmailMessageResponse>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
        accessToken,
        undefined,
        lang
      )
    )
  );

  return detailed.map((msg) => {
    const headers = msg.payload?.headers;
    const labels = msg.labelIds ?? [];
    const from =
      getHeader(headers, 'From') ||
      tr(lang, {
        en: 'Unknown sender',
        ru: 'Неизвестный отправитель',
        uz: 'Noma’lum yuboruvchi',
      });
    const replyToHeader = getHeader(headers, 'Reply-To');
    const subject =
      getHeader(headers, 'Subject') ||
      tr(lang, { en: '(No subject)', ru: '(Без темы)', uz: '(Mavzusiz)' });
    const date = formatShortDate(getHeader(headers, 'Date'), lang);
    const messageIdHeader = getHeader(headers, 'Message-ID');
    const bodyText = extractBodyFromPayload(msg.payload) || msg.snippet || '';
    const snippet = msg.snippet ?? '';

    const scored = scoreMessageImportance(
      {
        labelIds: labels,
        from,
        subject,
        snippet,
      },
      lang
    );

    return {
      id: msg.id,
      threadId: msg.threadId,
      from,
      replyToEmail: extractEmailAddress(replyToHeader || from),
      subject,
      date,
      internalDateMs: Number(msg.internalDate || 0),
      messageIdHeader,
      snippet,
      bodyText: bodyText.slice(0, 4000),
      unread: labels.includes('UNREAD'),
      important: labels.includes('IMPORTANT'),
      starred: labels.includes('STARRED'),
      priority: scored.priority,
      priorityScore: scored.score,
      priorityReason: scored.reason,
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
  },
  lang: AppLang = 'en'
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
    },
    lang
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
  },
  lang: AppLang = 'en'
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
    },
    lang
  );
}

const OUTREACH_EMAIL_REGEX = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

function buildOutreachRawMessage(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const cleanTo = sanitizeHeaderValue(params.to);
  if (!OUTREACH_EMAIL_REGEX.test(cleanTo)) {
    throw new Error('Valid recipient email address is required.');
  }
  const cleanSubject = sanitizeHeaderValue(params.subject || 'Quick question').replace(/^re:\s*/i, '').trim() || 'Quick question';
  const headers = [
    `To: ${cleanTo}`,
    `Subject: ${encodeMimeSubject(cleanSubject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
  ];
  const mimeMessage = `${headers.join('\r\n')}\r\n\r\n${params.body.trim().slice(0, 50_000)}`;
  return encodeBase64Url(mimeMessage);
}

export async function sendGmailOutreach(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    body: string;
  },
  lang: AppLang = 'en'
): Promise<{ id: string; threadId: string }> {
  const raw = buildOutreachRawMessage(params);
  return gmailFetch<{ id: string; threadId: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ raw }),
    },
    lang
  );
}

export async function createGmailOutreachDraft(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    body: string;
  },
  lang: AppLang = 'en'
): Promise<{ id: string }> {
  const raw = buildOutreachRawMessage(params);
  return gmailFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        message: { raw },
      }),
    },
    lang
  );
}

