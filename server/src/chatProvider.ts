import type { Onboarding } from './onboarding.js'
import type { ChatTurnParams } from './chatTypes.js'
import * as gemini from './gemini.js'
import * as groq from './groq.js'

/** When true, chat uses `GROQ_API_KEY` and `groq.ts`. Otherwise Gemini (`GOOGLE_API_KEY`). */
export function useGroqProvider(): boolean {
  return process.env.LLM_PROVIDER?.trim().toLowerCase() === 'groq'
}

export function llmConfigured(): { ok: true } | { ok: false; error: string } {
  if (useGroqProvider()) {
    if (!process.env.GROQ_API_KEY?.trim()) {
      return { ok: false, error: 'GROQ_API_KEY is not configured' }
    }
    return { ok: true }
  }
  if (!process.env.GOOGLE_API_KEY?.trim()) {
    return { ok: false, error: 'GOOGLE_API_KEY is not configured' }
  }
  return { ok: true }
}

export async function runChatTurn(
  params: ChatTurnParams,
): Promise<{
  reply: string
  onboardingPatch: Partial<Onboarding> | null
}> {
  if (useGroqProvider()) {
    return groq.runChatTurn({
      ...params,
      apiKey: process.env.GROQ_API_KEY!,
    })
  }
  return gemini.runChatTurn({
    ...params,
    apiKey: process.env.GOOGLE_API_KEY!,
  })
}

export async function streamChatTurn(
  params: ChatTurnParams,
  onTextChunk: (chunk: string) => void,
): Promise<{ onboardingPatch: Partial<Onboarding> | null }> {
  if (useGroqProvider()) {
    return groq.streamChatTurn(
      { ...params, apiKey: process.env.GROQ_API_KEY! },
      onTextChunk,
    )
  }
  return gemini.streamChatTurn(
    { ...params, apiKey: process.env.GOOGLE_API_KEY! },
    onTextChunk,
  )
}
