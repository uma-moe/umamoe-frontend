import { expect, test } from '@playwright/test';
import { SAMPLE_CAREER_TURN } from '../../src/pages/companion/career/sample-turn';
import { mockAdvertising, mockResources } from './fixtures/api';

const labels = [
  'I want her to run freely and have fun',
  'I want her to perfect her own racing style',
  'I want to train her into a strong racer'
];
const gains = [
  [[13, 9, 0]],
  [
    [1, 1, 23],
    [1, 5, 23]
  ],
  [
    [1, 2, 15],
    [1, 3, 15],
    [1, 4, 15]
  ]
];

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockResources(page);
  const effects = {
    story_id: 830137004,
    cached: false,
    choices: gains.map((own, index) => ({
      choice_number: index + 1,
      branches: [
        {
          branch_index: 0,
          gains: [[4, 30137, 5], [1, 10, 44], ...own, [1, 20, 1]].map(([id, first, second]) => ({
            display_id: id,
            effect_value_0: first,
            effect_value_1: second,
            effect_value_2: 0
          }))
        }
      ]
    }))
  };
  const event = {
    capture_id: 'event',
    turn: 36,
    card_id: 100601,
    scenario_id: 5,
    story_id: 830137004,
    event_id: 830137004,
    support_card_id: 30137,
    chara_id: 0,
    choice_count: 3,
    choice_numbers: [1, 2, 3],
    hovered_choice_number: null,
    choices: labels.map((label, index) => ({ choice_number: index + 1, label, prediction_mark: 0 }))
  };
  const turn = { ...SAMPLE_CAREER_TURN, energy: 55, mood: 4, conditions: [] };
  const timestamp = new Date().toISOString();
  await page.addInitScript(
    (messages) => {
      // Stands in for the worker that receives game data from Umapyon.
      window.Worker = class extends EventTarget {
        onmessage: ((event: MessageEvent) => void) | null = null;
        onerror = null;
        onmessageerror = null;
        constructor() {
          super();
          setTimeout(() => {
            for (const data of messages) this.onmessage?.(new MessageEvent('message', { data }));
          }, 500);
        }
        postMessage() {}
        terminate() {}
      } as unknown as typeof Worker;
    },
    [
      { type: 'connection', state: 'connected', timestamp },
      { type: 'career-turn', turn, timestamp },
      { type: 'career-event', event, timestamp },
      { type: 'career-event-effects', effects, timestamp }
    ]
  );
});

test('an event shows every choice in full at each window size', async ({ page }) => {
  for (const [width, height] of [
    [1440, 950],
    [900, 900],
    [577, 700]
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/companion/career');
    const card = page.locator('.event-card');
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(card.getByLabel('Event chain step 4 of 5')).toBeVisible();
    for (const label of labels) await expect(card.getByText(label)).toBeVisible();

    const overflow = await card.evaluate((element) => {
      const parts = element.querySelectorAll<HTMLElement>(
        '.choice-label, .choice-impacts > *, .eff-tok, h3'
      );
      return [...parts].filter((part) => {
        const box = (part.closest('.choice-cell') ?? element).getBoundingClientRect();
        const rect = part.getBoundingClientRect();
        return (
          rect.width < 8 || rect.right > box.right + 1 || part.scrollWidth > part.clientWidth + 1
        );
      }).length;
    });
    expect(overflow).toBe(0);
  }
});
