import { skillTier } from '@/lib/game-data/skills/skill-priorities';
import type { LiveSparkReadiness } from '../career-sparks';

export function readinessBadgeTone(
  label: LiveSparkReadiness['readinessLabel']
): 'success' | 'accent' | 'warning' | 'neutral' {
  if (label === 'Ready') return 'success';
  if (label === 'On Track') return 'accent';
  if (label === 'Needs Work') return 'warning';
  return 'neutral';
}

export function scenarioMatchLabel(match: LiveSparkReadiness['scenarioFit']['loopMatch']): string {
  if (match === 'ideal') return 'Ideal';
  if (match === 'good') return 'Good';
  return 'Off-path';
}

export function loopTierLabel(tier: 'core' | 'high' | 'situational'): string {
  if (tier === 'core') return skillTier.core;
  if (tier === 'high') return 'High';
  return 'Sit';
}
