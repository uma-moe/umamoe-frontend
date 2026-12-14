import { describe, expect, it } from 'vitest';
import { buildWidgetFrame } from './widget-frame';

describe('widget display boundary', () => {
  it('preserves formatting and progress values behind a restrictive frame policy', () => {
    const html = '<div class="turn">Turn &lt;5</div><progress value="0" max="100"></progress>';
    const frame = buildWidgetFrame(html, '.turn { color: red }', 'dark');

    expect(frame.ok).toBe(true);
    if (!frame.ok) return;

    expect(frame.srcdoc).toContain(html);
    expect(frame.srcdoc).toContain('.turn { color: red }');
    expect(frame.srcdoc).toContain("default-src 'none'");
    expect(frame.srcdoc).toContain("style-src 'unsafe-inline'");
  });

  it.each([
    '<script>throw 1</script>',
    '<p onclick="alert(1)">Text</p>',
    '<svg><a></a></svg>',
    '<img src="https://example.invalid">',
    '<link rel="preconnect" href="https://example.invalid">',
    '<meta http-equiv="refresh" content="0">',
    '<a href="/">Leave</a>',
    '<form><input></form>',
    '<iframe srcdoc="test"></iframe>',
    '<custom-element></custom-element>',
    '<p is="custom-element"></p>',
    '<template><div>hidden</div></template>'
  ])('does not render %s', (html) => {
    expect(buildWidgetFrame(html, '', 'light').ok).toBe(false);
  });

  it('limits the number of rendered elements', () => {
    expect(buildWidgetFrame('<div></div>'.repeat(257), '', 'dark').ok).toBe(false);
  });

  it('rejects attempts to close the style element from CSS', () => {
    const frame = buildWidgetFrame('Text', '/* </sTyLe ><meta http-equiv="refresh"> */', 'dark');

    expect(frame.ok).toBe(false);
  });
});
