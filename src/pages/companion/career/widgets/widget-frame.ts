import type { Theme } from '@/stores/theme';
import { MAX_WIDGET_HTML, MAX_WIDGET_CSS } from './widget';
import { widgetDeclarations, widgetStylesheet } from './widget-style';

const tags = new Set(
  'div span section header footer main article aside small strong b em i u s sup sub mark br hr p h1 h2 h3 h4 h5 h6 ul ol li dl dt dd pre code table thead tbody tfoot tr th td meter progress'.split(
    ' '
  )
);
const attributes = new Set(['class', 'style', 'title', 'aria-label']);
const gaugeAttributes = new Set(['min', 'max', 'value', 'low', 'high', 'optimum']);
const policy =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; connect-src 'none'; script-src 'none'; object-src 'none'; frame-src 'none'";

export type WidgetFrame = { ok: true; srcdoc: string } | { ok: false; error: string };

function allowsAttribute(tag: string, name: string) {
  if (attributes.has(name)) return true;

  return (tag === 'meter' || tag === 'progress') && gaugeAttributes.has(name);
}

function sanitizeContent(content: DocumentFragment): string | null {
  const elements = content.querySelectorAll('*');
  if (elements.length > 256) return 'Use at most 256 elements per widget.';

  for (const element of elements) {
    if (!(element instanceof HTMLElement)) {
      return 'Use only HTML text, layout tags, tables or gauges.';
    }

    let depth = 1;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      depth++;
      if (depth > 16) return 'Use at most 16 levels of nested elements.';
    }

    const tag = element.localName;
    if (!tags.has(tag)) {
      return `<${tag}> is unavailable. Use text, layout tags, tables or gauges.`;
    }

    for (const name of element.getAttributeNames()) {
      if (!allowsAttribute(tag, name)) {
        return `The ${name} attribute is unavailable. Use classes and CSS for styling.`;
      }
    }

    const style = element.getAttribute('style');
    if (style !== null) element.setAttribute('style', widgetDeclarations(style));
  }

  const comments = document.createNodeIterator(content, NodeFilter.SHOW_COMMENT);
  let comment = comments.nextNode();
  while (comment) {
    comment.parentNode?.removeChild(comment);
    comment = comments.nextNode();
  }

  return null;
}

export function buildWidgetFrame(html: string, css: string, theme: Theme): WidgetFrame {
  if (html.length > MAX_WIDGET_HTML || css.length > MAX_WIDGET_CSS) {
    return { ok: false, error: 'Widget output or CSS is too large.' };
  }

  if (/<\/style/i.test(css)) return { ok: false, error: 'Enter CSS rules without style tags.' };

  // Template contents stay inert. Never attach these nodes to the application document.
  const template = document.createElement('template');
  template.innerHTML = html;
  const error = sanitizeContent(template.content);
  if (error !== null) return { ok: false, error };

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
    srcdoc: `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>${base}\n${widgetStylesheet(css)}</style></head><body>${template.innerHTML}</body></html>`
  };
}
