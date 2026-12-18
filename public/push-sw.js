// The rest alarm in other apps (M7), loaded into the app's service worker (vite.config.ts,
// workbox importScripts). It always shows the push: iOS takes the permission away from a site
// that gets a push without showing one.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    // keep the defaults
  }
  const show = () =>
    self.registration.showNotification(data.title || 'Pump', {
      body: data.body || '',
      icon: 'pwa-192x192.png',
      tag: 'rest',
      renotify: true,
    })
  // Only the latest one stays. The shared tag should be enough, but iPhones pile them up all the
  // same: close the earlier ones first. Whatever happens there, the new one is shown.
  event.waitUntil(
    self.registration
      .getNotifications()
      .then((old) => old.forEach((n) => n.close()))
      .catch(() => {})
      .then(show),
  )
})

// A tap on it brings the app back (or opens it).
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => 'focus' in c)
      return open ? open.focus() : self.clients.openWindow(self.registration.scope)
    }),
  )
})
