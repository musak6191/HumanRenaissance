import * as webPush from "web-push";
import prisma from "../prisma.js";

let vapidConfigured = false;

function configureVapid() {
  if (vapidConfigured) return;

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:admin@example.com";
  if (!publicKey || !privateKey) {
    throw new Error("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be configured.");
  }

  webPush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
}

function getMessageBody(message) {
  if (message.type === "picture") return "Shared an image.";
  if (message.type === "speechMemo") return "Sent a voice message.";
  if (message.type === "priceOffer") return `Sent a price offer: ${message.content}`;

  const content = message.content || "Sent you a message.";
  return content.length > 140 ? `${content.slice(0, 137)}...` : content;
}

async function deliverPush(subscription, payload) {
  try {
    configureVapid();
    await webPush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      },
      payload,
    );
  } catch (error) {
    if (error?.statusCode === 410) {
      try {
        await prisma.pushSubscription.deleteMany({
          where: { id: subscription.id },
        });
      } catch (deleteError) {
        console.error("Failed to delete an expired push subscription.", deleteError);
      }
      return;
    }

    throw error;
  }
}

export async function sendChatMessagePushNotifications(recipientIds, chatId, message) {
  await sendPushNotifications(
    recipientIds,
    chatId,
    "New chat message",
    getMessageBody(message),
  );
}

export async function sendIncomingCallPushNotifications(
  recipientIds,
  chatId,
  mode,
  callerName,
) {
  await sendPushNotifications(
    recipientIds,
    chatId,
    mode === "video" ? "Incoming video call" : "Incoming voice call",
    `${callerName} is calling you.`,
  );
}

async function sendPushNotifications(recipientIds, chatId, title, body) {
  const userIds = [...new Set(recipientIds)];
  if (userIds.length === 0) return;

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId: { in: userIds } },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  if (subscriptions.length === 0) return;

  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
  const notification = JSON.stringify({
    title,
    body,
    url: new URL(`/?chatId=${encodeURIComponent(chatId)}`, frontendUrl).toString(),
  });

  const results = await Promise.allSettled(
    subscriptions.map((subscription) => deliverPush(subscription, notification)),
  );
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error(
        `Failed to deliver a chat notification to subscription ${subscriptions[index].id}.`,
        result.reason,
      );
    }
  });
}
