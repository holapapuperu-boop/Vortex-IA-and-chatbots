'use client'

import { useActionState, useState } from 'react'
import { Loader2, AlertTriangle, CheckCircle } from 'lucide-react'
import { createAssistantAction, updateAssistantAction } from '@/lib/portal/actions'
import { adminCreateAssistantAction, adminUpdateAssistantAction } from '@/lib/dashboard/assistant-actions'
import type { ActionResult } from '@/lib/auth/actions'

export interface ProviderOption {
  id: string
  label: string
  configured: boolean
  envKey: string
  defaultModel: string
  suggestedModels: string[]
  maxTemperature: number
  hint: string
}

export interface AssistantFormValues {
  id?: string
  name: string
  description: string
  provider: string
  model: string
  system_instructions: string
  temperature: number
  status: string
}

interface Props {
  mode: 'create' | 'edit'
  providers: ProviderOption[]
  initial: AssistantFormValues
  /** Si se indica, el formulario es del panel de administración de VORTEX para ese negocio */
  adminOrganizationId?: string
}

const initialState: ActionResult = { success: false, error: '' }

const inputClass =
  'w-full px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow'

export function AssistantForm({ mode, providers, initial, adminOrganizationId }: Props) {
  const action = adminOrganizationId
    ? mode === 'create' ? adminCreateAssistantAction : adminUpdateAssistantAction
    : mode === 'create' ? createAssistantAction : updateAssistantAction
  const [state, formAction, isPending] = useActionState(action, initialState)

  const [providerId, setProviderId] = useState(initial.provider)
  const [model, setModel] = useState(initial.model)
  const [temperature, setTemperature] = useState(initial.temperature)

  const provider = providers.find((p) => p.id === providerId) ?? providers[0]

  function handleProviderChange(nextId: string) {
    const next = providers.find((p) => p.id === nextId)
    if (!next) return
    // Si el modelo era el sugerido del proveedor anterior (o está vacío), pasa al del nuevo
    const wasDefault = !model || providers.some((p) => p.suggestedModels.includes(model))
    setProviderId(nextId)
    if (wasDefault) setModel(next.defaultModel)
    setTemperature((t) => Math.min(t, next.maxTemperature))
  }

  return (
    <form action={formAction} className="space-y-5">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {adminOrganizationId && <input type="hidden" name="organization_id" value={adminOrganizationId} />}

      <div>
        <label className="block text-sm font-medium mb-1.5">
          Nombre del asistente <span className="text-red-400">*</span>
        </label>
        <input
          name="name"
          defaultValue={initial.name}
          placeholder="Ej: Sofía, asistente de Farmacia San Miguel"
          className={inputClass}
          disabled={isPending}
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-1.5">
          Descripción <span className="text-[hsl(var(--muted))] font-normal">(opcional, solo para ti)</span>
        </label>
        <input
          name="description"
          defaultValue={initial.description}
          placeholder="Atiende consultas de horarios y precios por WhatsApp"
          className={inputClass}
          disabled={isPending}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1.5">Proveedor de IA</label>
          <select
            name="provider"
            value={providerId}
            onChange={(e) => handleProviderChange(e.target.value)}
            className={inputClass}
            disabled={isPending}
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}{p.configured ? '' : ' — sin configurar'}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5">Modelo</label>
          <input
            name="model"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            list="model-suggestions"
            className={inputClass}
            disabled={isPending}
          />
          <datalist id="model-suggestions">
            {provider.suggestedModels.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>
      </div>

      <p className="text-xs text-[hsl(var(--muted))] -mt-2">{provider.hint}</p>

      {!provider.configured && (
        <div className="flex gap-2 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-xs text-yellow-300">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>
            {provider.label} todavía no tiene su API key en el servidor (variable{' '}
            <code className="font-mono">{provider.envKey}</code>). Puedes guardar el asistente, pero no responderá hasta
            que el administrador la configure.
          </span>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium mb-1.5">
          Creatividad: <span className="font-mono">{temperature.toFixed(1)}</span>
        </label>
        <input
          type="range"
          name="temperature"
          min={0}
          max={provider.maxTemperature}
          step={0.1}
          value={temperature}
          onChange={(e) => setTemperature(Number(e.target.value))}
          className="w-full accent-[hsl(var(--brand))]"
          disabled={isPending}
        />
        <div className="flex justify-between text-xs text-[hsl(var(--muted))]">
          <span>Preciso y constante</span>
          <span>Más creativo</span>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium mb-1.5">
          Instrucciones <span className="text-[hsl(var(--muted))] font-normal">(opcional)</span>
        </label>
        <textarea
          name="system_instructions"
          defaultValue={initial.system_instructions}
          rows={6}
          placeholder="Ej: Siempre saluda por el nombre si lo sabes. Si preguntan por precios de medicamentos controlados, indica que deben venir con receta. Ofrece agendar una cita cuando sea útil."
          className={`${inputClass} resize-y`}
          disabled={isPending}
        />
        <p className="text-xs text-[hsl(var(--muted))] mt-1">
          Tono, reglas y comportamiento. Los datos del negocio (precios, horarios…) van en la Base de conocimiento.
        </p>
      </div>

      {mode === 'edit' && (
        <div>
          <label className="block text-sm font-medium mb-1.5">Estado</label>
          <select name="status" defaultValue={initial.status} className={inputClass} disabled={isPending}>
            <option value="active">Activo</option>
            <option value="inactive">Inactivo</option>
            <option value="draft">Borrador</option>
          </select>
        </div>
      )}

      {!state.success && state.error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20">
          <p className="text-red-400 text-sm">{state.error}</p>
        </div>
      )}
      {state.success && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-green-500/10 border border-green-500/20">
          <CheckCircle className="w-4 h-4 text-green-400" />
          <p className="text-green-400 text-sm">Cambios guardados</p>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full py-2.5 rounded-lg bg-[hsl(var(--brand))] text-white font-medium text-sm hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {isPending ? (
          <><Loader2 className="w-4 h-4 animate-spin" /> Guardando...</>
        ) : mode === 'create' ? (
          'Crear asistente'
        ) : (
          'Guardar cambios'
        )}
      </button>
    </form>
  )
}
