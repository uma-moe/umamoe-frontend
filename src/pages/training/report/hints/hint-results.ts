import { placementOdds } from '@/lib/game-data/support-cards/specialty';
import type {
  AnalyzedTurnRow,
  AnalyzedOfferedPartner,
  RunAnalysisReport
} from '../../training-analysis';
import type { StatSupport } from '../placement-luck';
import { observedRolls } from '../rolls';

type Placement =
  | { kind: 'measured'; onStat: boolean; chance: number; estimated: boolean }
  | { kind: 'forced' | 'unknown' };

interface Offer {
  turn: number;
  calendarLabel: string;
  cardId: number | null;
  facility: number;
  chosen: boolean;
  placement: Placement;
}

type Board = 'complete' | 'incomplete' | 'forced';

function hintBoard(row: AnalyzedTurnRow, scenarioId: number): Board {
  if (row.scenario?.tree?.active === 'blue') return 'forced';
  if (scenarioId === 5 && !row.scenario?.tree) return 'incomplete';

  const rooms = row.offeredFacilities;
  if (rooms.length !== 5) return 'incomplete';

  const full = rooms.every(
    (room, i) => room.facility === i && room.partnersRecorded && room.hintsRecorded
  );
  return full ? 'complete' : 'incomplete';
}

function comparePlacement({
  row,
  board,
  cards,
  partner,
  facility
}: {
  row: AnalyzedTurnRow;
  board: Board;
  cards: StatSupport[];
  partner: AnalyzedOfferedPartner;
  facility: number;
}): Placement {
  if (board === 'forced') return { kind: 'forced' };
  if (board !== 'complete') return { kind: 'unknown' };

  const card = cards.find(
    (candidate) => candidate.position - 1 === partner.slotIdx && candidate.id === partner.cardId
  );
  if (!card) return { kind: 'unknown' };

  const ambiguous = row.offeredFacilities.some(
    (room) =>
      room.facility !== facility && room.partners.some((other) => other.slotIdx === partner.slotIdx)
  );
  if (ambiguous) return { kind: 'unknown' };

  const bond = row.bonds.get(card.position) ?? row.bonds.get(card.id);
  const odds = placementOdds(card, bond);
  if (!odds) return { kind: 'unknown' };

  // A hint identifies a card that's already present, so exclude the absent outcome.
  return {
    kind: 'measured',
    onStat: facility === card.facility,
    chance: odds.on / (odds.on + odds.off),
    estimated: card.estimated
  };
}

function summarizePlacement(offers: Offer[]) {
  const measured = offers.map((offer) => offer.placement).filter((p) => p.kind === 'measured');
  if (!measured.length) return null;

  const onStat = measured.filter((p) => p.onStat).length;
  return {
    onStat,
    total: measured.length,
    estimated: measured.some((p) => p.estimated),
    ...observedRolls(
      measured.map((p) => p.chance),
      onStat
    )
  };
}

export function hintResults(
  report: Pick<RunAnalysisReport, 'allHints' | 'turns' | 'placementCards' | 'scenarioId'>
) {
  const { turns, placementCards, allHints } = report;
  const offers: Offer[] = [];
  let measuredTurns = 0;
  let completeBoards = 0;
  let boardsWithHints = 0;

  for (const [index, row] of turns.entries()) {
    const next = turns[index + 1];
    if (row.recorded.hints && next?.turn === row.turn + 1 && next.recorded.hints) measuredTurns++;

    const rooms = row.offeredFacilities;
    if (!rooms.length) continue;

    const board = hintBoard(row, report.scenarioId);
    const before = offers.length;
    for (const room of rooms) {
      for (const [index, partner] of room.partners.entries()) {
        if (!partner.hasHint) continue;
        if (room.partners.findIndex((p) => p.targetId === partner.targetId) !== index) continue;

        offers.push({
          turn: row.turn,
          calendarLabel: row.calendarLabel,
          cardId: partner.cardId,
          facility: room.facility,
          chosen: room.isChosen && !row.inferred,
          placement: comparePlacement({
            row,
            board,
            cards: placementCards,
            partner,
            facility: room.facility
          })
        });
      }
    }

    if (board === 'complete') {
      completeBoards++;
      if (offers.length > before) boardsWithHints++;
    }
  }

  const levels =
    measuredTurns && allHints.every((hint) => hint.gain !== null)
      ? allHints.reduce((sum, hint) => sum + (hint.gain ?? 0), 0)
      : null;

  return {
    gains: allHints,
    skills: new Set(allHints.map((hint) => hint.skillId)).size,
    levels,
    measuredTurns,
    offers,
    completeBoards,
    boardsWithHints,
    forced: offers.filter((offer) => offer.placement.kind === 'forced').length,
    placement: summarizePlacement(offers)
  };
}
