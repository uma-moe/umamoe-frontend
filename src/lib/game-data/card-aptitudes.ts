/**
 * Base aptitudes per card, from `master.mdb` `card_rarity_data`.
 *
 * Each entry is ten digits in `CARD_APTITUDE_FIELDS` order, 1=G … 8=S. Aptitudes are the
 * same on every rarity row of a card, so one entry per card is enough. Snapshot taken
 * 2026-11-05; regenerate when the game adds cards.
 */
export const CARD_APTITUDE_FIELDS = [
  'proper_ground_turf',
  'proper_ground_dirt',
  'proper_distance_short',
  'proper_distance_mile',
  'proper_distance_middle',
  'proper_distance_long',
  'proper_running_style_nige',
  'proper_running_style_senko',
  'proper_running_style_sashi',
  'proper_running_style_oikomi'
] as const;

export type CardAptitudeField = (typeof CARD_APTITUDE_FIELDS)[number];

/** Pink factor id per aptitude, so a spark can be mapped back to the grade it raises. */
export const APTITUDE_PINK_FACTOR: Record<CardAptitudeField, number> = {
  proper_ground_turf: 110,
  proper_ground_dirt: 120,
  proper_distance_short: 310,
  proper_distance_mile: 320,
  proper_distance_middle: 330,
  proper_distance_long: 340,
  proper_running_style_nige: 210,
  proper_running_style_senko: 220,
  proper_running_style_sashi: 230,
  proper_running_style_oikomi: 240
};

export function emptyAptitudeStars(): Record<CardAptitudeField, number> {
  return Object.fromEntries(CARD_APTITUDE_FIELDS.map((field) => [field, 0])) as Record<
    CardAptitudeField,
    number
  >;
}

/** Pink stars per aptitude, summed from a set of sparks (any star level counts). */
export function aptitudeStars(
  sparks: readonly { type: number; factorId: number; level: number }[]
): Record<CardAptitudeField, number> {
  const stars = emptyAptitudeStars();
  const byFactor = new Map(
    CARD_APTITUDE_FIELDS.map((field) => [APTITUDE_PINK_FACTOR[field], field] as const)
  );

  for (const spark of sparks) {
    if (spark.type !== 1) continue;
    const field = byFactor.get(spark.factorId);
    if (field) stars[field] += spark.level;
  }
  return stars;
}

/**
 * Grade after inherited pinks, on the community chart: 1-3★ +1, 4-6★ +2, 7-9★ +3, 10+★ +4.
 * S is only reachable from a mid-run inheritance, so inherited pinks stop at A.
 */
export function inheritedAptitudeGrade(base: number, stars: number): number {
  const gain = stars >= 10 ? 4 : stars >= 7 ? 3 : stars >= 4 ? 2 : stars >= 1 ? 1 : 0;
  return Math.min(7, base + gain);
}

const ENCODED: Record<number, string> = {
  100101: '7125771775',
  100102: '7125771775',
  100103: '7125771775',
  100201: '7147737531',
  100301: '7123764753',
  100302: '7123764753',
  100401: '7467657311',
  100402: '7467657311',
  100501: '7267635751',
  100502: '7267635751',
  100601: '7637762774',
  100602: '7637762774',
  100701: '7115771667',
  100702: '7115771667',
  100801: '7127725672',
  100802: '7127735672',
  100901: '7127767731',
  100902: '7126777731',
  101001: '7677315731',
  101002: '7677315731',
  101101: '7117672772',
  101102: '7117672772',
  101201: '7347761657',
  101301: '7312776742',
  101302: '7312776742',
  101303: '7312776742',
  101401: '7627763775',
  101402: '7627763775',
  101501: '7313775771',
  101502: '7313775771',
  101601: '7126771774',
  101602: '7126771774',
  101701: '7135776775',
  101702: '7135776775',
  101801: '7156734771',
  101802: '7156734771',
  101901: '7727711776',
  101902: '7727711776',
  102001: '7115777643',
  102002: '7115777643',
  102101: '7213771777',
  102102: '7213771777',
  102201: '7127754735',
  102202: '7127754735',
  102301: '7225773763',
  102302: '7225773763',
  102401: '7344777766',
  102402: '7344777766',
  102501: '7112671575',
  102601: '7156767311',
  102602: '7156767311',
  102701: '7135762772',
  102702: '7135762772',
  102801: '7276216751',
  102901: '7647735721',
  103001: '7135776751',
  103002: '7135776751',
  103101: '7117757511',
  103102: '7117757511',
  103201: '7114763762',
  103301: '7125751167',
  103401: '7726771667',
  103402: '7726771667',
  103501: '7112761671',
  103502: '7112761671',
  103601: '7113771577',
  103701: '7112771675',
  103702: '7112771675',
  103801: '7274116731',
  103802: '7274116731',
  103901: '7146721574',
  104001: '7427662772',
  104002: '7427662772',
  104101: '7176117721',
  104201: '7277315776',
  104401: '7137741177',
  104501: '7111774761',
  104502: '7111774761',
  104601: '3767737411',
  104602: '3767737411',
  104701: '7113771773',
  104801: '7112765761',
  104901: '7115761774',
  105001: '7124771267',
  105002: '7124771267',
  105101: '7277312771',
  105201: '1776111176',
  105202: '1777111176',
  105301: '7477511375',
  105601: '7225771672',
  105602: '7225771672',
  105801: '7312772763',
  105802: '7312772763',
  105901: '7137725671',
  105902: '7137725671',
  106001: '7115772674',
  106002: '7115772674',
  106101: '7176651674',
  106102: '7176651674',
  106201: '7114772773',
  106401: '7112777321',
  106501: '7167637711',
  106701: '7115771674',
  106702: '7115771674',
  106801: '7135777651',
  106802: '7135777651',
  106901: '7137736721',
  107101: '7236745741',
  107201: '7316732771',
  107401: '7125771477',
  107801: '7467713751',
  108701: '7176117711',
  109801: '2757717751',
  109901: '1727736711',
  110001: '1747735753'
};

/** Numeric grades (1=G … 8=S) for a card, or undefined when the card is unknown. */
export function cardAptitudes(cardId: number): Record<CardAptitudeField, number> | undefined {
  const encoded = ENCODED[cardId];
  if (!encoded || encoded.length !== CARD_APTITUDE_FIELDS.length) return undefined;

  const grades = {} as Record<CardAptitudeField, number>;
  CARD_APTITUDE_FIELDS.forEach((field, index) => {
    grades[field] = Number(encoded[index]);
  });
  return grades;
}
