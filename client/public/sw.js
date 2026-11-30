/**
 * PlayZone Uganda — Service Worker
 * Handles Web Push notification display and click routing.
 */

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'PlayZone', body: event.data.text() };
  }

  const options = {
    body:    payload.body  || '',
    icon:    payload.icon  || '/favicon.svg',
    badge:   payload.badge || '/favicon.svg',
    data:    payload.data  || {},
    vibrate: [100, 50, 100],
    actions: payload.data?.url ? [{ action: 'open', title: 'Open' }] : [],
  };

  event.waitUntil(
    self.registration.showNotification(payload.title || 'PlayZone Uganda', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});

self.addEventListener('install',  () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
