export interface SearchText {
  label: string;
  /** Extra names and IDs. Matched as typed, never as a typo. */
  keywords?: string;
  /** Long text. Only matched as one continuous phrase. */
  description?: string;
}

interface FoldedText {
  label: string;
  labelWords: string[];
  keywords: string;
  keywordWords: string[];
  description: string;
}

interface RankedItem<T> {
  item: T;
  /** Lower is a closer match. */
  rank: number;
}

const LITERAL_RANK = {
  exactLabel: 0,
  labelStart: 1,
  labelWordStart: 2,
  insideLabel: 3,
  labelWords: 4,
  labelAndKeywordWords: 5,
  otherText: 6
} as const;

/** Skill tiers are part of the name, so these symbols stay searchable. */
const IGNORED_SYMBOLS = /[^\p{L}\p{M}\p{N}○◯◎×]+/gu;
const DIGIT = /\p{N}/u;

function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(IGNORED_SYMBOLS, ' ')
    .trim();
}

function splitWords(folded: string): string[] {
  return folded ? folded.split(' ') : [];
}

function foldText({ label, keywords = '', description = '' }: SearchText): FoldedText {
  const foldedLabel = fold(label);
  const foldedKeywords = fold(keywords);

  return {
    label: foldedLabel,
    labelWords: splitWords(foldedLabel),
    keywords: foldedKeywords,
    keywordWords: splitWords(foldedKeywords),
    description: fold(description)
  };
}

/** One or two letters appear inside almost every word, so they only count at its start. */
function wordContains(word: string, queryWord: string): boolean {
  return queryWord.length < 3 ? word.startsWith(queryWord) : word.includes(queryWord);
}

function keywordMatches(keyword: string, queryWord: string): boolean {
  return queryWord.length < 2 ? keyword === queryWord : keyword.startsWith(queryWord);
}

function literalRank(text: FoldedText, query: string, queryWords: string[]): number | null {
  if (text.label === query) return LITERAL_RANK.exactLabel;
  if (text.label.startsWith(query)) return LITERAL_RANK.labelStart;
  if (text.label.includes(` ${query}`)) return LITERAL_RANK.labelWordStart;
  if (text.label.includes(query)) return LITERAL_RANK.insideLabel;

  const inLabel = (queryWord: string) =>
    text.labelWords.some((word) => wordContains(word, queryWord));
  if (queryWords.every(inLabel)) return LITERAL_RANK.labelWords;

  const inKeywords = (queryWord: string) =>
    text.keywordWords.some((keyword) => keywordMatches(keyword, queryWord));
  if (queryWords.every((queryWord) => inLabel(queryWord) || inKeywords(queryWord))) {
    return LITERAL_RANK.labelAndKeywordWords;
  }

  const inOtherText = text.keywords.includes(query) || text.description.includes(query);
  return inOtherText ? LITERAL_RANK.otherText : null;
}

function allowedTypos(queryWord: string): number {
  if (queryWord.length < 4) return 0;
  return queryWord.length < 8 ? 1 : 2;
}

/** Edits needed to turn the query word into the start of `word`. Swapped neighbors count as one. */
function typoCount(queryWord: string, word: string): number {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: word.length + 1 }, (_, column) => column);

  for (let row = 1; row <= queryWord.length; row++) {
    const current = [row];

    for (let column = 1; column <= word.length; column++) {
      const replaced = queryWord[row - 1] === word[column - 1] ? 0 : 1;
      let edits = Math.min(
        previous[column]! + 1,
        current[column - 1]! + 1,
        previous[column - 1]! + replaced
      );

      const swapped =
        row > 1 &&
        column > 1 &&
        queryWord[row - 1] === word[column - 2] &&
        queryWord[row - 2] === word[column - 1];
      if (swapped) edits = Math.min(edits, beforePrevious[column - 2]! + 1);

      current.push(edits);
    }

    beforePrevious = previous;
    previous = current;
  }

  return Math.min(...previous);
}

/**
 * Counts the pieces of an abbreviation such as "golshi" for "Gold Ship", or returns `Infinity`.
 * Every word it uses must match from its first letter, so scattered letters do not count.
 */
function abbreviationPieces(letters: string, words: string[], firstWord = 0): number {
  if (!letters) return 0;

  let fewest = Infinity;
  for (let index = firstWord; index < words.length; index++) {
    const word = words[index]!;
    if (word[0] !== letters[0]) continue;

    let pieces = 0;
    let lastPosition = -2;
    for (let used = 0; used < letters.length; used++) {
      const position = word.indexOf(letters[used]!, Math.max(lastPosition + 1, 0));
      if (position < 0) break;

      if (position !== lastPosition + 1) pieces++;
      lastPosition = position;

      const remaining = letters.slice(used + 1);
      fewest = Math.min(fewest, pieces + abbreviationPieces(remaining, words, index + 1));
    }
  }

  return fewest;
}

function fuzzyWordRank(queryWord: string, labelWords: string[]): number {
  if (labelWords.some((word) => wordContains(word, queryWord))) return 0;
  // A near miss on a number or an ID is a different item.
  if (DIGIT.test(queryWord)) return Infinity;

  const limit = allowedTypos(queryWord);
  if (limit > 0) {
    const typos = Math.min(...labelWords.map((word) => typoCount(queryWord, word)));
    if (typos <= limit) return typos;
  }

  return abbreviationPieces(queryWord, labelWords);
}

function fuzzyRank(text: FoldedText, queryWords: string[]): number | null {
  let rank = 0;
  for (const queryWord of queryWords) {
    rank += fuzzyWordRank(queryWord, text.labelWords);
    if (rank === Infinity) return null;
  }

  return rank;
}

function rankItems<T>(
  items: Iterable<T>,
  query: string,
  getText: (item: T) => SearchText
): RankedItem<T>[] {
  const foldedQuery = fold(query);
  if (!foldedQuery) return Array.from(items, (item) => ({ item, rank: 0 }));

  const queryWords = splitWords(foldedQuery);
  const candidates = Array.from(items, (item) => ({ item, text: foldText(getText(item)) }));

  const rankWith = (rankText: (text: FoldedText) => number | null) =>
    candidates.flatMap(({ item, text }) => {
      const rank = rankText(text);
      return rank === null ? [] : [{ item, rank }];
    });

  const literalMatches = rankWith((text) => literalRank(text, foldedQuery, queryWords));
  if (literalMatches.length) return literalMatches;

  return rankWith((text) => fuzzyRank(text, queryWords));
}

/**
 * Finds items by partial names, words in any order, typos and abbreviations, closest match first.
 * Typos and abbreviations are only tried when nothing matches the text as typed.
 * Search the whole list before applying other filters, so a hidden match does not bring up guesses.
 */
export function fuzzySearch<T>(
  items: Iterable<T>,
  query: string,
  getText: (item: T) => SearchText
): T[] {
  return rankItems(items, query, getText)
    .sort((left, right) => left.rank - right.rank)
    .map(({ item }) => item);
}

/** Same matches as `fuzzySearch`, in their original order, for lists that have their own sort. */
export function fuzzyFilter<T>(
  items: Iterable<T>,
  query: string,
  getText: (item: T) => SearchText
): T[] {
  return rankItems(items, query, getText).map(({ item }) => item);
}
