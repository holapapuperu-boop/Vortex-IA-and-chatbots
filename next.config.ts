import type { NextConfig } from 'next'

function getAllowedOrigins(): string[] {
  const origins = ['localhost:3000']
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (appUrl) {
    try {
      const host = new URL(appUrl).host
      if (host && !origins.includes(host)) origins.push(host)
    } catch {
      /* URL inválida en env; se mantiene localhost:3000 */
    }
  }
  return origins
}

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      allowedOrigins: getAllowedOrigins(),
      // Subida de Excel/PDF desde el panel (el máximo real lo fija parse-file.ts: 4 MB)
      bodySizeLimit: '5mb',
    },
  },
  async headers() {
    const common = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    ]
    return [
      { source: '/:path*', headers: common },
      // Panel, portal y login no deben poder incrustarse en otros sitios (clickjacking).
      // El chat público (/chat/*) queda sin esta restricción para poder ofrecerse como widget en el sitio de cada negocio.
      { source: '/((?!chat/).*)', headers: [{ key: 'X-Frame-Options', value: 'DENY' }] },
    ]
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
    ],
  },
}

export default nextConfig
