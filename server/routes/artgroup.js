import express from "express";
import { randomUUID } from "node:crypto";
import prisma from "../prisma.js";
import { requireAccountType } from "../middleware/accountType.js";
import { getRandomLandLocation } from "../services/artscapeLand.js";
import { getArtGroupTerritoryRadiusMeters } from "../services/artscapeTerritory.js";

const router = express.Router();
const artistOnly = requireAccountType("artist");
const normalizeArtStyle = (artStyle) => artStyle.trim().toLowerCase();
const maxLogoLength = 2_000_000;
const maxArtboardLength = 2_000_000;
const artWarDurationMs = 5 * 24 * 60 * 60 * 1000;
const warGroupSelection = {
  id: true,
  artStyle: true,
  logo: true,
};
const validStringList = (values) =>
  values === undefined ||
  (Array.isArray(values) &&
    values.length <= 3 &&
    values.every((value) => typeof value === "string" && Boolean(value.trim())) &&
    new Set(values.map((value) => value.trim().toLowerCase())).size === values.length);
const validArtistIds = (artistIds) =>
  Array.isArray(artistIds) &&
  new Set(artistIds).size === artistIds.length &&
  artistIds.every((artistId) => typeof artistId === "string" && Boolean(artistId.trim()));
const validLogo = (logo) =>
  logo === undefined ||
  (typeof logo === "string" &&
    logo.length <= maxLogoLength &&
    /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(logo));
const validArtboard = (artboard) =>
  typeof artboard === "string" &&
  artboard.length <= maxArtboardLength &&
  /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(artboard);
const omitBoardFields = ({ artboard, membersCanEditBoard, ...artGroup }) => artGroup;
const validVisibility = (visibility) =>
  ["public", "private", "invitation"].includes(visibility);

const validArtGroupData = ({ artStyle, interests, artistIds, visibility, logo }) =>
  typeof artStyle === "string" &&
  Boolean(artStyle.trim()) &&
  validStringList(interests) &&
  validArtistIds(artistIds) &&
  validLogo(logo) &&
  validVisibility(visibility);
const findMissingArtistIds = async (artistIds) => {
  if (artistIds.length === 0) return [];

  const artists = await prisma.artist.findMany({
    where: { id: { in: artistIds } },
    select: { id: true },
  });
  const existingArtistIds = new Set(artists.map(({ id }) => id));
  return artistIds.filter((artistId) => !existingArtistIds.has(artistId));
};
const findArtistsInOtherArtGroups = async (artistIds, artGroupId) => {
  if (artistIds.length === 0) return [];

  const memberships = await prisma.artGroupArtist.findMany({
    where: {
      artistId: { in: artistIds },
      ...(artGroupId ? { artGroupId: { not: artGroupId } } : {}),
    },
    select: { artistId: true },
  });
  return memberships.map(({ artistId }) => artistId);
};
const countWarCompletions = (database, artGroupId, startedAt, endsAt) =>
  database.commissionCompletionCredit.count({
    where: {
      artGroupId,
      commission: {
        is: { completedAt: { gte: startedAt, lt: endsAt } },
      },
    },
  });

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

router.get("/artgroup", async (request, response) => {
  try {
    const artGroupsFromDatabase = await prisma.artGroup.findMany({
      where: {
        OR: [
          { visibility: "public" },
          { ownerId: request.user.userId },
          { artists: { some: { artistId: request.user.userId } } },
        ],
      },
    });
    response.json(artGroupsFromDatabase.map(omitBoardFields));
  } catch (error) {
    console.error("Failed to load art groups from the database.", error);
    response.status(500).json({ message: "Failed to load art groups." });
  }
});

router.get("/artgroup/joinable", artistOnly, async (request, response) => {
  const cursor = request.query.cursor;
  const take = Number(request.query.take ?? 20);
  let parsedCursor = null;

  if (
    !Number.isInteger(take) ||
    take < 1 ||
    take > 50 ||
    (cursor !== undefined && typeof cursor !== "string")
  ) {
    response.status(400).json({
      message: "Art group pagination requires a take from 1 to 50 and a valid cursor.",
    });
    return;
  }

  if (cursor) {
    try {
      const value = JSON.parse(cursor);
      if (typeof value.id !== "string" || !value.id) {
        throw new Error("Invalid cursor fields.");
      }
      parsedCursor = { id: value.id };
    } catch {
      response.status(400).json({ message: "The art group cursor is invalid." });
      return;
    }
  }

  try {
    const membership = await prisma.artGroupArtist.findUnique({
      where: { artistId: request.user.userId },
      select: { artGroupId: true },
    });
    if (membership) {
      response.json({
        artGroups: [],
        hasMore: false,
        nextCursor: null,
        alreadyMember: true,
      });
      return;
    }

    const artGroupsFromDatabase = await prisma.artGroup.findMany({
      where: {
        visibility: { in: ["public", "invitation"] },
        NOT: { ownerId: request.user.userId },
        artists: { none: { artistId: request.user.userId } },
        ...(parsedCursor ? { id: { gt: parsedCursor.id } } : {}),
      },
      orderBy: { id: "asc" },
      take: take + 1,
      include: {
        interests: {
          orderBy: { position: "asc" },
          take: 3,
          select: { interest: true },
        },
      },
    });
    const hasMore = artGroupsFromDatabase.length > take;
    const artGroups = artGroupsFromDatabase.slice(0, take).map(omitBoardFields);
    const lastArtGroup = artGroups[artGroups.length - 1];
    response.json({
      artGroups,
      hasMore,
      nextCursor: hasMore && lastArtGroup ? JSON.stringify({ id: lastArtGroup.id }) : null,
      alreadyMember: false,
    });
  } catch (error) {
    console.error("Failed to load joinable art groups from the database.", error);
    response.status(500).json({ message: "Failed to load art groups." });
  }
});

router.get("/artgroup/war", artistOnly, async (request, response) => {
  try {
    const membership = await prisma.artGroupArtist.findUnique({
      where: { artistId: request.user.userId },
      select: {
        artGroupId: true,
        artGroup: { select: { ownerId: true } },
      },
    });
    if (!membership) {
      response.status(404).json({ message: "You must belong to an art group to view Art-war." });
      return;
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

    response.json({
      artGroupId: membership.artGroupId,
      canDeclareWar: membership.artGroup.ownerId === request.user.userId,
      war,
      opponents: opponents.map(({ activeWars, _count, ...opponent }) => ({
        ...opponent,
        atWar: activeWars.length > 0,
        memberCount: _count.artists,
      })),
    });
  } catch (error) {
    console.error("Failed to load Art-war status.", error);
    response.status(500).json({ message: "Failed to load Art-war." });
  }
});

router.post("/artgroup/war", artistOnly, async (request, response) => {
  const opponentArtGroupId = request.body?.opponentArtGroupId;
  if (typeof opponentArtGroupId !== "string" || !opponentArtGroupId.trim()) {
    response.status(400).json({ message: "A valid opposing art group is required." });
    return;
  }

  try {
    const membership = await prisma.artGroupArtist.findUnique({
      where: { artistId: request.user.userId },
      include: { artGroup: { select: { ownerId: true } } },
    });
    if (!membership) {
      response.status(404).json({ message: "You must belong to an art group to declare war." });
      return;
    }
    if (membership.artGroup.ownerId !== request.user.userId) {
      response.status(403).json({ message: "Only the art group owner can declare war." });
      return;
    }
    if (membership.artGroupId === opponentArtGroupId) {
      response.status(400).json({ message: "You cannot declare war on your own art group." });
      return;
    }

    await settleExpiredWars();
    const startedAt = new Date();
    const endsAt = new Date(startedAt.getTime() + artWarDurationMs);
    const war = await prisma.$transaction(async (transaction) => {
      const opponent = await transaction.artGroup.findUnique({
        where: { id: opponentArtGroupId },
        select: { id: true },
      });
      if (!opponent) return { error: "not_found" };

      const activeParticipants = await transaction.artGroupActiveWar.findMany({
        where: {
          artGroupId: {
            in: [membership.artGroupId, opponentArtGroupId],
          },
        },
        select: { artGroupId: true },
      });
      if (activeParticipants.length > 0) return { error: "already_at_war" };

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
      return { war: createdWar };
    });

    if (war.error === "not_found") {
      response.status(404).json({ message: "The opposing art group was not found." });
      return;
    }
    if (war.error === "already_at_war") {
      response.status(409).json({ message: "One of these art groups is already at war." });
      return;
    }

    response.status(201).json({ war: war.war });
  } catch (error) {
    if (error?.code === "P2002" || error?.code === "P2034") {
      response.status(409).json({ message: "One of these art groups is already at war." });
      return;
    }
    console.error("Failed to declare Art-war.", error);
    response.status(500).json({ message: "Failed to declare war." });
  }
});

router.get("/artgroup/mine", artistOnly, async (request, response) => {
  try {
    const artGroup = await prisma.artGroup.findFirst({
      where: { artists: { some: { artistId: request.user.userId } } },
      include: {
        interests: {
          orderBy: { position: "asc" },
          select: { interest: true },
        },
        artists: {
          orderBy: { artistId: "asc" },
          take: 4,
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
        _count: { select: { artists: true } },
      },
    });

    if (artGroup) {
      artGroup.radiusMeters = await getArtGroupTerritoryRadiusMeters(prisma, artGroup.id);
    }

    response.json({ artGroup });
  } catch (error) {
    console.error("Failed to load the artist's art group.", error);
    response.status(500).json({ message: "Failed to load your art group." });
  }
});

router.get("/artgroup/administration", artistOnly, async (request, response) => {
  try {
    const membership = await prisma.artGroupArtist.findUnique({
      where: { artistId: request.user.userId },
      select: { artGroupId: true },
    });
    if (!membership) {
      response.json({ artGroup: null });
      return;
    }

    const artGroup = await prisma.artGroup.findUnique({
      where: { id: membership.artGroupId },
      include: {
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
        _count: { select: { artists: true } },
      },
    });
    if (!artGroup) {
      response.status(404).json({ message: "Art group not found." });
      return;
    }

    const isOwner = artGroup.ownerId === request.user.userId;
    const joinRequests =
      isOwner && artGroup.visibility === "invitation"
        ? await prisma.artGroupJoinRequest.findMany({
            where: { artGroupId: artGroup.id },
            orderBy: { requestedAt: "asc" },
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
          })
        : [];

    response.json({ artGroup, isOwner, joinRequests });
  } catch (error) {
    console.error("Failed to load art group administration.", error);
    response.status(500).json({ message: "Failed to load art group members." });
  }
});

router.get("/artgroup/:id/board", artistOnly, async (request, response) => {
  try {
    const artGroup = await prisma.artGroup.findFirst({
      where: {
        id: request.params.id,
        OR: [
          { visibility: { in: ["public", "invitation"] } },
          { ownerId: request.user.userId },
          { artists: { some: { artistId: request.user.userId } } },
        ],
      },
      select: {
        artboard: true,
        membersCanEditBoard: true,
        ownerId: true,
        artists: {
          where: { artistId: request.user.userId },
          select: { artistId: true },
        },
      },
    });
    if (!artGroup) {
      response.status(404).json({ message: "Art group not found." });
      return;
    }

    const isOwner = artGroup.ownerId === request.user.userId;
    const isMember = artGroup.artists.length > 0;
    response.json({
      artboard: artGroup.artboard,
      isOwner,
      isMember,
      membersCanEditBoard: isMember && artGroup.membersCanEditBoard,
      canEdit: isMember && (isOwner || artGroup.membersCanEditBoard),
    });
  } catch (error) {
    console.error("Failed to load the art group artboard.", error);
    response.status(500).json({ message: "Failed to load artboard." });
  }
});

router.put("/artgroup/:id/board", artistOnly, async (request, response) => {
  const { artboard } = request.body;
  if (!validArtboard(artboard)) {
    response.status(400).json({ message: "Provide a valid PNG artboard under 2 MB." });
    return;
  }

  try {
    const artGroup = await prisma.artGroup.findUnique({
      where: { id: request.params.id },
      select: {
        id: true,
        ownerId: true,
        membersCanEditBoard: true,
        artists: {
          where: { artistId: request.user.userId },
          select: { artistId: true },
        },
      },
    });
    if (!artGroup || artGroup.artists.length === 0) {
      response.status(403).json({ message: "Only art group members can edit its artboard." });
      return;
    }
    if (artGroup.ownerId !== request.user.userId && !artGroup.membersCanEditBoard) {
      response.status(403).json({ message: "The art group owner has disabled member edits." });
      return;
    }

    const updatedArtGroup = await prisma.artGroup.update({
      where: { id: artGroup.id },
      data: { artboard },
      select: { artboard: true },
    });
    response.json(updatedArtGroup);
  } catch (error) {
    console.error("Failed to save the art group artboard.", error);
    response.status(500).json({ message: "Failed to save artboard." });
  }
});

router.patch("/artgroup/:id/board-permissions", artistOnly, async (request, response) => {
  const { membersCanEditBoard } = request.body;
  if (typeof membersCanEditBoard !== "boolean") {
    response.status(400).json({ message: "membersCanEditBoard must be a boolean." });
    return;
  }

  try {
    const result = await prisma.artGroup.updateMany({
      where: {
        id: request.params.id,
        ownerId: request.user.userId,
      },
      data: { membersCanEditBoard },
    });
    if (result.count === 0) {
      response.status(404).json({ message: "Art group not found or you are not its owner." });
      return;
    }
    response.json({ membersCanEditBoard });
  } catch (error) {
    console.error("Failed to update artboard permissions.", error);
    response.status(500).json({ message: "Failed to update artboard permissions." });
  }
});

router.post(
  "/artgroup/:id/requests/:artistId/accept",
  artistOnly,
  async (request, response) => {
    try {
      const artGroup = await prisma.artGroup.findFirst({
        where: {
          id: request.params.id,
          ownerId: request.user.userId,
          visibility: "invitation",
        },
        select: { id: true },
      });
      if (!artGroup) {
        response.status(404).json({ message: "Invitation-only art group not found." });
        return;
      }

      const joinRequest = await prisma.artGroupJoinRequest.findUnique({
        where: {
          artGroupId_artistId: {
            artGroupId: artGroup.id,
            artistId: request.params.artistId,
          },
        },
        select: { artistId: true },
      });
      if (!joinRequest) {
        response.status(404).json({ message: "Join request not found." });
        return;
      }

      const membership = await prisma.artGroupArtist.findUnique({
        where: { artistId: request.params.artistId },
        select: { artGroupId: true },
      });
      if (membership) {
        response.status(409).json({
          message: "This artist is already part of an art group.",
        });
        return;
      }

      await prisma.$transaction([
        prisma.artGroupArtist.create({
          data: {
            artGroupId: artGroup.id,
            artistId: request.params.artistId,
          },
        }),
        prisma.artGroupJoinRequest.delete({
          where: {
            artGroupId_artistId: {
              artGroupId: artGroup.id,
              artistId: request.params.artistId,
            },
          },
        }),
      ]);
      response.json({ accepted: true });
    } catch (error) {
      if (error?.code === "P2002") {
        response.status(409).json({
          message: "This artist is already part of an art group.",
        });
        return;
      }
      console.error("Failed to accept the art group join request.", error);
      response.status(500).json({ message: "Failed to accept join request." });
    }
  },
);

router.delete(
  "/artgroup/:id/requests/:artistId",
  artistOnly,
  async (request, response) => {
    try {
      const artGroup = await prisma.artGroup.findFirst({
        where: {
          id: request.params.id,
          ownerId: request.user.userId,
          visibility: "invitation",
        },
        select: { id: true },
      });
      if (!artGroup) {
        response.status(404).json({ message: "Invitation-only art group not found." });
        return;
      }

      const result = await prisma.artGroupJoinRequest.deleteMany({
        where: {
          artGroupId: artGroup.id,
          artistId: request.params.artistId,
        },
      });
      if (result.count === 0) {
        response.status(404).json({ message: "Join request not found." });
        return;
      }

      response.status(204).send();
    } catch (error) {
      console.error("Failed to decline the art group join request.", error);
      response.status(500).json({ message: "Failed to decline join request." });
    }
  },
);

router.delete(
  "/artgroup/:id/members/:artistId",
  artistOnly,
  async (request, response) => {
    if (request.params.artistId === request.user.userId) {
      response.status(400).json({ message: "The group owner cannot remove themselves." });
      return;
    }

    try {
      const artGroup = await prisma.artGroup.findFirst({
        where: {
          id: request.params.id,
          ownerId: request.user.userId,
        },
        select: { id: true },
      });
      if (!artGroup) {
        response.status(404).json({ message: "Art group not found." });
        return;
      }

      const result = await prisma.artGroupArtist.deleteMany({
        where: {
          artGroupId: artGroup.id,
          artistId: request.params.artistId,
        },
      });
      if (result.count === 0) {
        response.status(404).json({ message: "Art group member not found." });
        return;
      }

      response.status(204).send();
    } catch (error) {
      console.error("Failed to remove the art group member.", error);
      response.status(500).json({ message: "Failed to remove art group member." });
    }
  },
);

router.delete("/artgroup/:id/leave", artistOnly, async (request, response) => {
  const { nextOwnerId, deleteArtGroup } = request.body || {};
  if (deleteArtGroup !== undefined && typeof deleteArtGroup !== "boolean") {
    response.status(400).json({ message: "deleteArtGroup must be a boolean." });
    return;
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const artGroup = await transaction.artGroup.findUnique({
        where: { id: request.params.id },
        select: { ownerId: true },
      });
      if (!artGroup) {
        return { status: 404, message: "Art group not found." };
      }

      const membership = await transaction.artGroupArtist.findUnique({
        where: { artistId: request.user.userId },
        select: { artGroupId: true },
      });
      if (membership?.artGroupId !== request.params.id) {
        return { status: 404, message: "You are not a member of this art group." };
      }

      if (artGroup.ownerId !== request.user.userId) {
        if (deleteArtGroup === true || nextOwnerId !== undefined) {
          return { status: 403, message: "Only the art group owner can transfer or delete it." };
        }

        const removed = await transaction.artGroupArtist.deleteMany({
          where: { artGroupId: request.params.id, artistId: request.user.userId },
        });
        return removed.count === 1
          ? { status: 204 }
          : { status: 409, message: "Your art group membership has changed. Please try again." };
      }

      if (deleteArtGroup === true) {
        const deleted = await transaction.artGroup.deleteMany({
          where: { id: request.params.id, ownerId: request.user.userId },
        });
        return deleted.count === 1
          ? { status: 204 }
          : { status: 409, message: "Art group ownership has changed. Please try again." };
      }

      if (typeof nextOwnerId !== "string" || !nextOwnerId.trim()) {
        return {
          status: 400,
          message: "Choose a current member as the next owner or choose to delete the art group.",
        };
      }
      if (nextOwnerId === request.user.userId) {
        return { status: 400, message: "Choose another member as the next owner." };
      }

      const nextOwnerMembership = await transaction.artGroupArtist.findUnique({
        where: {
          artGroupId_artistId: {
            artGroupId: request.params.id,
            artistId: nextOwnerId,
          },
        },
        select: { artistId: true },
      });
      if (!nextOwnerMembership) {
        return { status: 400, message: "The next owner must be a current art group member." };
      }

      const ownershipChanged = await transaction.artGroup.updateMany({
        where: { id: request.params.id, ownerId: request.user.userId },
        data: { ownerId: nextOwnerId },
      });
      if (ownershipChanged.count !== 1) {
        return { status: 409, message: "Art group ownership has changed. Please try again." };
      }

      const removed = await transaction.artGroupArtist.deleteMany({
        where: { artGroupId: request.params.id, artistId: request.user.userId },
      });
      if (removed.count !== 1) {
        const error = new Error("Art group membership changed during ownership transfer.");
        error.code = "ARTGROUP_STATE_CHANGED";
        throw error;
      }

      return { status: 204 };
    });

    if (result.status === 204) {
      response.status(204).send();
      return;
    }
    response.status(result.status).json({ message: result.message });
  } catch (error) {
    if (error?.code === "ARTGROUP_STATE_CHANGED") {
      response.status(409).json({ message: "Your art group membership has changed. Please try again." });
      return;
    }
    console.error("Failed to leave the art group.", error);
    response.status(500).json({ message: "Failed to leave art group." });
  }
});

router.get("/artgroup/:id", artistOnly, async (request, response) => {
  try {
    const artGroup = await prisma.artGroup.findFirst({
      where: {
        id: request.params.id,
        OR: [
          { visibility: { in: ["public", "invitation"] } },
          { ownerId: request.user.userId },
          { artists: { some: { artistId: request.user.userId } } },
        ],
      },
      include: {
        interests: {
          orderBy: { position: "asc" },
          select: { interest: true },
        },
        _count: { select: { artists: true } },
      },
    });

    if (!artGroup) {
      response.status(404).json({ message: "Art group not found." });
      return;
    }

    const membership = await prisma.artGroupArtist.findUnique({
      where: { artistId: request.user.userId },
      select: { artGroupId: true },
    });
    const joinRequest = await prisma.artGroupJoinRequest.findUnique({
      where: {
        artGroupId_artistId: {
          artGroupId: artGroup.id,
          artistId: request.user.userId,
        },
      },
      select: { artistId: true },
    });
    const alreadyMember = membership?.artGroupId === artGroup.id;
    response.json({
      ...artGroup,
      artboard: alreadyMember ? artGroup.artboard : null,
      membersCanEditBoard: alreadyMember ? artGroup.membersCanEditBoard : false,
      alreadyMember,
      alreadyRequested: Boolean(joinRequest),
      isOwner: artGroup.ownerId === request.user.userId,
    });
  } catch (error) {
    console.error("Failed to load the art group from the database.", error);
    response.status(500).json({ message: "Failed to load art group." });
  }
});

router.post("/artgroup/:id/join", artistOnly, async (request, response) => {
  try {
    const artGroup = await prisma.artGroup.findFirst({
      where: {
        id: request.params.id,
      },
      select: { id: true, visibility: true },
    });
    if (!artGroup || !["public", "invitation"].includes(artGroup.visibility)) {
      response.status(404).json({ message: "This art group is not open for joining." });
      return;
    }

    const artist = await prisma.artist.findUnique({
      where: { id: request.user.userId },
      select: { id: true },
    });
    if (!artist) {
      response.status(404).json({ message: "Create an artist profile before joining a group." });
      return;
    }

    const membership = await prisma.artGroupArtist.findUnique({
      where: { artistId: request.user.userId },
      select: { artGroupId: true },
    });
    if (membership) {
      response.status(409).json({
        message:
          membership.artGroupId === artGroup.id
            ? "You are already a member of this art group."
            : "You can only be part of one art group at a time.",
      });
      return;
    }

    if (artGroup.visibility === "invitation") {
      try {
        await prisma.artGroupJoinRequest.create({
          data: {
            artGroupId: artGroup.id,
            artistId: request.user.userId,
          },
        });
      } catch (error) {
        if (error?.code === "P2002") {
          response.status(409).json({ message: "Your request is already pending." });
          return;
        }
        throw error;
      }
      response.status(202).json({ artGroupId: artGroup.id, requested: true });
      return;
    }

    await prisma.artGroupArtist.create({
      data: {
        artGroupId: artGroup.id,
        artistId: request.user.userId,
      },
    });
    response.status(201).json({ artGroupId: artGroup.id });
  } catch (error) {
    if (error?.code === "P2002") {
      response.status(409).json({
        message: "You can only be part of one art group at a time.",
      });
      return;
    }
    console.error("Failed to join the art group.", error);
    response.status(500).json({ message: "Failed to join art group." });
  }
});

router.post("/artgroup", artistOnly, async (request, response) => {
  const { artStyle, interests, artistIds, visibility, logo } = request.body;

  if (typeof artStyle !== "string" || !artStyle.trim()) {
    response.status(400).json({ message: "An artStyle is required." });
    return;
  }

  if (!validArtGroupData({ artStyle, interests, artistIds, visibility, logo })) {
    response.status(400).json({
      message:
        "Provide valid interests, artistIds, visibility, and logo. Interests may contain at most 3 items.",
    });
    return;
  }
  const memberArtistIds = [...new Set([...artistIds, request.user.userId])];

  try {
    const artStyles = await prisma.artGroup.findMany({
      select: { artStyle: true },
    });
    if (
      artStyles.some(
        (existing) => normalizeArtStyle(existing.artStyle) === normalizeArtStyle(artStyle),
      )
    ) {
      response.status(409).json({ message: "The artStyle is already in use." });
      return;
    }

    const missingArtistIds = await findMissingArtistIds(memberArtistIds);
    if (missingArtistIds.length > 0) {
      response.status(400).json({ message: "Every group member must have an artist profile." });
      return;
    }

    const artistsAlreadyInGroups = await findArtistsInOtherArtGroups(memberArtistIds);
    if (artistsAlreadyInGroups.length > 0) {
      response.status(409).json({
        message: "Every artist can only be part of one art group at a time.",
      });
      return;
    }

    const artGroup = await prisma.artGroup.create({
      data: {
        id: randomUUID(),
        ownerId: request.user.userId,
        artStyle: artStyle.trim(),
        visibility,
        logo,
        ...getRandomLandLocation(),
        interests: {
          create: (interests || []).map((interest, position) => ({
            interest: interest.trim(),
            position,
          })),
        },
        artists: {
          create: memberArtistIds.map((artistId) => ({
            artist: { connect: { id: artistId } },
          })),
        },
      },
      include: {
        interests: true,
        artists: true,
      },
    });

    response.status(201).json(artGroup);
  } catch (error) {
    if (error?.code === "P2002") {
      response.status(409).json({
        message: "The art group conflicts with an existing group or artist membership.",
      });
      return;
    }
    console.error("Failed to create the art group in the database.", error);
    response.status(500).json({ message: "Failed to create art group." });
  }
});

router.put("/artgroup/:id", artistOnly, async (request, response) => {
  const { artStyle, interests, artistIds, visibility } = request.body;

  if (typeof artStyle !== "string" || !artStyle.trim()) {
    response.status(400).json({ message: "An artStyle is required." });
    return;
  }

  if (!validArtGroupData({ artStyle, interests, artistIds, visibility })) {
    response.status(400).json({
      message:
        "Provide valid artStyle, interests, artistIds, and visibility. Interests may contain at most 3 items.",
    });
    return;
  }
  try {
    const existingArtGroup = await prisma.artGroup.findFirst({
      where: {
        id: request.params.id,
        ownerId: request.user.userId,
      },
    });

    if (!existingArtGroup) {
      response.status(404).json({ message: "Art group not found." });
      return;
    }

    const missingArtistIds = await findMissingArtistIds(artistIds);
    if (missingArtistIds.length > 0) {
      response.status(400).json({ message: "Every group member must have an artist profile." });
      return;
    }

    const artStylesInUse = await prisma.artGroup.findMany({
      where: { NOT: { id: request.params.id } },
      select: { artStyle: true },
    });

    if (
      artStylesInUse.some(
        (existing) => normalizeArtStyle(existing.artStyle) === normalizeArtStyle(artStyle),
      )
    ) {
      response.status(400).json({ message: "The artStyle is already in use." });
      return;
    }

    const artistsAlreadyInOtherGroups = await findArtistsInOtherArtGroups(
      artistIds,
      request.params.id,
    );
    if (artistsAlreadyInOtherGroups.length > 0) {
      response.status(409).json({
        message: "Every artist can only be part of one art group at a time.",
      });
      return;
    }

    const artGroup = await prisma.artGroup.update({
      where: { id: request.params.id },
      data: {
        artStyle: artStyle.trim(),
        visibility,
        interests: {
          deleteMany: {},
          create: (interests || []).map((interest, position) => ({
            interest: interest.trim(),
            position,
          })),
        },
        artists: {
          deleteMany: {},
          create: artistIds.map((artistId) => ({
            artist: { connect: { id: artistId } },
          })),
        },
      },
      include: {
        interests: true,
        artists: true,
      },
    });

    response.json(artGroup);
  } catch (error) {
    if (error?.code === "P2002") {
      response.status(409).json({
        message: "The art group conflicts with an existing group or artist membership.",
      });
      return;
    }
    console.error("Failed to update the art group in the database.", error);
    response.status(500).json({ message: "Failed to update art group." });
  }
});

router.delete("/artgroup/:id", artistOnly, async (request, response) => {
  try {
    const artGroup = await prisma.artGroup.findFirst({
      where: {
        id: request.params.id,
        ownerId: request.user.userId,
      },
    });

    if (!artGroup) {
      response.status(404).json({ message: "Art group not found." });
      return;
    }

    await prisma.artGroup.delete({
      where: { id: request.params.id },
    });

    response.status(204).send();
  } catch (error) {
    console.error("Failed to delete the art group from the database.", error);
    response.status(500).json({ message: "Failed to delete art group." });
  }
});

export default router;
