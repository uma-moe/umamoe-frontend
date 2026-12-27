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

  it('rejects deeply nested layouts', () => {
    const html = '<div>'.repeat(17) + 'Nested' + '</div>'.repeat(17);
    expect(buildWidgetFrame(html, '', 'dark').ok).toBe(false);
  });

  it('preserves local formatting and discards resource references before creating the frame', () => {
    const html = '<div style="background: url(/outside); color: var(--accent)">Energy</div>';
    const css = `
      @import "https://widget.invalid/style";
      @font-face { font-family: remote; src: url(/outside) }
      body { display: grid; background: image-set("https://widget.invalid/image" 1x) }
      div { font-size: clamp(12px, 6vw, 22px); --custom: url(/outside); cursor: url(/outside), auto }
    `;
    const frame = buildWidgetFrame(html, css, 'dark');

    expect(frame.ok).toBe(true);
    if (!frame.ok) return;

    expect(frame.srcdoc).toContain('style="color: var(--accent)"');
    expect(frame.srcdoc).toContain('display: grid');
    expect(frame.srcdoc).toContain('font-size: clamp(12px, 6vw, 22px)');
    expect(frame.srcdoc).not.toMatch(
      /outside|widget\.invalid|@import|@font-face|image-set|--custom/
    );
  });

  it('removes unsupported styles and comments from both HTML and CSS', () => {
    const html = '<!-- note --><span style="color: red; background: u&#114;l(test)">Test</span>';
    const css = String.raw`span { color: rgb(1, 200, 3); background: u\72l(test); animation: spin 1s infinite }`;
    const frame = buildWidgetFrame(html, css, 'light');

    expect(frame.ok).toBe(true);
    if (!frame.ok) return;

    expect(frame.srcdoc).toContain('color: rgb(1, 200, 3)');
    expect(frame.srcdoc).toContain('<span style="color: red">Test</span>');
    expect(frame.srcdoc).not.toMatch(/note|test|animation/);
  });

  it('checks size limits at the frame boundary', () => {
    expect(buildWidgetFrame('x'.repeat(32769), '', 'dark').ok).toBe(false);
    expect(buildWidgetFrame('Text', ' '.repeat(8193), 'dark').ok).toBe(false);
  });

  it('rejects attempts to close the style element from CSS', () => {
    const frame = buildWidgetFrame('Text', '/* </sTyLe ><meta http-equiv="refresh"> */', 'dark');

    expect(frame.ok).toBe(false);
  });
});
