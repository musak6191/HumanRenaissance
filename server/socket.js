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
} from "./modules/commission/chat.service.js";
import { sendIncomingCallPushNotifications } from "./services/webPushService.js";

let socketServer;
const activeCalls = new Set();

const getRoomName = (chatId) => `chat:${chatId}`;
const getCallRoomName = (chatId) => `call:${chatId}`;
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
    socket.data.callChatIds = new Set();
    socket.data.callMediaStates = new Map();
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

    socket.on("call:join", async (payload, callback) => {
      if (!isPayloadObject(payload) || typeof payload.chatId !== "string" || !payload.chatId) {
        acknowledge(callback, { ok: false, status: 400, message: "A valid chatId is required." });
        return;
      }

      const { chatId } = payload;
      const room = getCallRoomName(chatId);
      try {
        const chat = await prisma.chat.findFirst({
          where: activeChatWhere(chatId, socket.data.user),
          select: { id: true },
        });
        if (!chat) {
          acknowledge(callback, {
            ok: false,
            status: 404,
            message: "This commission is no longer active or you are not a participant.",
          });
          return;
        }

        const peers = [];
        for (const peer of await socketServer.in(room).fetchSockets()) {
          if (peer.id === socket.id) continue;
          const stillParticipates = await prisma.chat.findFirst({
            where: activeChatWhere(chatId, peer.data.user),
            select: { id: true },
          });
          if (!stillParticipates) {
            await peer.leave(room);
            peer.data.callChatIds?.delete(chatId);
            socketServer.to(room).emit("call:participant-left", { socketId: peer.id });
            continue;
          }
          peers.push({
            socketId: peer.id,
            userId: peer.data.user.userId,
            accountType: peer.data.user.accountType,
            mediaState: peer.data.callMediaStates?.get(chatId) || null,
          });
        }

        await socket.join(room);
        socket.data.callChatIds.add(chatId);
        acknowledge(callback, {
          ok: true,
          socketId: socket.id,
          peers,
        });
        socket.to(room).emit("call:participant-joined", {
          socketId: socket.id,
          userId: socket.data.user.userId,
          accountType: socket.data.user.accountType,
          mediaState: socket.data.callMediaStates.get(chatId) || null,
        });
      } catch (error) {
        console.error("Failed to join a call through Socket.IO.", error);
        acknowledge(callback, { ok: false, status: 500, message: "Unable to join this call." });
      }
    });

    socket.on("call:start", async (payload, callback) => {
      if (
        !isPayloadObject(payload) ||
        typeof payload.chatId !== "string" ||
        !["audio", "video"].includes(payload.mode)
      ) {
        acknowledge(callback, { ok: false, status: 400, message: "A valid call type and chatId are required." });
        return;
      }

      const { chatId, mode } = payload;
      if (!socket.rooms.has(getCallRoomName(chatId))) {
        acknowledge(callback, { ok: false, status: 403, message: "Join the call before inviting participants." });
        return;
      }

      try {
        const chat = await prisma.chat.findFirst({
          where: activeChatWhere(chatId, socket.data.user),
          select: {
            commission: {
              select: {
                commissioner: { select: { id: true, surname: true, familyName: true } },
                artists: {
                  select: {
                    artist: { select: { id: true, surname: true, familyName: true } },
                  },
                },
              },
            },
          },
        });
        if (!chat) {
          acknowledge(callback, { ok: false, status: 404, message: "This commission is no longer active." });
          return;
        }

        if (!activeCalls.has(chatId)) {
          activeCalls.add(chatId);
          const participants = [
            chat.commission.commissioner,
            ...chat.commission.artists.map(({ artist }) => artist),
          ];
          const caller = participants.find(({ id }) => id === socket.data.user.userId);
          const callerName =
            [caller?.familyName, caller?.surname].filter(Boolean).join(" ") || "A participant";
          const recipientIds = [
            ...new Set(participants.map(({ id }) => id)),
          ].filter((participantId) => participantId !== socket.data.user.userId);
          for (const participantId of recipientIds) {
            socketServer.to(getOverviewRoomName(participantId)).emit("call:incoming", {
              chatId,
              mode,
              callerId: socket.data.user.userId,
              callerName,
            });
          }
          sendIncomingCallPushNotifications(
            recipientIds,
            chatId,
            mode,
            callerName,
          ).catch((error) => {
            console.error("Failed to send incoming call push notifications.", error);
          });
        }

        acknowledge(callback, { ok: true });
      } catch (error) {
        console.error("Failed to start a call through Socket.IO.", error);
        acknowledge(callback, { ok: false, status: 500, message: "Unable to start this call." });
      }
    });

    socket.on("call:decline", async (payload, callback) => {
      if (
        !isPayloadObject(payload) ||
        typeof payload.chatId !== "string" ||
        typeof payload.callerId !== "string"
      ) {
        acknowledge(callback, { ok: false, status: 400, message: "A valid call response is required." });
        return;
      }

      try {
        const chat = await prisma.chat.findFirst({
          where: activeChatWhere(payload.chatId, socket.data.user),
          select: {
            commission: {
              select: {
                commissionerId: true,
                artists: { select: { artistId: true } },
              },
            },
          },
        });
        const participantIds = chat
          ? [
              chat.commission.commissionerId,
              ...chat.commission.artists.map(({ artistId }) => artistId),
            ]
          : [];
        if (!participantIds.includes(payload.callerId)) {
          acknowledge(callback, { ok: false, status: 403, message: "This call cannot be declined." });
          return;
        }

        socketServer.to(getOverviewRoomName(payload.callerId)).emit("call:declined", {
          chatId: payload.chatId,
          participantId: socket.data.user.userId,
        });
        acknowledge(callback, { ok: true });
      } catch (error) {
        console.error("Failed to decline a call through Socket.IO.", error);
        acknowledge(callback, { ok: false, status: 500, message: "Unable to decline this call." });
      }
    });

    socket.on("call:signal", async (payload, callback) => {
      if (
        !isPayloadObject(payload) ||
        typeof payload.chatId !== "string" ||
        typeof payload.targetSocketId !== "string" ||
        (!isPayloadObject(payload.description) && !isPayloadObject(payload.candidate))
      ) {
        acknowledge(callback, { ok: false, status: 400, message: "A valid call signal is required." });
        return;
      }

      const { chatId, targetSocketId, description, candidate } = payload;
      const room = getCallRoomName(chatId);
      if (!socket.rooms.has(room)) {
        acknowledge(callback, { ok: false, status: 403, message: "Join the call before sending signals." });
        return;
      }
      if (
        (description &&
          (!["offer", "answer", "pranswer", "rollback"].includes(description.type) ||
            typeof description.sdp !== "string" ||
            description.sdp.length > 256000)) ||
        (candidate &&
          (typeof candidate.candidate !== "string" || candidate.candidate.length > 4096))
      ) {
        acknowledge(callback, { ok: false, status: 400, message: "The call signal is invalid." });
        return;
      }

      try {
        const senderIsParticipant = await prisma.chat.findFirst({
          where: activeChatWhere(chatId, socket.data.user),
          select: { id: true },
        });
        if (!senderIsParticipant) {
          acknowledge(callback, { ok: false, status: 404, message: "This commission is no longer active." });
          return;
        }

        const target = (await socketServer.in(room).fetchSockets()).find(
          (peer) => peer.id === targetSocketId,
        );
        if (!target) {
          acknowledge(callback, { ok: false, status: 404, message: "The other caller is no longer connected." });
          return;
        }
        const targetIsParticipant = await prisma.chat.findFirst({
          where: activeChatWhere(chatId, target.data.user),
          select: { id: true },
        });
        if (!targetIsParticipant) {
          await target.leave(room);
          target.data.callChatIds?.delete(chatId);
          acknowledge(callback, { ok: false, status: 403, message: "The other caller is no longer a participant." });
          return;
        }

        target.emit("call:signal", {
          chatId,
          fromSocketId: socket.id,
          ...(description ? { description } : {}),
          ...(candidate ? { candidate } : {}),
        });
        acknowledge(callback, { ok: true });
      } catch (error) {
        console.error("Failed to relay a call signal through Socket.IO.", error);
        acknowledge(callback, { ok: false, status: 500, message: "Unable to relay the call signal." });
      }
    });

    socket.on("call:media-state", async (payload) => {
      if (
        !isPayloadObject(payload) ||
        typeof payload.chatId !== "string" ||
        typeof payload.videoEnabled !== "boolean" ||
        typeof payload.microphoneEnabled !== "boolean" ||
        typeof payload.screenSharing !== "boolean"
      ) {
        return;
      }

      const room = getCallRoomName(payload.chatId);
      if (!socket.rooms.has(room)) return;
      try {
        const stillParticipates = await prisma.chat.findFirst({
          where: activeChatWhere(payload.chatId, socket.data.user),
          select: { id: true },
        });
        if (!stillParticipates) {
          await socket.leave(room);
          socket.data.callChatIds.delete(payload.chatId);
          return;
        }

        const mediaState = {
          videoEnabled: payload.videoEnabled,
          microphoneEnabled: payload.microphoneEnabled,
          screenSharing: payload.screenSharing,
        };
        socket.data.callMediaStates.set(payload.chatId, mediaState);
        socket.to(room).emit("call:media-state", {
          chatId: payload.chatId,
          socketId: socket.id,
          ...mediaState,
        });
      } catch (error) {
        console.error("Failed to broadcast call media state.", error);
      }
    });

    socket.on("call:leave", async (payload, callback) => {
      if (!isPayloadObject(payload) || typeof payload.chatId !== "string") {
        acknowledge(callback, { ok: false, status: 400, message: "A valid chatId is required." });
        return;
      }

      const { chatId } = payload;
      const room = getCallRoomName(chatId);
      if (!socket.rooms.has(room)) {
        acknowledge(callback, { ok: true });
        return;
      }
      await socket.leave(room);
      socket.data.callChatIds.delete(chatId);
      socket.data.callMediaStates.delete(chatId);
      socketServer.to(room).emit("call:participant-left", { socketId: socket.id });
      if ((await socketServer.in(room).fetchSockets()).length === 0) activeCalls.delete(chatId);
      acknowledge(callback, { ok: true });
    });

    socket.on("disconnect", () => {
      if (expiryTimer) clearTimeout(expiryTimer);
      for (const chatId of socket.data.callChatIds) {
        const room = getCallRoomName(chatId);
        socketServer.to(room).emit("call:participant-left", { socketId: socket.id });
        socketServer.in(room).fetchSockets().then((peers) => {
          if (peers.length === 0) activeCalls.delete(chatId);
        }).catch((error) => console.error("Failed to clean up a call room.", error));
      }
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

export function broadcastArtScapeStroke(stroke) {
  socketServer?.emit("artscape:stroke", stroke);
}
