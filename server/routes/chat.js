import express from "express";
import { randomUUID } from "node:crypto";
import prisma from "../prisma.js";

const router = express.Router();
const activeCommissionWhere = (user) => {
  if (user.accountType === "artist") {
    return {
      started: true,
      artists: { some: { artistId: user.userId } },
    };
  }
  if (user.accountType === "commissioner") {
    return { started: true, commissionerId: user.userId };
  }
  return null;
};
const activeChatWhere = (id, user) => ({
  id,
  commission: { is: activeCommissionWhere(user) },
});
const validMessageType = (type) => ["text", "picture", "speechMemo"].includes(type);
const hasMessageContent = ({ type, content, picture, speechMemo }) => {
  if (type === "text") return typeof content === "string" && Boolean(content.trim());
  if (type === "picture") return typeof picture === "string" && Boolean(picture.trim());
  return typeof speechMemo === "string" && Boolean(speechMemo.trim());
};

router.get("/chat", async (request, response) => {
  const commissionWhere = activeCommissionWhere(request.user);
  if (!commissionWhere) {
    response.status(403).json({ message: "Only artists and commissioners can access chats." });
    return;
  }

  const hasPagination = request.query.skip !== undefined || request.query.take !== undefined;
  const skip = Number(request.query.skip ?? 0);
  const take = Number(request.query.take ?? 20);

  if (
    hasPagination &&
    (!Number.isInteger(skip) ||
      skip < 0 ||
      !Number.isInteger(take) ||
      take < 1 ||
      take > 50)
  ) {
    response.status(400).json({ message: "Chat pagination must use a non-negative skip and a take from 1 to 50." });
    return;
  }

  try {
    const chatsFromDatabase = await prisma.chat.findMany({
      where: { commission: { is: commissionWhere } },
      ...(hasPagination ? { skip, take } : {}),
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      include: {
        commission: {
          select: {
            id: true,
            prompt: true,
            fusionCommission: true,
            commissioner: {
              select: { id: true, surname: true, familyName: true },
            },
            artists: {
              orderBy: { artistId: "asc" },
              include: {
                artist: {
                  select: {
                    id: true,
                    surname: true,
                    familyName: true,
                    portfolioPictures: {
                      orderBy: { position: "asc" },
                      take: 1,
                      select: { objectKey: true },
                    },
                  },
                },
              },
            },
          },
        },
        messages: {
          orderBy: { sentAt: "desc" },
          ...(hasPagination ? { take: 1 } : {}),
        },
      },
    });
    response.json(chatsFromDatabase);
  } catch (error) {
    console.error("Failed to load chats from the database.", error);
    response.status(500).json({ message: "Failed to load chats." });
  }
});

router.get("/chat/:id", async (request, response) => {
  const commissionWhere = activeCommissionWhere(request.user);
  if (!commissionWhere) {
    response.status(403).json({ message: "Only artists and commissioners can access chats." });
    return;
  }

  try {
    const chat = await prisma.chat.findFirst({
      where: activeChatWhere(request.params.id, request.user),
      include: {
        commission: {
          select: {
            id: true,
            prompt: true,
            fusionCommission: true,
            commissionerId: true,
            artists: { select: { artistId: true } },
          },
        },
        messages: { orderBy: { sentAt: "asc" } },
      },
    });

    if (!chat) {
      response.status(404).json({ message: "Chat not found or its commission is no longer active." });
      return;
    }

    response.json(chat);
  } catch (error) {
    console.error("Failed to load the chat from the database.", error);
    response.status(500).json({ message: "Failed to load chat." });
  }
});

router.post("/chat", (_request, response) => {
  response.status(405).json({
    message: "Chats are created automatically when a commission becomes active.",
  });
});

router.post("/chat/:id/message", async (request, response) => {
  const { senderId, senderType, type, content, picture, speechMemo } = request.body;
  if (!activeCommissionWhere(request.user)) {
    response.status(403).json({ message: "Only artists and commissioners can send chat messages." });
    return;
  }

  try {
    const chat = await prisma.chat.findFirst({
      where: activeChatWhere(request.params.id, request.user),
      select: {
        commission: {
          select: {
            commissionerId: true,
            artists: { select: { artistId: true } },
          },
        },
      },
    });

    if (!chat) {
      response.status(404).json({ message: "Chat not found or its commission is no longer active." });
      return;
    }
    if (senderId !== request.user.userId) {
      response.status(403).json({ message: "Messages must be sent by the authenticated user." });
      return;
    }

    const senderIsParticipant =
      (request.user.accountType === "commissioner" &&
        senderType === "commissioner" &&
        senderId === chat.commission.commissionerId) ||
      (request.user.accountType === "artist" &&
        senderType === "artist" &&
        chat.commission.artists.some(({ artistId }) => artistId === senderId));

    if (!senderIsParticipant) {
      response.status(403).json({ message: "Only assigned commission participants can send messages." });
      return;
    }

    if (!validMessageType(type) || !hasMessageContent({ type, content, picture, speechMemo })) {
      response.status(400).json({
        message: "Provide a valid text, picture, or speechMemo message.",
      });
      return;
    }

    const message = await prisma.message.create({
      data: {
        id: randomUUID(),
        chatId: request.params.id,
        senderId,
        senderType,
        type,
        ...(type === "text" ? { content: content.trim() } : {}),
        ...(type === "picture" ? { picture: picture.trim() } : {}),
        ...(type === "speechMemo" ? { speechMemo: speechMemo.trim() } : {}),
        sentAt: new Date(),
      },
    });

    response.status(201).json(message);
  } catch (error) {
    console.error("Failed to create the message in the database.", error);
    response.status(500).json({ message: "Failed to create message." });
  }
});

router.put("/chat/:id", (_request, response) => {
  response.status(405).json({ message: "Chat participants are controlled by their commission." });
});

router.delete("/chat/:id", (_request, response) => {
  response.status(405).json({ message: "Chats are managed by their commission." });
});

export default router;
