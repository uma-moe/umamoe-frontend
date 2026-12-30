import { describe, expect, it } from 'vitest';
import { stripUnityTags } from './unity-rich-text';

describe('stripUnityTags', () => {
  it('removes formatting tags and keeps the text inside them', () => {
    expect(stripUnityTags("It's important to train <i>and</i> have fun!")).toBe(
      "It's important to train and have fun!"
    );
    expect(stripUnityTags('<size=24><b>Speed</b></size> <color=#FF6D26>+10</color>')).toBe(
      'Speed +10'
    );
  });

  it('keeps text without tags, including other angle brackets', () => {
    expect(stripUnityTags('Lovely Training Weather ♪')).toBe('Lovely Training Weather ♪');
    expect(stripUnityTags('I <3 carrots, 1 < 2 > 0')).toBe('I <3 carrots, 1 < 2 > 0');
  });
});
