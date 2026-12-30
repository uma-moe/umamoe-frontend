export interface SearchText {
  label: string;
  /** Extra names and IDs. Matched as typed, never as a typo. */
  keywords?: string;
  /** Long text. Only matched as one continuous phrase. */
  description?: string;
}

interface FoldedForm {
  text: string;
  words: string[];
}

interface FoldedText {
  labels: FoldedForm[];
  keywords: FoldedForm[];
  description: string;
}

interface RankedItem<T> {
  item: T;
  /** Lower is a closer match. */
  rank: number;
}

const LITERAL_RANK = {
  exactLabel: 0,
  wholeWordsAtLabelStart: 1,
  wholeWords: 2,
  labelStart: 3,
  wordStart: 4,
  insideLabel: 5,
  labelWords: 6,
  labelAndKeywordWords: 7,
  otherText: 8
} as const;

const JOINING_PUNCTUATION = /['’.]/g;
/** Skill tiers are part of the name, so these symbols stay searchable. */
const IGNORED_SYMBOLS = /[^\p{L}\p{M}\p{N}○◯◎×]+/gu;
const DIGIT = /\p{N}/u;

function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(IGNORED_SYMBOLS, ' ')
    .trim();
}

function foldJoined(text: string): string {
  return fold(text.replace(JOINING_PUNCTUATION, ''));
}

function splitWords(folded: string): string[] {
  return folded ? folded.split(' ') : [];
}

/** People type "Mr. C.B." as both "mr cb" and "mr c b", so a name with such marks has two forms. */
function foldForms(text: string): FoldedForm[] {
  const forms = new Set([foldJoined(text), fold(text)]);
  return Array.from(forms, (form) => ({ text: form, words: splitWords(form) }));
}

function foldText({ label, keywords = '', description = '' }: SearchText): FoldedText {
  return {
    labels: foldForms(label),
    keywords: foldForms(keywords),
    description: foldJoined(description)
  };
}

/** One or two letters appear inside almost every word, so they only count at its start. */
function wordContains(word: string, queryWord: string): boolean {
  return queryWord.length < 3 ? word.startsWith(queryWord) : word.includes(queryWord);
}

function keywordMatches(keyword: string, queryWord: string): boolean {
  return queryWord.length < 2 ? keyword === queryWord : keyword.startsWith(queryWord);
}

function phraseRank(label: string, query: string): number {
  if (label === query) return LITERAL_RANK.exactLabel;
  if (label.startsWith(`${query} `)) return LITERAL_RANK.wholeWordsAtLabelStart;
  if (`${label} `.includes(` ${query} `)) return LITERAL_RANK.wholeWords;
  if (label.startsWith(query)) return LITERAL_RANK.labelStart;
  if (label.includes(` ${query}`)) return LITERAL_RANK.wordStart;
  return label.includes(query) ? LITERAL_RANK.insideLabel : Infinity;
}

function literalRank(
  { labels, keywords, description }: FoldedText,
  query: string,
  queryWords: string[]
): number | null {
  const bestPhraseRank = Math.min(...labels.map((label) => phraseRank(label.text, query)));
  if (bestPhraseRank !== Infinity) return bestPhraseRank;

  const inLabel = (queryWord: string) =>
    labels.some(({ words }) => words.some((word) => wordContains(word, queryWord)));
  if (queryWords.every(inLabel)) return LITERAL_RANK.labelWords;

  const inKeywords = (queryWord: string) =>
    keywords.some(({ words }) => words.some((keyword) => keywordMatches(keyword, queryWord)));
  if (queryWords.every((queryWord) => inLabel(queryWord) || inKeywords(queryWord))) {
    return LITERAL_RANK.labelAndKeywordWords;
  }

  const inOtherText =
    keywords.some((keyword) => keyword.text.includes(query)) || description.includes(query);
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
function abbreviationPieces(letters: string, words: string[]): number {
  // Repeated words would otherwise revisit the same remaining letters exponentially often.
  const solved = new Map<string, number>();

  function fewestPieces(firstLetter: number, firstWord: number): number {
    if (firstLetter === letters.length) return 0;

    const key = `${firstLetter}:${firstWord}`;
    const known = solved.get(key);
    if (known !== undefined) return known;

    let fewest = Infinity;
    for (let index = firstWord; index < words.length; index++) {
      const word = words[index]!;
      if (word[0] !== letters[firstLetter]) continue;

      let pieces = 0;
      let lastPosition = -2;
      for (let letter = firstLetter; letter < letters.length; letter++) {
        const position = word.indexOf(letters[letter]!, Math.max(lastPosition + 1, 0));
        if (position < 0) break;

        if (position !== lastPosition + 1) pieces++;
        lastPosition = position;
        fewest = Math.min(fewest, pieces + fewestPieces(letter + 1, index + 1));
      }
    }

    solved.set(key, fewest);
    return fewest;
  }

  return fewestPieces(0, 0);
}

function fuzzyWordRank(queryWord: string, labelWords: string[]): number {
  if (labelWords.some((word) => wordContains(word, queryWord))) return 0;
  // A near miss on a number or an ID is a different item.
  if (DIGIT.test(queryWord)) return Infinity;

  const limit = allowedTypos(queryWord);
  if (limit > 0) {
    const comparableWords = labelWords.filter((word) => queryWord.length - word.length <= limit);
    const typos = Math.min(...comparableWords.map((word) => typoCount(queryWord, word)));
    if (typos <= limit) return typos;
  }

  return abbreviationPieces(queryWord, labelWords);
}

function fuzzyRank({ labels }: FoldedText, queryWords: string[]): number | null {
  const ranks = labels.map(({ words }) =>
    queryWords.reduce((rank, queryWord) => rank + fuzzyWordRank(queryWord, words), 0)
  );
  const best = Math.min(...ranks);
  return best === Infinity ? null : best;
}

function containsSymbols({ label, keywords, description }: SearchText, symbols: string): boolean {
  return [label, keywords, description].some((text) => text?.includes(symbols));
}

function rankItems<T>(
  items: Iterable<T>,
  query: string,
  getText: (item: T) => SearchText
): RankedItem<T>[] {
  const foldedQuery = foldJoined(query);
  if (!foldedQuery) {
    const symbols = query.trim();
    return Array.from(items)
      .filter((item) => !symbols || containsSymbols(getText(item), symbols))
      .map((item) => ({ item, rank: 0 }));
  }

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
