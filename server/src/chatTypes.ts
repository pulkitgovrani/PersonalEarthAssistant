import type { Onboarding } from './onboarding.js'

export type ChatHandlers = {
  onWeeklyGoal?: (target: string, note: string | null) => void
  onWin?: (note: string) => void
}

export type ChatTurnParams = {
  userMessage: string
  onboarding: Onboarding | null
  recentLines: string
  statsContext?: string
  winsContext?: string
  onWeeklyGoal?: (target: string, note: string | null) => void
  onWin?: (note: string) => void
}
