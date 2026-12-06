/**
 * Script para crear el primer usuario administrador de VORTEX Platform
 *
 * Uso:
 *   npx tsx scripts/create-admin.ts
 *
 * Variables de entorno requeridas (en .env.local):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 */

import { createClient } from '@supabase/supabase-js'
import * as readline from 'readline'

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
})

function question(prompt: string): Promise<string> {
  return new Promise(resolve => rl.question(prompt, resolve))
}

async function main() {
  // Cargar variables de entorno desde .env.local
  const { config } = await import('dotenv')
  config({ path: '.env.local' })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    console.error('❌ Faltan variables de entorno: NEXT_PUBLIC_SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY')
    console.error('   Asegúrate de tener un archivo .env.local con esas variables.')
    process.exit(1)
  }

  console.log('\n🚀 VORTEX Platform — Crear primer administrador\n')
  console.log('─────────────────────────────────────────────')

  const email = await question('📧 Email del administrador: ')
  const password = await question('🔑 Contraseña (mínimo 8 caracteres): ')
  const fullName = await question('👤 Nombre completo: ')

  if (!email || !password || !fullName) {
    console.error('\n❌ Todos los campos son requeridos.')
    rl.close()
    process.exit(1)
  }

  if (password.length < 8) {
    console.error('\n❌ La contraseña debe tener al menos 8 caracteres.')
    rl.close()
    process.exit(1)
  }

  rl.close()

  console.log('\n⏳ Creando usuario administrador...')

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // 1. Crear el usuario en Supabase Auth
  const { data: authData, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  })

  if (authError) {
    if (authError.message.includes('already registered')) {
      console.error(`\n❌ Ya existe un usuario con el email ${email}`)
    } else {
      console.error('\n❌ Error al crear usuario:', authError.message)
    }
    process.exit(1)
  }

  const userId = authData.user!.id

  // 2. Actualizar el perfil con nombre y rol admin
  //    (el trigger handle_new_user() ya habrá creado la fila con platform_role='client')
  const { error: profileError } = await admin
    .from('profiles')
    .update({
      full_name: fullName,
      platform_role: 'admin',
    })
    .eq('id', userId)

  if (profileError) {
    console.error('\n⚠️  Usuario creado pero hubo un error al actualizar el perfil:', profileError.message)
    console.error('   Puedes actualizar manualmente en Supabase: profiles.platform_role = \'admin\' para el userId:', userId)
    process.exit(1)
  }

  console.log('\n✅ Administrador creado exitosamente!')
  console.log('─────────────────────────────────────────────')
  console.log(`   Email:  ${email}`)
  console.log(`   Nombre: ${fullName}`)
  console.log(`   Rol:    admin`)
  console.log(`   ID:     ${userId}`)
  console.log('\n🔗 Ya puedes iniciar sesión en: http://localhost:3000/auth/login')
  console.log('─────────────────────────────────────────────\n')
}

main().catch(err => {
  console.error('\n❌ Error inesperado:', err)
  process.exit(1)
})
