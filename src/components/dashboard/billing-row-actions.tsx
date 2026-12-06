'use client'

import { useActionState, useState, useTransition } from 'react'
import { CheckCircle, Copy, CreditCard, Link2, Loader2, Unlink, Wallet, X } from 'lucide-react'
import { clearPaymentLinkAction, createWompiLinkAction, recordManualPaymentAction } from '@/lib/billing/actions'
import type { ActionResult } from '@/lib/auth/actions'
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '@/lib/payments/catalog'

interface Props {
  subscriptionId: string
  orgName: string
  planPrice: number
  linkUrl: string | null
  wompiConfigured: boolean
}

const initialManual: ActionResult<{ periodEnd: string }> = { success: false, error: '' }

const inputClass =
  'w-full px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40'

export function BillingRowActions({ subscriptionId, orgName, planPrice, linkUrl, wompiConfigured }: Props) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [isPending, startTransition] = useTransition()
  const [manualState, manualAction, manualPending] = useActionState(recordManualPaymentAction, initialManual)

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(url)
      setTimeout(() => setCopied(null), 2000)
    } catch {
      /* el navegador bloqueó el portapapeles: el enlace sigue visible para copiarlo a mano */
    }
  }

  function generateLink() {
    setMessage(null)
    startTransition(async () => {
      const res = await createWompiLinkAction(subscriptionId)
      setMessage(res.success ? { ok: true, text: 'Enlace creado. Cópialo y envíaselo al cliente.' } : { ok: false, text: res.error })
    })
  }

  function clearLink() {
    if (!confirm('¿Desvincular el enlace? Antes desactívalo en el panel de Wompi para que no siga cobrando.')) return
    setMessage(null)
    startTransition(async () => {
      const res = await clearPaymentLinkAction(subscriptionId)
      setMessage(res.success ? { ok: true, text: 'Enlace desvinculado' } : { ok: false, text: res.error })
    })
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap justify-end gap-1.5">
        {linkUrl ? (
          <>
            <button
              onClick={() => copy(linkUrl)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs hover:bg-[hsl(var(--surface-raised))] transition-colors"
              title="Copiar enlace de cobro automático"
            >
              {copied === linkUrl ? <CheckCircle className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
              Enlace
            </button>
            <button
              onClick={clearLink}
              disabled={isPending}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs text-[hsl(var(--muted))] hover:text-red-400 transition-colors disabled:opacity-50"
              title="Desvincular enlace"
            >
              <Unlink className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <button
            onClick={generateLink}
            disabled={isPending || !wompiConfigured}
            title={wompiConfigured ? 'Crear cobro automático con tarjeta' : 'Configura WOMPI_APP_ID y WOMPI_API_SECRET'}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs hover:bg-[hsl(var(--surface-raised))] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
            Cobro automático
          </button>
        )}
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[hsl(var(--brand))]/10 text-[hsl(var(--brand))] text-xs font-medium hover:bg-[hsl(var(--brand))]/20 transition-colors"
        >
          <Wallet className="w-3.5 h-3.5" />
          Registrar pago
        </button>
      </div>

      {message && (
        <p className={`text-xs max-w-[260px] text-right break-words ${message.ok ? 'text-green-400' : 'text-red-400'}`}>
          {message.text}
        </p>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="relative bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl p-6 w-full max-w-md shadow-2xl text-left">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold">Registrar pago</h3>
                <p className="text-xs text-[hsl(var(--muted))] mt-0.5">{orgName}</p>
              </div>
              <button onClick={() => setOpen(false)} className="text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {manualState.success ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2 p-3 bg-green-500/10 border border-green-500/20 rounded-lg">
                  <CheckCircle className="w-4 h-4 text-green-400 mt-0.5 flex-shrink-0" />
                  <p className="text-sm text-green-400">
                    Pago registrado. Suscripción activa hasta el{' '}
                    {manualState.data &&
                      new Date(manualState.data.periodEnd).toLocaleDateString('es-SV', { day: 'numeric', month: 'long', year: 'numeric' })}
                    .
                  </p>
                </div>
                <button
                  onClick={() => setOpen(false)}
                  className="w-full py-2.5 rounded-lg border border-[hsl(var(--border))] text-sm font-medium hover:bg-[hsl(var(--surface-raised))]"
                >
                  Cerrar
                </button>
              </div>
            ) : (
              <form action={manualAction} className="space-y-3">
                <input type="hidden" name="subscription_id" value={subscriptionId} />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Monto (USD)</label>
                    <input name="amount" type="number" step="0.01" min="0.01" defaultValue={planPrice} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Método</label>
                    <select name="method" defaultValue="transfer" className={inputClass}>
                      {PAYMENT_METHODS.filter((m) => m !== 'card').map((m) => (
                        <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Fecha del pago</label>
                  <input name="paid_on" type="date" max={new Date().toISOString().slice(0, 10)} className={inputClass} />
                  <p className="text-[11px] text-[hsl(var(--muted))] mt-1">Vacío = hoy.</p>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Referencia <span className="font-normal text-[hsl(var(--muted))]">(opcional)</span></label>
                  <input name="reference" placeholder="N.º de transferencia, recibo…" className={inputClass} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Notas <span className="font-normal text-[hsl(var(--muted))]">(opcional)</span></label>
                  <textarea name="notes" rows={2} className={`${inputClass} resize-none`} />
                </div>

                {!manualState.success && manualState.error && <p className="text-sm text-red-400">{manualState.error}</p>}

                <p className="text-[11px] text-[hsl(var(--muted))]">
                  Registrar el pago activa la suscripción y la extiende un mes.
                </p>
                <button
                  type="submit"
                  disabled={manualPending}
                  className="w-full py-2.5 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {manualPending ? <><Loader2 className="w-4 h-4 animate-spin" /> Guardando…</> : <><Link2 className="hidden" />Registrar y activar</>}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
