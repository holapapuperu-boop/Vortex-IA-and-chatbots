// El "ID del calendario" que pega el administrador. Puro. Vacío = desconectar.
export function parseCalendarId(raw: string): { ok: true; id: string | null } | { ok: false; error: string } {
  const v = raw.trim()
  if (!v) return { ok: true, id: null }
  if (v.length > 200 || /\s/.test(v)) return { ok: false, error: 'El ID del calendario no debe tener espacios.' }
  if (/^https?:\/\//i.test(v)) return { ok: false, error: 'Pega el ID del calendario (parece un correo), no un enlace.' }
  if (!/^[^\s@]{1,120}@[^\s@]+\.[^\s@]+$/.test(v)) return { ok: false, error: 'El ID debe parecerse a un correo, por ejemplo negocio@gmail.com o abc123@group.calendar.google.com.' }
  return { ok: true, id: v }
}
