import express from "express";
import { randomUUID } from "node:crypto";
import prisma from "../prisma.js";

const router = express.Router();

router.get("/push/vapid-public-key", (_request, response) => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  if (!publicKey || !process.env.VAPID_PRIVATE_KEY) {
    response.status(503).json({ message: "Push notifications are not configured." });
    return;
  }

  response.json({ publicKey });
});

router.post("/push/subscribe", async (request, response) => {
  const subscription = request.body;
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;

  if (
    typeof endpoint !== "string" ||
    !endpoint.trim() ||
    typeof p256dh !== "string" ||
    !p256dh ||
    typeof auth !== "string" ||
    !auth
  ) {
    response.status(400).json({ message: "A valid push subscription is required." });
    return;
  }

  let parsedEndpoint;
  try {
    parsedEndpoint = new URL(endpoint);
  } catch {
    response.status(400).json({ message: "A valid push subscription is required." });
    return;
  }
  if (parsedEndpoint.protocol !== "https:") {
    response.status(400).json({ message: "A valid push subscription is required." });
    return;
  }

  try {
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: {
        id: randomUUID(),
        endpoint,
        p256dh,
        auth,
        userId: request.user.userId,
      },
      update: {
        p256dh,
        auth,
        userId: request.user.userId,
      },
    });

    response.status(201).json({ message: "Push subscription saved." });
  } catch (error) {
    console.error("Failed to save the push subscription.", error);
    response.status(500).json({ message: "Failed to save push subscription." });
  }
});

export default router;
