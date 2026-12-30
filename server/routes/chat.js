import express from "express";
import prisma from "../prisma.js";
import {
  ChatServiceError,
  createChatMessage,
  getAssignedChat,
  getChat,
  readChat,
  getSpecificChat,
  respondToPriceOffer,
} from "../modules/commission/chat.service.js";
import { broadcastChatEvent } from "../socket.js";

const router = express.Router();

router.get("/chat", async (request, response) => {
  try {
    const result = await getChat(
      { ...request.body, ...request.query, accountType: request.user.accountType },
      request.user.userId,
    );
    response.json(result);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load chats from the database.", error);
    response.status(500).json({ message: "Failed to load chats." });
  }
});

router.get("/chat/commission/:commissionId", async (request, response) => {
  try {
    const result = await getAssignedChat(
      {
        ...request.body,
        commissionId: request.params.commissionId,
        accountType: request.user.accountType,
      },
      request.user.userId,
    );
    response.json(result);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load commission chat media from the database.", error);
    response.status(500).json({ message: "Failed to load commission chat media." });
  }
});

router.get("/chat/:id", async (request, response) => {
  try {
    const result = await getSpecificChat(
      {
        ...request.body,
        ...request.query,
        id: request.params.id,
        accountType: request.user.accountType,
      },
      request.user.userId,
    );
    response.json(result);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load the chat from the database.", error);
    response.status(500).json({ message: "Failed to load chat." });
  }
});

router.post("/chat/:id/read", async (request, response) => {
  try {
    await readChat(
      { ...request.body, id: request.params.id, accountType: request.user.accountType },
      request.user.userId,
    );
    response.status(204).send();
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to mark the chat as read.", error);
    response.status(500).json({ message: "Failed to mark chat as read." });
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
