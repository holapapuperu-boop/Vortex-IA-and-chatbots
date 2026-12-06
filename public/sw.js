// Service worker de VORTEX: recibe notificaciones push y abre el panel al tocarlas. Sin caché ni nada más.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = {} }
  const title = typeof data.title === 'string' && data.title ? data.title.slice(0, 100) : 'VORTEX'
  const body = typeof data.body === 'string' ? data.body.slice(0, 200) : ''
  // Solo rutas internas: nunca se abre una dirección que venga en el mensaje
  const url = typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//') ? data.url : '/portal/conversations'
  const tag = typeof data.tag === 'string' ? data.tag.slice(0, 80) : undefined
  event.waitUntil(self.registration.showNotification(title, { body, tag, data: { url }, renotify: !!tag }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/portal/conversations'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) { c.navigate(url).catch(() => {}); return c.focus() }
      }
      return self.clients.openWindow(url)
    })
  )
})
