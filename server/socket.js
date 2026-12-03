import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { authConfig } from "./authConfig.js";
import prisma from "./prisma.js";
import {
  activeChatWhere,
  ChatServiceError,
  createChatMessage,
  respondToPriceOffer,
  chatOverviewInclude,
} from "./services/chatService.js";

let socketServer;

const getRoomName = (chatId) => `chat:${chatId}`;
const getOverviewRoomName = (userId) => `chat-overview:${userId}`;
const isPayloadObject = (payload) =>
  payload !== null && typeof payload === "object" && !Array.isArray(payload);
const getAuthToken = (cookieHeader) =>
  cookieHeader
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("auth_token="))
    ?.slice("auth_token=".length);

function acknowledge(callback, result) {
  if (typeof callback === "function") callback(result);
}

function sendServiceError(callback, error, eventDescription) {
  if (error instanceof ChatServiceError) {
    acknowledge(callback, { ok: false, status: error.status, message: error.message });
    return;
  }
  if (error?.code === "P2002") {
    acknowledge(callback, {
      ok: false,
      status: 409,
      message: "You have already responded to this price offer.",
    });
    return;
  }

  console.error(`Failed to ${eventDescription} through Socket.IO.`, error);
  acknowledge(callback, { ok: false, status: 500, message: "Chat service is temporarily unavailable." });
}

export function initializeChatSockets(httpServer) {
  socketServer = new Server(httpServer, {
    maxHttpBufferSize: 5 * 1024 * 1024,
    cors: {
      origin: process.env.FRONTEND_URL || "http://localhost:5173",
      credentials: true,
    },
  });

  socketServer.use((socket, next) => {
    const token = getAuthToken(socket.handshake.headers.cookie);
    if (!token) {
      next(new Error("Authentication required."));
      return;
    }

    try {
      socket.data.user = jwt.verify(decodeURIComponent(token), authConfig.secret, {
        algorithms: [authConfig.algorithm],
        issuer: authConfig.issuer,
        audience: authConfig.audience,
      });
      next();
    } catch {
      next(new Error("Authentication required."));
    }
  });

  socketServer.on("connection", (socket) => {
    const tokenExpiry = socket.data.user.exp;
    socket.join(getOverviewRoomName(socket.data.user.userId));
    const expiryTimer = Number.isFinite(tokenExpiry)
      ? setTimeout(() => socket.disconnect(true), Math.max(0, tokenExpiry * 1000 - Date.now()))
      : null;

    socket.on("chat:join", async (payload, callback) => {
      if (!isPayloadObject(payload)) {
        acknowledge(callback, { ok: false, status: 400, message: "A valid chatId is required." });
        return;
      }
      const { chatId } = payload;
      if (typeof chatId !== "string" || !chatId) {
        acknowledge(callback, { ok: false, status: 400, message: "A valid chatId is required." });
        return;
      }

      try {
        const chat = await prisma.chat.findFirst({
          where: activeChatWhere(chatId, socket.data.user),
          select: { id: true },
        });
        if (!chat) {
          acknowledge(callback, {
            ok: false,
            status: 404,
            message: "Chat not found or its commission is no longer active.",
          });
          return;
        }

        await socket.join(getRoomName(chatId));
        acknowledge(callback, { ok: true });
      } catch (error) {
        console.error("Failed to join a chat through Socket.IO.", error);
        acknowledge(callback, { ok: false, status: 500, message: "Unable to join this chat." });
      }
    });

    socket.on("chat:send-message", async (payload, callback) => {
      if (!isPayloadObject(payload)) {
        acknowledge(callback, { ok: false, status: 400, message: "A valid message is required." });
        return;
      }
      const { chatId, type, content, picture, speechMemo } = payload;
      if (typeof chatId !== "string" || !socket.rooms.has(getRoomName(chatId))) {
        acknowledge(callback, { ok: false, status: 403, message: "Join this chat before sending messages." });
        return;
      }

      try {
        const message = await createChatMessage(chatId, socket.data.user, {
          senderId: socket.data.user.userId,
          senderType: socket.data.user.accountType,
          type,
          content,
          picture,
          speechMemo,
        });
        await broadcastChatEvent(chatId, "chat:message", message);
        acknowledge(callback, { ok: true, message });
      } catch (error) {
        sendServiceError(callback, error, "send a message");
      }
    });

    socket.on("chat:respond-to-offer", async (payload, callback) => {
      if (!isPayloadObject(payload)) {
        acknowledge(callback, { ok: false, status: 400, message: "A valid offer response is required." });
        return;
      }
      const { chatId, messageId, response } = payload;
      if (typeof chatId !== "string" || !socket.rooms.has(getRoomName(chatId))) {
        acknowledge(callback, { ok: false, status: 403, message: "Join this chat before responding to offers." });
        return;
      }

      try {
        const result = await respondToPriceOffer(
          chatId,
          messageId,
          socket.data.user,
          response,
        );
        const event = { chatId, ...result };
        await broadcastChatEvent(chatId, "chat:offer-updated", event);
        acknowledge(callback, { ok: true, ...result });
      } catch (error) {
        sendServiceError(callback, error, "respond to a price offer");
      }
    });

    socket.on("disconnect", () => {
      if (expiryTimer) clearTimeout(expiryTimer);
    });
  });

  return socketServer;
}

export async function broadcastChatEvent(chatId, event, payload) {
  if (!socketServer) return;

  const room = getRoomName(chatId);
  try {
    const sockets = await socketServer.in(room).fetchSockets();
    await Promise.all(
      sockets.map(async (socket) => {
        try {
          const stillParticipates = await prisma.chat.findFirst({
            where: activeChatWhere(chatId, socket.data.user),
            select: { id: true },
          });
          if (stillParticipates) {
            socket.emit(event, payload);
          } else {
            await socket.leave(room);
          }
        } catch (error) {
          console.error("Failed to authorize a chat broadcast recipient.", error);
          await socket.leave(room);
        }
      }),
    );

    if (event === "chat:message") {
      const overviewChat = await prisma.chat.findFirst({
        where: { id: chatId, commission: { is: { started: true } } },
        include: chatOverviewInclude,
      });
      if (overviewChat) {
        const participantIds = [
          overviewChat.commission.commissioner.id,
          ...overviewChat.commission.artists.map(({ artist }) => artist.id),
        ];
        for (const userId of new Set(participantIds)) {
          socketServer.to(getOverviewRoomName(userId)).emit("chat:overview-message", overviewChat);
        }
      }
    }
  } catch (error) {
    console.error("Failed to broadcast a chat event.", error);
  }
}
