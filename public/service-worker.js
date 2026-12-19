self.addEventListener("push", (event) => {
  let notification = {};
  try {
    notification = event.data ? event.data.json() : {};
  } catch (error) {
    console.error("Unable to parse the incoming push notification.", error);
    notification = {
      title: "New chat message",
      body: event.data?.text() || "You received a new message.",
    };
  }

  event.waitUntil(
    self.registration.showNotification(notification.title || "New chat message", {
      body: notification.body || "You received a new message.",
      data: { url: notification.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requestedUrl = event.notification.data?.url || "/";
  const targetUrl = new URL(requestedUrl, self.location.origin);
  const destination =
    targetUrl.origin === self.location.origin ? targetUrl.href : self.location.origin;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existingClient = clients.find(
        (client) => new URL(client.url).origin === self.location.origin,
      );
      if (existingClient) {
        return existingClient.navigate(destination).then((client) => client.focus());
      }
      return self.clients.openWindow(destination);
    }),
  );
});
