import { randomUUID } from "node:crypto";
import prisma from "../../prisma.js";

export async function savePushSubscription({ endpoint, p256dh, auth, userId }) {
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: {
      id: randomUUID(),
      endpoint,
      p256dh,
      auth,
      userId,
    },
    update: {
      p256dh,
      auth,
      userId,
    },
  });
}
