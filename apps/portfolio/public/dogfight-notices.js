// Shows that somebody looks for a fight, also with no page open. The server's
// notice is empty (crates/server/src/notices.rs): what it says is written here.
const PAGE = "/dogfight";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("Somebody is looking for a dogfight", {
      body: "Press Ranked fight to meet them.",
      icon: "/dogfight-192.png",
      tag: "dogfight",
      renotify: true,
      actions: [{ action: "stop", title: "Turn these off" }],
    }),
  );
});

// The push service then tells the server that nobody listens any more
const stop = async () => {
  const subscription = await self.registration.pushManager.getSubscription();

  await subscription?.unsubscribe();
};

const open = async () => {
  const pages = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  const page = pages.find(({ url }) => {
    const { pathname } = new URL(url);

    return pathname === PAGE || pathname === `${PAGE}/`;
  });

  await (page ? page.focus() : self.clients.openWindow(PAGE));
};

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(event.action === "stop" ? stop() : open());
});
