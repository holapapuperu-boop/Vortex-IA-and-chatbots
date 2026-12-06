'use client'

import { useState } from 'react'
import { updateOrgStatusAction } from '@/lib/dashboard/actions'
import { Loader2 } from 'lucide-react'

interface Props {
  orgId: string
  currentStatus: string
}

const statuses = [
  { value: 'active', label: 'Activo', className: 'text-green-400' },
  { value: 'suspended', label: 'Suspendido', className: 'text-red-400' },
  { value: 'cancelled', label: 'Cancelado', className: 'text-[hsl(var(--muted))]' },
]

export function ClientStatusSelect({ orgId, currentStatus }: Props) {
  const [status, setStatus] = useState(currentStatus)
  const [loading, setLoading] = useState(false)

  async function handleChange(newStatus: string) {
    if (newStatus === status) return
    setLoading(true)
    const res = await updateOrgStatusAction(orgId, newStatus)
    if (res.success) setStatus(newStatus)
    setLoading(false)
  }

  const current = statuses.find(s => s.value === status)

  return (
    <div className="relative flex items-center gap-2">
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[hsl(var(--muted))]" />}
      <select
        value={status}
        onChange={e => handleChange(e.target.value)}
        disabled={loading}
        className={`px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-all disabled:opacity-50 ${current?.className ?? ''}`}
      >
        {statuses.map(s => (
          <option key={s.value} value={s.value}>{s.label}</option>
        ))}
      </select>
    </div>
  )
}
