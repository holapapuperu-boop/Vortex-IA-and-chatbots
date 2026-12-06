'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { createClientAction, type CreateClientResult } from '@/lib/dashboard/actions'
import { Loader2, Copy, CheckCircle } from 'lucide-react'

interface Plan {
  id: string
  name: string
  monthly_price: number
  assistant_limit: number
  message_limit: number
}

interface Props {
  plans: Plan[]
}

const initialState: CreateClientResult = { success: false, error: '' }

export function NewClientForm({ plans }: Props) {
  const [state, formAction, isPending] = useActionState(createClientAction, initialState)
  const [copied, setCopied] = useState(false)

  async function copyInviteUrl() {
    if (state.success && state.data?.inviteUrl) {
      await navigator.clipboard.writeText(state.data.inviteUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  // Si el cliente fue creado y tenemos la URL de invitación
  if (state.success && state.data?.inviteUrl) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 p-4 bg-green-500/10 border border-green-500/20 rounded-xl">
          <CheckCircle className="w-5 h-5 text-green-400 flex-shrink-0" />
          <div>
            <p className="font-medium text-sm text-green-400">Cliente creado exitosamente</p>
            <p className="text-xs text-[hsl(var(--muted))] mt-0.5">
              Copia y envía este enlace al dueño del negocio para que cree su cuenta
            </p>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5">Enlace de invitación</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={state.data.inviteUrl}
              readOnly
              className="flex-1 px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-xs text-[hsl(var(--muted))] font-mono"
            />
            <button
              onClick={copyInviteUrl}
              className="px-4 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] hover:bg-[hsl(var(--surface))] transition-colors flex items-center gap-2 text-sm flex-shrink-0"
            >
              {copied ? (
                <><CheckCircle className="w-4 h-4 text-green-400" /> Copiado</>
              ) : (
                <><Copy className="w-4 h-4" /> Copiar</>
              )}
            </button>
          </div>
          <p className="text-xs text-[hsl(var(--muted))] mt-1.5">
            ⏱ Válido por 7 días
          </p>
        </div>

        <div className="flex gap-3 pt-2">
          <Link
            href="/dashboard/clients"
            className="flex-1 py-2.5 rounded-lg border border-[hsl(var(--border))] text-sm font-medium text-center hover:bg-[hsl(var(--surface-raised))] transition-colors"
          >
            Ver todos los clientes
          </Link>
          <Link
            href="/dashboard/clients/new"
            className="flex-1 py-2.5 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium text-center hover:opacity-90 transition-opacity"
          >
            Crear otro cliente
          </Link>
        </div>
      </div>
    )
  }

  return (
    <form action={formAction} className="space-y-5">
      {/* Nombre del negocio */}
      <div>
        <label className="block text-sm font-medium mb-1.5">
          Nombre del negocio <span className="text-red-400">*</span>
        </label>
        <input
          type="text"
          name="name"
          placeholder="Ej: Farmacia San Miguel"
          className="w-full px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow"
          disabled={isPending}
        />
      </div>

      {/* Email del propietario */}
      <div>
        <label className="block text-sm font-medium mb-1.5">
          Email del propietario <span className="text-red-400">*</span>
        </label>
        <input
          type="email"
          name="owner_email"
          placeholder="propietario@negocio.com"
          className="w-full px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow"
          disabled={isPending}
        />
        <p className="text-xs text-[hsl(var(--muted))] mt-1">
          Se enviará la invitación a este correo
        </p>
      </div>

      {/* Plan */}
      <div>
        <label className="block text-sm font-medium mb-1.5">
          Plan inicial <span className="text-red-400">*</span>
        </label>
        <select
          name="plan_id"
          className="w-full px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow"
          disabled={isPending}
        >
          <option value="">Seleccionar plan</option>
          {plans.map(plan => (
            <option key={plan.id} value={plan.id}>
              {plan.name} — ${plan.monthly_price}/mes
            </option>
          ))}
        </select>
      </div>

      {/* Descripción (opcional) */}
      <div>
        <label className="block text-sm font-medium mb-1.5">
          Descripción <span className="text-[hsl(var(--muted))] font-normal">(opcional)</span>
        </label>
        <textarea
          name="description"
          placeholder="Breve descripción del negocio..."
          rows={2}
          className="w-full px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow resize-none"
          disabled={isPending}
        />
      </div>

      {/* Error */}
      {!state.success && state.error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20">
          <p className="text-red-400 text-sm">{state.error}</p>
        </div>
      )}

      {/* Submit */}
      <div className="flex gap-3 pt-1">
        <Link
          href="/dashboard/clients"
          className="flex-1 py-2.5 rounded-lg border border-[hsl(var(--border))] text-sm font-medium text-center hover:bg-[hsl(var(--surface-raised))] transition-colors"
        >
          Cancelar
        </Link>
        <button
          type="submit"
          disabled={isPending}
          className="flex-1 py-2.5 rounded-lg bg-[hsl(var(--brand))] text-white font-medium text-sm hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {isPending ? (
            <><Loader2 className="w-4 h-4 animate-spin" /> Creando...</>
          ) : (
            'Crear cliente e invitar'
          )}
        </button>
      </div>
    </form>
  )
}
