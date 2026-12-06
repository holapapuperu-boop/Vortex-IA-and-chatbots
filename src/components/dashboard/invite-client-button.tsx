'use client'

import { useState } from 'react'
import { createInvitationAction } from '@/lib/auth/actions'
import { Mail, Loader2, Copy, CheckCircle, X } from 'lucide-react'

interface Props {
  orgId: string
  orgName: string
}

export function InviteClientButton({ orgId, orgName }: Props) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ url: string } | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  async function handleInvite() {
    if (!email) return
    setLoading(true)
    setError('')
    const res = await createInvitationAction(orgId, email, 'owner')
    setLoading(false)
    if (res.success && res.data?.inviteUrl) {
      setResult({ url: res.data.inviteUrl })
    } else if (!res.success) {
      setError(res.error)
    }
  }

  async function handleCopy() {
    if (result?.url) {
      await navigator.clipboard.writeText(result.url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  function handleClose() {
    setOpen(false)
    setEmail('')
    setResult(null)
    setError('')
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--brand))]/10 text-[hsl(var(--brand))] text-xs font-medium hover:bg-[hsl(var(--brand))]/20 transition-colors"
      >
        <Mail className="w-3.5 h-3.5" />
        Invitar
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Overlay */}
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={handleClose} />

          {/* Modal */}
          <div className="relative bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="font-semibold">Invitar miembro</h3>
                <p className="text-xs text-[hsl(var(--muted))] mt-0.5">{orgName}</p>
              </div>
              <button onClick={handleClose} className="text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {!result ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Email del invitado</label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleInvite()}
                    placeholder="propietario@negocio.com"
                    className="w-full px-3 py-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-sm placeholder:text-[hsl(var(--muted))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--brand))]/40 transition-shadow"
                    disabled={loading}
                    autoFocus
                  />
                </div>

                {error && (
                  <p className="text-red-400 text-sm">{error}</p>
                )}

                <div className="flex gap-3">
                  <button
                    onClick={handleClose}
                    className="flex-1 py-2.5 rounded-lg border border-[hsl(var(--border))] text-sm font-medium hover:bg-[hsl(var(--surface-raised))] transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleInvite}
                    disabled={loading || !email}
                    className="flex-1 py-2.5 rounded-lg bg-[hsl(var(--brand))] text-white text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Generando...</> : 'Generar invitación'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2 p-3 bg-green-500/10 border border-green-500/20 rounded-lg">
                  <CheckCircle className="w-4 h-4 text-green-400 flex-shrink-0" />
                  <p className="text-sm text-green-400">Invitación generada — válida 7 días</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Enlace de invitación</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={result.url}
                      readOnly
                      className="flex-1 px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-raised))] text-xs text-[hsl(var(--muted))] font-mono min-w-0"
                    />
                    <button
                      onClick={handleCopy}
                      className="px-3 py-2 rounded-lg border border-[hsl(var(--border))] hover:bg-[hsl(var(--surface-raised))] transition-colors flex-shrink-0"
                    >
                      {copied ? <CheckCircle className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  onClick={handleClose}
                  className="w-full py-2.5 rounded-lg border border-[hsl(var(--border))] text-sm font-medium hover:bg-[hsl(var(--surface-raised))] transition-colors"
                >
                  Cerrar
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
