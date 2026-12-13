import { describe, expect, it } from 'vitest';
import { hasLinksInText, tokenizeTextWithLinks } from './linkify';

describe('utils/linkify', () => {
  it('detects https URLs and trims trailing punctuation safely', () => {
    const segs = tokenizeTextWithLinks(
      'Great Kyoto trip! Photos: https://photos.app.goo.gl/abc123, and wiki https://en.wikipedia.org/wiki/Kyoto_(city).',
    );

    const links = segs.filter((s) => s.type === 'link');
    expect(links).toHaveLength(2);
    expect(links[0]).toEqual({
      type: 'link',
      href: 'https://photos.app.goo.gl/abc123',
      label: 'https://photos.app.goo.gl/abc123',
    });
    expect(links[1]).toEqual({
      type: 'link',
      href: 'https://en.wikipedia.org/wiki/Kyoto_(city)',
      label: 'https://en.wikipedia.org/wiki/Kyoto_(city)',
    });
  });

  it('ignores non-http schemes like javascript:', () => {
    const segs = tokenizeTextWithLinks('Do not click javascript:alert(1)');
    expect(segs.every((s) => s.type === 'text')).toBe(true);
    expect(hasLinksInText('javascript:alert(1)')).toBe(false);
  });
});
