'use client'

import { useActionState } from 'react'
import { CheckCircle, Loader2 } from 'lucide-react'
import { saveGoogleCalendarAction, testGoogleCalendarAction } from '@/lib/dashboard/gcal-actions'
import type { ActionResult } from '@/lib/auth/actions'

const initial: ActionResult = { success: false, error: '' }
const input = 'w-full mt-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm'

export function GoogleCalendarForms({ organizationId, calendarId }: { organizationId: string; calendarId: string | null }) {
  const [saved, save, saving] = useActionState(saveGoogleCalendarAction, initial)
  const [tested, test, testing] = useActionState(testGoogleCalendarAction, initial)
  return (
    <div className="space-y-2">
      <form action={save} className="space-y-2">
        <input type="hidden" name="organization_id" value={organizationId} />
        <label className="block text-xs">ID del calendario (vacío = desconectar)
          <input name="calendar_id" defaultValue={calendarId ?? ''} maxLength={200} placeholder="negocio@gmail.com" className={input} />
        </label>
        <button disabled={saving} className="px-3 py-1.5 rounded-lg bg-[hsl(var(--brand))] text-white text-xs font-medium hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5">
          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Guardar calendario
        </button>
        {!saving && saved.success && <p className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Guardado.</p>}
        {!saving && !saved.success && saved.error && <p className="text-xs text-red-400">{saved.error}</p>}
      </form>
      {calendarId && (
        <form action={test}>
          <input type="hidden" name="organization_id" value={organizationId} />
          <button disabled={testing} className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs hover:bg-[hsl(var(--surface-raised))] disabled:opacity-50 flex items-center gap-1.5">
            {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Probar conexión
          </button>
          {!testing && tested.success && <p className="text-xs text-green-400 flex items-center gap-1 mt-1"><CheckCircle className="w-3.5 h-3.5" /> Conectado: Google ve el calendario.</p>}
          {!testing && !tested.success && tested.error && <p className="text-xs text-red-400 mt-1">{tested.error}</p>}
        </form>
      )}
    </div>
  )
}
