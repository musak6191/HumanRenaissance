import express from "express";
import { randomUUID } from "node:crypto";
import prisma from "../prisma.js";
import { requireAccountType } from "../middleware/accountType.js";
import { activeCommissionWhere } from "../services/chatService.js";

const router = express.Router();
const commissionerOnly = requireAccountType("commissioner");
const artistOnly = requireAccountType("artist");
const serializeCommission = (commission) => ({
  ...commission,
  artistIds: commission.artists?.map(({ artistId }) => artistId) || [],
  applicantIds: commission.applicants?.map(({ artistId }) => artistId) || [],
  artGroupIds: commission.artGroups?.map(({ artGroupId }) => artGroupId) || [],
  declinedApplicantIds:
    commission.declinedApplicants?.map(({ artistId }) => artistId) || [],
});
const hasValidArtGroupIds = (artGroupIds) =>
  artGroupIds === undefined ||
  (Array.isArray(artGroupIds) &&
    artGroupIds.length <= 2 &&
    new Set(artGroupIds).size === artGroupIds.length &&
    artGroupIds.every((artGroupId) => typeof artGroupId === "string" && Boolean(artGroupId.trim())));
const getArtistOpenCommissionVisibilityWhere = (artGroupId) =>
  artGroupId
    ? {
        OR: [
          { artGroups: { none: {} } },
          { artGroups: { some: { artGroupId } } },
        ],
      }
    : { artGroups: { none: {} } };
const getAvailableArtistCommissionWhere = (artistId, artGroupId) => ({
  OR: [
    {
      started: false,
      AND: [
        {
          OR: [
            { fusionCommission: true },
            { artists: { none: {} } },
          ],
        },
        getArtistOpenCommissionVisibilityWhere(artGroupId),
      ],
    },
    {
      started: true,
      artists: { some: { artistId } },
    },
  ],
});

async function addUnreadMessageStatus(commissions, participantId) {
  const activeCommissionIds = commissions
    .filter((commission) => commission.started)
    .map((commission) => commission.id);
  if (activeCommissionIds.length === 0) {
    return commissions.map((commission) => ({ ...commission, hasUnreadMessages: false }));
  }

  const chats = await prisma.chat.findMany({
    where: { commissionId: { in: activeCommissionIds } },
    select: {
      commissionId: true,
      createdAt: true,
      readStates: {
        where: { participantId },
        select: { lastReadAt: true, lastReadMessageId: true },
      },
      messages: {
        where: { senderId: { not: participantId } },
        orderBy: [{ sentAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { id: true, sentAt: true },
      },
    },
  });
  const unreadCommissionIds = new Set(
    chats
      .filter((chat) => {
        const latestIncomingMessage = chat.messages[0];
        if (!latestIncomingMessage) return false;
        const readState = chat.readStates[0];
        const lastReadAt = readState?.lastReadAt ?? chat.createdAt;
        return (
          latestIncomingMessage.sentAt > lastReadAt ||
          (readState?.lastReadMessageId &&
            latestIncomingMessage.sentAt.getTime() === lastReadAt.getTime() &&
            latestIncomingMessage.id > readState.lastReadMessageId)
        );
      })
      .map((chat) => chat.commissionId),
  );

  return commissions.map((commission) => ({
    ...commission,
    hasUnreadMessages: unreadCommissionIds.has(commission.id),
  }));
}

const hasValidCommissionUpdateDetails = ({
  prompt,
  commissionerId,
  artistIds,
  started,
  fusionCommission,
}) =>
  typeof prompt === "string" &&
  Boolean(prompt.trim()) &&
  typeof commissionerId === "string" &&
  typeof started === "boolean" &&
  typeof fusionCommission === "boolean" &&
  Array.isArray(artistIds) &&
  new Set(artistIds).size === artistIds.length &&
  artistIds.every((artistId) => typeof artistId === "string") &&
  artistIds.length <= (fusionCommission ? 8 : 1) &&
  (started
    ? fusionCommission
      ? artistIds.length >= 2
      : artistIds.length === 1
    : fusionCommission || artistIds.length === 0 || artistIds.length === 1);

router.get("/commission/:id/tasks", async (request, response) => {
  const commissionWhere = activeCommissionWhere(request.user);
  if (!commissionWhere) {
    response.status(403).json({ message: "Only commission participants can access tasks." });
    return;
  }

  try {
    const commission = await prisma.commission.findFirst({
      where: { id: request.params.id, ...commissionWhere },
      select: { id: true },
    });
    if (!commission) {
      response.status(404).json({ message: "Commission not found or is no longer active." });
      return;
    }

    const tasks = await prisma.commissionTask.findMany({
      where: { commissionId: commission.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    response.json(tasks);
  } catch (error) {
    console.error("Failed to load commission tasks from the database.", error);
    response.status(500).json({ message: "Failed to load commission tasks." });
  }
});

router.post("/commission/:id/tasks", async (request, response) => {
  const commissionWhere = activeCommissionWhere(request.user);
  if (!commissionWhere) {
    response.status(403).json({ message: "Only commission participants can manage tasks." });
    return;
  }
  if (
    typeof request.body?.text !== "string" ||
    !request.body.text.trim() ||
    request.body.text.length > 160
  ) {
    response.status(400).json({ message: "A task between 1 and 160 characters is required." });
    return;
  }

  try {
    const commission = await prisma.commission.findFirst({
      where: { id: request.params.id, ...commissionWhere },
      select: { id: true },
    });
    if (!commission) {
      response.status(404).json({ message: "Commission not found or is no longer active." });
      return;
    }

    const task = await prisma.commissionTask.create({
      data: {
        id: randomUUID(),
        commissionId: commission.id,
        text: request.body.text.trim(),
      },
    });
    response.status(201).json(task);
  } catch (error) {
    console.error("Failed to create a commission task.", error);
    response.status(500).json({ message: "Failed to create commission task." });
  }
});

router.put("/commission/:id/tasks/:taskId", async (request, response) => {
  const commissionWhere = activeCommissionWhere(request.user);
  if (!commissionWhere) {
    response.status(403).json({ message: "Only commission participants can manage tasks." });
    return;
  }
  if (typeof request.body?.completed !== "boolean") {
    response.status(400).json({ message: "A valid completed value is required." });
    return;
  }

  try {
    const task = await prisma.commissionTask.findFirst({
      where: {
        id: request.params.taskId,
        commissionId: request.params.id,
        commission: { is: commissionWhere },
      },
    });
    if (!task) {
      response.status(404).json({ message: "Task not found or commission is no longer active." });
      return;
    }

    const updatedTask = await prisma.commissionTask.update({
      where: { id: task.id },
      data: { completed: request.body.completed },
    });
    response.json(updatedTask);
  } catch (error) {
    console.error("Failed to update a commission task.", error);
    response.status(500).json({ message: "Failed to update commission task." });
  }
});

router.delete("/commission/:id/tasks/:taskId", async (request, response) => {
  const commissionWhere = activeCommissionWhere(request.user);
  if (!commissionWhere) {
    response.status(403).json({ message: "Only commission participants can manage tasks." });
    return;
  }

  try {
    const result = await prisma.commissionTask.deleteMany({
      where: {
        id: request.params.taskId,
        commissionId: request.params.id,
        commission: { is: commissionWhere },
      },
    });
    if (result.count === 0) {
      response.status(404).json({ message: "Task not found or commission is no longer active." });
      return;
    }
    response.status(204).send();
  } catch (error) {
    console.error("Failed to delete a commission task.", error);
    response.status(500).json({ message: "Failed to delete commission task." });
  }
});

router.post("/commission/:id/close", commissionerOnly, async (request, response) => {
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const commission = await transaction.commission.findFirst({
        where: {
          id: request.params.id,
          commissionerId: request.user.userId,
        },
        include: {
          artists: {
            include: {
              artist: {
                select: {
                  artGroupMembership: { select: { artGroupId: true } },
                },
              },
            },
          },
        },
      });
      if (!commission) return { status: "not_found" };
      if (commission.completedAt) return { status: "already_closed" };

      const completedAt = new Date();
      const updateResult = await transaction.commission.updateMany({
        where: {
          id: commission.id,
          commissionerId: request.user.userId,
          completedAt: null,
        },
        data: { completedAt },
      });
      if (updateResult.count === 0) return { status: "already_closed" };

      const artGroupIds = [
        ...new Set(
          commission.artists
            .map(({ artist }) => artist.artGroupMembership?.artGroupId)
            .filter(Boolean),
        ),
      ];
      if (artGroupIds.length > 0) {
        await transaction.commissionCompletionCredit.createMany({
          data: artGroupIds.map((artGroupId) => ({
            commissionId: commission.id,
            artGroupId,
          })),
        });
      }

      return { status: "closed" };
    });

    if (result.status === "not_found") {
      response.status(404).json({ message: "Commission not found." });
      return;
    }
    if (result.status === "already_closed") {
      response.status(409).json({ message: "This commission is already closed." });
      return;
    }
    response.status(204).send();
  } catch (error) {
    console.error("Failed to close the commission.", error);
    response.status(500).json({ message: "Failed to close commission." });
  }
});

router.get(["/commission", "/commissions"], async (request, response) => {
  try {
    if (request.user.accountType === "artist") {
      const membership = await prisma.artGroupArtist.findUnique({
        where: { artistId: request.user.userId },
        select: { artGroupId: true },
      });
      const artistCommissions = await prisma.commission.findMany({
        where: {
          completedAt: null,
          ...getAvailableArtistCommissionWhere(
            request.user.userId,
            membership?.artGroupId,
          ),
        },
        include: {
          artists: true,
          artGroups: true,
          applicants: {
            where: { artistId: request.user.userId },
          },
          commissioner: {
            select: {
              surname: true,
              familyName: true,
              city: true,
            },
          },
        },
        orderBy: { enteredAt: "desc" },
      });
      response.json(
        await addUnreadMessageStatus(
          artistCommissions.map(serializeCommission),
          request.user.userId,
        ),
      );
      return;
    }

    const commissionsFromDatabase = await prisma.commission.findMany({
      where: {
        completedAt: null,
        OR: [
          { commissionerId: request.user.userId },
          { artists: { some: { artistId: request.user.userId } } },
          { applicants: { some: { artistId: request.user.userId } } },
        ],
      },
      include: {
        artists: true,
        artGroups: true,
        applicants: true,
        declinedApplicants: true,
      },
    });
    response.json(
      await addUnreadMessageStatus(
        commissionsFromDatabase.map(serializeCommission),
        request.user.userId,
      ),
    );
  } catch (error) {
    console.error("Failed to load commissions from the database.", error);
    response.status(500).json({ message: "Failed to load commissions." });
  }
});

router.get("/commission/artgroup", artistOnly, async (request, response) => {
  try {
    const membership = await prisma.artGroupArtist.findUnique({
      where: { artistId: request.user.userId },
      select: { artGroupId: true },
    });

    if (!membership) {
      response.json([]);
      return;
    }

    const commissions = await prisma.commission.findMany({
      where: {
        completedAt: null,
        artGroups: { some: { artGroupId: membership.artGroupId } },
        ...getAvailableArtistCommissionWhere(
          request.user.userId,
          membership.artGroupId,
        ),
      },
      include: {
        artists: true,
        artGroups: true,
        applicants: {
          where: { artistId: request.user.userId },
        },
        commissioner: {
          select: {
            surname: true,
            familyName: true,
            city: true,
          },
        },
      },
      orderBy: { enteredAt: "desc" },
    });

    response.json(
      await addUnreadMessageStatus(
        commissions.map(serializeCommission),
        request.user.userId,
      ),
    );
  } catch (error) {
    console.error("Failed to load art-group commissions from the database.", error);
    response.status(500).json({ message: "Failed to load art-group commissions." });
  }
});

router.get("/commission/:id", async (request, response) => {
  try {
    const membership =
      request.user.accountType === "artist"
        ? await prisma.artGroupArtist.findUnique({
            where: { artistId: request.user.userId },
            select: { artGroupId: true },
          })
        : null;
    const commission = await prisma.commission.findFirst({
      where: {
        id: request.params.id,
        completedAt: null,
        ...(request.user.accountType === "artist"
          ? getAvailableArtistCommissionWhere(
              request.user.userId,
              membership?.artGroupId,
            )
          : {
              OR: [
                { commissionerId: request.user.userId },
                { artists: { some: { artistId: request.user.userId } } },
                { applicants: { some: { artistId: request.user.userId } } },
              ],
            }),
      },
      include: {
        artists: true,
        artGroups: true,
        applicants:
          request.user.accountType === "artist"
            ? { where: { artistId: request.user.userId } }
            : true,
        declinedApplicants: true,
        commissioner: {
          select: {
            surname: true,
            familyName: true,
            city: true,
          },
        },
      },
    });

    if (!commission) {
      response.status(404).json({ message: "Commission not found." });
      return;
    }

    response.json(serializeCommission(commission));
  } catch (error) {
    console.error("Failed to load the commission from the database.", error);
    response.status(500).json({ message: "Failed to load commission." });
  }
});

router.post("/commission/:id/apply", artistOnly, async (request, response) => {
  try {
    const membership = await prisma.artGroupArtist.findUnique({
      where: { artistId: request.user.userId },
      select: { artGroupId: true },
    });
    const commission = await prisma.commission.findFirst({
      where: {
        id: request.params.id,
        started: false,
        AND: [
          {
            OR: [
              { fusionCommission: true },
              { artists: { none: {} } },
            ],
          },
          getArtistOpenCommissionVisibilityWhere(membership?.artGroupId),
        ],
      },
    });

    if (!commission) {
      response.status(404).json({ message: "Commission is no longer available." });
      return;
    }

    const existingApplication = await prisma.commissionApplicant.findUnique({
      where: {
        commissionId_artistId: {
          commissionId: commission.id,
          artistId: request.user.userId,
        },
      },
    });

    if (existingApplication) {
      response.status(409).json({ message: "You have already applied to this commission." });
      return;
    }

    await prisma.commissionApplicant.create({
      data: {
        commissionId: commission.id,
        artistId: request.user.userId,
      },
    });

    response.status(201).json({ message: "Application sent successfully." });
  } catch (error) {
    console.error("Failed to submit the artist application.", error);
    response.status(500).json({ message: "Failed to send portfolio." });
  }
});

router.post(
  "/commission/:id/applicants/:artistId/decline",
  commissionerOnly,
  async (request, response) => {
    try {
      const declinedApplicantIds = await prisma.$transaction(async (transaction) => {
        const commission = await transaction.commission.findFirst({
          where: {
            id: request.params.id,
            commissionerId: request.user.userId,
            started: false,
            applicants: { some: { artistId: request.params.artistId } },
          },
          select: { id: true },
        });

        if (!commission) return null;

        await transaction.commissionDeclinedApplicant.upsert({
          where: {
            commissionId_artistId: {
              commissionId: commission.id,
              artistId: request.params.artistId,
            },
          },
          create: {
            commissionId: commission.id,
            artistId: request.params.artistId,
          },
          update: {},
        });

        const declinedApplicants = await transaction.commissionDeclinedApplicant.findMany({
          where: { commissionId: commission.id },
          select: { artistId: true },
        });
        return declinedApplicants.map(({ artistId }) => artistId);
      });

      if (!declinedApplicantIds) {
        response.status(404).json({ message: "Applicant not found." });
        return;
      }

      response.json({ declinedApplicantIds });
    } catch (error) {
      console.error("Failed to decline the commission applicant.", error);
      response.status(500).json({ message: "Failed to decline applicant." });
    }
  },
);

router.post(["/commission", "/commissions"], commissionerOnly, async (request, response) => {
  const {
    title: _title,
    prompt,
    artistIds,
    applicantIds,
    artGroupIds,
    fusionCommission,
    budget,
    timeline,
  } = request.body;

  if (typeof prompt !== "string" || !prompt.trim()) {
    response.status(400).json({ message: "A prompt is required." });
    return;
  }

  if (typeof budget !== "number" || !Number.isFinite(budget) || budget < 0) {
    response.status(400).json({
      message: "A valid gage is required.",
    });
    return;
  }

  if (typeof fusionCommission !== "boolean") {
    response.status(400).json({ message: "A valid fusion commission value is required." });
    return;
  }

  const commissionerId = request.user.userId;
  const requestedArtistIds = artistIds === undefined ? [] : artistIds;
  const requestedApplicantIds = applicantIds === undefined ? [] : applicantIds;
  const requestedArtGroupIds = artGroupIds === undefined ? [] : artGroupIds;

  if (
    !Array.isArray(requestedArtistIds) ||
    !Array.isArray(requestedApplicantIds) ||
    new Set(requestedArtistIds).size !== requestedArtistIds.length ||
    new Set(requestedApplicantIds).size !== requestedApplicantIds.length ||
    !requestedArtistIds.every((artistId) => typeof artistId === "string") ||
    !requestedApplicantIds.every((artistId) => typeof artistId === "string") ||
    !hasValidArtGroupIds(requestedArtGroupIds)
  ) {
    response.status(400).json({
      message: "Artist, applicant, and art group IDs must be arrays of unique strings; a commission can target at most two art groups.",
    });
    return;
  }

  if (fusionCommission && requestedArtistIds.length > 8) {
    response.status(400).json({ message: "A fusion commission can have at most 8 artists." });
    return;
  }

  const enteredAt = new Date();

  try {
    const [commissioner, artists, applicants, artGroups] = await Promise.all([
      prisma.commissioner.upsert({
        where: { id: commissionerId },
        update: {},
        create: { id: commissionerId },
      }),
      prisma.artist.findMany({
        where: { id: { in: requestedArtistIds } },
        select: { id: true },
      }),
      prisma.artist.findMany({
        where: { id: { in: requestedApplicantIds } },
        select: { id: true },
      }),
      prisma.artGroup.findMany({
        where: { id: { in: requestedArtGroupIds } },
        select: { id: true },
      }),
    ]);

    if (
      artists.length !== requestedArtistIds.length ||
      applicants.length !== requestedApplicantIds.length ||
      artGroups.length !== requestedArtGroupIds.length
    ) {
      response.status(400).json({
        message: "The requested artists, applicants, and art groups must be valid.",
      });
      return;
    }

    const commission = await prisma.commission.create({
      data: {
        id: randomUUID(),
        commissioner: { connect: { id: commissionerId } },
        prompt: prompt.trim(),
        budget,
        timeline,
        started: false,
        fusionCommission,
        enteredAt,
        startedAt: null,
        artists: {
          create: requestedArtistIds.map((artistId) => ({
            artist: { connect: { id: artistId } },
          })),
        },
        applicants: {
          create: requestedApplicantIds.map((artistId) => ({
            artist: { connect: { id: artistId } },
          })),
        },
        artGroups: {
          create: requestedArtGroupIds.map((artGroupId) => ({
            artGroup: { connect: { id: artGroupId } },
          })),
        },
      },
      include: {
        artists: true,
        artGroups: true,
        applicants: true,
        declinedApplicants: true,
      },
    });

    response.status(201).json(serializeCommission(commission));
  } catch (error) {
    console.error("Failed to create the commission in the database.", error);
    response.status(500).json({ message: "Failed to create commission." });
  }
});

router.put("/commission/:id", commissionerOnly, async (request, response) => {
  const { artGroupIds } = request.body;
  if (!hasValidCommissionUpdateDetails(request.body)) {
    response.status(400).json({
      message: "A valid prompt, commissionerId, artistIds, started, and fusionCommission are required.",
    });
    return;
  }
  if (!hasValidArtGroupIds(artGroupIds)) {
    response.status(400).json({
      message: "A commission can target at most two unique art groups.",
    });
    return;
  }

  const {
    prompt,
    commissionerId,
    artistIds,
    started,
    fusionCommission,
    budget,
    timeline,
    startedAt,
  } = request.body;

  if (commissionerId !== request.user.userId) {
    response.status(403).json({ message: "You cannot update a commission for another user." });
    return;
  }

  try {
    const [existingCommission, commissioner, artists] = await Promise.all([
      prisma.commission.findFirst({
        where: {
          id: request.params.id,
          commissionerId: request.user.userId,
          completedAt: null,
        },
        include: {
          artists: { select: { artistId: true } },
          applicants: { select: { artistId: true } },
        },
      }),
      prisma.commissioner.findUnique({ where: { id: commissionerId } }),
      prisma.artist.findMany({
        where: { id: { in: artistIds } },
        select: { id: true },
      }),
    ]);

    if (!existingCommission) {
      response.status(404).json({ message: "Commission not found." });
      return;
    }

    const artGroups =
      artGroupIds === undefined
        ? null
        : await prisma.artGroup.findMany({
            where: { id: { in: artGroupIds } },
            select: { id: true },
          });
    if (artGroups && artGroups.length !== artGroupIds.length) {
      response.status(400).json({ message: "The requested art groups must be valid." });
      return;
    }

    if (fusionCommission !== existingCommission.fusionCommission) {
      response.status(400).json({ message: "A commission's fusion setting cannot be changed after creation." });
      return;
    }

    if (!commissioner || artists.length !== artistIds.length) {
      response.status(400).json({
        message:
          "A valid prompt, commissionerId, artistIds, started, and fusionCommission are required.",
      });
      return;
    }

    const eligibleArtistIds = new Set([
      ...existingCommission.artists.map(({ artistId }) => artistId),
      ...existingCommission.applicants.map(({ artistId }) => artistId),
    ]);
    if (!artistIds.every((artistId) => eligibleArtistIds.has(artistId))) {
      response.status(400).json({
        message: "Only artists who applied to this commission can be assigned.",
      });
      return;
    }

    const updatedCommission = await prisma.$transaction(async (transaction) => {
      const commission = await transaction.commission.update({
        where: { id: request.params.id },
        data: {
          commissioner: { connect: { id: commissionerId } },
          prompt: prompt.trim(),
          budget,
          timeline,
          started,
          fusionCommission,
          startedAt: started ? startedAt || existingCommission.startedAt || new Date() : null,
          artists: {
            deleteMany: {},
            create: artistIds.map((artistId) => ({
              artist: { connect: { id: artistId } },
            })),
          },
          ...(artGroupIds === undefined
            ? {}
            : {
                artGroups: {
                  deleteMany: {},
                  create: artGroupIds.map((artGroupId) => ({
                    artGroup: { connect: { id: artGroupId } },
                  })),
                },
              }),
        },
        include: {
          artists: true,
          artGroups: true,
          applicants: true,
          declinedApplicants: true,
        },
      });

      if (started) {
        const chatCreatedAt = new Date();
        await transaction.chat.upsert({
          where: { commissionId: commission.id },
          create: {
            id: randomUUID(),
            artistId: artistIds[0],
            commissionerId,
            commissionId: commission.id,
            createdAt: chatCreatedAt,
            lastMessageAt: chatCreatedAt,
          },
          update: {},
        });
      }

      return commission;
    });

    response.json(serializeCommission(updatedCommission));
  } catch (error) {
    console.error("Failed to update the commission in the database.", error);
    response.status(500).json({ message: "Failed to update commission." });
  }
});

router.delete("/commission/:id", commissionerOnly, (request, response) => {
  prisma.commission
    .deleteMany({
      where: {
        id: request.params.id,
        commissionerId: request.user.userId,
        completedAt: null,
      },
    })
    .then((result) => {
      if (result.count === 0) {
        response.status(404).json({ message: "Commission not found." });
        return;
      }
      response.status(204).send();
    })
    .catch((error) => {
      console.error("Failed to delete the commission from the database.", error);
      response.status(500).json({ message: "Failed to delete commission." });
    });
});

export default router;
