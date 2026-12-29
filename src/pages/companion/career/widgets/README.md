# Career Helper widgets

Open **Career Helper > Edit layout** and select the **Widgets** tab. Custom widgets are at the end of the list. Drag one onto the HUD, or click it to place it in an available space. Energy gauge, Turns left, Training focus, Support bonds and Skill budget all use the current turn. Select the pencil on an example to customize a copy. The **Live data** tab shows the available values.

Select a widget on the HUD and choose **Hide** to return it to the sidebar. Drag it back, or click it to restore its saved position. **Edit code > Delete widget** removes the saved definition. Choose **Done** to save changes in this browser or **Cancel** to discard them. The demo and live career share the same layout.

## Example

Show the raw Speed gain of the hovered training offer. Fall back to the current Speed stat when there is no selection.

```ts
function render(data: WidgetData): string {
  const offer = data.facilities.find((item) => item.facilityIndex === data.previewFacility);
  const gain = offer?.gains.speed ?? 0;
  const delta = gain > 0 ? `<b>+${gain}</b>` : '';
  return `<span>Speed</span> ${data.stats.speed} ${delta}`;
}
```

```css
body {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4em;
  font-size: clamp(12px, 8vw, 36px);
}

span {
  color: var(--muted);
}

b {
  color: var(--accent);
}
```

## How updates work

The helper runs a synchronous `render(data)` with a fresh copy of the current career snapshot on each change. State does not carry over between calls. Type annotations are stripped without type checking. Return a string of text or display HTML. Use `class`, `style`, `title` or `aria-label` with common layout and text tags, tables, lists, `meter` and `progress`. Escape dynamic text containing `&`, `<` or `>` before inserting it as HTML. CSS applies inside the widget, so viewport units refer to the resized panel.

- `data.stats` and `data.statCaps` use the keys `speed`, `stamina`, `power`, `guts` and `wit`.
- `data.facilities` includes gains, skill points, energy change, failure rate, EV, hints, shards and partners. `previewFacility` includes the helper's preview. `selectedFacility` and `hoveredFacility` reflect the game. A missing selection is `null`. Index zero is valid.
- `deck`, `skills`, `hints` and `scheduledRaces` are lists. `phase`, `event`, `racePreview` and `lastRace` can be `null`. See [widget-data.ts](./widget-data.ts) for the field definitions.

## Styling

Use simple tag and class selectors, descendant or child selectors, and comma-separated lists. Use solid colors, typography, spacing, flex or grid, and the theme colors `var(--accent)` and `var(--muted)`. Both the CSS tab and inline styles use the same [allowed properties and functions](./widget-style.ts). Unsupported rules and declarations are dropped before rendering. Images, external fonts, imports, custom properties, animations and resource URLs are unavailable.

## Limits

Up to 12 widgets share the library. Each has up to 16,384 characters of TypeScript, 8,192 characters of CSS and 32,768 characters of output with at most 256 elements and 16 levels of nesting. A timed-out widget pauses until you edit its code.

Only the host handles the WebSocket and browser storage. Widgets receive selected game values. They run in a fresh QuickJS context inside a worker without host bindings, imports or browser APIs. The result is checked against an allowlist and displayed in a sandboxed, scriptless frame. External requests, links, forms and embedded content are disabled.
