import type { ParsedRaceCapture } from './race-capture-parser';

const SKILL_EVENT = 3;

/** A skill another runner activated whose effect reached this runner, such as a debuff. */
export interface ReceivedSkill {
  time: number;
  skillId: number;
  casterIndex: number;
  targetIndex: number;
}

/** A skill event names the runners its effect reached as one bit per gate. */
function maskedRunners(targetMask: number, runnerCount: number): number[] {
  const runners: number[] = [];
  for (let index = 0; index < runnerCount; index++)
    if ((targetMask >>> index) & 1) runners.push(index);

  return runners;
}

export function receivedSkills(capture: ParsedRaceCapture): ReceivedSkill[] {
  return capture.events.flatMap((event) => {
    if (event.type !== SKILL_EVENT) return [];

    const [casterIndex, skillId, , , targetMask] = event.params;
    if (casterIndex === undefined || skillId === undefined || targetMask === undefined) return [];
    if (!capture.runners.some((runner) => runner.index === casterIndex)) return [];

    return maskedRunners(targetMask, capture.runners.length)
      .filter((targetIndex) => targetIndex !== casterIndex)
      .map((targetIndex) => ({ time: event.frameTime, skillId, casterIndex, targetIndex }));
  });
}
