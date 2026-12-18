// M7.0 spike: the test page's service worker. Shows every push (iOS revokes the permission of a
// site that gets a push without showing one) and adds the time it reached the phone.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = { title: 'Fim do descanso (teste)', body: '' }
  try {
    data = event.data.json()
  } catch {
    // keep the default text
  }
  const arrived = new Date().toLocaleTimeString('pt-BR', { hour12: false })
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: `${data.body} · chegou ${arrived}`,
      icon: '../pwa-192x192.png',
      tag: 'rest',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow('./'))
})
