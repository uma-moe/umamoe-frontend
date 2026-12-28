import { APTITUDE_GRADES, type AptitudeGrade } from '../../requests/stamina-request';

/** The trainee editor holds grades as strings; the request wants the narrow union. */
export function traineeGrades(values: Array<string>): Array<AptitudeGrade> {
  return values.map((value) => APTITUDE_GRADES.find((grade) => grade === value) ?? 'A');
}

/**
 * A simulator from before the simulated field rejects the request: it names the field it does not know, or, behind a
 * proxy that keeps only the status, answers 422. Say what to do about it.
 */
export function explainStaminaError(message: string) {
  if (message.includes('no race came out as forced_modes ask')) {
    return 'She got into a position fight in none of these races.';
  }

  return /unknown field `|^422\b/.test(message)
    ? 'The simulator running here is an older build that cannot race her in a simulated field. Rebuild and restart it.'
    : message;
}
