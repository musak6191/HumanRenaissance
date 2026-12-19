import { apiBaseUrl, authFetch } from "./authFetch";

function decodeApplicationServerKey(value) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from(rawData, (character) => character.charCodeAt(0));
}

export async function requestPushNotifications() {
  if (
    !("Notification" in window) ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return;
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return;

  const keyResponse = await authFetch(`${apiBaseUrl}/api/push/vapid-public-key`);
  const keyResult = await keyResponse.json();
  if (!keyResponse.ok) {
    throw new Error(keyResult.message || "Unable to load push notification settings.");
  }

  await navigator.serviceWorker.register("/service-worker.js");
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeApplicationServerKey(keyResult.publicKey),
    }));

  const response = await authFetch(`${apiBaseUrl}/api/push/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.message || "Unable to save push notification settings.");
  }
}
