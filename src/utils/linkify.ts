export type TextSegment =
  | { type: 'text'; value: string }
  | { type: 'link'; href: string; label: string };

const URL_PATTERN = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)'"\]]+$/;

function trimBalancedTrailingPunctuation(rawUrl: string): { url: string; trailing: string } {
  let url = rawUrl;
  let trailing = '';

  while (url.length > 0) {
    const match = url.match(TRAILING_PUNCTUATION);
    if (!match) break;

    const lastChar = url[url.length - 1];
    // Preserve closing parenthesis if balanced inside URL (e.g., Wikipedia links)
    if (lastChar === ')') {
      const openCount = (url.match(/\(/g) ?? []).length;
      const closeCount = (url.match(/\)/g) ?? []).length;
      if (closeCount <= openCount) break;
    }

    trailing = lastChar + trailing;
    url = url.slice(0, -1);
  }

  return { url, trailing };
}

function isSafeHttpUrl(candidate: string): boolean {
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function tokenizeTextWithLinks(text: string): TextSegment[] {
  if (!text) return [];

  const segments: TextSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(URL_PATTERN)) {
    const matchStart = match.index ?? 0;
    const rawMatch = match[0];

    if (matchStart > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, matchStart) });
    }

    const { url, trailing } = trimBalancedTrailingPunctuation(rawMatch);

    if (url && isSafeHttpUrl(url)) {
      segments.push({ type: 'link', href: url, label: url });
      if (trailing) {
        segments.push({ type: 'text', value: trailing });
      }
    } else {
      segments.push({ type: 'text', value: rawMatch });
    }

    lastIndex = matchStart + rawMatch.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return segments;
}

export function hasLinksInText(text: string): boolean {
  return tokenizeTextWithLinks(text).some((seg) => seg.type === 'link');
}
