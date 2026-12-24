const BORROWED_USE_TYPE = 1;

/** The game keeps a borrowed parent in the player's own veteran list during a career. */
export function isBorrowedVeteran(raw: unknown): boolean {
  return (
    typeof raw === 'object' &&
    raw !== null &&
    'use_type' in raw &&
    raw.use_type === BORROWED_USE_TYPE
  );
}
