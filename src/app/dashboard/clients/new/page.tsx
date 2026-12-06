import Link from 'next/link'
import { NewClientForm } from '@/components/dashboard/new-client-form'
import { createClient } from '@/lib/supabase/server'

export default async function NewClientPage() {
  const supabase = await createClient()
  const { data: plans } = await supabase
    .from('plans')
    .select('id, name, monthly_price, assistant_limit, message_limit')
    .eq('status', 'active')
    .order('monthly_price', { ascending: true })

  return (
    <div className="p-6 max-w-2xl">
      <div className="mb-6">
        <Link href="/dashboard/clients" className="text-sm text-[hsl(var(--muted))] hover:text-[hsl(var(--foreground))] transition-colors">
          ← Clientes
        </Link>
        <h1 className="text-2xl font-bold mt-2">Nuevo cliente</h1>
        <p className="text-sm text-[hsl(var(--muted))] mt-1">
          Crea la organización y envía la invitación al dueño del negocio
        </p>
      </div>

      <div className="bg-[hsl(var(--surface))] border border-[hsl(var(--border))] rounded-xl p-6">
        <NewClientForm plans={plans ?? []} />
      </div>
    </div>
  )
}
