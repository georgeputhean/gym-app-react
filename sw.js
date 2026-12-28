// Exists only so the rest timer can show notifications (Android Chrome requires a
// service worker for that). Deliberately has no fetch handler: nothing is cached.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const app = list.find((c) => !c.url.includes("/admin"));
    return app ? app.focus() : self.clients.openWindow("./");
  }));
});
