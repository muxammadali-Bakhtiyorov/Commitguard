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
// Matches common light obfuscations on faculty pages like "jdoe [at] mit [dot] edu"
const OBFUSCATED_EMAIL_REGEX =
  /\b([A-Z0-9._%+-]{2,40})\s*(?:\[\s*at\s*\]|\(\s*at\s*\)|\s+at\s+)\s*([A-Z0-9.-]{2,40})\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\)|\.)\s*(edu|ac\.[a-z]{2}|edu\.[a-z]{2}|org|com|net|io|ch|de|uk|fr|jp|cn|ca|au|sg|nl|se)\b/gi;

const IGNORED_EMAIL_PREFIX_REGEX =
  /^(no-?reply|donotreply|support|privacy|legal|press|media|security|abuse|webmaster|postmaster|billing|sales|jobs|careers|help|info|hello|office|admissions|registrar|news|editor|editorial|permissions|feedback|copyright|communications|admin|general|inquiries|enquiry|contact|service|accessibility|it-?help|helpdesk)@/i;

const IGNORED_EMAIL_DOMAIN_REGEX =
  /(example\.|sentry\.io|w3\.org|schema\.org|duckduckgo\.com|googleusercontent\.com|gstatic\.com|wikimedia\.org|orcid\.org|openalex\.org|doi\.org|github\.com|springer\.com|elsevier\.com|wiley\.com|nature\.com|arxiv\.org|pubmed\.ncbi|semanticscholar\.org|researchgate\.net|linkedin\.com|facebook\.com|twitter\.com|x\.com|youtube\.com|instagram\.com|cookiebot|cloudflare|jsdelivr|googleapis)/i;

const SKIP_FETCH_DOMAIN_REGEX =
  /(orcid\.org|doi\.org|openalex\.org|arxiv\.org|springer\.com|elsevier\.com|wiley\.com|nature\.com|sciencedirect\.com|linkedin\.com|researchgate\.net|scholar\.google\.|twitter\.com|x\.com|youtube\.com|facebook\.com|instagram\.com|reddit\.com|medium\.com|wikipedia\.org)/i;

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
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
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

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#64;|&#x40;/gi, '@')
    .replace(/&#46;|&#x2e;/gi, '.')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n) || 32))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
    const email = raw.replace(/[.,;:)>\]"']+$/g, '').replace(/^mailto:/i, '').trim().toLowerCase();
    if (!email || email.length < 6 || email.length > 120 || seen.has(email)) return;
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return;
    if (IGNORED_EMAIL_PREFIX_REGEX.test(email)) return;
    if (IGNORED_EMAIL_DOMAIN_REGEX.test(email)) return;
    if (/\.(png|jpg|jpeg|gif|svg|webp|css|js)$/i.test(email)) return;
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
    const hostPart = m[2].replace(/\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\))\s*/gi, '.').replace(/\.+$/, '');
    const tld = m[3].trim();
    add(`${local}@${hostPart}.${tld}`);
  }

  return out;
}

function pickBestEmailFromText(text: string, personName: string, institution?: string): string {
  const candidates = collectCandidateEmails(text);
  if (candidates.length === 0) return '';

  const nameTokens = personName
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const lastName = nameTokens[nameTokens.length - 1] || '';
  const firstName = nameTokens[0] || '';
  const firstInitial = firstName[0] || '';

  const orgTokens = (institution || '')
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !/university|college|institute|school|department|center|centre|national|state/.test(t));

  const scored: Array<{ email: string; score: number }> = [];
  for (const email of candidates) {
    const [local = '', domain = ''] = email.split('@');
    let score = 0;
    const isAcademicDomain = /\.edu\b|\.ac\.[a-z]{2}\b|\.edu\.[a-z]{2}\b|\.ch$|\.de$|\.fr$|\.nl$|\.se$|\.jp$|\.ca$|\.uk$/.test(domain);
    if (isAcademicDomain) score += 3;
    if (lastName.length >= 3 && local.includes(lastName)) score += 6;
    if (firstName.length >= 3 && local.includes(firstName)) score += 4;
    if (firstInitial && lastName.length >= 3 && (local.startsWith(firstInitial + lastName) || local.startsWith(`${firstInitial}.${lastName}`))) {
      score += 4;
    }
    if (orgTokens.some((tok) => domain.includes(tok))) score += 2;
    scored.push({ email, score });
  }

  scored.sort((a, b) => b.score - a.score);
  // Require a credible match (either academic domain + some signal, or strong name match)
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

async function readLimitedText(res: Response, maxBytes = 220_000): Promise<string> {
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

async function fetchPageForEmail(
  rawUrl: string,
  personName: string,
  institution?: string
): Promise<string> {
  const safeUrl = safeFetchableHttpsUrl(rawUrl);
  if (!safeUrl) return '';
  try {
    const res = await fetchWithTimeout(
      safeUrl,
      {
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'text/html,text/plain;q=0.8',
          'User-Agent': 'Mozilla/5.0 (compatible; CommitGuard/1.0)',
        },
      },
      5500
    );
    if (!res.ok) return '';
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html') && !ct.includes('text/plain')) return '';
    const rawHtml = await readLimitedText(res, 220_000);
    // Keep mailto: strings intact before stripping tags
    const mailtoHits = Array.from(rawHtml.matchAll(MAILTO_REGEX)).map((m) => m[0]).join(' ');
    const cleaned = `${mailtoHits} ${decodeHtmlEntities(rawHtml)}`;
    return pickBestEmailFromText(cleaned, personName, institution);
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
  maxResults = 6
): Promise<FreeSearchFinding[]> {
  const cleanTopic = topicQuery.trim();
  const searchTerm = cleanTopic || 'computational science simulation';
  const url = new URL('https://api.openalex.org/works');
  url.searchParams.set('search', searchTerm);
  url.searchParams.set('filter', 'from_publication_date:2023-01-01');
  url.searchParams.set('sort', 'cited_by_count:desc');
  url.searchParams.set('per-page', String(Math.min(25, Math.max(12, maxResults * 4))));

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
        const dedupeKey = authorName.toLowerCase();
        if (seenAuthors.has(dedupeKey)) continue;
        seenAuthors.add(dedupeKey);

        const paperUrl =
          safePublicUrl(a.author?.orcid) ||
          safePublicUrl(work.primary_location?.landing_page_url) ||
          safePublicUrl(work.doi) ||
          safePublicUrl(a.author?.id) ||
          safePublicUrl(eduInst.homepage_url);
        if (!paperUrl) continue;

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
    const html = await res.text();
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
      const snippet = decodeHtmlEntities(snippetMatch?.[1] || '').slice(0, 320);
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
 * Looks up a real publicly listed email address from live search snippets AND
 * safely fetches up to 2 official public faculty/profile pages if snippets don't show it.
 * Never guesses or extrapolates an email pattern.
 */
export async function lookupPublicEmailForPerson(params: {
  name: string;
  organization?: string;
  sourceUrl?: string;
}): Promise<{ email: string; sourceUrl: string; sourceTitle: string } | null> {
  const name = params.name.trim();
  const orgClean = (params.organization || '').replace(/\([^)]*\)/g, '').trim();
  if (!name) return null;

  // 1. Check the contact's existing source page directly if it's a safe public HTTPS faculty/bio page
  if (params.sourceUrl && safeFetchableHttpsUrl(params.sourceUrl)) {
    const directEmail = await fetchPageForEmail(params.sourceUrl, name, orgClean);
    if (directEmail) {
      return { email: directEmail, sourceUrl: params.sourceUrl, sourceTitle: `${name} profile page` };
    }
  }

  // 2. Search DuckDuckGo snippets for public email listings
  const queries = [
    orgClean ? `"${name}" "${orgClean}" email` : `"${name}" faculty email`,
    orgClean ? `"${name}" ${orgClean.split(/\s+/).slice(0, 3).join(' ')} "@"` : `"${name}" "@"`,
  ];

  const pageCandidates: FreeSearchFinding[] = [];
  const seenPageUrls = new Set<string>();

  for (const q of queries) {
    const results = await searchDuckDuckGoHtml(q, 6);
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
    if (pageCandidates.length >= 3) break;
  }

  // 3. Safely fetch top 2 public faculty/lab pages to read mailto:/obfuscated/plain emails
  // Prefer .edu / .ac.* / faculty/people/profile pages
  pageCandidates.sort((a, b) => {
    const score = (item: FreeSearchFinding) => {
      const u = item.url.toLowerCase();
      return (
        (/\.edu\b|\.ac\.[a-z]{2}\b|\.edu\.[a-z]{2}\b/.test(u) ? 4 : 0) +
        (/faculty|people|profile|staff|member|about|contact|home/.test(u) ? 2 : 0)
      );
    };
    return score(b) - score(a);
  });

  for (const page of pageCandidates.slice(0, 2)) {
    const pageEmail = await fetchPageForEmail(page.url, name, orgClean);
    if (pageEmail) {
      return { email: pageEmail, sourceUrl: page.url, sourceTitle: page.title };
    }
  }

  return null;
}

/**
 * Automatically searches public sources & faculty pages for every lead missing an email.
 * Runs in parallel with zero AI tokens used.
 */
export async function enrichLeadsWithPublicEmails(leads: OutreachLead[]): Promise<OutreachLead[]> {
  if (leads.length === 0) return leads;

  return Promise.all(
    leads.slice(0, 8).map(async (lead) => {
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
}

export async function runFreeLiveResearch(params: {
  prompt: string;
  academicQuery?: string;
  webQuery?: string;
  targetCount: number;
}): Promise<FreeSearchFinding[]> {
  const keywords = params.academicQuery?.trim() || extractSearchKeywords(params.prompt, 5);
  const academic = isAcademicPrompt(params.prompt);
  const ddgQuery =
    params.webQuery?.trim() ||
    (academic
      ? `university professor ${keywords || 'data analysis simulation'} faculty email`
      : `${keywords || params.prompt.slice(0, 80)} contact email`);

  const [openAlex, ddg] = await Promise.all([
    academic
      ? searchOpenAlexAuthors(keywords || 'data analysis simulation', Math.max(4, params.targetCount))
      : Promise.resolve([]),
    searchDuckDuckGoHtml(ddgQuery, Math.max(6, params.targetCount + 2)),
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
    if (!item.url || seen.has(item.url)) return;
    seen.add(item.url);
    combined.push(item);
  };

  for (const item of openAlex) push(item);
  for (const item of ddg) push(item);

  return combined.slice(0, Math.min(14, Math.max(8, params.targetCount * 3)));
}
