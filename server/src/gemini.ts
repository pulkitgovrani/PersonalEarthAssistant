import {
  GoogleGenerativeAI,
  SchemaType,
  type FunctionCall,
  type FunctionDeclarationSchema,
} from '@google/generative-ai'
import type { Onboarding } from './onboarding.js'
import type { ChatHandlers, ChatTurnParams } from './chatTypes.js'
import { buildSystemInstruction, type BuildCtx } from './promptShared.js'
import { handleGeminiFunctionCalls } from './toolExecution.js'

const MODEL = process.env.GEMINI_MODEL ?? 'gemini-2.0-flash'

const updateTool = {
  name: 'update_user_habits',
  description:
    'Persist durable changes to the user lifestyle profile. Only include fields the user confirmed. Allowed values: commute: car|transit|bike_walk|mixed; homeSize: studio_small|medium|large; diet: meat_daily|flex|veg|vegan; flightsPerYear: 0|1_2|3_plus; energyAwareness: low|medium|high.',
  parameters: {
    type: SchemaType.OBJECT,
    properties: {
      commute: { type: SchemaType.STRING },
      homeSize: { type: SchemaType.STRING },
      diet: { type: SchemaType.STRING },
      flightsPerYear: { type: SchemaType.STRING },
      energyAwareness: { type: SchemaType.STRING },
    },
  } satisfies FunctionDeclarationSchema,
}

const weeklyGoalTool = {
  name: 'set_weekly_goal',
  description:
    'Save a short focus for this calendar week (e.g. "bike twice", "meatless Mon/Wed"). Call when the user confirms a weekly intention.',
  parameters: {
    type: SchemaType.OBJECT,
    properties: {
      target: { type: SchemaType.STRING },
      note: { type: SchemaType.STRING },
    },
    required: ['target'],
  } satisfies FunctionDeclarationSchema,
}

const noteWinTool = {
  name: 'note_win',
  description:
    'Record a small eco win the user reported (one short sentence). Use when they share something they actually did.',
  parameters: {
    type: SchemaType.OBJECT,
    properties: {
      note: { type: SchemaType.STRING },
    },
    required: ['note'],
  } satisfies FunctionDeclarationSchema,
}

const allTools = [updateTool, weeklyGoalTool, noteWinTool]

function createModel(apiKey: string, ctx: BuildCtx) {
  const genAI = new GoogleGenerativeAI(apiKey)
  return genAI.getGenerativeModel({
    model: MODEL,
    tools: [{ functionDeclarations: allTools }],
    systemInstruction: buildSystemInstruction(ctx),
  })
}

export async function runChatTurn(
  params: ChatTurnParams & { apiKey: string },
): Promise<{
  reply: string
  onboardingPatch: Partial<Onboarding> | null
}> {
  const {
    apiKey,
    userMessage,
    onboarding,
    recentLines,
    statsContext,
    winsContext,
    onWeeklyGoal,
    onWin,
  } = params
  const model = createModel(apiKey, { onboarding, statsContext, winsContext })
  const chat = model.startChat({})

  const prompt = [
    recentLines ? `### Recent conversation\n${recentLines}\n` : '',
    `### User message\n${userMessage}`,
  ].join('\n')

  let result = await chat.sendMessage(prompt)
  let response = result.response
  const mergedPatch: Partial<Onboarding> = {}
  const handlers: ChatHandlers = { onWeeklyGoal, onWin }

  for (let i = 0; i < 6; i++) {
    const calls = (response.functionCalls() ?? []) as FunctionCall[]
    if (!calls.length) break

    const parts = handleGeminiFunctionCalls(
      calls,
      onboarding,
      mergedPatch,
      handlers,
    )
    if (!parts.length) break
    result = await chat.sendMessage(parts)
    response = result.response
  }

  const reply =
    response.text()?.trim() ||
    'I processed your message. If you asked to save habits, try confirming which fields to update.'

  return {
    reply,
    onboardingPatch:
      Object.keys(mergedPatch).length > 0 ? mergedPatch : null,
  }
}

/**
 * Tool rounds use sync sendMessage; the last model response is streamed so tokens reach the client incrementally.
 */
export async function streamChatTurn(
  params: ChatTurnParams & { apiKey: string },
  onTextChunk: (chunk: string) => void,
): Promise<{ onboardingPatch: Partial<Onboarding> | null }> {
  const {
    apiKey,
    userMessage,
    onboarding,
    recentLines,
    statsContext,
    winsContext,
    onWeeklyGoal,
    onWin,
  } = params
  const model = createModel(apiKey, { onboarding, statsContext, winsContext })
  const chat = model.startChat({})

  const prompt = [
    recentLines ? `### Recent conversation\n${recentLines}\n` : '',
    `### User message\n${userMessage}`,
  ].join('\n')

  const mergedPatch: Partial<Onboarding> = {}
  const handlers: ChatHandlers = { onWeeklyGoal, onWin }

  let streamResult = await chat.sendMessageStream(prompt)

  for (let round = 0; round < 6; round++) {
    for await (const chunk of streamResult.stream) {
      const t = chunk.text()
      if (t) onTextChunk(t)
    }
    const response = await streamResult.response
    const calls = (response.functionCalls() ?? []) as FunctionCall[]
    if (!calls.length) {
      break
    }
    const parts = handleGeminiFunctionCalls(
      calls,
      onboarding,
      mergedPatch,
      handlers,
    )
    if (!parts.length) break
    streamResult = await chat.sendMessageStream(parts)
  }

  return {
    onboardingPatch:
      Object.keys(mergedPatch).length > 0 ? mergedPatch : null,
  }
}
