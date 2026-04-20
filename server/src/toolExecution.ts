import type { FunctionResponsePart } from '@google/generative-ai'
import type { FunctionCall } from '@google/generative-ai'
import type { Onboarding } from './onboarding.js'
import { mergeOnboarding, parsePartialOnboarding } from './onboarding.js'
import { computeEarthScore } from './score.js'
import type { ChatHandlers } from './chatTypes.js'

export function handleGeminiFunctionCalls(
  calls: FunctionCall[],
  onboarding: Onboarding | null,
  mergedPatch: Partial<Onboarding>,
  handlers: ChatHandlers,
): FunctionResponsePart[] {
  const parts: FunctionResponsePart[] = []
  for (const call of calls) {
    const fr = executeByName(call.name, call.args, onboarding, mergedPatch, handlers)
    if (fr) parts.push(fr)
  }
  return parts
}

/** OpenAI/Groq: one tool call → JSON string content for role=tool */
export function executeToolForGroq(
  name: string,
  rawArgs: unknown,
  onboarding: Onboarding | null,
  mergedPatch: Partial<Onboarding>,
  handlers: ChatHandlers,
): string {
  const part = executeByName(name, rawArgs, onboarding, mergedPatch, handlers)
  if (!part?.functionResponse?.response) {
    return JSON.stringify({ ok: false, error: 'unknown_or_invalid_tool' })
  }
  return JSON.stringify(part.functionResponse.response)
}

function executeByName(
  name: string,
  rawArgs: unknown,
  onboarding: Onboarding | null,
  mergedPatch: Partial<Onboarding>,
  handlers: ChatHandlers,
): FunctionResponsePart | null {
  if (name === 'update_user_habits' && rawArgs) {
    try {
      const patch = parsePartialOnboarding(rawArgs)
      Object.assign(mergedPatch, patch)
      let previewScore: number | null = null
      try {
        const combined = mergeOnboarding(
          onboarding,
          mergedPatch as Record<string, unknown>,
        )
        previewScore = computeEarthScore(combined).total
      } catch {
        previewScore = null
      }
      return {
        functionResponse: {
          name,
          response: {
            ok: true,
            savedFields: Object.keys(patch),
            previewScore,
          },
        },
      }
    } catch {
      return {
        functionResponse: {
          name,
          response: { ok: false, error: 'Invalid fields' },
        },
      }
    }
  }
  if (name === 'set_weekly_goal' && rawArgs) {
    const args = rawArgs as Record<string, unknown>
    const target = typeof args.target === 'string' ? args.target.trim() : ''
    const note =
      typeof args.note === 'string' ? args.note.trim() || null : null
    if (target && handlers.onWeeklyGoal) {
      handlers.onWeeklyGoal(target, note)
      return {
        functionResponse: {
          name,
          response: { ok: true, saved: true },
        },
      }
    }
    return {
      functionResponse: {
        name,
        response: { ok: false, error: 'Missing target' },
      },
    }
  }
  if (name === 'note_win' && rawArgs) {
    const args = rawArgs as Record<string, unknown>
    const note = typeof args.note === 'string' ? args.note.trim() : ''
    if (note && handlers.onWin) {
      handlers.onWin(note)
      return {
        functionResponse: {
          name,
          response: { ok: true, saved: true },
        },
      }
    }
    return {
      functionResponse: {
        name,
        response: { ok: false, error: 'Missing note' },
      },
    }
  }
  return null
}
