'use client'

import { useState, useTransition } from 'react'
import { CheckCircle, Loader2, XCircle, Zap } from 'lucide-react'
import { testProviderAction } from '@/lib/ai/actions'

export function ProviderTestButton({ providerId, disabled }: { providerId: string; disabled?: boolean }) {
  const [isPending, startTransition] = useTransition()
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)

  function run() {
    setResult(null)
    startTransition(async () => {
      const res = await testProviderAction(providerId)
      setResult(
        res.success && res.data
          ? { ok: true, message: `Respondió en ${res.data.ms} ms con ${res.data.model}: “${res.data.sample}”` }
          : { ok: false, message: res.success ? 'Sin respuesta' : res.error }
      )
    })
  }

  return (
    <div className="space-y-2">
      <button
        onClick={run}
        disabled={disabled || isPending}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium hover:bg-[hsl(var(--surface-raised))] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
        Probar conexión
      </button>
      {result && (
        <p className={`flex items-start gap-1.5 text-xs ${result.ok ? 'text-green-400' : 'text-red-400'}`}>
          {result.ok ? <CheckCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> : <XCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />}
          <span className="break-words">{result.message}</span>
        </p>
      )}
    </div>
  )
}
