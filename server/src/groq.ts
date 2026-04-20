import Groq from 'groq-sdk'
import type { ChatCompletionMessageParam } from 'groq-sdk/resources/chat/completions'
import type { Onboarding } from './onboarding.js'
import type { ChatHandlers, ChatTurnParams } from './chatTypes.js'
import { buildSystemInstruction } from './promptShared.js'
import { executeToolForGroq } from './toolExecution.js'

const MODEL = process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile'

const groqTools: Groq.Chat.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'update_user_habits',
      description:
        'Persist durable changes to the user lifestyle profile. Only include fields the user confirmed. Allowed values: commute: car|transit|bike_walk|mixed; homeSize: studio_small|medium|large; diet: meat_daily|flex|veg|vegan; flightsPerYear: 0|1_2|3_plus; energyAwareness: low|medium|high.',
      parameters: {
        type: 'object',
        properties: {
          commute: { type: 'string' },
          homeSize: { type: 'string' },
          diet: { type: 'string' },
          flightsPerYear: { type: 'string' },
          energyAwareness: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_weekly_goal',
      description:
        'Save a short focus for this calendar week (e.g. "bike twice", "meatless Mon/Wed"). Call when the user confirms a weekly intention.',
      parameters: {
        type: 'object',
        properties: {
          target: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['target'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'note_win',
      description:
        'Record a small eco win the user reported (one short sentence). Use when they share something they actually did.',
      parameters: {
        type: 'object',
        properties: {
          note: { type: 'string' },
        },
        required: ['note'],
      },
    },
  },
]

function userPrompt(recentLines: string, userMessage: string): string {
  return [
    recentLines ? `### Recent conversation\n${recentLines}\n` : '',
    `### User message\n${userMessage}`,
  ].join('\n')
}

async function runToolLoop(
  client: Groq,
  messages: ChatCompletionMessageParam[],
  onboarding: Onboarding | null,
  mergedPatch: Partial<Onboarding>,
  handlers: ChatHandlers,
): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages,
      tools: groqTools,
      tool_choice: 'auto',
    })
    const msg = completion.choices[0]?.message
    if (!msg) {
      return 'No response from model.'
    }
    messages.push(msg)

    const toolCalls = msg.tool_calls
    if (!toolCalls?.length) {
      return msg.content?.trim() || 'I could not generate a reply.'
    }

    for (const tc of toolCalls) {
      if (tc.type !== 'function') continue
      const name = tc.function.name
      let args: unknown = {}
      try {
        args = tc.function.arguments ? JSON.parse(tc.function.arguments) : {}
      } catch {
        args = {}
      }
      const content = executeToolForGroq(
        name,
        args,
        onboarding,
        mergedPatch,
        handlers,
      )
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content,
      })
    }
  }
  return 'Too many tool rounds — try a simpler message.'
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
  const client = new Groq({ apiKey })
  const system = buildSystemInstruction({ onboarding, statsContext, winsContext })
  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: system },
    { role: 'user', content: userPrompt(recentLines, userMessage) },
  ]
  const mergedPatch: Partial<Onboarding> = {}
  const handlers: ChatHandlers = { onWeeklyGoal, onWin }
  const reply = await runToolLoop(client, messages, onboarding, mergedPatch, handlers)
  return {
    reply,
    onboardingPatch:
      Object.keys(mergedPatch).length > 0 ? mergedPatch : null,
  }
}

/** Groq: tool loop is non-stream; final text is chunked for SSE so the UI still streams. */
export async function streamChatTurn(
  params: ChatTurnParams & { apiKey: string },
  onTextChunk: (chunk: string) => void,
): Promise<{ onboardingPatch: Partial<Onboarding> | null }> {
  const { reply, onboardingPatch } = await runChatTurn(params)
  const chunkSize = 24
  for (let i = 0; i < reply.length; i += chunkSize) {
    onTextChunk(reply.slice(i, i + chunkSize))
  }
  return { onboardingPatch }
}
