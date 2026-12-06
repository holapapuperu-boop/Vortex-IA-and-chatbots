'use client'

import { useEffect, useRef, useState } from 'react'
import { Bot, Loader2, Moon, Phone, RotateCcw, Send, Sun, UserRound } from 'lucide-react'
import { useTheme } from '@/components/providers/theme-provider'
import type { ChatErrorBody, ChatSuccessBody } from '@/lib/chat/schema'
import { PHONE_PATTERN } from '@/lib/chat/schema'

interface Props {
  slug: string
  businessName: string
  assistantName: string
  businessPhone: string | null
  /** Saludo ya resuelto en el servidor (configurable por negocio) */
  welcomeMessage: string
  /** Atajos de preguntas ya resueltos en el servidor (configurables por negocio) */
  quickReplies: string[]
}

interface Bubble {
  role: 'user' | 'assistant'
  content: string
}

interface Session {
  conversationId: string
  sessionToken: string
}

const MAX_CHARS = 1000
const REQUEST_TIMEOUT_MS = 60_000

const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`

export function PublicChat({ slug, businessName, assistantName, businessPhone, welcomeMessage, quickReplies }: Props) {
  const [messages, setMessages] = useState<Bubble[]>([])
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [handoff, setHandoff] = useState(false)
  const [phone, setPhone] = useState<string | null>(businessPhone)
  const [leadSent, setLeadSent] = useState(false)
  const [leadError, setLeadError] = useState('')
  const [leadPending, setLeadPending] = useState(false)
  const { theme, setTheme } = useTheme()

  // El token de la conversación vive solo en memoria: al recargar la página empieza una conversación nueva.
  const session = useRef<Session | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, pending, error, handoff])

  async function send(raw: string) {
    const text = raw.trim()
    if (!text || pending) return

    setPending(true)
    setError('')
    setInput('')
    setMessages((prev) => [...prev, { role: 'user', content: text }])

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

    try {
      const res = await fetch(`/api/chat/${encodeURIComponent(slug)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: text, ...(session.current ?? {}) }),
        signal: controller.signal,
      })

      const data = (await res.json().catch(() => null)) as (ChatSuccessBody & ChatErrorBody) | null

      if (!res.ok || !data || typeof data.reply !== 'string') {
        if (data?.code === 'invalid_session') session.current = null
        if (data?.contactPhone) setPhone(data.contactPhone)
        // Se quita el mensaje que no obtuvo respuesta y se devuelve al cuadro de texto para reintentar.
        setMessages((prev) => prev.slice(0, -1))
        setInput(text)
        setError(data?.error ?? 'No se pudo obtener respuesta. Intenta de nuevo.')
        return
      }

      if (data.sessionToken) {
        session.current = { conversationId: data.conversationId, sessionToken: data.sessionToken }
      }
      if (data.contactPhone) setPhone(data.contactPhone)
      if (data.handoff) setHandoff(true)
      if (data.leadSaved) setLeadSent(true)
      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }])
    } catch (err) {
      setMessages((prev) => prev.slice(0, -1))
      setInput(text)
      setError(
        (err as { name?: string })?.name === 'AbortError'
          ? 'El asistente tardó demasiado en responder. Intenta de nuevo.'
          : 'Sin conexión. Revisa tu internet e intenta de nuevo.'
      )
    } finally {
      clearTimeout(timer)
      setPending(false)
      inputRef.current?.focus()
    }
  }

  async function submitLead(form: HTMLFormElement) {
    if (!session.current || leadPending) return
    const fd = new FormData(form)
    const name = String(fd.get('name') ?? '').trim()
    const contact = String(fd.get('contact') ?? '').trim()
    if (!name) return setLeadError('Escribe tu nombre.')
    const isEmail = contact.includes('@')
    if (!contact || (!isEmail && !PHONE_PATTERN.test(contact))) {
      return setLeadError('Escribe un teléfono o un correo válido.')
    }
    setLeadPending(true)
    setLeadError('')
    try {
      const res = await fetch(`/api/chat/${encodeURIComponent(slug)}/lead`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...session.current, name, ...(isEmail ? { email: contact } : { phone: contact }) }),
      })
      const data = (await res.json().catch(() => null)) as { saved?: boolean; error?: string } | null
      if (!res.ok || !data?.saved) {
        setLeadError(data?.error ?? 'No se pudieron guardar tus datos. Intenta de nuevo.')
        return
      }
      setLeadSent(true)
    } catch {
      setLeadError('Sin conexión. Revisa tu internet e intenta de nuevo.')
    } finally {
      setLeadPending(false)
    }
  }

  function restart() {
    session.current = null
    setLeadSent(false)
    setLeadError('')
    setMessages([])
    setError('')
    setHandoff(false)
    setInput('')
  }

  return (
    <div className="flex h-[100dvh] flex-col bg-[hsl(var(--background))] text-[hsl(var(--foreground))]">
      <header className="flex items-center gap-3 border-b border-[hsl(var(--border))] bg-[hsl(var(--surface))] px-4 py-3">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[hsl(var(--brand))]/10">
          <Bot className="h-5 w-5 text-[hsl(var(--brand))]" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold">{businessName}</h1>
          <p className="truncate text-xs text-[hsl(var(--muted))]">{assistantName} · Asistente virtual</p>
        </div>
        <button
          type="button"
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          title="Cambiar tema"
          aria-label="Cambiar tema claro u oscuro"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[hsl(var(--border))] text-[hsl(var(--muted))] transition-colors hover:text-[hsl(var(--foreground))]"
        >
          <Sun className="hidden h-4 w-4 dark:block" aria-hidden />
          <Moon className="h-4 w-4 dark:hidden" aria-hidden />
        </button>
        <button
          type="button"
          onClick={restart}
          disabled={messages.length === 0 || pending}
          title="Nueva conversación"
          aria-label="Nueva conversación"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[hsl(var(--border))] text-[hsl(var(--muted))] transition-colors hover:text-[hsl(var(--foreground))] disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4" aria-hidden />
        </button>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-3" aria-live="polite">
          <Message role="assistant">{welcomeMessage}</Message>

          {messages.length === 0 && (
            <div className="flex flex-wrap gap-2 pl-9">
              {quickReplies.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => send(q)}
                  disabled={pending}
                  className="rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--surface))] px-3 py-1.5 text-sm transition-colors hover:border-[hsl(var(--brand))] disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {messages.map((m, i) => (
            <Message key={i} role={m.role}>
              {m.content}
            </Message>
          ))}

          {pending && (
            <div className="flex gap-2">
              <Avatar>
                <Loader2 className="h-4 w-4 animate-spin text-[hsl(var(--brand))]" aria-hidden />
              </Avatar>
              <div className="rounded-2xl rounded-bl-md bg-[hsl(var(--surface-raised))] px-3 py-2 text-sm text-[hsl(var(--muted))]">
                Escribiendo…
              </div>
            </div>
          )}

          {handoff && (
            <div className="flex items-start gap-2 rounded-xl border border-[hsl(var(--brand))]/30 bg-[hsl(var(--brand))]/5 p-3 text-sm">
              <UserRound className="mt-0.5 h-4 w-4 flex-shrink-0 text-[hsl(var(--brand))]" aria-hidden />
              <div>
                <p className="font-medium">Una persona del equipo te dará seguimiento.</p>
                {leadSent ? (
                  <p className="mt-1 text-[hsl(var(--muted))]">¡Gracias! Recibimos tus datos y te contactaremos pronto.</p>
                ) : (
                  <form
                    className="mt-2 space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void submitLead(e.currentTarget)
                    }}
                  >
                    <p className="text-[hsl(var(--muted))]">Déjanos cómo contactarte (opcional):</p>
                    <input
                      name="name"
                      maxLength={120}
                      placeholder="Tu nombre"
                      aria-label="Tu nombre"
                      className="w-full rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40"
                    />
                    <input
                      name="contact"
                      maxLength={200}
                      placeholder="Teléfono o correo"
                      aria-label="Teléfono o correo"
                      inputMode="text"
                      className="w-full rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40"
                    />
                    {leadError && <p role="alert" className="text-red-500 dark:text-red-400">{leadError}</p>}
                    <button
                      type="submit"
                      disabled={leadPending}
                      className="rounded-lg bg-[hsl(var(--brand))] px-3 py-2 text-white disabled:opacity-50"
                    >
                      {leadPending ? 'Enviando…' : 'Enviar mis datos'}
                    </button>
                  </form>
                )}
                {phone && (
                  <a
                    href={telHref(phone)}
                    className="mt-1 inline-flex items-center gap-1 text-[hsl(var(--brand))] underline-offset-2 hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden /> Si prefieres, llámanos al {phone}
                  </a>
                )}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-500 dark:text-red-400"
            >
              {error}
              {phone && (
                <>
                  {' '}
                  <a href={telHref(phone)} className="underline">
                    {phone}
                  </a>
                </>
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </main>

      <footer className="border-t border-[hsl(var(--border))] bg-[hsl(var(--surface))] px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <form
          className="mx-auto flex max-w-2xl items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            send(input)
          }}
        >
          <label htmlFor="chat-input" className="sr-only">
            Escribe tu mensaje
          </label>
          <textarea
            id="chat-input"
            ref={inputRef}
            value={input}
            rows={1}
            maxLength={MAX_CHARS}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send(input)
              }
            }}
            placeholder="Escribe un mensaje…"
            // text-base (16px) evita el zoom automático de iOS al enfocar el campo
            className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] px-3 py-2.5 text-base placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40"
          />
          <button
            type="submit"
            disabled={!input.trim() || pending}
            aria-label="Enviar mensaje"
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--brand))] text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden />
          </button>
        </form>
        <p className="mx-auto mt-2 max-w-2xl text-center text-[11px] text-[hsl(var(--muted))]">
          Asistente con IA: puede equivocarse. Confirma precios y citas con el negocio. · Tecnología VORTEX
        </p>
      </footer>
    </div>
  )
}

function Avatar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-[hsl(var(--brand))]/10">
      {children}
    </div>
  )
}

function Message({ role, children }: { role: 'user' | 'assistant'; children: React.ReactNode }) {
  if (role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[hsl(var(--brand))] px-3 py-2 text-sm text-white">
          {children}
        </div>
      </div>
    )
  }
  return (
    <div className="flex gap-2">
      <Avatar>
        <Bot className="h-4 w-4 text-[hsl(var(--brand))]" aria-hidden />
      </Avatar>
      <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-[hsl(var(--surface-raised))] px-3 py-2 text-sm">
        {children}
      </div>
    </div>
  )
}
