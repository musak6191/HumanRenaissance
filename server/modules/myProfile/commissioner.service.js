import prisma from "../../prisma.js";

const createError = (status, message) => Object.assign(new Error(message), { status });

export async function getAllCommissioner(_data, userId) {
  return prisma.commissioner.findMany({
    where: { id: userId },
  });
}

export async function getCommissioner(data, userId) {
  const { id } = data ?? {};
  if (userId !== id) {
    throw createError(403, "You cannot access this profile.");
  }

  const commissioner = await prisma.commissioner.findUnique({
    where: { id },
  });
  if (!commissioner) {
    throw createError(404, "Commissioner not found.");
  }

  return commissioner;
}

export async function createCommissioner(data, userId) {
  const {
    surname,
    familyName,
    biography,
    city,
    zipCode,
    country,
  } = data ?? {};

  return prisma.commissioner.create({
    data: {
      id: userId,
      surname,
      familyName,
      biography,
      city,
      zipCode,
      country,
    },
  });
}

export async function updateCommissioner(data, userId) {
  const {
    id,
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

  const existingCommissioner = await prisma.commissioner.findUnique({
    where: { id },
  });
  if (!existingCommissioner) {
    throw createError(404, "Commissioner not found.");
  }

  return prisma.commissioner.update({
    where: { id },
    data: {
      surname,
      familyName,
      biography,
      city,
      zipCode,
      country,
    },
  });
}

export async function deleteCommissioner(data, userId) {
  const { id } = data ?? {};
  if (userId !== id) {
    throw createError(403, "You cannot delete this profile.");
  }

  const commissioner = await prisma.commissioner.findUnique({
    where: { id },
  });
  if (!commissioner) {
    throw createError(404, "Commissioner not found.");
  }

  await prisma.commissioner.delete({
    where: { id },
  });
}
