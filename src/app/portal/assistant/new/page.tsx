import { redirect } from 'next/navigation'

// Los clientes ya no crean asistentes: los crea el equipo de VORTEX desde el panel de administración.
export default function NewAssistantPage() {
  redirect('/portal/assistant')
}
