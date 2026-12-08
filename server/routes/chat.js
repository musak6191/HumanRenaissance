import express from "express";
import prisma from "../prisma.js";
import {
  activeChatWhere,
  activeCommissionWhere,
  chatOverviewInclude,
  ChatServiceError,
  createChatMessage,
  respondToPriceOffer,
} from "../services/chatService.js";
import { broadcastChatEvent } from "../socket.js";

const router = express.Router();

router.get("/chat", async (request, response) => {
  const commissionWhere = activeCommissionWhere(request.user);
  if (!commissionWhere) {
    response.status(403).json({ message: "Only artists and commissioners can access chats." });
    return;
  }

  const cursor = request.query.cursor;
  const take = Number(request.query.take ?? 20);
  let parsedCursor = null;

  if (
    !Number.isInteger(take) ||
    take < 1 ||
    take > 50 ||
    (cursor !== undefined && typeof cursor !== "string")
  ) {
    response.status(400).json({ message: "Chat pagination requires a take from 1 to 50 and a valid cursor." });
    return;
  }

  if (cursor) {
    try {
      const value = JSON.parse(cursor);
      const lastMessageAt = new Date(value.lastMessageAt);
      if (
        typeof value.chatId !== "string" ||
        !value.chatId ||
        typeof value.lastMessageAt !== "string" ||
        Number.isNaN(lastMessageAt.getTime())
      ) {
        throw new Error("Invalid cursor fields.");
      }
      parsedCursor = { chatId: value.chatId, lastMessageAt };
    } catch {
      response.status(400).json({ message: "The chat cursor is invalid." });
      return;
    }
  }

  try {
    const chatsFromDatabase = await prisma.chat.findMany({
      where: {
        commission: { is: commissionWhere },
        ...(parsedCursor
          ? {
              OR: [
                { lastMessageAt: { lt: parsedCursor.lastMessageAt } },
                {
                  AND: [
                    { lastMessageAt: parsedCursor.lastMessageAt },
                    { id: { gt: parsedCursor.chatId } },
                  ],
                },
              ],
            }
          : {}),
      },
      orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
      take: take + 1,
      include: chatOverviewInclude,
    });
    const hasMore = chatsFromDatabase.length > take;
    const chats = chatsFromDatabase.slice(0, take);
    const lastChat = chats[chats.length - 1];
    response.json({
      chats,
      hasMore,
      nextCursor:
        hasMore && lastChat
          ? JSON.stringify({
              lastMessageAt: new Date(
                lastChat.lastMessageAt || lastChat.createdAt,
              ).toISOString(),
              chatId: lastChat.id,
            })
          : null,
    });
  } catch (error) {
    console.error("Failed to load chats from the database.", error);
    response.status(500).json({ message: "Failed to load chats." });
  }
});

router.get("/chat/commission/:commissionId", async (request, response) => {
  const commissionWhere = activeCommissionWhere(request.user);
  if (!commissionWhere) {
    response.status(403).json({ message: "Only artists and commissioners can access chats." });
    return;
  }

  try {
    const chat = await prisma.chat.findFirst({
      where: {
        commissionId: request.params.commissionId,
        commission: { is: commissionWhere },
      },
      select: {
        id: true,
        messages: {
          where: { type: "picture" },
          orderBy: [{ sentAt: "desc" }, { id: "desc" }],
          select: {
            id: true,
            picture: true,
            sentAt: true,
            senderId: true,
          },
        },
      },
    });

    if (!chat) {
      response.status(404).json({ message: "Chat not found or its commission is no longer active." });
      return;
    }

    response.json({ chatId: chat.id, pictures: chat.messages });
  } catch (error) {
    console.error("Failed to load commission chat media from the database.", error);
    response.status(500).json({ message: "Failed to load commission chat media." });
  }
});

router.get("/chat/:id", async (request, response) => {
  const commissionWhere = activeCommissionWhere(request.user);
  if (!commissionWhere) {
    response.status(403).json({ message: "Only artists and commissioners can access chats." });
    return;
  }

  const take = Number(request.query.take ?? 30);
  const cursor = request.query.cursor;
  if (
    !Number.isInteger(take) ||
    take < 1 ||
    take > 50 ||
    (cursor !== undefined && typeof cursor !== "string")
  ) {
    response.status(400).json({ message: "Message pagination requires a take from 1 to 50 and a valid cursor." });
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
            budget: true,
            fusionCommission: true,
            commissionerId: true,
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
      },
    });

    if (!chat) {
      response.status(404).json({ message: "Chat not found or its commission is no longer active." });
      return;
    }

    if (cursor) {
      const cursorMessage = await prisma.message.findFirst({
        where: { id: cursor, chatId: chat.id },
        select: { id: true },
      });
      if (!cursorMessage) {
        response.status(400).json({ message: "The message cursor does not belong to this chat." });
        return;
      }
    }

    const fetchedMessages = await prisma.message.findMany({
      where: { chatId: chat.id },
      orderBy: [{ sentAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        offerResponses: {
          select: { participantId: true, response: true },
        },
      },
    });
    const hasMoreMessages = fetchedMessages.length > take;
    const messages = fetchedMessages.slice(0, take);

    response.json({
      ...chat,
      messages,
      hasMoreMessages,
      nextCursor: hasMoreMessages ? messages[messages.length - 1].id : null,
    });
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
  try {
    const message = await createChatMessage(request.params.id, request.user, request.body);
    await broadcastChatEvent(request.params.id, "chat:message", message);
    response.status(201).json(message);
  } catch (error) {
    if (error instanceof ChatServiceError) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to create the message in the database.", error);
    response.status(500).json({ message: "Failed to create message." });
  }
});

router.post("/chat/:id/message/:messageId/offer-response", async (request, response) => {
  try {
    const result = await respondToPriceOffer(
      request.params.id,
      request.params.messageId,
      request.user,
      request.body.response,
    );
    await broadcastChatEvent(request.params.id, "chat:offer-updated", {
      chatId: request.params.id,
      ...result,
    });
    response.json(result);
  } catch (error) {
    if (error instanceof ChatServiceError) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    if (error?.code === "P2002") {
      response.status(409).json({ message: "You have already responded to this price offer." });
      return;
    }
    console.error("Failed to record the price offer response.", error);
    response.status(500).json({ message: "Failed to respond to price offer." });
  }
});

router.put("/chat/:id", (_request, response) => {
  response.status(405).json({ message: "Chat participants are controlled by their commission." });
});

router.delete("/chat/:id", (_request, response) => {
  response.status(405).json({ message: "Chats are managed by their commission." });
});

export default router;
