'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { Bot, Loader2, RotateCcw, Send, User } from 'lucide-react'
import { sendTestMessageAction } from '@/lib/portal/actions'
import type { ChatMessage } from '@/lib/ai/types'

interface Props {
  assistantId: string
  assistantName: string
}

export function TestChat({ assistantId, assistantName }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isPending])

  function send() {
    const text = input.trim()
    if (!text || isPending) return

    const next: ChatMessage[] = [...messages, { role: 'user', content: text }]
    setMessages(next)
    setInput('')
    setError('')

    startTransition(async () => {
      const res = await sendTestMessageAction(assistantId, next)
      if (res.success && res.data) {
        setMessages([...next, { role: 'assistant', content: res.data.reply }])
      } else if (!res.success) {
        setError(res.error)
      }
    })
  }

  function reset() {
    setMessages([])
    setError('')
  }

  return (
    <div className="flex flex-col h-[520px] bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[hsl(var(--border))]">
        <div>
          <p className="text-sm font-semibold">Probar a {assistantName}</p>
          <p className="text-xs text-[hsl(var(--muted))]">Guarda los cambios antes de probar. Cuenta para tu límite mensual.</p>
        </div>
        <button
          onClick={reset}
          disabled={messages.length === 0 || isPending}
          title="Reiniciar conversación"
          className="w-8 h-8 rounded-lg border border-[hsl(var(--border))] flex items-center justify-center text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] disabled:opacity-40 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center text-[hsl(var(--muted))]">
            <Bot className="w-8 h-8 mb-2 opacity-40" />
            <p className="text-sm">Escribe como si fueras un cliente de tu negocio</p>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`flex gap-2 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {m.role === 'assistant' && (
              <div className="w-7 h-7 rounded-full bg-[hsl(var(--brand))]/10 flex items-center justify-center flex-shrink-0">
                <Bot className="w-4 h-4 text-[hsl(var(--brand))]" />
              </div>
            )}
            <div
              className={`max-w-[80%] px-3 py-2 rounded-2xl text-sm whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-[hsl(var(--brand))] text-white rounded-br-md'
                  : 'bg-[hsl(var(--surface-raised))] rounded-bl-md'
              }`}
            >
              {m.content}
            </div>
            {m.role === 'user' && (
              <div className="w-7 h-7 rounded-full bg-[hsl(var(--surface-raised))] flex items-center justify-center flex-shrink-0">
                <User className="w-4 h-4 text-[hsl(var(--muted))]" />
              </div>
            )}
          </div>
        ))}

        {isPending && (
          <div className="flex gap-2">
            <div className="w-7 h-7 rounded-full bg-[hsl(var(--brand))]/10 flex items-center justify-center">
              <Loader2 className="w-4 h-4 text-[hsl(var(--brand))] animate-spin" />
            </div>
            <div className="px-3 py-2 rounded-2xl rounded-bl-md bg-[hsl(var(--surface-raised))] text-sm text-[hsl(var(--muted))]">
              Escribiendo…
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">{error}</div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="p-3 border-t border-[hsl(var(--border))] flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && send()}
          placeholder="Escribe un mensaje…"
          maxLength={2000}
          className="flex-1 px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40"
        />
        <button
          onClick={send}
          disabled={!input.trim() || isPending}
          className="px-3 rounded-lg bg-[hsl(var(--brand))] text-white disabled:opacity-50 hover:opacity-90 transition-opacity"
          aria-label="Enviar"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
