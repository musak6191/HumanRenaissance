import { randomUUID } from "node:crypto";
import prisma from "../../prisma.js";
import { sendChatMessagePushNotifications } from "../../services/webPushService.js";

export class ChatServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ChatServiceError";
    this.status = status;
  }
}

export const activeCommissionWhere = (user) => {
  if (user.accountType === "artist") {
    return {
      started: true,
      completedAt: null,
      artists: { some: { artistId: user.userId } },
    };
  }
  if (user.accountType === "commissioner") {
    return { started: true, completedAt: null, commissionerId: user.userId };
  }
  return null;
};

export const activeChatWhere = (id, user) => ({
  id,
  commission: { is: activeCommissionWhere(user) },
});

export const chatOverviewInclude = {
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
    orderBy: [{ sentAt: "desc" }, { id: "desc" }],
    take: 1,
  },
};

const isValidMessage = ({ type, content, picture, speechMemo }) => {
  if (type === "text") return typeof content === "string" && Boolean(content.trim());
  if (type === "picture") return typeof picture === "string" && Boolean(picture.trim());
  if (type === "speechMemo") return typeof speechMemo === "string" && Boolean(speechMemo.trim());
  if (type === "priceOffer") {
    const amount = Number(content);
    return typeof content === "string" && content.trim() !== "" && Number.isFinite(amount) && amount >= 0;
  }
  return false;
};

export async function createChatMessage(chatId, user, message) {
  const { senderId, senderType, type, content, picture, speechMemo } = message;
  if (!activeCommissionWhere(user)) {
    throw new ChatServiceError(403, "Only artists and commissioners can send chat messages.");
  }

  const { createdMessage, recipientIds } = await prisma.$transaction(async (transaction) => {
    const chat = await transaction.chat.findFirst({
      where: activeChatWhere(chatId, user),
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
      throw new ChatServiceError(404, "Chat not found or its commission is no longer active.");
    }
    if (senderId !== user.userId) {
      throw new ChatServiceError(403, "Messages must be sent by the authenticated user.");
    }

    const senderIsParticipant =
      (user.accountType === "commissioner" &&
        senderType === "commissioner" &&
        senderId === chat.commission.commissionerId) ||
      (user.accountType === "artist" &&
        senderType === "artist" &&
        chat.commission.artists.some(({ artistId }) => artistId === senderId));
    if (!senderIsParticipant) {
      throw new ChatServiceError(403, "Only assigned commission participants can send messages.");
    }
    if (!isValidMessage({ type, content, picture, speechMemo })) {
      throw new ChatServiceError(400, "Provide valid text, picture, speechMemo, or price offer content.");
    }

    const sentAt = new Date();
    const createdMessage = await transaction.message.create({
      data: {
        id: randomUUID(),
        chatId,
        senderId,
        senderType,
        type,
        ...(type === "text" ? { content: content.trim() } : {}),
        ...(type === "picture" ? { picture: picture.trim() } : {}),
        ...(type === "speechMemo" ? { speechMemo: speechMemo.trim() } : {}),
        ...(type === "priceOffer" ? { content: content.trim(), offerStatus: "pending" } : {}),
        sentAt,
      },
      include: {
        offerResponses: {
          select: { participantId: true, response: true },
        },
      },
    });
    await transaction.chat.update({
      where: { id: chatId },
      data: { lastMessageAt: sentAt },
    });

    return {
      createdMessage,
      recipientIds: [
        chat.commission.commissionerId,
        ...chat.commission.artists.map(({ artistId }) => artistId),
      ].filter((participantId) => participantId !== senderId),
    };
  });

  sendChatMessagePushNotifications(recipientIds, chatId, createdMessage).catch((error) => {
    console.error("Failed to send chat message push notifications.", error);
  });

  return createdMessage;
}

export async function respondToPriceOffer(chatId, messageId, user, decision) {
  if (!["accepted", "declined"].includes(decision)) {
    throw new ChatServiceError(400, "Choose whether to accept or decline the price offer.");
  }
  if (!activeCommissionWhere(user)) {
    throw new ChatServiceError(403, "Only commission participants can respond to price offers.");
  }

  return prisma.$transaction(async (transaction) => {
    const chat = await transaction.chat.findFirst({
      where: activeChatWhere(chatId, user),
      select: {
        commission: {
          select: {
            id: true,
            budget: true,
            commissionerId: true,
            artists: { select: { artistId: true } },
          },
        },
      },
    });
    if (!chat) {
      throw new ChatServiceError(404, "Chat not found or its commission is no longer active.");
    }

    const offer = await transaction.message.findFirst({
      where: { id: messageId, chatId, type: "priceOffer" },
      include: {
        offerResponses: {
          select: { participantId: true, response: true },
        },
      },
    });
    if (!offer) {
      throw new ChatServiceError(404, "Price offer not found.");
    }

    const participantIds = [
      chat.commission.commissionerId,
      ...chat.commission.artists.map(({ artistId }) => artistId),
    ];
    const recipients = [...new Set(participantIds)].filter(
      (participantId) => participantId !== offer.senderId,
    );
    if (!recipients.includes(user.userId)) {
      throw new ChatServiceError(403, "You cannot respond to this price offer.");
    }
    if (offer.offerStatus !== "pending") {
      throw new ChatServiceError(409, "This price offer has already been resolved.");
    }
    if (offer.offerResponses.some(({ participantId }) => participantId === user.userId)) {
      throw new ChatServiceError(409, "You have already responded to this price offer.");
    }

    await transaction.priceOfferResponse.create({
      data: {
        messageId: offer.id,
        participantId: user.userId,
        response: decision,
      },
    });

    let offerStatus = "pending";
    let commissionBudget = chat.commission.budget;
    if (decision === "declined") {
      offerStatus = "declined";
    } else {
      const acceptedCount =
        offer.offerResponses.filter(
          ({ participantId, response }) =>
            recipients.includes(participantId) && response === "accepted",
        ).length + 1;
      if (acceptedCount === recipients.length) {
        offerStatus = "accepted";
        commissionBudget = Number(offer.content);
        await transaction.commission.update({
          where: { id: chat.commission.id },
          data: { budget: commissionBudget },
        });
      }
    }

    const updatedOffer = await transaction.message.update({
      where: { id: offer.id },
      data: { offerStatus },
      include: {
        offerResponses: {
          select: { participantId: true, response: true },
        },
      },
    });
    return { message: updatedOffer, commissionBudget };
  });
}

export async function getChat(data, userId) {
  const commissionWhere = activeCommissionWhere({
    accountType: data?.accountType,
    userId,
  });
  if (!commissionWhere) {
    throw new ChatServiceError(403, "Only artists and commissioners can access chats.");
  }

  const cursor = data?.cursor;
  const take = Number(data?.take ?? 20);
  let parsedCursor = null;
  if (
    !Number.isInteger(take) ||
    take < 1 ||
    take > 50 ||
    (cursor !== undefined && typeof cursor !== "string")
  ) {
    throw new ChatServiceError(400, "Chat pagination requires a take from 1 to 50 and a valid cursor.");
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
      throw new ChatServiceError(400, "The chat cursor is invalid.");
    }
  }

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
  return {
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
  };
}

export async function getSpecificChat(data, userId) {
  const { id, cursor } = data ?? {};
  const accountType = data?.accountType;
  const commissionWhere = activeCommissionWhere({
    accountType,
    userId,
  });
  if (!commissionWhere) {
    throw new ChatServiceError(403, "Only artists and commissioners can access chats.");
  }

  const take = Number(data?.take ?? 30);
  if (
    !Number.isInteger(take) ||
    take < 1 ||
    take > 50 ||
    (cursor !== undefined && typeof cursor !== "string")
  ) {
    throw new ChatServiceError(400, "Message pagination requires a take from 1 to 50 and a valid cursor.");
  }

  const chat = await prisma.chat.findFirst({
    where: activeChatWhere(id, { accountType, userId }),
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
    throw new ChatServiceError(404, "Chat not found or its commission is no longer active.");
  }

  if (cursor) {
    const cursorMessage = await prisma.message.findFirst({
      where: { id: cursor, chatId: chat.id },
      select: { id: true },
    });
    if (!cursorMessage) {
      throw new ChatServiceError(400, "The message cursor does not belong to this chat.");
    }
  }

  const [fetchedMessages, readState] = await Promise.all([
    prisma.message.findMany({
      where: { chatId: chat.id },
      orderBy: [{ sentAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        offerResponses: {
          select: { participantId: true, response: true },
        },
      },
    }),
    prisma.chatRead.findUnique({
      where: {
        chatId_participantId: {
          chatId: chat.id,
          participantId: userId,
        },
      },
      select: { lastReadAt: true, lastReadMessageId: true },
    }),
  ]);
  const hasMoreMessages = fetchedMessages.length > take;
  const messages = fetchedMessages.slice(0, take);
  const readAt = readState?.lastReadAt ?? chat.createdAt;
  const unreadBoundary = await prisma.message.findFirst({
    where: {
      chatId: chat.id,
      senderId: { not: userId },
      ...(readState?.lastReadMessageId
        ? {
            OR: [
              { sentAt: { gt: readAt } },
              {
                sentAt: readAt,
                id: { gt: readState.lastReadMessageId },
              },
            ],
          }
        : { sentAt: { gt: readAt } }),
    },
    orderBy: [{ sentAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });

  return {
    ...chat,
    messages,
    hasMoreMessages,
    nextCursor: hasMoreMessages ? messages[messages.length - 1].id : null,
    newMessagesStartId: unreadBoundary?.id ?? null,
  };
}

export async function getAssignedChat(data, userId) {
  const { commissionId, accountType } = data ?? {};
  const commissionWhere = activeCommissionWhere({ accountType, userId });
  if (!commissionWhere) {
    throw new ChatServiceError(403, "Only artists and commissioners can access chats.");
  }

  const chat = await prisma.chat.findFirst({
    where: {
      commissionId,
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
    throw new ChatServiceError(404, "Chat not found or its commission is no longer active.");
  }

  return { chatId: chat.id, pictures: chat.messages };
}

export async function readChat(data, userId) {
  const { id, messageId, accountType } = data ?? {};
  const user = { accountType, userId };
  if (!activeCommissionWhere(user)) {
    throw new ChatServiceError(403, "Only commission participants can mark chats as read.");
  }
  if (typeof messageId !== "string" || !messageId) {
    throw new ChatServiceError(400, "A message ID is required to mark a chat as read.");
  }

  const chat = await prisma.chat.findFirst({
    where: activeChatWhere(id, user),
    select: { id: true },
  });
  if (!chat) {
    throw new ChatServiceError(404, "Chat not found or its commission is no longer active.");
  }

  const message = await prisma.message.findFirst({
    where: { id: messageId, chatId: chat.id },
    select: { id: true, sentAt: true },
  });
  if (!message) {
    throw new ChatServiceError(400, "The read position does not belong to this chat.");
  }

  const readState = await prisma.chatRead.findUnique({
    where: {
      chatId_participantId: {
        chatId: chat.id,
        participantId: userId,
      },
    },
    select: { lastReadAt: true, lastReadMessageId: true },
  });
  const isLaterReadPosition =
    !readState ||
    message.sentAt > readState.lastReadAt ||
    (message.sentAt.getTime() === readState.lastReadAt.getTime() &&
      message.id > (readState.lastReadMessageId || ""));

  if (isLaterReadPosition) {
    await prisma.chatRead.upsert({
      where: {
        chatId_participantId: {
          chatId: chat.id,
          participantId: userId,
        },
      },
      create: {
        chatId: chat.id,
        participantId: userId,
        lastReadAt: message.sentAt,
        lastReadMessageId: message.id,
      },
      update: {
        lastReadAt: message.sentAt,
        lastReadMessageId: message.id,
      },
    });
  }
}
