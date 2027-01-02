import { randomUUID } from "node:crypto";
import prisma from "../../prisma.js";
import {
  findManyArtgroupsForCommission,
  findUniqueArtgroupArtistForCommission,
} from "../artgroup/artgroup.service.js";
import { findManyArtistsforCommission } from "../myProfile/artist.service.js";
import { findUniqueCommissionerForCommission } from "../myProfile/commissioner.service.js";
import { activeCommissionWhere } from "./chat.service.js";

export async function ensureCommissionChat(
  transaction,
  { commissionId, artistId, commissionerId, createdAt },
) {
  return transaction.chat.upsert({
    where: { commissionId },
    create: {
      id: randomUUID(),
      artistId,
      commissionerId,
      commissionId,
      createdAt,
      lastMessageAt: createdAt,
    },
    update: {},
  });
}

export async function createCommissionForRetainer(userId, transaction, data) {
  const { artistId, prompt, budget, timeline, artGroupId, acceptedAt } = data;
  return transaction.commission.create({
    data: {
      id: randomUUID(),
      commissionerId: userId,
      prompt,
      budget,
      timeline,
      started: true,
      fusionCommission: false,
      enteredAt: acceptedAt,
      startedAt: acceptedAt,
      artists: { create: { artistId } },
      artGroups: { create: { artGroupId } },
    },
  });
}

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function serviceError(status, message) {
  return Object.assign(new Error(message), { status });
}

const hasValidArtGroupIds = (ids) => ids === undefined || (
  Array.isArray(ids) && ids.length <= 2 && new Set(ids).size === ids.length &&
  ids.every((id) => typeof id === "string" && Boolean(id.trim()))
);

const hasValidCommissionUpdateDetails = ({ prompt, commissionerId, artistIds, started, fusionCommission }) =>
  typeof prompt === "string" && Boolean(prompt.trim()) &&
  typeof commissionerId === "string" && typeof started === "boolean" &&
  typeof fusionCommission === "boolean" && Array.isArray(artistIds) &&
  new Set(artistIds).size === artistIds.length && artistIds.every((id) => typeof id === "string") &&
  artistIds.length <= (fusionCommission ? 8 : 1) &&
  (started ? fusionCommission ? artistIds.length >= 2 : artistIds.length === 1 : fusionCommission || artistIds.length === 0 || artistIds.length === 1);

const serializeCommission = (commission) => ({
  ...commission,
  artistIds: commission.artists?.map(({ artistId }) => artistId) || [],
  applicantIds: commission.applicants?.map(({ artistId }) => artistId) || [],
  artGroupIds: commission.artGroups?.map(({ artGroupId }) => artGroupId) || [],
  declinedApplicantIds: commission.declinedApplicants?.map(({ artistId }) => artistId) || [],
});

const artistVisibilityWhere = (artGroupId) => artGroupId
  ? { OR: [{ artGroups: { none: {} } }, { artGroups: { some: { artGroupId } } }] }
  : { artGroups: { none: {} } };
const availableArtistCommissionWhere = (artistId, artGroupId) => ({
  OR: [
    { started: false, AND: [{ OR: [{ fusionCommission: true }, { artists: { none: {} } }] }, artistVisibilityWhere(artGroupId)] },
    { started: true, artists: { some: { artistId } } },
  ],
});

async function addUnreadMessageStatus(commissions, participantId) {
  const activeIds = commissions.filter((commission) => commission.started).map(({ id }) => id);
  if (!activeIds.length) return commissions.map((commission) => ({ ...commission, hasUnreadMessages: false }));
  const chats = await prisma.chat.findMany({
    where: { commissionId: { in: activeIds } },
    select: {
      commissionId: true, createdAt: true,
      readStates: { where: { participantId }, select: { lastReadAt: true, lastReadMessageId: true } },
      messages: { where: { senderId: { not: participantId } }, orderBy: [{ sentAt: "desc" }, { id: "desc" }], take: 1, select: { id: true, sentAt: true } },
    },
  });
  const unreadIds = new Set(chats.filter((chat) => {
    const latest = chat.messages[0];
    if (!latest) return false;
    const read = chat.readStates[0];
    const readAt = read?.lastReadAt ?? chat.createdAt;
    return latest.sentAt > readAt || (read?.lastReadMessageId && latest.sentAt.getTime() === readAt.getTime() && latest.id > read.lastReadMessageId);
  }).map(({ commissionId }) => commissionId));
  return commissions.map((commission) => ({ ...commission, hasUnreadMessages: unreadIds.has(commission.id) }));
}

export async function listCommissions(data, userId) {
  if (data?.accountType === "artist") {
    const membership = await findUniqueArtgroupArtistForCommission(prisma, {
      artistId: userId,
    });
    const commissions = await prisma.commission.findMany({
      where: { completedAt: null, ...availableArtistCommissionWhere(userId, membership?.artGroupId) },
      include: {
        artists: true, artGroups: true,
        applicants: { where: { artistId: userId } },
        commissioner: { select: { surname: true, familyName: true, city: true } },
      },
      orderBy: { enteredAt: "desc" },
    });
    return addUnreadMessageStatus(commissions.map(serializeCommission), userId);
  }
  const commissions = await prisma.commission.findMany({
    where: { completedAt: null, OR: [
      { commissionerId: userId }, { artists: { some: { artistId: userId } } }, { applicants: { some: { artistId: userId } } },
    ] },
    include: { artists: true, artGroups: true, applicants: true, declinedApplicants: true },
  });
  return addUnreadMessageStatus(commissions.map(serializeCommission), userId);
}

export async function getArtgroupOfComissionArtists(_data, userId) {
  const membership = await findUniqueArtgroupArtistForCommission(prisma, {
    artistId: userId,
  });
  if (!membership) return [];
  const commissions = await prisma.commission.findMany({
    where: {
      completedAt: null,
      artGroups: { some: { artGroupId: membership.artGroupId } },
      ...availableArtistCommissionWhere(userId, membership.artGroupId),
    },
    include: {
      artists: true,
      artGroups: true,
      applicants: { where: { artistId: userId } },
      commissioner: { select: { surname: true, familyName: true, city: true } },
    },
    orderBy: { enteredAt: "desc" },
  });
  return addUnreadMessageStatus(commissions.map(serializeCommission), userId);
}

export async function applyCommission(data, userId) {
  const { id } = data ?? {};
  const membership = await findUniqueArtgroupArtistForCommission(prisma, {
    artistId: userId,
  });
  const commission = await prisma.commission.findFirst({
    where: {
      id,
      started: false,
      AND: [
        { OR: [{ fusionCommission: true }, { artists: { none: {} } }] },
        artistVisibilityWhere(membership?.artGroupId),
      ],
    },
  });
  if (!commission) throw serviceError(404, "Commission is no longer available.");
  const existingApplication = await prisma.commissionApplicant.findUnique({
    where: { commissionId_artistId: { commissionId: commission.id, artistId: userId } },
  });
  if (existingApplication) throw serviceError(409, "You have already applied to this commission.");
  await prisma.commissionApplicant.create({
    data: { commissionId: commission.id, artistId: userId },
  });
  return { message: "Application sent successfully." };
}

export async function declineApplicant(data, userId) {
  const { id, artistId } = data ?? {};
  const declinedApplicantIds = await prisma.$transaction(async (transaction) => {
    const commission = await transaction.commission.findFirst({
      where: { id, commissionerId: userId, started: false, applicants: { some: { artistId } } },
      select: { id: true },
    });
    if (!commission) return null;
    await transaction.commissionDeclinedApplicant.upsert({
      where: { commissionId_artistId: { commissionId: commission.id, artistId } },
      create: { commissionId: commission.id, artistId },
      update: {},
    });
    const declinedApplicants = await transaction.commissionDeclinedApplicant.findMany({
      where: { commissionId: commission.id },
      select: { artistId: true },
    });
    return declinedApplicants.map(({ artistId: declinedId }) => declinedId);
  });
  if (!declinedApplicantIds) throw serviceError(404, "Applicant not found.");
  return { declinedApplicantIds };
}

export async function getSpecificCommission(data, userId) {
  const { id, accountType } = data ?? {};
  const membership = accountType === "artist"
    ? await findUniqueArtgroupArtistForCommission(prisma, {
        artistId: userId,
      })
    : null;
  const commission = await prisma.commission.findFirst({
    where: {
      id,
      completedAt: null,
      ...(accountType === "artist"
        ? availableArtistCommissionWhere(userId, membership?.artGroupId)
        : { OR: [
            { commissionerId: userId },
            { artists: { some: { artistId: userId } } },
            { applicants: { some: { artistId: userId } } },
          ] }),
    },
    include: {
      artists: true,
      artGroups: true,
      applicants: accountType === "artist" ? { where: { artistId: userId } } : true,
      declinedApplicants: true,
      commissioner: { select: { surname: true, familyName: true, city: true } },
    },
  });
  if (!commission) throw serviceError(404, "Commission not found.");
  return serializeCommission(commission);
}

export async function listTaskCommission(data, userId) {
  const commissionWhere = activeCommissionWhere({ ...data, userId });
  if (!commissionWhere) throw serviceError(403, "Only commission participants can access tasks.");
  const commission = await prisma.commission.findFirst({
    where: { id: data?.id, ...commissionWhere },
    select: { id: true },
  });
  if (!commission) throw serviceError(404, "Commission not found or is no longer active.");
  return prisma.commissionTask.findMany({
    where: { commissionId: commission.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function createTaskCommission(data, userId) {
  const { id, accountType, text } = data ?? {};
  const commissionWhere = activeCommissionWhere({ accountType, userId });
  if (!commissionWhere) throw serviceError(403, "Only commission participants can manage tasks.");
  if (typeof text !== "string" || !text.trim() || text.length > 160) {
    throw badRequest("A task between 1 and 160 characters is required.");
  }
  const commission = await prisma.commission.findFirst({
    where: { id, ...commissionWhere },
    select: { id: true },
  });
  if (!commission) throw serviceError(404, "Commission not found or is no longer active.");
  return prisma.commissionTask.create({
    data: { id: randomUUID(), commissionId: commission.id, text: text.trim() },
  });
}

export async function updateTaskCommission(data, userId) {
  const { id, taskId, accountType, completed } = data ?? {};
  const commissionWhere = activeCommissionWhere({ accountType, userId });
  if (!commissionWhere) throw serviceError(403, "Only commission participants can manage tasks.");
  if (typeof completed !== "boolean") throw badRequest("A valid completed value is required.");
  const task = await prisma.commissionTask.findFirst({
    where: { id: taskId, commissionId: id, commission: { is: commissionWhere } },
  });
  if (!task) throw serviceError(404, "Task not found or commission is no longer active.");
  return prisma.commissionTask.update({
    where: { id: task.id },
    data: { completed },
  });
}

export async function deleteTaskCommission(data, userId) {
  const { id, taskId, accountType } = data ?? {};
  const commissionWhere = activeCommissionWhere({ accountType, userId });
  if (!commissionWhere) throw serviceError(403, "Only commission participants can manage tasks.");
  const result = await prisma.commissionTask.deleteMany({
    where: { id: taskId, commissionId: id, commission: { is: commissionWhere } },
  });
  if (result.count === 0) throw serviceError(404, "Task not found or commission is no longer active.");
  return { deleted: true };
}

export async function updateCommission(data, userId) {
  const { id, prompt, commissionerId, artistIds, started, fusionCommission, budget, timeline, startedAt, artGroupIds } = data ?? {};
  if (!hasValidCommissionUpdateDetails(data ?? {})) {
    throw badRequest("A valid prompt, commissionerId, artistIds, started, and fusionCommission are required.");
  }
  if (commissionerId !== userId) throw serviceError(403, "You cannot update a commission for another user.");
  if (!hasValidArtGroupIds(artGroupIds)) throw badRequest("A commission can target at most two unique art groups.");

  return prisma.$transaction(async (transaction) => {
    const [existingCommission, commissioner, artists] = await Promise.all([
      transaction.commission.findFirst({ where: { id, commissionerId: userId, completedAt: null }, include: { artists: { select: { artistId: true } }, applicants: { select: { artistId: true } } } }),
      findUniqueCommissionerForCommission(userId, transaction, { commissionerId }),
      findManyArtistsforCommission(userId, transaction, { artistIds }),
    ]);
    if (!existingCommission) throw serviceError(404, "Commission not found.");
    const artGroups = artGroupIds === undefined
      ? null
      : await findManyArtgroupsForCommission(transaction, { artGroupIds });
    if (artGroups && artGroups.length !== artGroupIds.length) throw badRequest("The requested art groups must be valid.");
    if (fusionCommission !== existingCommission.fusionCommission) throw badRequest("A commission's fusion setting cannot be changed after creation.");
    if (!commissioner || artists.length !== artistIds.length) throw badRequest("A valid prompt, commissionerId, artistIds, started, and fusionCommission are required.");
    const eligibleArtistIds = new Set([...existingCommission.artists, ...existingCommission.applicants].map(({ artistId }) => artistId));
    if (!artistIds.every((artistId) => eligibleArtistIds.has(artistId))) throw badRequest("Only artists who applied to this commission can be assigned.");

    const commission = await transaction.commission.update({
      where: { id },
      data: {
        commissioner: { connect: { id: commissionerId } }, prompt: prompt.trim(), budget, timeline, started, fusionCommission,
        startedAt: started ? startedAt || existingCommission.startedAt || new Date() : null,
        artists: { deleteMany: {}, create: artistIds.map((artistId) => ({ artist: { connect: { id: artistId } } })) },
        ...(artGroupIds === undefined ? {} : { artGroups: { deleteMany: {}, create: artGroupIds.map((artGroupId) => ({ artGroup: { connect: { id: artGroupId } } })) } }),
      },
      include: { artists: true, artGroups: true, applicants: true, declinedApplicants: true },
    });
    if (started) await ensureCommissionChat(transaction, { commissionId: commission.id, artistId: artistIds[0], commissionerId, createdAt: new Date() });
    return {
      ...commission,
      artistIds: commission.artists?.map(({ artistId }) => artistId) || [],
      applicantIds: commission.applicants?.map(({ artistId }) => artistId) || [],
      artGroupIds: commission.artGroups?.map(({ artGroupId }) => artGroupId) || [],
      declinedApplicantIds: commission.declinedApplicants?.map(({ artistId }) => artistId) || [],
    };
  });
}

export async function createCommission(data, userId) {
  const {
    prompt,
    artistIds,
    applicantIds,
    artGroupIds,
    fusionCommission,
    budget,
    timeline,
  } = data ?? {};

  if (typeof prompt !== "string" || !prompt.trim()) {
    throw badRequest("A prompt is required.");
  }
  if (typeof budget !== "number" || !Number.isFinite(budget) || budget < 0) {
    throw badRequest("A valid gage is required.");
  }
  if (typeof fusionCommission !== "boolean") {
    throw badRequest("A valid fusion commission value is required.");
  }

  const requestedArtistIds = artistIds === undefined ? [] : artistIds;
  const requestedApplicantIds = applicantIds === undefined ? [] : applicantIds;
  const requestedArtGroupIds = artGroupIds === undefined ? [] : artGroupIds;
  if (
    !Array.isArray(requestedArtistIds) ||
    !Array.isArray(requestedApplicantIds) ||
    new Set(requestedArtistIds).size !== requestedArtistIds.length ||
    new Set(requestedApplicantIds).size !== requestedApplicantIds.length ||
    !requestedArtistIds.every((id) => typeof id === "string") ||
    !requestedApplicantIds.every((id) => typeof id === "string") ||
    !Array.isArray(requestedArtGroupIds) ||
    requestedArtGroupIds.length > 2 ||
    new Set(requestedArtGroupIds).size !== requestedArtGroupIds.length ||
    !requestedArtGroupIds.every((id) => typeof id === "string" && Boolean(id.trim()))
  ) {
    throw badRequest("Artist, applicant, and art group IDs must be arrays of unique strings; a commission can target at most two art groups.");
  }
  if (fusionCommission && requestedArtistIds.length > 8) {
    throw badRequest("A fusion commission can have at most 8 artists.");
  }

  const [artists, applicants, artGroups] = await Promise.all([
    findManyArtistsforCommission(userId, prisma, {
      artistIds: requestedArtistIds,
    }),
    findManyArtistsforCommission(userId, prisma, {
      artistIds: requestedApplicantIds,
    }),
    findManyArtgroupsForCommission(prisma, {
      artGroupIds: requestedArtGroupIds,
    }),
  ]);

  if (
    artists.length !== requestedArtistIds.length ||
    applicants.length !== requestedApplicantIds.length ||
    artGroups.length !== requestedArtGroupIds.length
  ) {
    throw badRequest("The requested artists, applicants, and art groups must be valid.");
  }

  await prisma.commissioner.upsert({
    where: { id: userId }, update: {}, create: { id: userId },
  });
  const commission = await prisma.commission.create({
    data: {
      id: randomUUID(),
      commissioner: { connect: { id: userId } },
      prompt: prompt.trim(), budget, timeline, started: false, fusionCommission,
      enteredAt: new Date(), startedAt: null,
      artists: { create: requestedArtistIds.map((artistId) => ({ artist: { connect: { id: artistId } } })) },
      applicants: { create: requestedApplicantIds.map((artistId) => ({ artist: { connect: { id: artistId } } })) },
      artGroups: { create: requestedArtGroupIds.map((artGroupId) => ({ artGroup: { connect: { id: artGroupId } } })) },
    },
    include: { artists: true, artGroups: true, applicants: true, declinedApplicants: true },
  });
  return {
    ...commission,
    artistIds: commission.artists?.map(({ artistId }) => artistId) || [],
    applicantIds: commission.applicants?.map(({ artistId }) => artistId) || [],
    artGroupIds: commission.artGroups?.map(({ artGroupId }) => artGroupId) || [],
    declinedApplicantIds: commission.declinedApplicants?.map(({ artistId }) => artistId) || [],
  };
}

export async function deleteCommission(data, userId) {
  const { id } = data ?? {};
  const result = await prisma.commission.deleteMany({
    where: { id, commissionerId: userId, completedAt: null },
  });
  if (result.count === 0) throw serviceError(404, "Commission not found.");
  return { deleted: true };
}

export async function closeCommission(data, userId) {
  const { id } = data ?? {};
  const result = await prisma.$transaction(async (transaction) => {
    const commission = await transaction.commission.findFirst({
      where: { id, commissionerId: userId },
      include: {
        artists: {
          include: { artist: { select: { artGroupMembership: { select: { artGroupId: true } } } } },
        },
      },
    });
    if (!commission) return { status: "not_found" };
    if (commission.completedAt) return { status: "already_closed" };

    const completedAt = new Date();
    const updateResult = await transaction.commission.updateMany({
      where: { id: commission.id, commissionerId: userId, completedAt: null },
      data: { completedAt },
    });
    if (updateResult.count === 0) return { status: "already_closed" };

    const artGroupIds = [...new Set(commission.artists.map(({ artist }) => artist.artGroupMembership?.artGroupId).filter(Boolean))];
    if (artGroupIds.length) {
      await transaction.commissionCompletionCredit.createMany({
        data: artGroupIds.map((artGroupId) => ({ commissionId: commission.id, artGroupId })),
      });
    }
    return { status: "closed" };
  });
  if (result.status === "not_found") throw serviceError(404, "Commission not found.");
  if (result.status === "already_closed") throw serviceError(409, "This commission is already closed.");
  return result;
}
