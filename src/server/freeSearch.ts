export interface FreeSearchFinding {
  title: string;
  url: string;
  snippet: string;
  authorName?: string;
  institution?: string;
  topics?: string;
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
  'top', 'menga', 'professor', 'universitet', 'tadqiqot', 'yordam', 'xat', 'yoz',
]);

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
 * Returns real active researchers, universities, topics, and official links.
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
  url.searchParams.set('per-page', String(Math.min(18, Math.max(8, maxResults * 3))));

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
      // Prefer last (PI/senior professor) or first author at a university/education institution
      const ordered = [...authorships].sort((a, b) => {
        const score = (x: typeof a) => {
          const isEdu = (x.institutions ?? []).some((i) => i.type === 'education');
          return (isEdu ? 4 : 0) + (x.author_position === 'last' ? 2 : x.author_position === 'first' ? 1 : 0);
        };
        return score(b) - score(a);
      });

      for (const a of ordered) {
        const authorName = (a.author?.display_name || '').trim();
        if (!authorName || authorName.length < 4) continue;
        const eduInst =
          (a.institutions ?? []).find((i) => i.type === 'education') ??
          (a.institutions ?? [])[0];
        if (!eduInst?.display_name) continue;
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

        break; // One senior researcher per paper for diverse universities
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
 * Never sends user API keys; parses real public URLs and snippets.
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
      8500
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
      const snippetMatch = block.match(/<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
        ?? block.match(/<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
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
    academic ? searchOpenAlexAuthors(keywords || 'data analysis simulation', Math.max(6, params.targetCount + 2)) : Promise.resolve([]),
    searchDuckDuckGoHtml(ddgQuery, Math.max(6, params.targetCount + 2)),
  ]);

  // Interleave/dedupe by URL so the model gets rich real academic + web email snippets
  const combined: FreeSearchFinding[] = [];
  const seen = new Set<string>();
  const push = (item: FreeSearchFinding) => {
    if (!item.url || seen.has(item.url)) return;
    seen.add(item.url);
    combined.push(item);
  };

  for (const item of ddg) push(item);
  for (const item of openAlex) push(item);

  return combined.slice(0, Math.min(14, Math.max(8, params.targetCount * 3)));
}
