import express from "express";
import { randomUUID } from "node:crypto";
import prisma from "../prisma.js";
import { requireAccountType } from "../middleware/accountType.js";

const router = express.Router();
const artistOnly = requireAccountType("artist");
const normalizeArtStyle = (artStyle) => artStyle.trim().toLowerCase();
const maxLogoLength = 2_000_000;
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
    response.json(artGroupsFromDatabase);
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
        visibility: "public",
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
    const artGroups = artGroupsFromDatabase.slice(0, take);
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

    response.json({ artGroup });
  } catch (error) {
    console.error("Failed to load the artist's art group.", error);
    response.status(500).json({ message: "Failed to load your art group." });
  }
});

router.get("/artgroup/:id", artistOnly, async (request, response) => {
  try {
    const artGroup = await prisma.artGroup.findFirst({
      where: {
        id: request.params.id,
        OR: [
          { visibility: "public" },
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
    response.json({ ...artGroup, alreadyMember: Boolean(membership) });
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
        visibility: "public",
      },
      select: { id: true },
    });
    if (!artGroup) {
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
