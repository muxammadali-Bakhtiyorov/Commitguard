import dns from 'node:dns/promises';
import net from 'node:net';
import type { OutreachLead } from '../shared/types.ts';

export interface FreeSearchFinding {
  title: string;
  url: string;
  snippet: string;
  authorName?: string;
  institution?: string;
  topics?: string;
  email?: string;
  emailSourceUrl?: string;
  emailSourceTitle?: string;
  source: 'openalex' | 'duckduckgo';
}

const STOP_WORDS = new Set([
  'yo', 'hey', 'hi', 'hello', 'please', 'pls', 'can', 'could', 'would', 'you', 'u',
  'me', 'my', 'i', 'im', 'we', 'us', 'our', 'them', 'their', 'they', 'find', 'get',
  'give', 'show', 'list', 'search', 'look', 'looking', 'help', 'out', 'with', 'for',
  'from', 'into', 'about', 'that', 'this', 'these', 'those', 'who', 'whom', 'what',
  'where', 'when', 'which', 'are', 'is', 'was', 'were', 'be', 'been', 'being', 'have',
  'has', 'had', 'do', 'does', 'did', 'will', 'shall', 'may', 'might', 'must', 'want',
  'need', 'like', 'join', 'ask', 'write', 'email', 'emails', 'mail', 'cold', 'reach',
  'contact', 'contacts', 'people', 'person', 'some', 'any', 'all', 'one', 'two',
  'three', 'four', 'five', 'six', 'seven', 'eight', 'currently', 'working', 'work',
  'popular', 'good', 'best', 'top', 'active', 'real', 'public', 'if', 'and', 'or',
  'but', 'not', 'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'by', 'as', 'up',
  'through', 'via', 'using', 'professor', 'professors', 'prof', 'research', 'researcher',
  'researchers', 'university', 'universities', 'lab', 'labs', 'faculty', 'student',
  'students', 'opportunity', 'collaboration', 'project', 'projects', 'something',
  'найди', 'мне', 'профессоров', 'университет', 'исследовани', 'помочь', 'напиши',
  'menga', 'professor', 'universitet', 'tadqiqot', 'yordam', 'xat', 'yoz',
]);

const NON_PERSON_NAME_REGEX =
  /\b(team|group|lab|labs|consortium|collaboration|committee|council|department|university|institute|center|centre|network|foundation|initiative|project|society|association|board|staff|editorial|editors|authors|organization|company|google|microsoft|openai|meta|deepmind|nvidia|amazon|apple|ibm|robotics)\b/i;

const EMAIL_EXTRACT_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const MAILTO_REGEX = /mailto:([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi;
// Matches common light obfuscations on faculty/personal pages including multi-dot subdomains:
// e.g. "jdoe [at] cs [dot] stanford [dot] edu", "jdoe (at) mit.edu", "jdoe{at}ox{dot}ac{dot}uk"
const OBFUSCATED_EMAIL_REGEX =
  /\b([A-Z0-9._%+-]{2,40})\s{0,3}(?:\[\s{0,2}at\s{0,2}\]|\(\s{0,2}at\s{0,2}\)|\{\s{0,2}at\s{0,2}\}|<\s{0,2}at\s{0,2}>|\s+AT\s+|\s+at\s+)\s{0,3}([A-Z0-9.-]{2,40}(?:\s{0,3}(?:\[\s{0,2}dot\s{0,2}\]|\(\s{0,2}dot\s{0,2}\)|\{\s{0,2}dot\s{0,2}\}|\s+dot\s+|\.)\s{0,3}[A-Z0-9-]{2,30}){1,4})\b/gi;

const IGNORED_EMAIL_PREFIX_REGEX =
  /^(no-?reply|donotreply|support|privacy|legal|press|media|security|abuse|webmaster|postmaster|billing|sales|jobs|careers|help|info|hello|office|admissions|registrar|news|editor|editorial|permissions|feedback|copyright|communications|admin|general|inquiries|enquiry|contact|service|accessibility|it-?help|helpdesk|team|hr|marketing|compliance|dpo|gdpr|orders|returns|reception)@/i;

const IGNORED_EMAIL_DOMAIN_REGEX =
  /(example\.|sentry\.io|w3\.org|schema\.org|duckduckgo\.com|bing\.com|microsoft\.com|googleusercontent\.com|gstatic\.com|wikimedia\.org|orcid\.org|openalex\.org|doi\.org|springer\.com|elsevier\.com|wiley\.com|nature\.com|pubmed\.ncbi|semanticscholar\.org|researchgate\.net|linkedin\.com|facebook\.com|twitter\.com|x\.com|youtube\.com|instagram\.com|cookiebot|cloudflare|jsdelivr|googleapis|noreply\.github\.com|users\.noreply\.github\.com)/i;

// Skip login-walled / JS-only / aggregator pages for direct HTML fetch (still searched via snippets!)
const SKIP_FETCH_DOMAIN_REGEX =
  /(linkedin\.com|facebook\.com|instagram\.com|twitter\.com|x\.com|youtube\.com|reddit\.com|scholar\.google\.|researchgate\.net|sciencedirect\.com|springer\.com|elsevier\.com|wiley\.com|nature\.com|doi\.org|orcid\.org|openalex\.org)/i;

export function isLikelyPersonName(name: string): boolean {
  const clean = name.trim();
  if (clean.length < 4 || clean.length > 80) return false;
  if (NON_PERSON_NAME_REGEX.test(clean)) return false;
  if (/\d/.test(clean)) return false;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length < 2 || parts.length > 5) return false;
  return true;
}

export function isAcademicPrompt(prompt: string): boolean {
  return /professor|professors|\bprof\b|faculty|researcher|research|university|universities|lab\b|phd|postdoc|academic|scientist|scholar|профессор|исследован|университет|лаборатор|professorlar|tadqiqot|universitet/i.test(
    prompt
  );
}

export function extractSearchKeywords(prompt: string, maxWords = 5): string {
  const words = prompt
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  const unique: string[] = [];
  for (const w of words) {
    if (!unique.includes(w)) unique.push(w);
    if (unique.length >= maxWords) break;
  }
  return unique.join(' ').trim();
}

function safePublicUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Strictly validates a URL before our server fetches it for public email extraction.
 * Blocks non-HTTPS, credentials, IP literals, localhost, and internal domains.
 */
function isPrivateIpAddress(address: string): boolean {
  const lower = address.toLowerCase().trim();
  if (!lower) return true;
  if (lower.startsWith('::ffff:')) {
    return isPrivateIpAddress(lower.slice(7));
  }
  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (ipType === 6) {
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

async function resolvesOnlyToPublicIps(hostname: string): Promise<boolean> {
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) return false;
    return records.every((rec) => !isPrivateIpAddress(rec.address));
  } catch {
    return false;
  }
}

function safeFetchableHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.')) return null;
  if (
    host === 'localhost' ||
    host.endsWith('.internal') ||
    host.endsWith('.local') ||
    host.endsWith('.arpa') ||
    net.isIP(host) !== 0 ||
    host.includes(':')
  ) {
    return null;
  }
  if (SKIP_FETCH_DOMAIN_REGEX.test(host)) return null;
  if (/\.(pdf|zip|doc|docx|ppt|pptx|png|jpg|jpeg|svg|mp4)$/i.test(parsed.pathname)) {
    return null;
  }
  return parsed.toString();
}

function decodeHtmlEntities(input: string, stripTags = true): string {
  const decoded = input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#64;|&#x40;/gi, '@')
    .replace(/&#46;|&#x2e;/gi, '.')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCharCode(code) : ' ';
    })
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number.parseInt(n, 10);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCharCode(code) : ' ';
    });
  return (stripTags ? decoded.replace(/<[^>]+>/g, ' ') : decoded).replace(/\s+/g, ' ').trim();
}

function unwrapDuckDuckGoUrl(rawHref: string): string {
  const clean = decodeHtmlEntities(rawHref);
  if (clean.startsWith('//')) {
    try {
      const parsed = new URL(`https:${clean}`);
      const uddg = parsed.searchParams.get('uddg');
      if (uddg) return safePublicUrl(uddg);
      return safePublicUrl(parsed.toString());
    } catch {
      return '';
    }
  }
  if (clean.startsWith('/l/?')) {
    try {
      const parsed = new URL(`https://duckduckgo.com${clean}`);
      const uddg = parsed.searchParams.get('uddg');
      if (uddg) return safePublicUrl(uddg);
    } catch {
      return '';
    }
  }
  return safePublicUrl(clean);
}

function collectCandidateEmails(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string) => {
    const email = raw
      .split('?')[0]
      .replace(/[.,;:)>\]"'<]+$/g, '')
      .replace(/^mailto:/i, '')
      .replace(/\s+/g, '')
      .trim()
      .toLowerCase();
    if (!email || email.length < 6 || email.length > 120 || seen.has(email)) return;
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return;
    if (IGNORED_EMAIL_PREFIX_REGEX.test(email)) return;
    if (IGNORED_EMAIL_DOMAIN_REGEX.test(email)) return;
    if (/\.(png|jpg|jpeg|gif|svg|webp|css|js|ico|woff|woff2)$/i.test(email)) return;
    seen.add(email);
    out.push(email);
  };

  let m: RegExpExecArray | null;
  MAILTO_REGEX.lastIndex = 0;
  while ((m = MAILTO_REGEX.exec(text)) !== null) {
    add(m[1]);
  }
  const plainMatches = text.match(EMAIL_EXTRACT_REGEX) ?? [];
  for (const raw of plainMatches) add(raw);

  OBFUSCATED_EMAIL_REGEX.lastIndex = 0;
  while ((m = OBFUSCATED_EMAIL_REGEX.exec(text)) !== null) {
    const local = m[1].trim();
    const host = m[2]
      .replace(/\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\)|\{\s*dot\s*\}|\s+dot\s+)\s*/gi, '.')
      .replace(/\.+/g, '.')
      .replace(/^\.|\.$/g, '')
      .trim();
    if (local && host.includes('.')) {
      add(`${local}@${host}`);
    }
  }

  return out;
}

function normalizeAsciiToken(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\s]/gu, ' ');
}

function normalizeExcludeName(raw: string): string {
  return normalizeAsciiToken(raw).replace(/\s+/g, ' ').trim();
}

function normalizeExcludeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.toLowerCase().replace(/\/+$/, '');
    return `${host}${path}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, '');
  }
}

function pickBestEmailFromText(text: string, personName: string, institution?: string): string {
  const candidates = collectCandidateEmails(text);
  if (candidates.length === 0) return '';

  const nameTokens = normalizeAsciiToken(personName)
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const lastName = nameTokens[nameTokens.length - 1] || '';
  const firstName = nameTokens[0] || '';
  const firstInitial = firstName[0] || '';
  const lastInitial = lastName[0] || '';

  const orgTokens = normalizeAsciiToken(institution || '')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !/university|college|institute|school|department|center|centre|national|state|the|and|for/.test(t));

  const scored: Array<{ email: string; score: number }> = [];
  for (const email of candidates) {
    const [local = '', domain = ''] = email.split('@');
    const localClean = local.replace(/[._+-]/g, '');
    let score = 0;
    const isAcademicDomain = /\.edu\b|\.ac\.[a-z]{2}\b|\.edu\.[a-z]{2}\b|\.ch$|\.de$|\.fr$|\.nl$|\.se$|\.jp$|\.ca$|\.uk$|\.cn$|\.au$|\.sg$/.test(domain);
    const isPersonalWebmail = /^(gmail|outlook|hotmail|proton|protonmail|icloud|yahoo|me|pm)\./.test(domain);
    if (isAcademicDomain) score += 3;
    if (lastName.length >= 3 && localClean.includes(lastName)) score += 6;
    if (firstName.length >= 3 && localClean.includes(firstName)) score += 4;
    if (firstInitial && lastName.length >= 3 && (localClean.startsWith(firstInitial + lastName) || localClean.startsWith(lastName + firstInitial))) {
      score += 4;
    }
    if (lastInitial && firstName.length >= 3 && localClean.startsWith(firstName + lastInitial)) {
      score += 2;
    }
    if (orgTokens.some((tok) => domain.includes(tok))) score += 2;
    // Be slightly stricter with generic webmail so we don't grab a random comment author's Gmail
    if (isPersonalWebmail && !(lastName.length >= 3 && localClean.includes(lastName))) {
      score -= 4;
    }
    scored.push({ email, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored[0].score >= 5 ? scored[0].email : '';
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readLimitedText(res: Response, maxBytes = 280_000): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return (await res.text()).slice(0, maxBytes);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  const merged = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const c of chunks) {
    const take = Math.min(c.byteLength, merged.byteLength - offset);
    if (take <= 0) break;
    merged.set(c.subarray(0, take), offset);
    offset += take;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

/**
 * SSRF-safe HTTPS fetch following up to 2 redirects while re-validating every hop.
 */
async function safeFetchPageResponse(rawUrl: string, timeoutMs = 5500): Promise<Response | null> {
  let currentUrl = safeFetchableHttpsUrl(rawUrl);
  if (!currentUrl) return null;

  for (let hop = 0; hop <= 2; hop += 1) {
    let parsedHop: URL;
    try {
      parsedHop = new URL(currentUrl);
    } catch {
      return null;
    }
    const isPublicDns = await resolvesOnlyToPublicIps(parsedHop.hostname);
    if (!isPublicDns) return null;

    const res = await fetchWithTimeout(
      currentUrl,
      {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'text/html,text/plain;q=0.8',
          'User-Agent': 'Mozilla/5.0 (compatible; CommitGuard/1.0)',
        },
      },
      timeoutMs
    );

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc || hop === 2) return null;
      let resolved: string;
      try {
        resolved = new URL(loc, currentUrl).toString();
      } catch {
        return null;
      }
      const nextSafe = safeFetchableHttpsUrl(resolved);
      if (!nextSafe) return null;
      currentUrl = nextSafe;
      continue;
    }

    return res.ok ? res : null;
  }
  return null;
}

async function fetchPageForEmail(
  rawUrl: string,
  personName: string,
  institution?: string
): Promise<string> {
  try {
    const res = await safeFetchPageResponse(rawUrl, 5500);
    if (!res) return '';
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html') && !ct.includes('text/plain') && !ct.includes('application/xhtml')) {
      return '';
    }
    const rawHtml = await readLimitedText(res, 280_000);
    const decodedAttrs = decodeHtmlEntities(rawHtml, false);
    const mailtoHits = Array.from(decodedAttrs.matchAll(MAILTO_REGEX)).map((m) => m[0]).join(' ');
    const dataEmailHits = Array.from(
      decodedAttrs.matchAll(/(?:data-email|data-mail|aria-label)\s*=\s*["']([^"']{5,160})["']/gi)
    )
      .map((m) => m[1])
      .join(' ');
    const cleanedText = decodeHtmlEntities(rawHtml, true);
    return pickBestEmailFromText(`${mailtoHits} ${dataEmailHits} ${cleanedText}`, personName, institution);
  } catch {
    return '';
  }
}

/**
 * Free, zero-API-key academic lookup via OpenAlex API.
 * Filters out teams/groups so only real researchers and professors are returned.
 */
export async function searchOpenAlexAuthors(
  topicQuery: string,
  maxResults = 6,
  excludeNames: string[] = [],
  excludeUrls: string[] = []
): Promise<FreeSearchFinding[]> {
  const cleanTopic = topicQuery.trim();
  const searchTerm = cleanTopic || 'computational science simulation';
  const excludedNameSet = new Set(excludeNames.map(normalizeExcludeName).filter(Boolean));
  const excludedUrlSet = new Set(excludeUrls.map(normalizeExcludeUrl).filter(Boolean));
  const url = new URL('https://api.openalex.org/works');
  url.searchParams.set('search', searchTerm);
  url.searchParams.set('filter', 'from_publication_date:2023-01-01');
  url.searchParams.set('sort', 'cited_by_count:desc');
  url.searchParams.set(
    'per-page',
    String(Math.min(50, Math.max(15, maxResults * 4 + excludedNameSet.size)))
  );

  try {
    const res = await fetchWithTimeout(
      url.toString(),
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CommitGuard/1.0',
        },
      },
      8500
    );
    if (!res.ok) return [];

    const data = (await res.json()) as {
      results?: Array<{
        title?: string;
        publication_year?: number;
        doi?: string;
        primary_location?: { landing_page_url?: string };
        primary_topic?: { display_name?: string };
        authorships?: Array<{
          author_position?: string;
          author?: { id?: string; display_name?: string; orcid?: string };
          institutions?: Array<{ display_name?: string; type?: string; homepage_url?: string }>;
        }>;
      }>;
    };

    const findings: FreeSearchFinding[] = [];
    const seenAuthors = new Set<string>();

    for (const work of data.results ?? []) {
      const authorships = Array.isArray(work.authorships) ? work.authorships : [];
      const ordered = [...authorships].sort((a, b) => {
        const score = (x: typeof a) => {
          const isEdu = (x.institutions ?? []).some((i) => i.type === 'education');
          return (isEdu ? 4 : 0) + (x.author_position === 'last' ? 2 : x.author_position === 'first' ? 1 : 0);
        };
        return score(b) - score(a);
      });

      for (const a of ordered) {
        const authorName = (a.author?.display_name || '').trim();
        if (!isLikelyPersonName(authorName)) continue;
        const eduInst =
          (a.institutions ?? []).find((i) => i.type === 'education') ??
          (a.institutions ?? [])[0];
        if (!eduInst?.display_name) continue;
        if (eduInst.type === 'company' && /google|microsoft|meta|openai|nvidia|amazon/i.test(eduInst.display_name)) {
          continue;
        }
        const dedupeKey = normalizeExcludeName(authorName) || authorName.toLowerCase();
        if (seenAuthors.has(dedupeKey) || excludedNameSet.has(dedupeKey)) continue;

        const paperUrl =
          safePublicUrl(work.primary_location?.landing_page_url) ||
          safePublicUrl(a.author?.orcid) ||
          safePublicUrl(work.doi) ||
          safePublicUrl(a.author?.id) ||
          safePublicUrl(eduInst.homepage_url);
        if (!paperUrl) continue;
        if (excludedUrlSet.has(normalizeExcludeUrl(paperUrl))) continue;
        seenAuthors.add(dedupeKey);

        const topic = (work.primary_topic?.display_name || cleanTopic).trim();
        const paperTitle = (work.title || '').replace(/\s+/g, ' ').trim().slice(0, 140);
        const year = work.publication_year ? ` (${work.publication_year})` : '';

        findings.push({
          title: `${authorName} — ${eduInst.display_name}`.slice(0, 140),
          url: paperUrl,
          authorName,
          institution: eduInst.display_name,
          topics: topic,
          snippet: `Researcher at ${eduInst.display_name}. Topic: ${topic}. Recent work${year}: ${paperTitle}.`,
          source: 'openalex',
        });

        break;
      }

      if (findings.length >= maxResults) break;
    }

    return findings;
  } catch {
    return [];
  }
}

/**
 * Free, zero-API-key web search via DuckDuckGo HTML endpoint.
 */
export async function searchDuckDuckGoHtml(
  query: string,
  maxResults = 8
): Promise<FreeSearchFinding[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  try {
    const body = new URLSearchParams({ q: cleanQuery });
    const res = await fetchWithTimeout(
      'https://html.duckduckgo.com/html/',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'text/html',
          'User-Agent': 'Mozilla/5.0 (compatible; CommitGuard/1.0)',
        },
        body: body.toString(),
      },
      7500
    );
    if (!res.ok) return [];
    const html = await readLimitedText(res, 600_000);
    const findings: FreeSearchFinding[] = [];
    const seenUrls = new Set<string>();

    const blockRegex = /<div[^>]*class="[^"]*result__body[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(html)) !== null && findings.length < maxResults) {
      const block = match[1];
      const linkMatch = block.match(/<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch) continue;
      const url = unwrapDuckDuckGoUrl(linkMatch[1]);
      if (!url || seenUrls.has(url)) continue;
      const title = decodeHtmlEntities(linkMatch[2]).slice(0, 150);
      const snippetMatch =
        block.match(/<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i) ??
        block.match(/<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      const snippet = decodeHtmlEntities(snippetMatch?.[1] || '').slice(0, 360);
      if (!title) continue;
      seenUrls.add(url);
      findings.push({
        title,
        url,
        snippet: snippet || title,
        source: 'duckduckgo',
      });
    }

    return findings;
  } catch {
    return [];
  }
}

/**
 * Fallback search via DuckDuckGo Lite when HTML endpoint returns no results.
 */
async function searchDuckDuckGoLite(
  query: string,
  maxResults = 6
): Promise<FreeSearchFinding[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  try {
    const body = new URLSearchParams({ q: cleanQuery });
    const res = await fetchWithTimeout(
      'https://lite.duckduckgo.com/lite/',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'text/html',
          'User-Agent': 'Mozilla/5.0 (compatible; CommitGuard/1.0)',
        },
        body: body.toString(),
      },
      6500
    );
    if (!res.ok) return [];
    const html = await readLimitedText(res, 450_000);
    const findings: FreeSearchFinding[] = [];
    const seenUrls = new Set<string>();

    const linkRegex = /<a[^>]*class=['"]result-link['"][^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
    const snippets = Array.from(
      html.matchAll(/<td[^>]*class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi)
    ).map((m) => decodeHtmlEntities(m[1]).slice(0, 360));

    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = linkRegex.exec(html)) !== null && findings.length < maxResults) {
      const url = unwrapDuckDuckGoUrl(match[1]);
      const title = decodeHtmlEntities(match[2]).slice(0, 150);
      const snippet = snippets[idx] || title;
      idx += 1;
      if (!url || !title || seenUrls.has(url)) continue;
      seenUrls.add(url);
      findings.push({ title, url, snippet, source: 'duckduckgo' });
    }
    return findings;
  } catch {
    return [];
  }
}

/**
 * Fallback search via public Bing HTML snippets (catches indexed LinkedIn/faculty/GitHub mentions).
 */
async function searchBingSnippets(
  query: string,
  maxResults = 6
): Promise<FreeSearchFinding[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  try {
    const url = new URL('https://www.bing.com/search');
    url.searchParams.set('q', cleanQuery);
    const res = await fetchWithTimeout(
      url.toString(),
      {
        method: 'GET',
        headers: {
          Accept: 'text/html',
          'User-Agent': 'Mozilla/5.0 (compatible; CommitGuard/1.0)',
        },
      },
      6500
    );
    if (!res.ok) return [];
    const html = await readLimitedText(res, 600_000);
    const findings: FreeSearchFinding[] = [];
    const seenUrls = new Set<string>();

    const itemRegex = /<li[^>]*class="[^"]*b_algo[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(html)) !== null && findings.length < maxResults) {
      const block = match[1];
      const linkMatch = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch) continue;
      const targetUrl = safePublicUrl(decodeHtmlEntities(linkMatch[1], false));
      if (!targetUrl || seenUrls.has(targetUrl)) continue;
      const title = decodeHtmlEntities(linkMatch[2]).slice(0, 150);
      const snippetMatch =
        block.match(/<div[^>]*class="[^"]*b_caption[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) ??
        block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      const snippet = decodeHtmlEntities(snippetMatch?.[1] || '').slice(0, 360);
      if (!title) continue;
      seenUrls.add(targetUrl);
      findings.push({
        title,
        url: targetUrl,
        snippet: snippet || title,
        source: 'duckduckgo',
      });
    }
    return findings;
  } catch {
    return [];
  }
}

async function searchWebSnippets(query: string, maxResults = 6): Promise<FreeSearchFinding[]> {
  const primary = await searchDuckDuckGoHtml(query, maxResults);
  if (primary.length > 0) return primary;
  const lite = await searchDuckDuckGoLite(query, maxResults);
  if (lite.length > 0) return lite;
  return searchBingSnippets(query, maxResults);
}

/**
 * Free Europe PMC lookup: returns real published corresponding-author emails from JSON affiliations.
 */
async function lookupEmailInEuropePmc(
  name: string,
  institution?: string
): Promise<{ email: string; sourceUrl: string; sourceTitle: string } | null> {
  try {
    const tokens = normalizeAsciiToken(name).split(/\s+/).filter((t) => t.length >= 2);
    if (tokens.length < 2) return null;
    const query = `AUTH:"${name}"`;
    const url = new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
    url.searchParams.set('query', query);
    url.searchParams.set('format', 'json');
    url.searchParams.set('resultType', 'core');
    url.searchParams.set('pageSize', '6');

    const res = await fetchWithTimeout(
      url.toString(),
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CommitGuard/1.0',
        },
      },
      6000
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      resultList?: {
        result?: Array<{
          id?: string;
          source?: string;
          title?: string;
          doi?: string;
          authorList?: {
            author?: Array<{
              fullName?: string;
              firstName?: string;
              lastName?: string;
              authorAffiliationDetailsList?: {
                authorAffiliation?: Array<{ affiliation?: string }>;
              };
            }>;
          };
        }>;
      };
    };

    const lastName = tokens[tokens.length - 1];
    for (const paper of data.resultList?.result ?? []) {
      for (const author of paper.authorList?.author ?? []) {
        const authorFull = normalizeAsciiToken(`${author.fullName || ''} ${author.firstName || ''} ${author.lastName || ''}`);
        if (!authorFull.includes(lastName)) continue;
        const affText = (author.authorAffiliationDetailsList?.authorAffiliation ?? [])
          .map((a) => a.affiliation || '')
          .join(' ');
        if (!affText.includes('@')) continue;
        const email = pickBestEmailFromText(affText, name, institution);
        if (email) {
          const sourceUrl = paper.doi
            ? `https://doi.org/${paper.doi}`
            : paper.id && paper.source
              ? `https://europepmc.org/article/${paper.source}/${paper.id}`
              : 'https://europepmc.org/';
          return {
            email,
            sourceUrl,
            sourceTitle: (paper.title || `${name} — Europe PMC`).slice(0, 140),
          };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Free GitHub public profile email lookup (only returns emails users publicly publish on their profile).
 */
async function lookupEmailInGitHub(
  name: string,
  institution?: string
): Promise<{ email: string; sourceUrl: string; sourceTitle: string } | null> {
  try {
    const searchUrl = new URL('https://api.github.com/search/users');
    searchUrl.searchParams.set('q', `${name} in:name`);
    searchUrl.searchParams.set('per_page', '3');
    const searchRes = await fetchWithTimeout(
      searchUrl.toString(),
      {
        method: 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'CommitGuard/1.0',
        },
      },
      4500
    );
    if (!searchRes.ok) return null;
    const searchData = (await searchRes.json()) as {
      items?: Array<{ login?: string; html_url?: string }>;
    };
    const items = searchData.items ?? [];
    if (items.length === 0) return null;

    const nameNorm = normalizeAsciiToken(name).trim();
    const orgTokens = normalizeAsciiToken(institution || '')
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !/university|college|institute|school|department|center|centre/.test(t));

    for (const item of items.slice(0, 3)) {
      if (!item.login) continue;
      const profileRes = await fetchWithTimeout(
        `https://api.github.com/users/${encodeURIComponent(item.login)}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'CommitGuard/1.0',
          },
        },
        4500
      );
      if (!profileRes.ok) continue;
      const profile = (await profileRes.json()) as {
        name?: string;
        email?: string | null;
        company?: string | null;
        bio?: string | null;
        blog?: string | null;
        html_url?: string;
      };
      const pName = normalizeAsciiToken(profile.name || '').trim();
      if (!pName || !nameNorm.split(' ').every((tok) => pName.includes(tok))) continue;
      const context = `${profile.company || ''} ${profile.bio || ''}`.toLowerCase();
      if (orgTokens.length > 0 && context.trim() && !orgTokens.some((tok) => context.includes(tok))) {
        // Skip ambiguous namesake if their listed bio/company clearly doesn't match
        continue;
      }
      if (profile.email && pickBestEmailFromText(profile.email, name, institution)) {
        return {
          email: profile.email.trim().toLowerCase(),
          sourceUrl: profile.html_url || item.html_url || `https://github.com/${item.login}`,
          sourceTitle: `${profile.name || item.login} — GitHub`,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Looks up a real publicly listed email address across:
 * 1. The contact's saved source/profile page (SSRF-safe 2-hop HTTPS fetch)
 * 2. Europe PMC published author affiliations + GitHub public profiles
 * 3. Live web search snippets including LinkedIn bios (`site:linkedin.com/in`), faculty directories,
 *    personal sites (`github.io`, `sites.google.com`), and DuckDuckGo/Bing fallback
 * 4. Top 4 ranked public HTTPS faculty/lab/contact/profile pages
 * Never guesses or extrapolates an email pattern.
 */
// Short-TTL cache avoids hammering external search engines on repeated clicks for the same contact
type EmailLookupResult = { email: string; sourceUrl: string; sourceTitle: string } | null;
const emailLookupCache = new Map<string, { value: EmailLookupResult; expiresAt: number }>();
const EMAIL_CACHE_HIT_TTL_MS = 15 * 60_000;
const EMAIL_CACHE_MISS_TTL_MS = 5 * 60_000;

function readEmailCache(key: string): { hit: true; value: EmailLookupResult } | { hit: false } {
  const entry = emailLookupCache.get(key);
  if (!entry) return { hit: false };
  if (Date.now() >= entry.expiresAt) {
    emailLookupCache.delete(key);
    return { hit: false };
  }
  return { hit: true, value: entry.value };
}

function writeEmailCache(key: string, value: EmailLookupResult): void {
  const now = Date.now();
  if (emailLookupCache.size > 300) {
    for (const [k, v] of emailLookupCache.entries()) {
      if (now >= v.expiresAt) emailLookupCache.delete(k);
    }
    if (emailLookupCache.size > 300) {
      const oldestKey = emailLookupCache.keys().next().value;
      if (oldestKey) emailLookupCache.delete(oldestKey);
    }
  }
  emailLookupCache.set(key, {
    value,
    expiresAt: now + (value ? EMAIL_CACHE_HIT_TTL_MS : EMAIL_CACHE_MISS_TTL_MS),
  });
}

export async function lookupPublicEmailForPerson(params: {
  name: string;
  organization?: string;
  sourceUrl?: string;
}): Promise<{ email: string; sourceUrl: string; sourceTitle: string } | null> {
  const name = params.name.trim();
  const orgClean = (params.organization || '').replace(/\([^)]*\)/g, '').trim();
  const orgShort = orgClean.split(/\s+/).slice(0, 3).join(' ');
  if (!name) return null;

  const cacheKey = `${name.toLowerCase()}|${orgClean.toLowerCase()}|${(params.sourceUrl || '').trim().toLowerCase()}`;
  const cached = readEmailCache(cacheKey);
  if (cached.hit) return cached.value;

  const found = await lookupPublicEmailUncached({ name, orgClean, orgShort, sourceUrl: params.sourceUrl });
  writeEmailCache(cacheKey, found);
  return found;
}

async function lookupPublicEmailUncached(params: {
  name: string;
  orgClean: string;
  orgShort: string;
  sourceUrl?: string;
}): Promise<EmailLookupResult> {
  const { name, orgClean, orgShort } = params;

  // 1. Check saved source page directly AND Europe PMC + GitHub in parallel
  const [directPageEmail, epmcResult, ghResult] = await Promise.all([
    params.sourceUrl && safeFetchableHttpsUrl(params.sourceUrl)
      ? fetchPageForEmail(params.sourceUrl, name, orgClean)
      : Promise.resolve(''),
    lookupEmailInEuropePmc(name, orgClean),
    lookupEmailInGitHub(name, orgClean),
  ]);

  if (directPageEmail && params.sourceUrl) {
    return { email: directPageEmail, sourceUrl: params.sourceUrl, sourceTitle: `${name} profile page` };
  }
  if (epmcResult) return epmcResult;
  if (ghResult) return ghResult;

  // 2. Search across faculty directories, LinkedIn public snippets, personal sites, and open web
  const queries = [
    orgClean ? `"${name}" "${orgShort}" email` : `"${name}" email contact`,
    orgClean ? `"${name}" ${orgShort} "@"` : `"${name}" "@"`,
    `"${name}" site:linkedin.com/in ("@" OR "email" OR "gmail.com")`,
    `"${name}" (site:github.io OR site:sites.google.com OR site:edu OR site:ac.uk OR site:ac.cn) email`,
  ];

  const pageCandidates: FreeSearchFinding[] = [];
  const seenPageUrls = new Set<string>();

  for (const q of queries) {
    const results = await searchWebSnippets(q, 6);
    for (const r of results) {
      const snippetEmail = pickBestEmailFromText(`${r.title} ${r.snippet}`, name, orgClean);
      if (snippetEmail) {
        return { email: snippetEmail, sourceUrl: r.url, sourceTitle: r.title };
      }
      if (!seenPageUrls.has(r.url) && safeFetchableHttpsUrl(r.url)) {
        seenPageUrls.add(r.url);
        pageCandidates.push(r);
      }
    }
  }

  // 3. Also run a Bing sweep specifically if DDG returned very few candidates
  if (pageCandidates.length < 2) {
    const bingExtra = await searchBingSnippets(
      orgClean ? `"${name}" "${orgShort}" email OR linkedin` : `"${name}" email OR linkedin`,
      6
    );
    for (const r of bingExtra) {
      const snippetEmail = pickBestEmailFromText(`${r.title} ${r.snippet}`, name, orgClean);
      if (snippetEmail) {
        return { email: snippetEmail, sourceUrl: r.url, sourceTitle: r.title };
      }
      if (!seenPageUrls.has(r.url) && safeFetchableHttpsUrl(r.url)) {
        seenPageUrls.add(r.url);
        pageCandidates.push(r);
      }
    }
  }

  // 4. Safely fetch top 4 public HTTPS pages (faculty, lab, personal, github.io, arxiv, contact)
  pageCandidates.sort((a, b) => {
    const score = (item: FreeSearchFinding) => {
      const u = item.url.toLowerCase();
      return (
        (/\.edu\b|\.ac\.[a-z]{2}\b|\.edu\.[a-z]{2}\b/.test(u) ? 5 : 0) +
        (/github\.io|sites\.google\.com|arxiv\.org\/abs/.test(u) ? 3 : 0) +
        (/faculty|people|profile|staff|member|about|contact|home|cv|bio|resume|team/.test(u) ? 3 : 0)
      );
    };
    return score(b) - score(a);
  });

  const topPages = pageCandidates.slice(0, 4);
  const fetchedResults = await Promise.all(
    topPages.map(async (page) => {
      const pageEmail = await fetchPageForEmail(page.url, name, orgClean);
      return pageEmail ? { email: pageEmail, sourceUrl: page.url, sourceTitle: page.title } : null;
    })
  );
  for (const hit of fetchedResults) {
    if (hit) return hit;
  }

  return null;
}

/**
 * Automatically searches public sources & faculty pages for every lead missing an email.
 * Runs in parallel chunks of 6 with zero AI tokens used.
 */
export async function enrichLeadsWithPublicEmails(leads: OutreachLead[]): Promise<OutreachLead[]> {
  if (leads.length === 0) return leads;

  const out: OutreachLead[] = [];
  for (let offset = 0; offset < leads.length; offset += 6) {
    const chunk = leads.slice(offset, offset + 6);
    const enrichedChunk = await Promise.all(
      chunk.map(async (lead) => {
        if (lead.email?.trim() && lead.emailVerifiedFromSource) {
          return lead;
        }
        if (!lead.name?.trim()) return lead;
        try {
          const found = await lookupPublicEmailForPerson({
            name: lead.name,
            organization: lead.organization,
            sourceUrl: lead.sourceUrl,
          });
          if (!found) return lead;

          const sources = lead.sources.some((s) => s.url === found.sourceUrl)
            ? lead.sources
            : [...lead.sources, { title: found.sourceTitle, url: found.sourceUrl }].slice(0, 6);

          return {
            ...lead,
            email: found.email,
            emailVerifiedFromSource: true,
            sources,
          };
        } catch {
          return lead;
        }
      })
    );
    out.push(...enrichedChunk);
  }
  return out;
}

export async function runFreeLiveResearch(params: {
  prompt: string;
  academicQuery?: string;
  webQuery?: string;
  targetCount: number;
  excludeNames?: string[];
  excludeUrls?: string[];
}): Promise<FreeSearchFinding[]> {
  const keywords = params.academicQuery?.trim() || extractSearchKeywords(params.prompt, 5);
  const academic = isAcademicPrompt(params.prompt);
  const excludeNames = params.excludeNames ?? [];
  const excludeUrls = params.excludeUrls ?? [];
  const excludedUrlSet = new Set(excludeUrls.map(normalizeExcludeUrl).filter(Boolean));
  const ddgQuery =
    params.webQuery?.trim() ||
    (academic
      ? `university professor ${keywords || 'data analysis simulation'} faculty email`
      : `${keywords || params.prompt.slice(0, 80)} (email OR site:linkedin.com/in)`);

  const [openAlex, web] = await Promise.all([
    academic
      ? searchOpenAlexAuthors(
          keywords || 'data analysis simulation',
          Math.max(4, params.targetCount),
          excludeNames,
          excludeUrls
        )
      : Promise.resolve([]),
    searchWebSnippets(ddgQuery, Math.max(8, params.targetCount * 2 + 2)),
  ]);

  if (openAlex.length > 0) {
    await Promise.all(
      openAlex.slice(0, Math.min(6, params.targetCount)).map(async (prof) => {
        if (!prof.authorName) return;
        const found = await lookupPublicEmailForPerson({
          name: prof.authorName,
          organization: prof.institution,
          sourceUrl: prof.url,
        });
        if (found) {
          prof.email = found.email;
          prof.emailSourceUrl = found.sourceUrl;
          prof.emailSourceTitle = found.sourceTitle;
          prof.snippet = `${prof.snippet} Public email listed: ${found.email} (source: ${found.sourceUrl}).`;
        }
      })
    );
  }

  const combined: FreeSearchFinding[] = [];
  const seen = new Set<string>();
  const push = (item: FreeSearchFinding) => {
    if (!item.url) return;
    const normUrl = normalizeExcludeUrl(item.url);
    if (seen.has(normUrl) || (item.source === 'duckduckgo' && excludedUrlSet.has(normUrl))) return;
    seen.add(normUrl);
    combined.push(item);
  };

  for (const item of openAlex) push(item);
  for (const item of web) push(item);

  return combined.slice(0, Math.min(16, Math.max(8, params.targetCount * 3)));
}
