'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin } from '@/lib/auth/guards'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import crypto from 'crypto'

// ============================================================
// Schemas de validación
// ============================================================

const LoginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(6, 'Mínimo 6 caracteres'),
})

const AcceptInviteSchema = z.object({
  token: z.string().min(1),
  full_name: z.string().min(2, 'Nombre muy corto'),
  password: z.string().min(8, 'Mínimo 8 caracteres'),
  password_confirm: z.string(),
}).refine(d => d.password === d.password_confirm, {
  message: 'Las contraseñas no coinciden',
  path: ['password_confirm'],
})

const ResetPasswordSchema = z.object({
  email: z.string().email('Email inválido'),
})

const NewPasswordSchema = z.object({
  password: z.string().min(8, 'Mínimo 8 caracteres'),
  password_confirm: z.string(),
}).refine(d => d.password === d.password_confirm, {
  message: 'Las contraseñas no coinciden',
  path: ['password_confirm'],
})

// ============================================================
// Tipos de respuesta
// ============================================================

export type ActionResult<T = void> =
  | { success: true; data?: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]> }

// ============================================================
// LOGIN
// ============================================================

export async function loginAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const raw = {
    email: formData.get('email') as string,
    password: formData.get('password') as string,
  }

  const parsed = LoginSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      success: false,
      error: 'Datos inválidos',
      fieldErrors: parsed.error.flatten().fieldErrors,
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)

  if (error) {
    return { success: false, error: 'Credenciales incorrectas' }
  }

  // Obtener rol para redirigir al lugar correcto
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Error al obtener sesión' }

  const { data: profile } = await supabase
    .from('profiles')
    .select('platform_role')
    .eq('id', user.id)
    .single()

  redirect(profile?.platform_role === 'admin' ? '/dashboard' : '/portal')
}

// ============================================================
// LOGOUT
// ============================================================

export async function logoutAction(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/auth/login')
}

// ============================================================
// CREAR INVITACIÓN (admin)
// ============================================================

export async function createInvitationAction(
  organizationId: string,
  email: string,
  role: 'owner' | 'manager' | 'staff' = 'owner'
): Promise<ActionResult<{ inviteUrl: string }>> {
  const auth = await requireAdmin()
  if (!auth) {
    return { success: false, error: 'Sin permisos' }
  }

  const orgCheck = z.string().uuid().safeParse(organizationId)
  const emailCheck = z.string().trim().email('Email inválido').transform((v) => v.toLowerCase()).safeParse(email)
  if (!orgCheck.success) return { success: false, error: 'Organización inválida' }
  if (!emailCheck.success) return { success: false, error: 'Email inválido' }

  const normalizedEmail = emailCheck.data

  // Verificar que el email no tiene ya una invitación pendiente para esta org
  const { data: existing } = await auth.supabase
    .from('invitations')
    .select('id')
    .eq('organization_id', orgCheck.data)
    .eq('email', normalizedEmail)
    .is('accepted_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()

  if (existing) {
    return { success: false, error: 'Ya existe una invitación pendiente para este email' }
  }

  // Generar token seguro
  const rawToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() // 7 días

  const admin = createAdminClient()
  const { error } = await admin.from('invitations').insert({
    organization_id: orgCheck.data,
    email: normalizedEmail,
    role,
    token_hash: tokenHash,
    expires_at: expiresAt,
    created_by: auth.user.id,
  })

  if (error) {
    return { success: false, error: 'Error al crear invitación' }
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'
  const inviteUrl = `${appUrl}/auth/invite?token=${rawToken}`

  return { success: true, data: { inviteUrl } }
}

// ============================================================
// VERIFICAR TOKEN DE INVITACIÓN
// ============================================================

export async function verifyInvitationToken(
  rawToken: string
): Promise<ActionResult<{
  invitationId: string
  email: string
  organizationName: string
  role: string
}>> {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')
  const admin = createAdminClient()

  const { data: invitation } = await admin
    .from('invitations')
    .select('id, email, role, expires_at, accepted_at, organizations(name)')
    .eq('token_hash', tokenHash)
    .single()

  if (!invitation) {
    return { success: false, error: 'Invitación no encontrada o inválida' }
  }

  if (invitation.accepted_at) {
    return { success: false, error: 'Esta invitación ya fue utilizada' }
  }

  if (new Date(invitation.expires_at) < new Date()) {
    return { success: false, error: 'Esta invitación ha expirado' }
  }

  const org = invitation.organizations as unknown as { name: string } | null

  return {
    success: true,
    data: {
      invitationId: invitation.id,
      email: invitation.email,
      organizationName: org?.name ?? 'Tu negocio',
      role: invitation.role,
    },
  }
}

// ============================================================
// ACEPTAR INVITACIÓN
// ============================================================

export async function acceptInvitationAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const raw = {
    token: formData.get('token') as string,
    full_name: formData.get('full_name') as string,
    password: formData.get('password') as string,
    password_confirm: formData.get('password_confirm') as string,
  }

  const parsed = AcceptInviteSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      success: false,
      error: 'Datos inválidos',
      fieldErrors: parsed.error.flatten().fieldErrors,
    }
  }

  // Verificar token
  const tokenHash = crypto
    .createHash('sha256')
    .update(parsed.data.token)
    .digest('hex')

  const admin = createAdminClient()

  const { data: invitation } = await admin
    .from('invitations')
    .select('id, email, role, organization_id, accepted_at, expires_at')
    .eq('token_hash', tokenHash)
    .single()

  if (!invitation) {
    return { success: false, error: 'Invitación inválida' }
  }
  if (invitation.accepted_at) {
    return { success: false, error: 'Invitación ya utilizada' }
  }
  if (new Date(invitation.expires_at) < new Date()) {
    return { success: false, error: 'Invitación expirada' }
  }

  // Reclamar la invitación atómicamente para evitar condiciones de carrera con el mismo token
  const { data: claimed } = await admin
    .from('invitations')
    .update({ accepted_at: new Date().toISOString() })
    .eq('id', invitation.id)
    .is('accepted_at', null)
    .select('id')
    .maybeSingle()

  if (!claimed) {
    return { success: false, error: 'Invitación ya utilizada' }
  }

  // Crear usuario en Supabase Auth
  const { data: authData, error: authError } = await admin.auth.admin.createUser({
    email: invitation.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.full_name },
  })

  if (authError || !authData.user) {
    // Revertir reclamo de invitación si falló la creación del usuario
    await admin.from('invitations').update({ accepted_at: null }).eq('id', invitation.id)
    if (authError?.message?.includes('already registered')) {
      return { success: false, error: 'Este email ya tiene una cuenta. Inicia sesión.' }
    }
    return { success: false, error: 'Error al crear cuenta' }
  }

  const userId = authData.user.id

  // Actualizar perfil con nombre y rol client
  const { error: profileError } = await admin
    .from('profiles')
    .update({ full_name: parsed.data.full_name, platform_role: 'client' })
    .eq('id', userId)

  // Crear membresía en la organización
  const { error: memberError } = await admin.from('organization_members').insert({
    organization_id: invitation.organization_id,
    user_id: userId,
    role: invitation.role,
    status: 'active',
  })

  if (profileError || memberError) {
    // Compensación: evitar usuario huérfano y liberar invitación
    await admin.auth.admin.deleteUser(userId)
    await admin.from('invitations').update({ accepted_at: null }).eq('id', invitation.id)
    return { success: false, error: 'Error al configurar la cuenta. Intenta de nuevo.' }
  }

  // Iniciar sesión automáticamente
  const supabase = await createClient()
  await supabase.auth.signInWithPassword({
    email: invitation.email,
    password: parsed.data.password,
  })

  redirect('/portal')
}

// ============================================================
// RESET DE CONTRASEÑA — SOLICITAR
// ============================================================

export async function requestPasswordResetAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const raw = { email: formData.get('email') as string }
  const parsed = ResetPasswordSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: 'Email inválido' }
  }

  const supabase = await createClient()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'

  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    // El correo trae un código que /auth/callback canjea por sesión; luego pasa a la página de nueva contraseña
    redirectTo: `${appUrl}/auth/callback?next=/auth/reset-password/confirm`,
  })

  // Siempre responder OK para no revelar si el email existe
  return { success: true }
}

// ============================================================
// RESET DE CONTRASEÑA — CONFIRMAR
// ============================================================

export async function confirmPasswordResetAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const raw = {
    password: formData.get('password') as string,
    password_confirm: formData.get('password_confirm') as string,
  }

  const parsed = NewPasswordSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      success: false,
      error: 'Datos inválidos',
      fieldErrors: parsed.error.flatten().fieldErrors,
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })

  if (error) {
    return { success: false, error: 'Error al actualizar contraseña' }
  }

  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('platform_role')
      .eq('id', user.id)
      .single()
    redirect(profile?.platform_role === 'admin' ? '/dashboard' : '/portal')
  }

  redirect('/auth/login')
}
