/**
 * A skill's activation conditions as the game writes them: `key op value` terms joined by `&`, with `@` between
 * alternatives, any one of which fires it.
 */
export type ConditionOperator = '==' | '!=' | '>=' | '<=' | '>' | '<';

export interface ConditionTerm {
  key: string;
  op: ConditionOperator;
  value: number;
}

const TERM = /^([a-z_]+)(==|!=|>=|<=|>|<)(-?\d+(?:\.\d+)?)$/;

function parseTerm(text: string): ConditionTerm | undefined {
  const match = TERM.exec(text.trim());
  if (match === null) return undefined;

  return { key: match[1]!, op: match[2] as ConditionOperator, value: Number(match[3]) };
}

/** One alternative's terms, without anything that does not read as a term. */
export function parseConditionTerms(alternative: string): ConditionTerm[] {
  return alternative
    .split('&')
    .map(parseTerm)
    .filter((term): term is ConditionTerm => term !== undefined);
}

export function parseConditions(conditions: string): ConditionTerm[][] {
  return conditions.split('@').map(parseConditionTerms);
}

export function conditionHolds({ op, value }: ConditionTerm, actual: number): boolean {
  switch (op) {
    case '==':
      return actual === value;
    case '!=':
      return actual !== value;
    case '>=':
      return actual >= value;
    case '<=':
      return actual <= value;
    case '>':
      return actual > value;
    case '<':
      return actual < value;
  }
}
