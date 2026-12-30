import express from "express";
import { randomUUID } from "node:crypto";
import prisma from "../prisma.js";
import { requireAccountType } from "../middleware/accountType.js";
import { ensureCommissionChat } from "../services/commissionService.js";
import { activeCommissionWhere } from "../modules/commission/chat.service.js";
import { applyCommission, closeCommission, createCommission, createTaskCommission, declineApplicant, deleteCommission, deleteTaskCommission, getArtgroupOfComissionArtists, getSpecificCommission, listCommissions, listTaskCommission, updateCommission, updateTaskCommission } from "../modules/commission/commission.service.js";
import { createCommission } from "../modules/commission/commission.service.js";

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
  try {
    const tasks = await listTaskCommission({ ...request.body, id: request.params.id, accountType: request.user.accountType }, request.user.userId);
    response.json(tasks);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load commission tasks from the database.", error);
    response.status(500).json({ message: "Failed to load commission tasks." });
  }
});

router.post("/commission/:id/tasks", async (request, response) => {
  try {
    const task = await createTaskCommission({ ...request.body, id: request.params.id, accountType: request.user.accountType }, request.user.userId);
    response.status(201).json(task);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to create a commission task.", error);
    response.status(500).json({ message: "Failed to create commission task." });
  }
});

router.put("/commission/:id/tasks/:taskId", async (request, response) => {
  try {
    const updatedTask = await updateTaskCommission({ ...request.body, id: request.params.id, taskId: request.params.taskId, accountType: request.user.accountType }, request.user.userId);
    response.json(updatedTask);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to update a commission task.", error);
    response.status(500).json({ message: "Failed to update commission task." });
  }
});

router.delete("/commission/:id/tasks/:taskId", async (request, response) => {
  try {
    await deleteTaskCommission({ ...request.body, id: request.params.id, taskId: request.params.taskId, accountType: request.user.accountType }, request.user.userId);
    response.status(204).send();
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to delete a commission task.", error);
    response.status(500).json({ message: "Failed to delete commission task." });
  }
});

router.post("/commission/:id/close", commissionerOnly, async (request, response) => {
  try {
    await closeCommission({ id: request.params.id }, request.user.userId);
    response.status(204).send();
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to close the commission.", error);
    response.status(500).json({ message: "Failed to close commission." });
  }
});

router.get(["/commission", "/commissions"], async (request, response) => {
  try {
    response.json(await listCommissions({ accountType: request.user.accountType }, request.user.userId));
  } catch (error) {
    console.error("Failed to load commissions from the database.", error);
    response.status(500).json({ message: "Failed to load commissions." });
  }
});

router.get("/commission/artgroup", artistOnly, async (request, response) => {
  try {
    response.json(await getArtgroupOfComissionArtists({}, request.user.userId));
  } catch (error) {
    console.error("Failed to load art-group commissions from the database.", error);
    response.status(500).json({ message: "Failed to load art-group commissions." });
  }
});

router.get("/commission/:id", async (request, response) => {
  try {
    const commission = await getSpecificCommission({ ...request.body, id: request.params.id, accountType: request.user.accountType }, request.user.userId);
    response.json(commission);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load the commission from the database.", error);
    response.status(500).json({ message: "Failed to load commission." });
  }
});

router.post("/commission/:id/apply", artistOnly, async (request, response) => {
  try {
    const result = await applyCommission({ ...request.body, id: request.params.id }, request.user.userId);
    response.status(201).json(result);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to submit the artist application.", error);
    response.status(500).json({ message: "Failed to send portfolio." });
  }
});

router.post(
  "/commission/:id/applicants/:artistId/decline",
  commissionerOnly,
  async (request, response) => {
    try {
      const result = await declineApplicant({ ...request.body, id: request.params.id, artistId: request.params.artistId }, request.user.userId);
      response.json(result);
    } catch (error) {
      if (error.status) {
        response.status(error.status).json({ message: error.message });
        return;
      }
      console.error("Failed to decline the commission applicant.", error);
      response.status(500).json({ message: "Failed to decline applicant." });
    }
  },
);

router.post(["/commission", "/commissions"], commissionerOnly, async (request, response) => {
  try {
    const commission = await createCommission(request.body, request.user.userId);
    response.status(201).json(commission);
  } catch (error) {
    if (error.status === 400) {
      response.status(400).json({ message: error.message });
      return;
    }
    console.error("Failed to create the commission in the database.", error);
    response.status(500).json({ message: "Failed to create commission." });
  }
});

router.put("/commission/:id", commissionerOnly, async (request, response) => {
  try {
    const commission = await updateCommission({ ...request.body, id: request.params.id }, request.user.userId);
    response.json(commission);
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to update the commission in the database.", error);
    response.status(500).json({ message: "Failed to update commission." });
  }
});

router.delete("/commission/:id", commissionerOnly, async (request, response) => {
  try {
    await deleteCommission({ id: request.params.id }, request.user.userId);
    response.status(204).send();
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to delete the commission from the database.", error);
    response.status(500).json({ message: "Failed to delete commission." });
  }
});

export default router;
