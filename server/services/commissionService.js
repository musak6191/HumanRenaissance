import { randomInt, randomUUID } from "node:crypto";
import prisma from "../prisma.js";

const validCadences = new Set(["WEEKLY", "MONTHLY"]);
const openCycleStatuses = ["OFFERING", "ACTIVE", "NO_ARTISTS"];
let processingDueRetainers = false;

export class CommissionServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "CommissionServiceError";
    this.status = status;
  }
}

function addCadence(date, cadence) {
  if (cadence === "WEEKLY") {
    return new Date(date.getTime() + 7 * 24 * 60 * 60 * 1000);
  }

  const nextMonth = new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth() + 1,
      1,
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
  const lastDayOfNextMonth = new Date(
    Date.UTC(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth() + 1, 0),
  ).getUTCDate();
  nextMonth.setUTCDate(Math.min(date.getUTCDate(), lastDayOfNextMonth));
  return nextMonth;
}

function randomItem(values) {
  return values[randomInt(values.length)];
}

function validateRetainerDetails(details, { partial = false } = {}) {
  if (!partial || details.prompt !== undefined) {
    if (typeof details.prompt !== "string" || !details.prompt.trim()) {
      throw new CommissionServiceError(400, "A prompt is required.");
    }
  }
  if (!partial || details.budget !== undefined) {
    if (
      typeof details.budget !== "number" ||
      !Number.isFinite(details.budget) ||
      details.budget < 0
    ) {
      throw new CommissionServiceError(400, "A valid gage is required.");
    }
  }
  if (!partial || details.cadence !== undefined) {
    if (!validCadences.has(details.cadence)) {
      throw new CommissionServiceError(400, "Cadence must be WEEKLY or MONTHLY.");
    }
  }
  if (
    details.timeline !== undefined &&
    details.timeline !== null &&
    typeof details.timeline !== "string"
  ) {
    throw new CommissionServiceError(400, "Timeline must be a string or null.");
  }
}

async function getGroupArtistIds(transaction, artGroupId) {
  const members = await transaction.artGroupArtist.findMany({
    where: { artGroupId },
    select: { artistId: true },
  });
  return members.map(({ artistId }) => artistId);
}

async function createRetainerCycle(
  transaction,
  retainer,
  { cycleNumber, startsAt, previousArtistId = null, skipOffer = false },
) {
  const endsAt = addCadence(startsAt, retainer.cadence);
  const endedBeforeCreation = endsAt <= new Date();
  const artistIds =
    skipOffer || endedBeforeCreation
      ? []
      : await getGroupArtistIds(transaction, retainer.artGroupId);
  const otherArtistIds = artistIds.filter(
    (artistId) => artistId !== previousArtistId,
  );
  const eligibleArtistIds =
    otherArtistIds.length > 0 ? otherArtistIds : artistIds;
  const currentArtistId =
    eligibleArtistIds.length > 0 ? randomItem(eligibleArtistIds) : null;
  const status = endedBeforeCreation || skipOffer
    ? "ROTATED"
    : currentArtistId
      ? "OFFERING"
      : "NO_ARTISTS";

  const cycle = await transaction.retainerCycle.create({
    data: {
      id: randomUUID(),
      retainerId: retainer.id,
      cycleNumber,
      startsAt,
      endsAt,
      status,
      currentArtistId,
    },
  });

  if (currentArtistId) {
    await transaction.retainerCycleOffer.create({
      data: {
        id: randomUUID(),
        cycleId: cycle.id,
        artistId: currentArtistId,
        status: "PENDING",
        offeredAt: startsAt,
      },
    });
  }

  return cycle;
}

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

async function assignNextArtist(transaction, cycle, retainer, now) {
  const [members, previousOffers] = await Promise.all([
    getGroupArtistIds(transaction, retainer.artGroupId),
    transaction.retainerCycleOffer.findMany({
      where: { cycleId: cycle.id },
      select: { artistId: true },
    }),
  ]);
  const alreadyOffered = new Set(previousOffers.map(({ artistId }) => artistId));
  const candidates = members.filter((artistId) => !alreadyOffered.has(artistId));

  if (candidates.length === 0) {
    await transaction.retainerCycle.update({
      where: { id: cycle.id },
      data: { status: "NO_ARTISTS", currentArtistId: null },
    });
    return { status: "NO_ARTISTS", currentArtistId: null };
  }

  const currentArtistId = randomItem(candidates);
  await transaction.retainerCycleOffer.create({
    data: {
      id: randomUUID(),
      cycleId: cycle.id,
      artistId: currentArtistId,
      status: "PENDING",
      offeredAt: now,
    },
  });
  await transaction.retainerCycle.update({
    where: { id: cycle.id },
    data: { currentArtistId },
  });
  return { status: "OFFERING", currentArtistId };
}

export async function createRetainer(commissionerId, details) {
  validateRetainerDetails(details);
  if (typeof details.artGroupId !== "string" || !details.artGroupId.trim()) {
    throw new CommissionServiceError(400, "An art group is required.");
  }

  const now = new Date();
  const firstCycleEndsAt = addCadence(now, details.cadence);

  return prisma.$transaction(async (transaction) => {
    const artGroup = await transaction.artGroup.findUnique({
      where: { id: details.artGroupId },
      select: { id: true },
    });
    if (!artGroup) {
      throw new CommissionServiceError(404, "Art group not found.");
    }

    await transaction.commissioner.upsert({
      where: { id: commissionerId },
      update: {},
      create: { id: commissionerId },
    });
    const retainer = await transaction.retainer.create({
      data: {
        id: randomUUID(),
        commissionerId,
        artGroupId: artGroup.id,
        prompt: details.prompt.trim(),
        budget: details.budget,
        timeline: details.timeline?.trim() || null,
        cadence: details.cadence,
        nextCycleAt: firstCycleEndsAt,
      },
    });
    return { ...retainer, cycles: [] };
  });
}

export async function approveRetainer(artGroupOwnerId, retainerId) {
  return prisma.$transaction(async (transaction) => {
    const retainer = await transaction.retainer.findFirst({
      where: {
        id: retainerId,
        artGroup: { is: { ownerId: artGroupOwnerId } },
      },
      include: {
        cycles: {
          orderBy: { cycleNumber: "desc" },
          take: 1,
        },
      },
    });
    if (!retainer) {
      throw new CommissionServiceError(404, "Retainer not found.");
    }
    if (!retainer.active) {
      throw new CommissionServiceError(409, "This retainer is inactive.");
    }
    if (retainer.approvedAt) {
      throw new CommissionServiceError(409, "This retainer has already been approved.");
    }

    const approvedAt = new Date();
    const updateResult = await transaction.retainer.updateMany({
      where: {
        id: retainer.id,
        active: true,
        approvedAt: null,
      },
      data: {
        approvedAt,
        approvedById: artGroupOwnerId,
      },
    });
    if (updateResult.count !== 1) {
      throw new CommissionServiceError(409, "This retainer has already been approved.");
    }

    let cycle = retainer.cycles[0] ?? null;
    if (!cycle) {
      cycle = await createRetainerCycle(transaction, retainer, {
        cycleNumber: 1,
        startsAt: approvedAt,
      });
    }

    const approvedRetainer = await transaction.retainer.update({
      where: { id: retainer.id },
      data: { nextCycleAt: cycle.endsAt },
    });
    return { ...approvedRetainer, cycles: [cycle] };
  });
}

const retainerCycleInclude = {
  orderBy: { cycleNumber: "desc" },
  take: 10,
  include: {
    currentArtist: {
      select: { id: true, surname: true, familyName: true },
    },
    commission: {
      select: { id: true, startedAt: true, completedAt: true },
    },
    offers: {
      orderBy: { offeredAt: "asc" },
      include: {
        artist: {
          select: { id: true, surname: true, familyName: true },
        },
      },
    },
  },
};

export async function listCommissionerRetainers(commissionerId) {
  return prisma.retainer.findMany({
    where: { commissionerId },
    include: {
      artGroup: { select: { id: true, artStyle: true } },
      cycles: retainerCycleInclude,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function listArtGroupRetainers(artistId) {
  const membership = await prisma.artGroupArtist.findUnique({
    where: { artistId },
    select: { artGroupId: true },
  });
  if (!membership) return [];

  return prisma.retainer.findMany({
    where: { artGroupId: membership.artGroupId, active: true },
    include: {
      artGroup: { select: { id: true, artStyle: true } },
      commissioner: {
        select: { id: true, surname: true, familyName: true, city: true },
      },
      cycles: {
        ...retainerCycleInclude,
        take: 1,
        include: {
          currentArtist: {
            select: { id: true, surname: true, familyName: true },
          },
          commission: {
            select: { id: true, startedAt: true, completedAt: true },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function listPendingRetainerOffers(artistId) {
  const now = new Date();
  return prisma.retainerCycleOffer.findMany({
    where: {
      artistId,
      status: "PENDING",
      cycle: {
        is: {
          status: "OFFERING",
          currentArtistId: artistId,
          endsAt: { gt: now },
          retainer: {
            is: {
              active: true,
              approvedAt: { not: null },
            },
          },
        },
      },
    },
    orderBy: { offeredAt: "asc" },
    include: {
      cycle: {
        include: {
          retainer: {
            include: {
              artGroup: { select: { id: true, artStyle: true } },
              commissioner: {
                select: { id: true, surname: true, familyName: true, city: true },
              },
            },
          },
        },
      },
    },
  });
}

export async function updateRetainer(commissionerId, retainerId, changes) {
  const allowedFields = ["prompt", "budget", "timeline", "cadence", "active"];
  if (!allowedFields.some((field) => changes[field] !== undefined)) {
    throw new CommissionServiceError(400, "Provide at least one retainer field to update.");
  }
  validateRetainerDetails(changes, { partial: true });
  if (changes.active !== undefined && typeof changes.active !== "boolean") {
    throw new CommissionServiceError(400, "Active must be a boolean.");
  }

  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.retainer.findFirst({
      where: { id: retainerId, commissionerId },
      include: {
        cycles: {
          orderBy: { cycleNumber: "desc" },
          take: 1,
          select: { status: true, endsAt: true },
        },
      },
    });
    if (!existing) {
      throw new CommissionServiceError(404, "Retainer not found.");
    }

    const data = {};
    for (const field of allowedFields) {
      if (changes[field] !== undefined) {
        data[field] =
          field === "prompt"
            ? changes[field].trim()
            : field === "timeline"
              ? changes[field]?.trim() || null
              : changes[field];
      }
    }
    if (
      changes.active === true &&
      !existing.active &&
      (existing.cycles[0]?.status === "ROTATED" ||
        existing.cycles[0]?.endsAt <= new Date())
    ) {
      data.nextCycleAt = new Date();
    }

    return transaction.retainer.update({
      where: { id: existing.id },
      data,
    });
  });
}

export async function cancelRetainer(userId, retainerId) {
  return prisma.$transaction(async (transaction) => {
    const retainer = await transaction.retainer.findUnique({
      where: { id: retainerId },
      include: {
        artGroup: { select: { ownerId: true } },
        cycles: {
          orderBy: { cycleNumber: "desc" },
          take: 1,
          select: { id: true, status: true },
        },
      },
    });
    if (!retainer) {
      throw new CommissionServiceError(404, "Retainer not found.");
    }
    if (
      retainer.commissionerId !== userId &&
      retainer.artGroup.ownerId !== userId
    ) {
      throw new CommissionServiceError(403, "You cannot cancel this retainer.");
    }
    if (!retainer.active) return retainer;

    await transaction.retainer.update({
      where: { id: retainerId },
      data: { active: false },
    });

    const currentCycle = retainer.cycles[0];
    if (currentCycle && openCycleStatuses.includes(currentCycle.status)) {
      const cancelledAt = new Date();
      await transaction.retainerCycleOffer.updateMany({
        where: { cycleId: currentCycle.id, status: "PENDING" },
        data: { status: "EXPIRED", respondedAt: cancelledAt },
      });
      await transaction.retainerCycle.updateMany({
        where: {
          id: currentCycle.id,
          status: { in: openCycleStatuses },
        },
        data: { status: "ROTATED" },
      });
    }

    return { ...retainer, active: false };
  });
}

export async function respondToRetainerOffer(
  retainerId,
  cycleId,
  artistId,
  decision,
) {
  if (!["accept", "decline"].includes(decision)) {
    throw new CommissionServiceError(400, "Choose accept or decline.");
  }

  return prisma.$transaction(async (transaction) => {
    const cycle = await transaction.retainerCycle.findFirst({
      where: { id: cycleId, retainerId },
      include: { retainer: true },
    });
    if (!cycle) {
      throw new CommissionServiceError(404, "Retainer cycle not found.");
    }
    if (
      cycle.status !== "OFFERING" ||
      cycle.endsAt <= new Date() ||
      cycle.currentArtistId !== artistId ||
      !cycle.retainer.active ||
      !cycle.retainer.approvedAt
    ) {
      throw new CommissionServiceError(409, "This offer is no longer available to you.");
    }

    const offer = await transaction.retainerCycleOffer.findUnique({
      where: { cycleId_artistId: { cycleId, artistId } },
    });
    if (!offer || offer.status !== "PENDING") {
      throw new CommissionServiceError(409, "This offer has already been resolved.");
    }
    const offerUpdate = await transaction.retainerCycleOffer.updateMany({
      where: { id: offer.id, status: "PENDING" },
      data: {
        status: decision === "accept" ? "ACCEPTED" : "DECLINED",
        respondedAt: new Date(),
      },
    });
    if (offerUpdate.count !== 1) {
      throw new CommissionServiceError(409, "This offer has already been resolved.");
    }

    const membership = await transaction.artGroupArtist.findUnique({
      where: {
        artGroupId_artistId: {
          artGroupId: cycle.retainer.artGroupId,
          artistId,
        },
      },
      select: { artistId: true },
    });
    if (!membership) {
      await transaction.retainerCycleOffer.update({
        where: { id: offer.id },
        data: { status: "EXPIRED" },
      });
      const assignment = await assignNextArtist(
        transaction,
        cycle,
        cycle.retainer,
        new Date(),
      );
      return { outcome: "reassigned", cycleId, ...assignment };
    }

    if (decision === "decline") {
      const assignment = await assignNextArtist(
        transaction,
        cycle,
        cycle.retainer,
        new Date(),
      );
      return { outcome: "declined", cycleId, ...assignment };
    }

    const acceptedAt = new Date();
    const commission = await transaction.commission.create({
      data: {
        id: randomUUID(),
        commissionerId: cycle.retainer.commissionerId,
        prompt: cycle.retainer.prompt,
        budget: cycle.retainer.budget,
        timeline: cycle.retainer.timeline,
        started: true,
        fusionCommission: false,
        enteredAt: acceptedAt,
        startedAt: acceptedAt,
        artists: { create: { artistId } },
        artGroups: { create: { artGroupId: cycle.retainer.artGroupId } },
      },
    });
    await ensureCommissionChat(transaction, {
      commissionId: commission.id,
      artistId,
      commissionerId: cycle.retainer.commissionerId,
      createdAt: acceptedAt,
    });
    await transaction.retainerCycle.update({
      where: { id: cycle.id },
      data: {
        status: "ACTIVE",
        commissionId: commission.id,
      },
    });
    return { outcome: "accepted", cycleId, commission };
  });
}

async function rotateCycle(transaction, retainer, cycle) {
  await transaction.retainerCycleOffer.updateMany({
    where: { cycleId: cycle.id, status: "PENDING" },
    data: { status: "EXPIRED", respondedAt: cycle.endsAt },
  });

  if (cycle.commissionId) {
    const completed = await transaction.commission.updateMany({
      where: { id: cycle.commissionId, completedAt: null },
      data: { completedAt: cycle.endsAt },
    });
    if (completed.count > 0) {
      await transaction.commissionCompletionCredit.upsert({
        where: {
          commissionId_artGroupId: {
            commissionId: cycle.commissionId,
            artGroupId: retainer.artGroupId,
          },
        },
        create: {
          commissionId: cycle.commissionId,
          artGroupId: retainer.artGroupId,
        },
        update: {},
      });
    }
  }

  await transaction.retainerCycle.updateMany({
    where: { id: cycle.id, status: { in: openCycleStatuses } },
    data: { status: "ROTATED" },
  });
}

async function processOneDueRetainer(retainerId, now) {
  return prisma.$transaction(async (transaction) => {
    const retainer = await transaction.retainer.findUnique({
      where: { id: retainerId },
      include: {
        cycles: {
          orderBy: { cycleNumber: "desc" },
          take: 1,
        },
      },
    });
    if (!retainer) return;

    let latestCycle = retainer.cycles[0] ?? null;
    let nextCycleAt = retainer.nextCycleAt;
    if (!latestCycle || nextCycleAt > now) return;

    let previousArtistId = latestCycle.currentArtistId;
    while (nextCycleAt <= now) {
      if (latestCycle.endsAt <= now && latestCycle.status !== "ROTATED") {
        await rotateCycle(transaction, retainer, latestCycle);
      }
      if (!retainer.active) return;

      const nextCycle = await createRetainerCycle(transaction, retainer, {
        cycleNumber: latestCycle.cycleNumber + 1,
        startsAt: nextCycleAt,
        previousArtistId,
        skipOffer: addCadence(nextCycleAt, retainer.cadence) <= now,
      });
      nextCycleAt = nextCycle.endsAt;
      await transaction.retainer.update({
        where: { id: retainer.id },
        data: { nextCycleAt },
      });
      if (nextCycle.currentArtistId) {
        previousArtistId = nextCycle.currentArtistId;
      }
      latestCycle = nextCycle;
    }
  });
}

export async function processDueRetainerCycles(now = new Date()) {
  if (processingDueRetainers) return;
  processingDueRetainers = true;
  try {
    const dueRetainers = await prisma.retainer.findMany({
      where: {
        OR: [
          {
            active: true,
            approvedAt: { not: null },
            nextCycleAt: { lte: now },
          },
          {
            approvedAt: { not: null },
            cycles: {
              some: {
                endsAt: { lte: now },
                status: { in: openCycleStatuses },
              },
            },
          },
        ],
      },
      select: { id: true },
    });
    for (const { id } of dueRetainers) {
      await processOneDueRetainer(id, now);
    }
  } finally {
    processingDueRetainers = false;
  }
}
