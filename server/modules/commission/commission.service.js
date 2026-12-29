import { randomUUID } from "node:crypto";
import prisma from "../../prisma.js";

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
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
    prisma.artist.findMany({ where: { id: { in: requestedArtistIds } }, select: { id: true } }),
    prisma.artist.findMany({ where: { id: { in: requestedApplicantIds } }, select: { id: true } }),
    prisma.artGroup.findMany({ where: { id: { in: requestedArtGroupIds } }, select: { id: true } }),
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
