import type { Theme } from '@/stores/theme';

const tags = new Set(
  'div span section header footer main article aside small strong b em i u s sup sub mark br hr p h1 h2 h3 h4 h5 h6 ul ol li dl dt dd pre code table thead tbody tfoot tr th td meter progress'.split(
    ' '
  )
);
const attributes = new Set(['class', 'style', 'title', 'aria-label']);
const gaugeAttributes = new Set(['min', 'max', 'value', 'low', 'high', 'optimum']);
const policy = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

export type WidgetFrame = { ok: true; srcdoc: string } | { ok: false; error: string };

function allowsAttribute(tag: string, name: string) {
  if (attributes.has(name)) return true;

  return (tag === 'meter' || tag === 'progress') && gaugeAttributes.has(name);
}

export function buildWidgetFrame(html: string, css: string, theme: Theme): WidgetFrame {
  if (/<\/style/i.test(css)) return { ok: false, error: 'Enter CSS rules without style tags.' };

  // Template contents are inert. Never insert these nodes into the application document.
  const template = document.createElement('template');
  template.innerHTML = html;
  const elements = template.content.querySelectorAll('*');
  if (elements.length > 256) return { ok: false, error: 'Use at most 256 elements per widget.' };

  for (const element of elements) {
    const tag = element.localName;
    if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !tags.has(tag)) {
      return {
        ok: false,
        error: `<${tag}> is unavailable. Use text, layout tags, tables or gauges.`
      };
    }

    for (const name of element.getAttributeNames()) {
      if (!allowsAttribute(tag, name)) {
        return {
          ok: false,
          error: `The ${name} attribute is unavailable. Use classes and CSS for styling.`
        };
      }
    }
  }

  const dark = theme === 'dark';
  const base = `
    :root {
      color-scheme: ${theme};
      background: ${dark ? '#161616' : '#fff'};
      --accent: ${dark ? '#64b5f6' : '#0069b9'};
      --muted: ${dark ? '#bcbcbc' : '#475569'};
      color: ${dark ? '#fff' : '#111827'};
      font: 14px/1.35 Inter, system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
    }
    * { box-sizing: border-box }
    body { margin: 0; min-height: 100vh; overflow-wrap: anywhere }
  `;

  return {
    ok: true,
    srcdoc: `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>${base}\n${css}</style></head><body>${template.innerHTML}</body></html>`
  };
}
