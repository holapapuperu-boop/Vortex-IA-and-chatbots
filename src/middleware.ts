import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refrescar sesión
  const { data: { user } } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  // Rutas públicas
  // /auth/callback canjea el código del correo (reset de contraseña) y /api/webhooks lo llaman
  // servicios externos sin sesión (cada webhook valida su propia firma).
  // /api/channels/[proveedor]/webhook lo llama WhatsApp (Twilio/Meta) sin sesión: se protege con la firma del proveedor.
  // /chat/[slug] y /api/chat/[slug] son el chat público de los asistentes (visitantes sin cuenta);
  // solo responden para asistentes con public_chat = true y validan todo en el servidor.
  const publicRoutes = ['/auth/login', '/auth/invite', '/auth/reset-password', '/auth/callback', '/api/webhooks/', '/api/channels/', '/chat/', '/api/chat/', '/api/health']
  const isPublicRoute = publicRoutes.some(r => pathname.startsWith(r))

  // Si no hay sesión y la ruta no es pública → redirigir al login
  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/login'
    return NextResponse.redirect(url)
  }

  // Si hay sesión y está en /auth/login → redirigir al dashboard
  if (user && pathname === '/auth/login') {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
