// Only emit properties that take local layout, text or color values.
const properties = new Set([
  'display',
  'box-sizing',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'margin',
  'margin-block',
  'margin-inline',
  'margin-top',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'padding',
  'padding-block',
  'padding-inline',
  'padding-top',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'gap',
  'row-gap',
  'column-gap',
  'align-items',
  'align-content',
  'align-self',
  'justify-content',
  'justify-items',
  'justify-self',
  'place-content',
  'place-items',
  'flex',
  'flex-direction',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'flex-wrap',
  'grid-template-columns',
  'grid-template-rows',
  'color',
  'background-color',
  'accent-color',
  'border',
  'border-radius',
  'border-width',
  'border-color',
  'border-style',
  'border-collapse',
  'border-spacing',
  'table-layout',
  'font-size',
  'font-weight',
  'font-style',
  'font-family',
  'font-variant-numeric',
  'line-height',
  'text-align',
  'text-transform',
  'text-decoration',
  'text-overflow',
  'letter-spacing',
  'white-space',
  'vertical-align',
  'overflow',
  'overflow-wrap',
  'word-break',
  'opacity'
]);

const functions = new Set([
  'rgb',
  'rgba',
  'hsl',
  'hsla',
  'min',
  'max',
  'clamp',
  'minmax',
  'calc',
  'var'
]);

function localValue(value: string) {
  if (value.length > 256 || !/^[a-zA-Z0-9#.,%()+\s-]+$/.test(value)) return false;

  let depth = 0;
  for (const token of value.matchAll(/([a-zA-Z0-9_-]*)\(|\)/g)) {
    if (token[0] === ')') {
      depth--;
      if (depth < 0) return false;
    } else {
      depth++;
      if (depth > 4 || !token[1] || !functions.has(token[1].toLowerCase())) return false;
    }
  }

  return depth === 0;
}

export function widgetDeclarations(text: string): string {
  const declarations: string[] = [];
  for (const declaration of text.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 1) continue;

    const name = declaration.slice(0, colon).trim().toLowerCase();
    const property = name === 'background' ? 'background-color' : name;
    const value = declaration.slice(colon + 1).trim();
    if (properties.has(property) && localValue(value)) {
      declarations.push(property + ': ' + value);
    }
  }

  return declarations.join('; ');
}

function simpleSelector(selector: string) {
  if (!selector || selector.length > 128) return false;

  const parts = selector.split(/\s*>\s*|\s+/);
  return (
    parts.length <= 4 &&
    parts.every(
      (part) => part === ':root' || /^(?:\*|[a-zA-Z][\w-]*|\.[\w-]+)(?:\.[\w-]+)*$/.test(part)
    )
  );
}

export function widgetStylesheet(css: string): string {
  const rules: string[] = [];
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  for (const rule of plain.split('}')) {
    const [selector, body, nested] = rule.split('{');
    if (!selector || !body || nested !== undefined) continue;

    const selectors = selector.split(',').map((item) => item.trim());
    if (selectors.length > 8 || !selectors.every(simpleSelector)) continue;

    const declarations = widgetDeclarations(body);
    if (declarations) rules.push(selectors.join(', ') + ' { ' + declarations + ' }');
  }

  return rules.join('\n');
}
