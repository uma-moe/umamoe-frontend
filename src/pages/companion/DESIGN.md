# Companion design

The Companion sits beside the game, usually in a window about 660px wide. The player looks at it for a second or two between taps, from further away than a normal page. It has to be readable at a glance.

This file only lists what differs from the root [DESIGN.md](../../../DESIGN.md). Colors, borders, shapes, icons, library controls, and copy rules stay the same. When the two disagree, this file wins for:

- everything in `src/pages/companion/`
- the career components in `src/components/game/` that only the Companion renders

## Text size

Players pick the main text size in Appearance, from 12 to 20px. The default is 14px, and the other sizes follow it. Sizes are what the player sees on screen, after any stage zoom.

| Token | Default | Use |
| --- | --- | --- |
| `--font-lg` | 16px (main + 2) | The one name or number that identifies the screen |
| `--font-sm` | 14px (main) | Names, values, buttons, tabs, section headings |
| `--font-xs` | 12px (main - 2, never under 12) | Column headings, tags, secondary labels, and toggles inside live panels |

- Nothing is smaller than 12px. If text only fits below that, remove something else.
- These are the site's own tokens, set from `--companion-text-size` in `companion.css`, so library controls and dialogs grow with them. Use them instead of pixel values, or the text will ignore the player's setting.
- Shared components that hardcode smaller text are raised in `companion.css`, not in the component.
- Rows and controls need room for 20px text.

## Fit

- **Never shrink to fit.** The Career Helper uses `computeCompanionStageGeometry`, which can zoom up for large windows but never below 1. Taller content scrolls.
- **The next action comes first.** The live view shows status, then an open event or race, then the training offers. Everything a player checks less often goes below.
- **Fill the window.** The main list grows into the free height, so extra space shows more rows.
- **One column beside the game.** Use two columns only when each one still fits its content at full text size. If names get cut, drop a column of details or stack the panels.
- **Phones still work.** Live panels stack in narrow windows (`@container cockpit`), and the training table scrolls sideways under its pinned labels.
- **Breakpoints follow the text.** Write container queries in `em` on a container that sets `font-size: var(--font-sm)`, so larger text moves to the roomier layout by itself.
- **Touchable rows.** List rows are `--companion-row-height` (28px) and controls are `--companion-control-height` (30px).

## Content

- **Lead with the decision.** The first thing in a row is what to act on, and the last is what it costs or gains.
- **Show exceptions, not defaults.** If nearly every row has the same tag, remove the tag and mark the rows that differ.
- **Say it once.** Do not repeat a count, name, or setting that is already visible on the same screen.
- **Move the working out of the way.** Formulas, base prices, and hint levels go in a tooltip or info popover.
- **Quiet empty values.** An unset value is a muted `-`, even when it can be edited.
- **Do not rely on color alone.** A state that changes what the player does also has a word.

## Checking a change

Look at the screen at 660x950 (beside the game), 660x620 (short window), 390x844 (phone), and 1300x1000 (wide). Open `/companion/career?sample=finish` in `npm run dev:demo` for the skill buying screen, `sample=1` for the live view, and `sample=sparks` for the spark reroll. If the desktop app is running, the page connects to it and shows your live career instead of the sample, so close the app first.
