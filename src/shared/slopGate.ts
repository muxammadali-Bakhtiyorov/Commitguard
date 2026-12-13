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
  'i hope this finds you well',
  'strategic alignment',
  'operational excellence',
  'please do not hesitate',
  'moving forward',
  'rest assured',
  'at the end of the day',
  'thank you for reaching out',
  'надеюсь, это письмо застанет вас в добром здравии',
  'надеюсь, это поможет',
  'двигаясь дальше',
  'будьте уверены',
  'в современном быстро меняющемся мире',
  'в конечном итоге',
  'не стесняйтесь обращаться',
  'спасибо за обращение',
  'umid qilamanki, bu yordam beradi',
  'murojaat qilganingiz uchun rahmat',
  'murojaat qilishdan tortinmang',
];

const OPENER_REGEX =
  /^(?:great question!|absolutely!|certainly!|happy to help!|i'd be delighted to[^.!?]*[.!?]?|sure thing!|отличный вопрос!|конечно!|безусловно!|с удовольствием помогу!|буду рад помочь!|ajoyib savol!|albatta!|shubhasiz!|mamnuniyat bilan yordam beraman!)\s*/i;

const NEGATIVE_PARALLELISM_REGEX =
  /(?:\b(?:it's|it is|this is|that's)?\s*not\s+(?:just|only|merely)\s+[^.!?\n]+,\s*(?:it's|it is|but(?:\s+also)?)\s+[^.!?\n]+|это\s+не\s+просто\s+[^.!?\n]+,\s*(?:а|но\s+и)\s+[^.!?\n]+)/gi;

const COMMITMENT_TOKEN_REGEX =
  /(?:(?:\$|€|₽)\s*\d[\d,]*(?:\.\d{1,2})?|\d[\d\s,]*(?:руб(?:\.|лей)?|₽|сум(?:\.|ов)?|so['’‘`]?m|uzs|млн|mln)|\b\d{1,3}(?:\.\d+)?%|(?:guarantee|guaranteed|promise|promised|refund|waive|waived|free|complimentary|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|eod|end of day|24\/7|100%|гарантир\p{L}*|обеща\p{L}*|возврат\p{L}*|бесплатно|понедельник|вторник|среда|среду|четверг|пятница|пятницу|суббота|субботу|воскресенье|завтра|сегодня|kafolat\p{L}*|va['’‘`]?da\p{L}*|qaytar\p{L}*|bepul|chegirma\p{L}*|dushanba|seshanba|chorshanba|payshanba|juma|shanba|yakshanba|ertaga|bugun))/giu;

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

  const tier1Hits = findExactWordHits(cleaned, TIER_1_WORDS);
  const tier2Hits = findExactWordHits(cleaned, TIER_2_WORDS);

  const negativeParallelismMatches = cleaned.match(NEGATIVE_PARALLELISM_REGEX) ?? [];
  const negativeParallelismHits = negativeParallelismMatches.map((m) => m.trim());

  const rawCommitmentMatches = cleaned.match(COMMITMENT_TOKEN_REGEX) ?? [];
  const commitmentTokens = Array.from(
    new Set(rawCommitmentMatches.map((m) => m.trim()))
  );

  const { wordCount, sentenceCount, grade } = computeFleschKincaid(cleaned);

  const passed =
    tier1Hits.length === 0 &&
    tier2Hits.length < 3 &&
    negativeParallelismHits.length === 0 &&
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
      passed,
      rewrittenDeterministically,
      latencyMs,
    },
  };
}
