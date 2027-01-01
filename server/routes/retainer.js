import express from "express";
import { requireAccountType } from "../middleware/accountType.js";
import {
  approveRetainer,
  CommissionServiceError,
  cancelRetainer,
  createRetainer,
  listArtGroupRetainers,
  listCommissionerRetainers,
  listPendingRetainerOffers,
  respondToRetainerOffer,
  updateRetainer,
} from "../modules/retainer/retainer.service.js";

const router = express.Router();
const commissionerOnly = requireAccountType("commissioner");
const artistOnly = requireAccountType("artist");

function respondWithServiceError(response, error, operation) {
  if (error instanceof CommissionServiceError) {
    response.status(error.status).json({ message: error.message });
    return;
  }
  console.error(operation, error);
  response.status(500).json({ message: "Failed to process retainer request." });
}

router.get("/retainers", commissionerOnly, async (request, response) => {
  try {
    response.json(await listCommissionerRetainers(request.user.userId));
  } catch (error) {
    respondWithServiceError(
      response,
      error,
      "Failed to load commissioner retainers.",
    );
  }
});

router.get("/retainers/artgroup", artistOnly, async (request, response) => {
  try {
    response.json(await listArtGroupRetainers(request.user.userId));
  } catch (error) {
    respondWithServiceError(response, error, "Failed to load art-group retainers.");
  }
});

router.get("/retainers/offers", artistOnly, async (request, response) => {
  try {
    response.json(await listPendingRetainerOffers(request.user.userId));
  } catch (error) {
    respondWithServiceError(response, error, "Failed to load retainer offers.");
  }
});

router.post("/retainers", commissionerOnly, async (request, response) => {
  try {
    const retainer = await createRetainer(request.user.userId, request.body || {});
    response.status(201).json(retainer);
  } catch (error) {
    respondWithServiceError(response, error, "Failed to create retainer.");
  }
});

router.post("/retainers/:id/cancel", async (request, response) => {
  if (!["commissioner", "artist"].includes(request.user.accountType)) {
    response.status(403).json({ message: "This account cannot access this resource." });
    return;
  }

  try {
    response.json(
      await cancelRetainer(request.user.userId, request.params.id),
    );
  } catch (error) {
    respondWithServiceError(response, error, "Failed to cancel retainer.");
  }
});

router.post("/retainers/:id/approve", artistOnly, async (request, response) => {
  try {
    response.json(
      await approveRetainer(request.user.userId, request.params.id),
    );
  } catch (error) {
    respondWithServiceError(response, error, "Failed to approve retainer.");
  }
});

router.patch("/retainers/:id", commissionerOnly, async (request, response) => {
  try {
    const retainer = await updateRetainer(
      request.user.userId,
      request.params.id,
      request.body || {},
    );
    response.json(retainer);
  } catch (error) {
    respondWithServiceError(response, error, "Failed to update retainer.");
  }
});

router.post(
  "/retainers/:id/cycles/:cycleId/accept",
  artistOnly,
  async (request, response) => {
    try {
      const result = await respondToRetainerOffer(
        request.params.id,
        request.params.cycleId,
        request.user.userId,
        "accept",
      );
      if (result.outcome === "reassigned") {
        response.status(409).json({
          message: "You are no longer a member of this art group; the offer was reassigned.",
          ...result,
        });
        return;
      }
      response.status(201).json(result);
    } catch (error) {
      respondWithServiceError(response, error, "Failed to accept retainer offer.");
    }
  },
);

router.post(
  "/retainers/:id/cycles/:cycleId/decline",
  artistOnly,
  async (request, response) => {
    try {
      const result = await respondToRetainerOffer(
        request.params.id,
        request.params.cycleId,
        request.user.userId,
        "decline",
      );
      if (result.outcome === "reassigned") {
        response.status(409).json({
          message: "You are no longer a member of this art group; the offer was reassigned.",
          ...result,
        });
        return;
      }
      response.json(result);
    } catch (error) {
      respondWithServiceError(response, error, "Failed to decline retainer offer.");
    }
  },
);

export default router;
