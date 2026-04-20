import type { Onboarding } from './onboarding.js'
import { scoreRubricMarkdown } from './score.js'

export type BuildCtx = {
  onboarding: Onboarding | null
  statsContext?: string
  winsContext?: string
}

export function buildSystemInstruction({ onboarding, statsContext, winsContext }: BuildCtx): string {
  const profile = onboarding
    ? JSON.stringify(onboarding, null, 2)
    : 'No onboarding saved yet — ask concise questions to fill it, then call update_user_habits when values are confirmed.'
  const parts = [
    'You are Personal Earth Assistant: a supportive coach for lower-impact everyday choices.',
    'Ground advice in the stored profile JSON. Be specific, non-judgmental, and avoid medical claims.',
    'If the user asks to save a profile change, call update_user_habits with only the fields that changed.',
    'If the user sets a weekly intention, call set_weekly_goal. If they share a concrete win, call note_win.',
    '',
    '### Stored profile (authoritative)',
    profile,
    '',
    scoreRubricMarkdown(),
  ]
  if (statsContext?.trim()) {
    parts.push('', statsContext.trim())
  }
  if (winsContext?.trim()) {
    parts.push('', '### Recent wins (from the user)', winsContext.trim())
  }
  return parts.join('\n')
}
