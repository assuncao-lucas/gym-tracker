// The rest alarm in other apps (M7), and the weekly reminder to train, loaded into the app's service worker (vite.config.ts,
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
    })
  // Only the latest one stays: the earlier ones are closed first. No shared tag: iPhones do not
  // replace by it (WebKit bug 258922), and getNotifications() then lists only one of those sharing
  // it, so the others could never be closed. Whatever happens there, the new one is shown.
  event.waitUntil(
    self.registration
      .getNotifications()
      .then((old) => old.forEach((n) => n.close()))
      .catch(() => {})
      .then(show)
      // with the app on screen, where the bell rings, the page takes a rest notice down at once
      // (the weekly reminder to train stays, until the app is opened)
      .then(() => (data.kind === 'remind' ? [] : self.clients.matchAll({ type: 'window', includeUncontrolled: true })))
      .then((pages) => pages.forEach((page) => page.postMessage({ type: 'rest-push' }))),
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
