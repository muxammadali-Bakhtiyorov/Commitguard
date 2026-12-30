export interface FreeSearchFinding {
  title: string;
  url: string;
  snippet: string;
  authorName?: string;
  institution?: string;
  topics?: string;
  email?: string;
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

const IGNORED_EMAIL_PREFIX_REGEX =
  /^(no-?reply|donotreply|support|privacy|legal|press|media|security|abuse|webmaster|postmaster|billing|sales|jobs|careers|help|info|hello|office|admissions|registrar|news|editor|permissions)@/i;

const IGNORED_EMAIL_DOMAIN_REGEX =
  /(example\.|sentry\.io|w3\.org|schema\.org|duckduckgo\.com|googleusercontent\.com|gstatic\.com|wikimedia\.org|orcid\.org|openalex\.org|doi\.org|github\.com|springer\.com|elsevier\.com|wiley\.com|nature\.com|arxiv\.org)/i;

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

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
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

function pickBestEmailFromText(text: string, personName: string): string {
  const matches = text.match(EMAIL_EXTRACT_REGEX) ?? [];
  if (matches.length === 0) return '';
  const lowerTokens = personName
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const scored: Array<{ email: string; score: number }> = [];
  const seen = new Set<string>();
  for (const raw of matches) {
    const email = raw.replace(/[.,;:)>\]"']+$/g, '').trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    if (IGNORED_EMAIL_PREFIX_REGEX.test(email)) continue;
    if (IGNORED_EMAIL_DOMAIN_REGEX.test(email)) continue;
    if (/\.(png|jpg|jpeg|gif|svg|webp)$/i.test(email)) continue;

    let score = 0;
    const local = email.split('@')[0] || '';
    const domain = email.split('@')[1] || '';
    if (/\.edu\b|\.ac\.[a-z]{2}\b|\.edu\.[a-z]{2}\b/.test(domain)) score += 3;
    for (const token of lowerTokens) {
      if (local.includes(token)) score += 4;
    }
    scored.push({ email, score });
  }
  if (scored.length === 0) return '';
  scored.sort((a, b) => b.score - a.score);
  return scored[0].score >= 3 ? scored[0].email : '';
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
        // Prefer universities/education institutions for professor queries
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
 * Looks up a real publicly listed email address from live search snippets only.
 * Never guesses or extrapolates an email pattern.
 */
export async function lookupPublicEmailForPerson(params: {
  name: string;
  organization?: string;
}): Promise<{ email: string; sourceUrl: string; sourceTitle: string } | null> {
  const name = params.name.trim();
  const org = (params.organization || '').trim();
  if (!name) return null;

  const query = org ? `"${name}" "${org}" email` : `"${name}" faculty email`;
  const results = await searchDuckDuckGoHtml(query, 6);
  for (const r of results) {
    const email = pickBestEmailFromText(`${r.title} ${r.snippet}`, name);
    if (email) {
      return { email, sourceUrl: r.url, sourceTitle: r.title };
    }
  }
  return null;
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

  // Enrich OpenAlex professors with real publicly listed email snippets (zero AI tokens)
  if (openAlex.length > 0) {
    await Promise.all(
      openAlex.slice(0, Math.min(6, params.targetCount)).map(async (prof) => {
        if (!prof.authorName) return;
        const found = await lookupPublicEmailForPerson({
          name: prof.authorName,
          organization: prof.institution,
        });
        if (found) {
          prof.email = found.email;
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
