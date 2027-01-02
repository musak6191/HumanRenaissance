import express from "express";
import { requireAccountType } from "../../middleware/accountType.js";
import { applyCommission, closeCommission, createCommission, createTaskCommission, declineApplicant, deleteCommission, deleteTaskCommission, getArtgroupOfComissionArtists, getSpecificCommission, listCommissions, listTaskCommission, updateCommission, updateTaskCommission } from "./commission.service.js";

const router = express.Router();
const commissionerOnly = requireAccountType("commissioner");
const artistOnly = requireAccountType("artist");
router.get("/:id/tasks", async (request, response) => {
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

router.post("/:id/tasks", async (request, response) => {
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

router.put("/:id/tasks/:taskId", async (request, response) => {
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

router.delete("/:id/tasks/:taskId", async (request, response) => {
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

router.post("/:id/close", commissionerOnly, async (request, response) => {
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

router.get("/", async (request, response) => {
  try {
    response.json(await listCommissions({ accountType: request.user.accountType }, request.user.userId));
  } catch (error) {
    console.error("Failed to load commissions from the database.", error);
    response.status(500).json({ message: "Failed to load commissions." });
  }
});

router.get("/artgroup", artistOnly, async (request, response) => {
  try {
    response.json(await getArtgroupOfComissionArtists({}, request.user.userId));
  } catch (error) {
    console.error("Failed to load art-group commissions from the database.", error);
    response.status(500).json({ message: "Failed to load art-group commissions." });
  }
});

router.get("/:id", async (request, response) => {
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

router.post("/:id/apply", artistOnly, async (request, response) => {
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
  "/:id/applicants/:artistId/decline",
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

router.post("/", commissionerOnly, async (request, response) => {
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

router.put("/:id", commissionerOnly, async (request, response) => {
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

router.delete("/:id", commissionerOnly, async (request, response) => {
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
