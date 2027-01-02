import prisma from "../../prisma.js";

const createError = (status, message) => Object.assign(new Error(message), { status });
export const hasValidPortfolioPictures = (portfolioPictures) =>
  portfolioPictures === undefined ||
  (Array.isArray(portfolioPictures) && portfolioPictures.length <= 4);

export async function getAllArtist(_data, _userId) {
  return prisma.artist.findMany({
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
}

export async function getArtist(data, userId) {
  const { id } = data ?? {};
  if (userId !== id) {
    throw createError(403, "You cannot access this profile.");
  }

  const artist = await prisma.artist.findUnique({
    where: { id },
    include: {
      portfolioPictures: {
        orderBy: { position: "asc" },
      },
    },
  });
  if (!artist) {
    throw createError(404, "Artist not found.");
  }

  return artist;
}

export function findManyArtistsforCommission(_userId, transaction, data) {
  return transaction.artist.findMany({
    where: { id: { in: data.artistIds } },
    select: { id: true },
  });
}

export async function createArtist(
  data,
  userId,
  { client = prisma, includePortfolioPictures = true, includeBiography = true } = {},
) {
  const {
    portfolioPictures,
    surname,
    familyName,
    biography,
    city,
    zipCode,
    country,
  } = data ?? {};
  if (!hasValidPortfolioPictures(portfolioPictures)) {
    throw createError(400, "An artist can have at most 4 portfolio pictures.");
  }

  return client.artist.create({
    data: {
      id: userId,
      surname,
      familyName,
      ...(includeBiography ? { biography } : {}),
      city,
      zipCode,
      country,
      ...(includePortfolioPictures
        ? {
            portfolioPictures: {
              create: (portfolioPictures || []).map((objectKey, position) => ({
                objectKey,
                position,
              })),
            },
          }
        : {}),
    },
    ...(includePortfolioPictures
      ? { include: { portfolioPictures: true } }
      : {}),
  });
}

export function createArtistForAuth(userId, from, to) {
  return createArtist(to, userId, {
    client: from,
    includePortfolioPictures: false,
    includeBiography: false,
  });
}

export async function updateArtist(data, userId) {
  const {
    id,
    portfolioPictures,
    surname,
    familyName,
    biography,
    city,
    zipCode,
    country,
  } = data ?? {};
  if (userId !== id) {
    throw createError(403, "You cannot update this profile.");
  }
  if (!hasValidPortfolioPictures(portfolioPictures)) {
    throw createError(400, "An artist can have at most 4 portfolio pictures.");
  }

  const existingArtist = await prisma.artist.findUnique({
    where: { id },
  });
  if (!existingArtist) {
    throw createError(404, "Artist not found.");
  }

  return prisma.artist.update({
    where: { id },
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
}

export async function deleteArtist(data, userId) {
  const { id } = data ?? {};
  if (userId !== id) {
    throw createError(403, "You cannot delete this profile.");
  }

  const artist = await prisma.artist.findUnique({
    where: { id },
  });
  if (!artist) {
    throw createError(404, "Artist not found.");
  }

  await prisma.artist.delete({
    where: { id },
  });
}
