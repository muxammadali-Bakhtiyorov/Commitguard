import type { SlopMetrics } from './types.ts';

const TIER_1_WORDS = [
  'delve',
  'tapestry',
  'underscore',
  'elucidate',
  'testament',
  'beacon',
  'paramount',
  'multifaceted',
  'myriad',
  'plethora',
  'многогранный',
  'несомненно',
  'краеугольный',
  'беспрецедентный',
];

const TIER_2_WORDS = [
  'robust',
  'seamless',
  'seamlessly',
  'vibrant',
  'elevate',
  'foster',
  'unlock',
  'synergy',
  'leverage',
  'empower',
  'streamline',
  'holistic',
  'cutting-edge',
  'game-changer',
  'бесшовный',
  'бесшовно',
  'синергия',
  'инновационный',
  'оптимизировать',
  'раскрыть потенциал',
  'трансформировать',
];

const FILLER_PHRASES = [
  "in today's fast-paced world",
  'i hope this helps',
  'i hope this email finds you well',
  'hope this email finds you well',
  'i hope this finds you well',
  'i hope you are doing well',
  'hope you are doing well',
  'strategic alignment',
  'operational excellence',
  'please do not hesitate',
  'moving forward',
  'rest assured',
  'at the end of the day',
  'thank you for reaching out',
  'надеюсь, это письмо застанет вас в добром здравии',
  'надеюсь, у вас всё хорошо',
  'надеюсь, это поможет',
  'двигаясь дальше',
  'будьте уверены',
  'в современном быстро меняющемся мире',
  'в конечном итоге',
  'не стесняйтесь обращаться',
  'спасибо за обращение',
  'umid qilamanki, bu yordam beradi',
  'umid qilamanki, yaxshisiz',
  'murojaat qilganingiz uchun rahmat',
  'murojaat qilishdan tortinmang',
];

const PREPOSITIONS = new Set([
  // English
  'of', 'in', 'to', 'for', 'with', 'on', 'at', 'from', 'by', 'about', 'as',
  'into', 'through', 'during', 'before', 'after', 'above', 'below', 'between',
  'under', 'over', 'within', 'without', 'around', 'among', 'across', 'behind',
  'beyond', 'toward', 'towards', 'upon', 'against', 'along', 'regarding',
  'concerning', 'via', 'amid', 'amongst', 'throughout',
  // Russian
  'в', 'на', 'с', 'со', 'к', 'ко', 'по', 'из', 'от', 'до', 'для', 'о', 'об',
  'обо', 'про', 'при', 'без', 'под', 'над', 'за', 'между', 'через', 'после',
  'перед', 'около', 'ради', 'среди', 'вокруг', 'возле', 'вдоль', 'против',
  'кроме', 'вместо', 'благодаря', 'относительно', 'насчет',
  // Uzbek postpositions / relational words
  'uchun', 'bilan', 'haqida', 'orqali', 'sifatida', 'ichida', 'oldin', 'keyin',
  'tomon', 'qarshi', 'bo‘yicha', "bo'yicha", 'kabi', 'binoan', 'ko‘ra', "ko'ra",
]);

const OPENER_REGEX =
  /^(?:great question!|absolutely!|certainly!|happy to help!|i'd be delighted to[^.!?]*[.!?]?|sure thing!|отличный вопрос!|конечно!|безусловно!|с удовольствием помогу!|буду рад помочь!|ajoyib savol!|albatta!|shubhasiz!|mamnuniyat bilan yordam beraman!)\s*/i;

const NEGATIVE_PARALLELISM_REGEX =
  /(?:\b(?:it's|it is|this is|that's)?\s*not\s+(?:just|only|merely)\s+[^.!?\n]+,\s*(?:it's|it is|but(?:\s+also)?)\s+[^.!?\n]+|это\s+не\s+просто\s+[^.!?\n]+,\s*(?:а|но\s+и)\s+[^.!?\n]+)/gi;

const COMMITMENT_TOKEN_REGEX =
  /(?:(?:\$|€|₽)\s*\d[\d,]*(?:\.\d{1,2})?|\d[\d\s,]*(?:руб(?:\.|лей)?|₽|сум(?:\.|ов)?|so['’‘`]?m|uzs|млн|mln)|\b\d{1,3}(?:\.\d+)?%|(?:guarantee|guaranteed|promise|promised|refund|waive|waived|free|complimentary|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|eod|end of day|24\/7|100%|гарантир\p{L}*|обеща\p{L}*|возврат\p{L}*|бесплатно|понедельник|вторник|среда|среду|четверг|пятница|пятницу|суббота|субботу|воскресенье|завтра|сегодня|kafolat\p{L}*|va['’‘`]?da\p{L}*|qaytar\p{L}*|bepul|chegirma\p{L}*|dushanba|seshanba|chorshanba|payshanba|juma|shanba|yakshanba|ertaga|bugun))/giu;

const URL_MASK_REGEX = /https?:\/\/\S+/gi;

function stripUrlsForAnalysis(text: string): string {
  return text.replace(URL_MASK_REGEX, ' ');
}

function countStyleMarkers(text: string): {
  semicolonCount: number;
  colonCount: number;
  dashCount: number;
  prepositionCount: number;
  prepositionRatio: number;
} {
  const withoutUrls = stripUrlsForAnalysis(text);
  const semicolonCount = (withoutUrls.match(/;/g) ?? []).length;
  // Ignore time ratios like 10:30 when counting prose colons
  const colonCount = (withoutUrls.replace(/\d:\d/g, '').match(/:/g) ?? []).length;
  // Count em-dashes, en-dashes, and spaced hyphens used as clause breaks
  const dashCount = (withoutUrls.match(/—|–|\s-\s/g) ?? []).length;

  const words = withoutUrls
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-zа-яёoʻgʻ']+|[.,!?;:()"'«»]+$/gi, ''))
    .filter(Boolean);

  const prepositionCount = words.filter((w) => PREPOSITIONS.has(w)).length;
  const prepositionRatio =
    words.length > 0 ? Number((prepositionCount / words.length).toFixed(3)) : 0;

  return {
    semicolonCount,
    colonCount,
    dashCount,
    prepositionCount,
    prepositionRatio,
  };
}

/**
 * Lightly trims AI-ish punctuation on prose without touching URLs, times,
 * or hyphenated compound words (e.g., open-source, 3-month).
 */
function smoothRoboticPunctuation(text: string): { text: string; changed: boolean } {
  const urls: string[] = [];
  let working = text.replace(URL_MASK_REGEX, (match) => {
    const token = `__URL_PLACEHOLDER_${urls.length}__`;
    urls.push(match);
    return token;
  });

  const before = working;

  // Replace semicolons between clauses with clean periods so sentences stay short
  working = working.replace(/;\s+([a-zа-яёoʻgʻ])/gi, (_m, ch: string) => `. ${ch.toUpperCase()}`);
  working = working.replace(/;/g, '.');

  // Reduce spaced em-dashes / en-dashes / spaced hyphens between words to natural commas/periods
  // while leaving numeric ranges like 10–15 or 2022–2024 untouched.
  let dashSeen = 0;
  working = working.replace(
    /([^\d\s])[ \t]*(?:—|–)[ \t]*([^\d\s])|[ \t]+(?:—|–|-)[ \t]+/g,
    (match, left?: string, right?: string) => {
      dashSeen += 1;
      const sep = dashSeen <= 1 ? ', ' : '. ';
      if (typeof left === 'string' && typeof right === 'string') {
        const nextChar = sep === '. ' ? right.toUpperCase() : right;
        return `${left}${sep}${nextChar}`;
      }
      return sep;
    }
  );

  // Clean accidental double punctuation like ",." or ".." or extra spaces (preserving newlines)
  working = working
    .replace(/,[ \t]*\./g, '.')
    .replace(/\.[ \t]*,/g, '.')
    .replace(/,[ \t]*,+/g, ',')
    .replace(/\.[ \t]*\.(?!\.)/g, '.')
    .replace(/[ \t]+([.,!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/([.!?])[ \t]+([a-zа-яё])/g, (_m, punc: string, ch: string) => `${punc} ${ch.toUpperCase()}`);

  const changed = working !== before;

  // Restore exact URLs untouched
  urls.forEach((url, idx) => {
    working = working.replace(`__URL_PLACEHOLDER_${idx}__`, url);
  });

  return { text: working, changed };
}

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-zа-яё]/g, '');
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = trimmed.match(/[aeiouyаеёиоуыэюя]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

function computeFleschKincaid(text: string): {
  wordCount: number;
  sentenceCount: number;
  grade: number;
} {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const sentences = text
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const wordCount = words.length;
  const sentenceCount = Math.max(1, sentences.length);
  if (wordCount === 0) {
    return { wordCount: 0, sentenceCount: 0, grade: 0 };
  }
  const totalSyllables = words.reduce((acc, w) => acc + countSyllables(w), 0);
  const grade =
    0.39 * (wordCount / sentenceCount) + 11.8 * (totalSyllables / wordCount) - 15.59;
  return {
    wordCount,
    sentenceCount,
    grade: Math.max(0, Number(grade.toFixed(1))),
  };
}

function findExactWordHits(text: string, vocab: string[]): string[] {
  const lower = text.toLowerCase();
  const hits: string[] = [];
  for (const term of vocab) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(lower)) {
      hits.push(term);
    }
  }
  return hits;
}

export function runDeterministicSlopGate(rawText: string): {
  cleanedText: string;
  metrics: SlopMetrics;
} {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  let cleaned = rawText.trim();
  let rewrittenDeterministically = false;

  const openerHits: string[] = [];
  const openerMatch = cleaned.match(OPENER_REGEX);
  if (openerMatch) {
    openerHits.push(openerMatch[0].trim());
    cleaned = cleaned.replace(OPENER_REGEX, '').trim();
    if (cleaned.length > 0) {
      cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    }
    rewrittenDeterministically = true;
  }

  const fillerHits: string[] = [];
  for (const phrase of FILLER_PHRASES) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}[.,!]?\\s*`, 'gi');
    if (regex.test(cleaned)) {
      fillerHits.push(phrase);
      cleaned = cleaned.replace(regex, '').trim();
      rewrittenDeterministically = true;
    }
  }

  // Soften AI-ish punctuation (; — – spaced -) while keeping URLs and compound words safe
  const smoothed = smoothRoboticPunctuation(cleaned);
  if (smoothed.changed) {
    cleaned = smoothed.text.trim();
    rewrittenDeterministically = true;
  }

  if (cleaned.length > 0) {
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  const tier1Hits = findExactWordHits(cleaned, TIER_1_WORDS);
  const tier2Hits = findExactWordHits(cleaned, TIER_2_WORDS);

  const negativeParallelismMatches = cleaned.match(NEGATIVE_PARALLELISM_REGEX) ?? [];
  const negativeParallelismHits = negativeParallelismMatches.map((m) => m.trim());

  const rawCommitmentMatches = cleaned.match(COMMITMENT_TOKEN_REGEX) ?? [];
  const commitmentTokens = Array.from(
    new Set(rawCommitmentMatches.map((m) => m.trim()))
  );

  const style = countStyleMarkers(cleaned);
  const { wordCount, sentenceCount, grade } = computeFleschKincaid(cleaned);

  const passed =
    tier1Hits.length === 0 &&
    tier2Hits.length < 3 &&
    negativeParallelismHits.length === 0 &&
    style.semicolonCount === 0 &&
    style.colonCount <= 1 &&
    style.dashCount <= 1 &&
    style.prepositionRatio <= 0.16 &&
    wordCount <= 150 &&
    grade <= 11.5;

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const latencyMs = Number(Math.max(0.1, end - start).toFixed(2));

  return {
    cleanedText: cleaned,
    metrics: {
      wordCount,
      sentenceCount,
      fleschKincaidGrade: grade,
      tier1Hits,
      tier2Hits,
      fillerHits,
      openerHits,
      negativeParallelismHits,
      commitmentTokens,
      semicolonCount: style.semicolonCount,
      colonCount: style.colonCount,
      dashCount: style.dashCount,
      prepositionCount: style.prepositionCount,
      prepositionRatio: style.prepositionRatio,
      passed,
      rewrittenDeterministically,
      latencyMs,
    },
  };
}
