'use client'

import { useActionState, useRef, useEffect, useState } from 'react'
import { CheckCircle, Loader2, Plus, Send } from 'lucide-react'
import { humanReplyAction, saveConnectionAction } from '@/lib/dashboard/channel-actions'
import type { ActionResult } from '@/lib/auth/actions'

const initial: ActionResult = { success: false, error: '' }
const input = 'w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm'

export interface ProviderOption { id: string; label: string; routeKeyHelp: string }

export function ConnectForm({ organizationId, providers, assistants }: {
  organizationId: string
  providers: ProviderOption[]
  assistants: { id: string; name: string }[]
}) {
  const [state, action, pending] = useActionState(saveConnectionAction, initial)
  const [provider, setProvider] = useState(providers[0]?.id ?? '')
  const help = providers.find((p) => p.id === provider)?.routeKeyHelp
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => { if (state.success) ref.current?.reset() }, [state])

  return (
    <form ref={ref} action={action} className="space-y-2 border-t border-[hsl(var(--border))] pt-3">
      <input type="hidden" name="organization_id" value={organizationId} />
      <p className="text-xs font-medium">Conectar una línea</p>
      <label className="block text-xs">Proveedor
        <select name="provider" value={provider} onChange={(e) => setProvider(e.target.value)} className={input}>
          {providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>
      <label className="block text-xs">Línea
        <input name="route_key" required maxLength={40} placeholder={provider === 'meta' ? '105555000012345' : '+14155238886'} className={input} />
        {help && <span className="text-[hsl(var(--muted))]">{help}</span>}
      </label>
      {assistants.length > 1 && (
        <label className="block text-xs">Asistente que atiende
          <select name="assistant_id" className={input}>
            <option value="">El primero activo</option>
            {assistants.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
      )}
      <button disabled={pending} className="px-3 py-1.5 rounded-lg bg-[hsl(var(--brand))] text-white text-xs font-medium hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5">
        {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Conectar
      </button>
      {!pending && state.success && <p className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Línea conectada.</p>}
      {!pending && !state.success && state.error && <p className="text-xs text-red-400">{state.error}</p>}
    </form>
  )
}

export function ReplyForm({ organizationId, conversationId }: { organizationId: string; conversationId: string }) {
  const [state, action, pending] = useActionState(humanReplyAction, initial)
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => { if (state.success) ref.current?.reset() }, [state])
  return (
    <form ref={ref} action={action} className="space-y-1.5">
      <input type="hidden" name="organization_id" value={organizationId} />
      <input type="hidden" name="conversation_id" value={conversationId} />
      <textarea name="text" required maxLength={1500} rows={2} placeholder="Responder como persona (el asistente se pausa en esta conversación)" className={input} />
      <button disabled={pending} className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs hover:bg-[hsl(var(--surface-raised))] disabled:opacity-50 flex items-center gap-1.5">
        {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Enviar por WhatsApp
      </button>
      {!pending && !state.success && state.error && <p className="text-xs text-red-400">{state.error}</p>}
    </form>
  )
}
