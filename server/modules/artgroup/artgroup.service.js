import { randomUUID } from "node:crypto";
import prisma from "../../prisma.js";
import { getRandomLandLocation } from "./artscape/artscapeLandCheck.js";
import { getArtGroupTerritoryRadiusMeters } from "./artscape/artscapeTerritorialGrow.js";

const maxLogoLength = 2_000_000;
const maxArtboardLength = 2_000_000;
const artWarDurationMs = 5 * 24 * 60 * 60 * 1000;
const warGroupSelection = {
  id: true,
  artStyle: true,
  logo: true,
};
const validStringList = (values) => values === undefined || (
  Array.isArray(values) && values.length <= 3 &&
  values.every((value) => typeof value === "string" && Boolean(value.trim())) &&
  new Set(values.map((value) => value.trim().toLowerCase())).size === values.length
);
const validArtistIds = (ids) => Array.isArray(ids) && new Set(ids).size === ids.length &&
  ids.every((id) => typeof id === "string" && Boolean(id.trim()));
const validLogo = (logo) => logo === undefined || (
  typeof logo === "string" && logo.length <= maxLogoLength &&
  /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(logo)
);
const validArtboard = (artboard) => typeof artboard === "string" && artboard.length <= maxArtboardLength &&
  /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(artboard);
const validVisibility = (visibility) => ["public", "private", "invitation"].includes(visibility);
const createError = (status, message) => Object.assign(new Error(message), { status });
const countWarCompletions = (database, artGroupId, startedAt, endsAt) =>
  database.commissionCompletionCredit.count({
    where: {
      artGroupId,
      commission: {
        is: { completedAt: { gte: startedAt, lt: endsAt } },
      },
    },
  });

export async function findArtgroupForRetainer(_userId, transaction, data) {
  return transaction.artGroup.findUnique({
    where: { id: data.artGroupId },
    select: { id: true },
  });
}

export function findManyArtgroupsForCommission(database, data) {
  return database.artGroup.findMany({
    where: { id: { in: data.artGroupIds } },
    select: { id: true },
  });
}

export function findUniqueArtgroupArtistForCommission(database, data) {
  return database.artGroupArtist.findUnique({
    where: { artistId: data.artistId },
    select: { artGroupId: true },
  });
}

export async function settleExpiredWars() {
  const now = new Date();
  const expiredWars = await prisma.artGroupWar.findMany({
    where: { completedAt: null, endsAt: { lte: now } },
    select: { id: true },
  });

  for (const { id } of expiredWars) {
    await prisma.$transaction(async (transaction) => {
      const war = await transaction.artGroupWar.findUnique({ where: { id } });
      if (!war) return;
      if (war.completedAt) {
        await transaction.artGroupActiveWar.deleteMany({ where: { warId: war.id } });
        return;
      }
      if (war.endsAt > now) return;

      const [challengerScore, challengedScore] = await Promise.all([
        countWarCompletions(
          transaction,
          war.challengerArtGroupId,
          war.startedAt,
          war.endsAt,
        ),
        countWarCompletions(
          transaction,
          war.challengedArtGroupId,
          war.startedAt,
          war.endsAt,
        ),
      ]);
      const winnerArtGroupId =
        challengerScore === challengedScore
          ? null
          : challengerScore > challengedScore
            ? war.challengerArtGroupId
            : war.challengedArtGroupId;

      await transaction.artGroupWar.updateMany({
        where: { id: war.id, completedAt: null },
        data: {
          completedAt: war.endsAt,
          challengerScore,
          challengedScore,
          winnerArtGroupId,
        },
      });
      await transaction.artGroupActiveWar.deleteMany({ where: { warId: war.id } });
    });
  }
}

export async function getArtWar(_data, userId) {
  const membership = await prisma.artGroupArtist.findUnique({
    where: { artistId: userId },
    select: {
      artGroupId: true,
      artGroup: { select: { ownerId: true } },
    },
  });
  if (!membership) {
    throw createError(404, "You must belong to an art group to view Art-war.");
  }

  await settleExpiredWars();
  const now = new Date();
  const [activeWar, previousWar, opponents] = await Promise.all([
    prisma.artGroupActiveWar.findUnique({
      where: { artGroupId: membership.artGroupId },
      include: {
        war: {
          include: {
            challenger: { select: warGroupSelection },
            challenged: { select: warGroupSelection },
          },
        },
      },
    }),
    prisma.artGroupWar.findFirst({
      where: {
        completedAt: { not: null },
        OR: [
          { challengerArtGroupId: membership.artGroupId },
          { challengedArtGroupId: membership.artGroupId },
        ],
      },
      orderBy: { completedAt: "desc" },
      include: {
        challenger: { select: warGroupSelection },
        challenged: { select: warGroupSelection },
      },
    }),
    prisma.artGroup.findMany({
      where: { id: { not: membership.artGroupId } },
      orderBy: { artStyle: "asc" },
      select: {
        ...warGroupSelection,
        activeWars: { select: { warId: true } },
        _count: { select: { artists: true } },
      },
    }),
  ]);

  let war = null;
  if (activeWar) {
    const scoreEnd =
      activeWar.war.endsAt < now ? activeWar.war.endsAt : now;
    const [challengerScore, challengedScore] = await Promise.all([
      countWarCompletions(
        prisma,
        activeWar.war.challengerArtGroupId,
        activeWar.war.startedAt,
        scoreEnd,
      ),
      countWarCompletions(
        prisma,
        activeWar.war.challengedArtGroupId,
        activeWar.war.startedAt,
        scoreEnd,
      ),
    ]);
    war = {
      ...activeWar.war,
      status: "active",
      challengerScore,
      challengedScore,
    };
  } else if (previousWar) {
    war = { ...previousWar, status: "completed" };
  }

  return {
    artGroupId: membership.artGroupId,
    canDeclareWar: membership.artGroup.ownerId === userId,
    war,
    opponents: opponents.map(({ activeWars, _count, ...opponent }) => ({
      ...opponent,
      atWar: activeWars.length > 0,
      memberCount: _count.artists,
    })),
  };
}

export async function createArtWar(data, userId) {
  const { opponentArtGroupId } = data ?? {};
  if (typeof opponentArtGroupId !== "string" || !opponentArtGroupId.trim()) {
    throw createError(400, "A valid opposing art group is required.");
  }

  try {
    const membership = await prisma.artGroupArtist.findUnique({
      where: { artistId: userId },
      include: { artGroup: { select: { ownerId: true } } },
    });
    if (!membership) {
      throw createError(404, "You must belong to an art group to declare war.");
    }
    if (membership.artGroup.ownerId !== userId) {
      throw createError(403, "Only the art group owner can declare war.");
    }
    if (membership.artGroupId === opponentArtGroupId) {
      throw createError(400, "You cannot declare war on your own art group.");
    }

    await settleExpiredWars();
    const startedAt = new Date();
    const endsAt = new Date(startedAt.getTime() + artWarDurationMs);
    const war = await prisma.$transaction(async (transaction) => {
      const opponent = await transaction.artGroup.findUnique({
        where: { id: opponentArtGroupId },
        select: { id: true },
      });
      if (!opponent) {
        throw createError(404, "The opposing art group was not found.");
      }

      const activeParticipants = await transaction.artGroupActiveWar.findMany({
        where: {
          artGroupId: {
            in: [membership.artGroupId, opponentArtGroupId],
          },
        },
        select: { artGroupId: true },
      });
      if (activeParticipants.length > 0) {
        throw createError(409, "One of these art groups is already at war.");
      }

      const createdWar = await transaction.artGroupWar.create({
        data: {
          id: randomUUID(),
          challengerArtGroupId: membership.artGroupId,
          challengedArtGroupId: opponentArtGroupId,
          startedAt,
          endsAt,
        },
        include: {
          challenger: { select: warGroupSelection },
          challenged: { select: warGroupSelection },
        },
      });
      await transaction.artGroupActiveWar.createMany({
        data: [
          { artGroupId: membership.artGroupId, warId: createdWar.id },
          { artGroupId: opponentArtGroupId, warId: createdWar.id },
        ],
      });
      return createdWar;
    });

    return { war };
  } catch (error) {
    if (error?.status) throw error;
    if (error?.code === "P2002" || error?.code === "P2034") {
      throw createError(409, "One of these art groups is already at war.");
    }
    throw error;
  }
}

export async function createArtgroup(data, userId) {
  const { artStyle, interests, artistIds, visibility, logo } = data ?? {};
  if (typeof artStyle !== "string" || !artStyle.trim()) {
    throw createError(400, "An artStyle is required.");
  }
  if (!validStringList(interests) || !validArtistIds(artistIds) || !validLogo(logo) || !validVisibility(visibility)) {
    throw createError(400, "Provide valid interests, artistIds, visibility, and logo. Interests may contain at most 3 items.");
  }

  const memberArtistIds = [...new Set([...artistIds, userId])];
  const existingArtGroups = await prisma.artGroup.findMany({ select: { artStyle: true } });
  const normalizedStyle = artStyle.trim().toLowerCase();
  if (existingArtGroups.some(({ artStyle: existing }) => existing.trim().toLowerCase() === normalizedStyle)) {
    throw createError(409, "The artStyle is already in use.");
  }
  const artists = memberArtistIds.length
    ? await prisma.artist.findMany({ where: { id: { in: memberArtistIds } }, select: { id: true } })
    : [];
  if (artists.length !== memberArtistIds.length) {
    throw createError(400, "Every group member must have an artist profile.");
  }
  const memberships = memberArtistIds.length
    ? await prisma.artGroupArtist.findMany({ where: { artistId: { in: memberArtistIds } }, select: { artistId: true } })
    : [];
  if (memberships.length) {
    throw createError(409, "Every artist can only be part of one art group at a time.");
  }
  try {
    return await prisma.artGroup.create({
      data: {
        id: randomUUID(), ownerId: userId, artStyle: artStyle.trim(), visibility, logo,
        ...getRandomLandLocation(),
        interests: { create: (interests || []).map((interest, position) => ({ interest: interest.trim(), position })) },
        artists: { create: memberArtistIds.map((artistId) => ({ artist: { connect: { id: artistId } } })) },
      },
      include: { interests: true, artists: true },
    });
  } catch (error) {
    if (error?.code === "P2002") throw createError(409, "The art group conflicts with an existing group or artist membership.");
    throw error;
  }
}

export async function updateArtgroup(data, userId) {
  const { id, artStyle, interests, artistIds, visibility } = data ?? {};
  if (typeof artStyle !== "string" || !artStyle.trim()) {
    throw createError(400, "An artStyle is required.");
  }
  if (!validStringList(interests) || !validArtistIds(artistIds) || !validVisibility(visibility)) {
    throw createError(400, "Provide valid artStyle, interests, artistIds, and visibility. Interests may contain at most 3 items.");
  }
  const existingArtGroup = await prisma.artGroup.findFirst({ where: { id, ownerId: userId } });
  if (!existingArtGroup) throw createError(404, "Art group not found.");
  const artists = artistIds.length
    ? await prisma.artist.findMany({ where: { id: { in: artistIds } }, select: { id: true } })
    : [];
  if (artists.length !== artistIds.length) throw createError(400, "Every group member must have an artist profile.");
  const artStylesInUse = await prisma.artGroup.findMany({
    where: { NOT: { id } },
    select: { artStyle: true },
  });
  const normalizedStyle = artStyle.trim().toLowerCase();
  if (artStylesInUse.some(({ artStyle: existing }) => existing.trim().toLowerCase() === normalizedStyle)) {
    throw createError(400, "The artStyle is already in use.");
  }
  const memberships = artistIds.length
    ? await prisma.artGroupArtist.findMany({
        where: { artistId: { in: artistIds }, artGroupId: { not: id } },
        select: { artistId: true },
      })
    : [];
  if (memberships.length) throw createError(409, "Every artist can only be part of one art group at a time.");
  try {
    return await prisma.artGroup.update({
      where: { id },
      data: {
        artStyle: artStyle.trim(), visibility,
        interests: { deleteMany: {}, create: (interests || []).map((interest, position) => ({ interest: interest.trim(), position })) },
        artists: { deleteMany: {}, create: artistIds.map((artistId) => ({ artist: { connect: { id: artistId } } })) },
      },
      include: { interests: true, artists: true },
    });
  } catch (error) {
    if (error?.code === "P2002") throw createError(409, "The art group conflicts with an existing group or artist membership.");
    throw error;
  }
}

export async function deleteArtgroup(data, userId) {
  const { id } = data ?? {};
  const artGroup = await prisma.artGroup.findFirst({ where: { id, ownerId: userId } });
  if (!artGroup) throw createError(404, "Art group not found.");
  await prisma.artGroup.delete({ where: { id } });
  return { deleted: true };
}

export async function getSpecificArtgroup(data, userId) {
  const { id } = data ?? {};
  const artGroup = await prisma.artGroup.findFirst({
    where: {
      id,
      OR: [
        { visibility: { in: ["public", "invitation"] } },
        { ownerId: userId },
        { artists: { some: { artistId: userId } } },
      ],
    },
    include: {
      interests: { orderBy: { position: "asc" }, select: { interest: true } },
      _count: { select: { artists: true } },
    },
  });
  if (!artGroup) throw createError(404, "Art group not found.");
  const [membership, joinRequest] = await Promise.all([
    prisma.artGroupArtist.findUnique({ where: { artistId: userId }, select: { artGroupId: true } }),
    prisma.artGroupJoinRequest.findUnique({
      where: { artGroupId_artistId: { artGroupId: artGroup.id, artistId: userId } },
      select: { artistId: true },
    }),
  ]);
  const alreadyMember = membership?.artGroupId === artGroup.id;
  return {
    ...artGroup,
    artboard: alreadyMember ? artGroup.artboard : null,
    membersCanEditBoard: alreadyMember ? artGroup.membersCanEditBoard : false,
    alreadyMember,
    alreadyRequested: Boolean(joinRequest),
    isOwner: artGroup.ownerId === userId,
  };
}

export async function leaveArtgroup(data, userId) {
  const { id, nextOwnerId, deleteArtGroup } = data ?? {};
  if (deleteArtGroup !== undefined && typeof deleteArtGroup !== "boolean") {
    throw createError(400, "deleteArtGroup must be a boolean.");
  }
  const result = await prisma.$transaction(async (transaction) => {
    const artGroup = await transaction.artGroup.findUnique({ where: { id }, select: { ownerId: true } });
    if (!artGroup) return { status: 404, message: "Art group not found." };
    const membership = await transaction.artGroupArtist.findUnique({ where: { artistId: userId }, select: { artGroupId: true } });
    if (membership?.artGroupId !== id) return { status: 404, message: "You are not a member of this art group." };

    if (artGroup.ownerId !== userId) {
      if (deleteArtGroup === true || nextOwnerId !== undefined) return { status: 403, message: "Only the art group owner can transfer or delete it." };
      const removed = await transaction.artGroupArtist.deleteMany({ where: { artGroupId: id, artistId: userId } });
      return removed.count === 1 ? { status: 204 } : { status: 409, message: "Your art group membership has changed. Please try again." };
    }
    if (deleteArtGroup === true) {
      const deleted = await transaction.artGroup.deleteMany({ where: { id, ownerId: userId } });
      return deleted.count === 1 ? { status: 204 } : { status: 409, message: "Art group ownership has changed. Please try again." };
    }
    if (typeof nextOwnerId !== "string" || !nextOwnerId.trim()) return { status: 400, message: "Choose a current member as the next owner or choose to delete the art group." };
    if (nextOwnerId === userId) return { status: 400, message: "Choose another member as the next owner." };
    const nextOwnerMembership = await transaction.artGroupArtist.findUnique({
      where: { artGroupId_artistId: { artGroupId: id, artistId: nextOwnerId } },
      select: { artistId: true },
    });
    if (!nextOwnerMembership) return { status: 400, message: "The next owner must be a current art group member." };
    const ownershipChanged = await transaction.artGroup.updateMany({ where: { id, ownerId: userId }, data: { ownerId: nextOwnerId } });
    if (ownershipChanged.count !== 1) return { status: 409, message: "Art group ownership has changed. Please try again." };
    const removed = await transaction.artGroupArtist.deleteMany({ where: { artGroupId: id, artistId: userId } });
    if (removed.count !== 1) throw createError(409, "Your art group membership has changed. Please try again.");
    return { status: 204 };
  });
  if (result.status !== 204) throw createError(result.status, result.message);
  return result;
}

export async function kickMember(data, userId) {
  const { id, artistId } = data ?? {};
  if (artistId === userId) throw createError(400, "The group owner cannot remove themselves.");
  const artGroup = await prisma.artGroup.findFirst({
    where: { id, ownerId: userId },
    select: { id: true },
  });
  if (!artGroup) throw createError(404, "Art group not found.");
  const result = await prisma.artGroupArtist.deleteMany({
    where: { artGroupId: artGroup.id, artistId },
  });
  if (result.count === 0) throw createError(404, "Art group member not found.");
  return { removed: true };
}

export async function listJoinableArtgroups(data, userId) {
  const { cursor, take: requestedTake } = data ?? {};
  const take = Number(requestedTake ?? 20);
  if (!Number.isInteger(take) || take < 1 || take > 50 || (cursor !== undefined && typeof cursor !== "string")) {
    throw createError(400, "Art group pagination requires a take from 1 to 50 and a valid cursor.");
  }
  let parsedCursor = null;
  if (cursor) {
    try {
      const value = JSON.parse(cursor);
      if (typeof value.id !== "string" || !value.id) throw new Error("Invalid cursor fields.");
      parsedCursor = { id: value.id };
    } catch {
      throw createError(400, "The art group cursor is invalid.");
    }
  }
  const membership = await prisma.artGroupArtist.findUnique({
    where: { artistId: userId },
    select: { artGroupId: true },
  });
  if (membership) return { artGroups: [], hasMore: false, nextCursor: null, alreadyMember: true };
  const groups = await prisma.artGroup.findMany({
    where: {
      visibility: { in: ["public", "invitation"] },
      NOT: { ownerId: userId },
      artists: { none: { artistId: userId } },
      ...(parsedCursor ? { id: { gt: parsedCursor.id } } : {}),
    },
    orderBy: { id: "asc" },
    take: take + 1,
    include: { interests: { orderBy: { position: "asc" }, take: 3, select: { interest: true } } },
  });
  const hasMore = groups.length > take;
  const artGroups = groups.slice(0, take).map(({ artboard, membersCanEditBoard, ...group }) => group);
  const last = artGroups[artGroups.length - 1];
  return {
    artGroups,
    hasMore,
    nextCursor: hasMore && last ? JSON.stringify({ id: last.id }) : null,
    alreadyMember: false,
  };
}

export async function joinArtgroup(data, userId) {
  const { id } = data ?? {};
  const artGroup = await prisma.artGroup.findFirst({ where: { id }, select: { id: true, visibility: true } });
  if (!artGroup || !["public", "invitation"].includes(artGroup.visibility)) {
    throw createError(404, "This art group is not open for joining.");
  }
  const artist = await prisma.artist.findUnique({ where: { id: userId }, select: { id: true } });
  if (!artist) throw createError(404, "Create an artist profile before joining a group.");
  const membership = await prisma.artGroupArtist.findUnique({ where: { artistId: userId }, select: { artGroupId: true } });
  if (membership) {
    throw createError(409, membership.artGroupId === artGroup.id
      ? "You are already a member of this art group."
      : "You can only be part of one art group at a time.");
  }
  if (artGroup.visibility === "invitation") {
    try {
      await prisma.artGroupJoinRequest.create({ data: { artGroupId: artGroup.id, artistId: userId } });
    } catch (error) {
      if (error?.code === "P2002") throw createError(409, "Your request is already pending.");
      throw error;
    }
    return { status: 202, body: { artGroupId: artGroup.id, requested: true } };
  }
  try {
    await prisma.artGroupArtist.create({ data: { artGroupId: artGroup.id, artistId: userId } });
  } catch (error) {
    if (error?.code === "P2002") throw createError(409, "You can only be part of one art group at a time.");
    throw error;
  }
  return { status: 201, body: { artGroupId: artGroup.id } };
}

export async function declineMember(data, userId) {
  const { id, artistId } = data ?? {};
  const artGroup = await prisma.artGroup.findFirst({
    where: { id, ownerId: userId, visibility: "invitation" },
    select: { id: true },
  });
  if (!artGroup) throw createError(404, "Invitation-only art group not found.");
  const result = await prisma.artGroupJoinRequest.deleteMany({
    where: { artGroupId: artGroup.id, artistId },
  });
  if (result.count === 0) throw createError(404, "Join request not found.");
  return { declined: true };
}

export async function acceptMember(data, userId) {
  const { id, artistId } = data ?? {};
  const artGroup = await prisma.artGroup.findFirst({
    where: { id, ownerId: userId, visibility: "invitation" },
    select: { id: true },
  });
  if (!artGroup) throw createError(404, "Invitation-only art group not found.");
  const joinRequest = await prisma.artGroupJoinRequest.findUnique({
    where: { artGroupId_artistId: { artGroupId: artGroup.id, artistId } },
    select: { artistId: true },
  });
  if (!joinRequest) throw createError(404, "Join request not found.");
  const membership = await prisma.artGroupArtist.findUnique({ where: { artistId }, select: { artGroupId: true } });
  if (membership) throw createError(409, "This artist is already part of an art group.");
  try {
    await prisma.$transaction([
      prisma.artGroupArtist.create({ data: { artGroupId: artGroup.id, artistId } }),
      prisma.artGroupJoinRequest.delete({ where: { artGroupId_artistId: { artGroupId: artGroup.id, artistId } } }),
    ]);
  } catch (error) {
    if (error?.code === "P2002") throw createError(409, "This artist is already part of an art group.");
    throw error;
  }
  return { accepted: true };
}

export async function loadAdministration(_data, userId) {
  const membership = await prisma.artGroupArtist.findUnique({
    where: { artistId: userId },
    select: { artGroupId: true },
  });
  if (!membership) return { artGroup: null };
  const artGroup = await prisma.artGroup.findUnique({
    where: { id: membership.artGroupId },
    include: {
      artists: {
        orderBy: { artistId: "asc" },
        include: {
          artist: {
            select: {
              id: true, surname: true, familyName: true,
              portfolioPictures: { orderBy: { position: "asc" }, take: 1, select: { objectKey: true } },
            },
          },
        },
      },
      _count: { select: { artists: true } },
    },
  });
  if (!artGroup) throw createError(404, "Art group not found.");
  const isOwner = artGroup.ownerId === userId;
  const joinRequests = isOwner && artGroup.visibility === "invitation"
    ? await prisma.artGroupJoinRequest.findMany({
        where: { artGroupId: artGroup.id },
        orderBy: { requestedAt: "asc" },
        include: {
          artist: {
            select: {
              id: true, surname: true, familyName: true,
              portfolioPictures: { orderBy: { position: "asc" }, take: 1, select: { objectKey: true } },
            },
          },
        },
      })
    : [];
  return { artGroup, isOwner, joinRequests };
}

export async function getSelfArtgroup(_data, userId) {
  const artGroup = await prisma.artGroup.findFirst({
    where: { artists: { some: { artistId: userId } } },
    include: {
      interests: { orderBy: { position: "asc" }, select: { interest: true } },
      artists: {
        orderBy: { artistId: "asc" },
        take: 4,
        include: {
          artist: {
            select: {
              id: true, surname: true, familyName: true,
              portfolioPictures: { orderBy: { position: "asc" }, take: 1, select: { objectKey: true } },
            },
          },
        },
      },
      _count: { select: { artists: true } },
    },
  });
  if (artGroup) artGroup.radiusMeters = await getArtGroupTerritoryRadiusMeters(prisma, artGroup.id);
  return { artGroup };
}

export async function listArtgroups(_data, userId) {
  const artGroups = await prisma.artGroup.findMany({
    where: {
      OR: [
        { visibility: "public" },
        { ownerId: userId },
        { artists: { some: { artistId: userId } } },
      ],
    },
  });
  return artGroups.map(({ artboard, membersCanEditBoard, ...artGroup }) => artGroup);
}

export async function getArtboard(data, userId) {
  const { id } = data ?? {};
  const artGroup = await prisma.artGroup.findFirst({
    where: {
      id,
      OR: [
        { visibility: { in: ["public", "invitation"] } },
        { ownerId: userId },
        { artists: { some: { artistId: userId } } },
      ],
    },
    select: {
      artboard: true,
      membersCanEditBoard: true,
      ownerId: true,
      artists: { where: { artistId: userId }, select: { artistId: true } },
    },
  });
  if (!artGroup) throw createError(404, "Art group not found.");
  const isOwner = artGroup.ownerId === userId;
  const isMember = artGroup.artists.length > 0;
  return {
    artboard: artGroup.artboard,
    isOwner,
    isMember,
    membersCanEditBoard: isMember && artGroup.membersCanEditBoard,
    canEdit: isMember && (isOwner || artGroup.membersCanEditBoard),
  };
}

export async function updateArtboard(data, userId) {
  const { id, artboard } = data ?? {};
  if (!validArtboard(artboard)) throw createError(400, "Provide a valid PNG artboard under 2 MB.");
  const group = await prisma.artGroup.findUnique({
    where: { id },
    select: {
      id: true,
      ownerId: true,
      membersCanEditBoard: true,
      artists: { where: { artistId: userId }, select: { artistId: true } },
    },
  });
  if (!group || group.artists.length === 0) {
    throw createError(403, "Only art group members can edit its artboard.");
  }
  if (group.ownerId !== userId && !group.membersCanEditBoard) {
    throw createError(403, "The art group owner has disabled member edits.");
  }
  return prisma.artGroup.update({
    where: { id: group.id },
    data: { artboard },
    select: { artboard: true },
  });
}

export async function updatePermissionArtboard(data, userId) {
  const { id, membersCanEditBoard } = data ?? {};
  if (typeof membersCanEditBoard !== "boolean") {
    throw createError(400, "membersCanEditBoard must be a boolean.");
  }

  const result = await prisma.artGroup.updateMany({
    where: { id, ownerId: userId },
    data: { membersCanEditBoard },
  });
  if (result.count === 0) {
    throw createError(404, "Art group not found or you are not its owner.");
  }
  return { membersCanEditBoard };
}
