import { randomUUID } from "node:crypto";
import prisma from "../prisma.js";
import { sendChatMessagePushNotifications } from "./webPushService.js";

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
