import express from "express";
import prisma from "../prisma.js";
import { requireAccountType } from "../middleware/accountType.js";

const router = express.Router();
const isCurrentUser = (request, id) => request.user.userId === id;
const artistOnly = requireAccountType("artist");
const hasValidPortfolioPictures = (portfolioPictures) =>
  portfolioPictures === undefined ||
  (Array.isArray(portfolioPictures) && portfolioPictures.length <= 4);

router.get("/artist", async (_request, response) => {
  try {
    const artistsFromDatabase = await prisma.artist.findMany({
      include: {
        portfolioPictures: {
          orderBy: { position: "asc" },
        },
        artGroupMembership: {
          include: {
            artGroup: {
              select: { artStyle: true },
            },
          },
        },
      },
    });
    response.json(artistsFromDatabase);
  } catch (error) {
    console.error("Failed to load artists from the database.", error);
    response.status(500).json({ message: "Failed to load artists." });
  }
});

router.get("/artist/:id", async (request, response) => {
  if (!isCurrentUser(request, request.params.id)) {
    response.status(403).json({ message: "You cannot access this profile." });
    return;
  }
  try {
    const artist = await prisma.artist.findUnique({
      where: { id: request.params.id },
      include: {
        portfolioPictures: {
          orderBy: { position: "asc" },
        },
      },
    });

    if (!artist) {
      response.status(404).json({ message: "Artist not found." });
      return;
    }

    response.json(artist);
  } catch (error) {
    console.error("Failed to load the artist from the database.", error);
    response.status(500).json({ message: "Failed to load artist." });
  }
});

router.post("/artist", artistOnly, async (request, response) => {
  const {
    email: _email,
    passwordHash: _passwordHash,
    portfolioPictures,
    surname,
    familyName,
    biography,
    city,
    zipCode,
    country,
  } = request.body;

  if (!hasValidPortfolioPictures(portfolioPictures)) {
    response.status(400).json({ message: "An artist can have at most 4 portfolio pictures." });
    return;
  }

  try {
    const artist = await prisma.artist.create({
      data: {
        id: request.user.userId,
        surname,
        familyName,
        biography,
        city,
        zipCode,
        country,
        portfolioPictures: {
          create: (portfolioPictures || []).map((objectKey, position) => ({
            objectKey,
            position,
          })),
        },
      },
      include: {
        portfolioPictures: true,
      },
    });

    response.status(201).json(artist);
  } catch (error) {
    console.error("Failed to create the artist in the database.", error);
    response.status(500).json({ message: "Failed to create artist." });
  }
});

router.put("/artist/:id", artistOnly, async (request, response) => {
  if (!isCurrentUser(request, request.params.id)) {
    response.status(403).json({ message: "You cannot update this profile." });
    return;
  }
  const {
    email: _email,
    passwordHash: _passwordHash,
    portfolioPictures,
    surname,
    familyName,
    biography,
    city,
    zipCode,
    country,
  } = request.body;

  if (!hasValidPortfolioPictures(portfolioPictures)) {
    response.status(400).json({ message: "An artist can have at most 4 portfolio pictures." });
    return;
  }

  try {
    const existingArtist = await prisma.artist.findUnique({
      where: { id: request.params.id },
    });

    if (!existingArtist) {
      response.status(404).json({ message: "Artist not found." });
      return;
    }

    const artist = await prisma.artist.update({
      where: { id: request.params.id },
      data: {
        surname,
        familyName,
        biography,
        city,
        zipCode,
        country,
        ...(portfolioPictures === undefined
          ? {}
          : {
              portfolioPictures: {
                deleteMany: {},
                create: portfolioPictures.map((objectKey, position) => ({
                  objectKey,
                  position,
                })),
              },
            }),
      },
      include: {
        portfolioPictures: true,
      },
    });

    response.json(artist);
  } catch (error) {
    console.error("Failed to update the artist in the database.", error);
    response.status(500).json({ message: "Failed to update artist." });
  }
});

router.delete("/artist/:id", artistOnly, async (request, response) => {
  if (!isCurrentUser(request, request.params.id)) {
    response.status(403).json({ message: "You cannot delete this profile." });
    return;
  }
  try {
    const artist = await prisma.artist.findUnique({
      where: { id: request.params.id },
    });

    if (!artist) {
      response.status(404).json({ message: "Artist not found." });
      return;
    }

    await prisma.artist.delete({
      where: { id: request.params.id },
    });

    response.status(204).send();
  } catch (error) {
    console.error("Failed to delete the artist from the database.", error);
    response.status(500).json({ message: "Failed to delete artist." });
  }
});

export default router;
