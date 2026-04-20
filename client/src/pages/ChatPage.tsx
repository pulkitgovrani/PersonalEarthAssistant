import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth0 } from '@auth0/auth0-react'
import { apiJson } from '../lib/api'

type Msg = { role: string; content: string; created_at: string }

const SUGGESTED_PROMPTS = [
  'Give me one swap for a lower-carbon commute.',
  'How can I reduce home energy this week?',
  'Save my diet as flexitarian.',
  'I want a weekly goal: cook plant-based 3 times.',
]

export function ChatPage() {
  const { getAccessTokenSilently } = useAuth0()
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [clearing, setClearing] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  const getToken = useCallback(
    () =>
      getAccessTokenSilently({
        authorizationParams: {
          audience: import.meta.env.VITE_AUTH0_AUDIENCE,
        },
      }),
    [getAccessTokenSilently],
  )

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { messages: m } = await apiJson<{ messages: Msg[] }>(
          '/api/chat/history',
          getToken,
        )
        if (!cancelled) setMessages(m)
      } catch {
        if (!cancelled) setMessages([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [getToken])

  async function clearHistory() {
    if (!window.confirm('Delete all chat messages for your account? This cannot be undone.')) {
      return
    }
    setClearing(true)
    setError(null)
    try {
      await apiJson<{ ok: boolean }>('/api/chat/history', getToken, { method: 'DELETE' })
      setMessages([])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not clear history')
    } finally {
      setClearing(false)
    }
  }

  async function send(override?: string) {
    const text = (override ?? input).trim()
    if (!text || sending) return
    setInput('')
    setError(null)
    setSending(true)
    const userTs = new Date().toISOString()
    setMessages((m) => [...m, { role: 'user', content: text, created_at: userTs }])

    const assistantTs = new Date().toISOString()
    setMessages((m) => [
      ...m,
      { role: 'assistant', content: '', created_at: assistantTs },
    ])

    try {
      const token = await getToken()
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: text }),
      })

      if (!res.ok) {
        const errText = await res.text()
        let msg = res.statusText
        try {
          const j = JSON.parse(errText) as { error?: string; detail?: string }
          msg = j.detail ?? j.error ?? msg
        } catch {
          if (errText) msg = errText
        }
        throw new Error(msg)
      }

      const reader = res.body?.getReader()
      if (!reader) throw new Error('No response body')

      const decoder = new TextDecoder()
      let buffer = ''
      let full = ''

      const processSseBlock = (block: string) => {
        const line = block.split('\n').find((l) => l.startsWith('data: '))
        if (!line) return
        const data = JSON.parse(line.slice(6)) as {
          text?: string
          done?: boolean
          error?: string
        }
        if (data.error) throw new Error(data.error)
        if (data.text) {
          full += data.text
          setMessages((m) => {
            const next = [...m]
            const last = next[next.length - 1]
            if (last?.role === 'assistant') {
              next[next.length - 1] = { ...last, content: full }
            }
            return next
          })
        }
      }

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        let sep: number
        while ((sep = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, sep)
          buffer = buffer.slice(sep + 2)
          processSseBlock(block)
        }
      }

      if (buffer.trim()) {
        const parts = buffer.split('\n\n')
        for (const block of parts) {
          if (block.trim()) processSseBlock(block)
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Send failed')
      setMessages((m) => {
        if (
          m.length >= 2 &&
          m[m.length - 1]?.role === 'assistant' &&
          m[m.length - 1]?.content === ''
        ) {
          return m.slice(0, -1)
        }
        return m
      })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="page chat-page">
      <header className="page-head">
        <div>
          <h1 className="page-title">Chat</h1>
          <p className="page-lead">
            Your assistant runs on the server—ask for tips or confirm habit updates.
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            className="btn-ghost btn-clear"
            disabled={sending || clearing}
            onClick={() => void clearHistory()}
          >
            {clearing ? 'Clearing…' : 'Clear history'}
          </button>
        )}
      </header>

      {error && (
        <div className="inline-alert" role="alert">
          {error}
        </div>
      )}

      <section className="suggested-prompts" aria-label="Suggested prompts">
        {SUGGESTED_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            className="chip"
            disabled={sending}
            onClick={() => void send(p)}
          >
            {p}
          </button>
        ))}
      </section>

      <div className="chat-card card-elevated">
        <div className="messages" role="log" aria-live="polite">
          {messages.length === 0 && (
            <p className="empty-chat">No messages yet—try a suggestion above or type below.</p>
          )}
          {messages.map((m, i) => (
            <div
              key={`${i}-${m.created_at}-${m.role}`}
              className={`msg ${m.role === 'user' ? 'user' : 'assistant'}`}
            >
              <span className="msg-label">{m.role === 'user' ? 'You' : 'Assistant'}</span>
              <div className="msg-body">
                {m.role === 'assistant' && !m.content && sending && i === messages.length - 1 ? (
                  <span className="typing">Thinking…</span>
                ) : (
                  m.content
                )}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        <div className="composer">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Message the assistant…"
            disabled={sending}
            rows={3}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <div className="composer-actions">
            <button type="button" className="primary" disabled={sending} onClick={() => void send()}>
              {sending ? 'Sending…' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
