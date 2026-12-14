import type { CareerStep } from './turns';

export function supportPlacements(steps: CareerStep[], ids: number[]) {
  const turns = steps.filter((s) => s.row.offeredFacilities.length > 0);
  const phases = [...new Set(turns.map((t) => t.row.phase))];
  const cards = ids.map((id) => {
    const positions = turns.map((step) => {
      const offer = step.row.offeredFacilities.find((f) => f.partners.some((p) => p.cardId === id));
      const partner = offer?.partners.find((p) => p.cardId === id);
      return { step, offer, partner };
    });
    const ready = positions.filter((p) => p.partner?.isRainbow);
    const used = positions.filter((p) => p.offer?.isChosen);
    const measured = used.flatMap((p) => p.step.gain('Stats') ?? []);
    return {
      id,
      positions,
      offered: positions.filter((p) => p.offer).length,
      taken: used.length,
      friendship: ready.length,
      takenFriendship: ready.filter((p) => p.offer?.isChosen).length,
      hints: positions.filter((p) => p.partner?.hasHint).length,
      net: measured.length ? measured.reduce((a, b) => a + b, 0) : null
    };
  });

  const pairs = cards.flatMap((left, index) =>
    cards.slice(index + 1).map((right) => {
      let expected = 0;
      const together = left.positions.filter(
        (p, i) => p.offer && p.offer === right.positions[i]?.offer
      );
      // Shuffle one card within each year, holding both cards' facility frequencies fixed.
      for (const phase of phases) {
        const n = turns.filter((t) => t.row.phase === phase).length;
        for (let i = 0; i < 5; i++) {
          const frequency = (card: typeof left) =>
            card.positions.filter((p) => p.step.row.phase === phase && p.offer?.facility === i)
              .length;
          expected += (frequency(left) * frequency(right)) / n;
        }
      }
      return {
        a: left.id,
        b: right.id,
        expected,
        together,
        used: together.filter((p) => p.offer?.isChosen).length
      };
    })
  );
  return {
    cards,
    turns,
    phases,
    pairs: pairs.sort((a, b) => b.together.length - a.together.length)
  };
}
