import express from "express";
import { requireAccountType } from "../middleware/accountType.js";
import { createCommissioner, deleteCommissioner, getAllCommissioner, getCommissioner, updateCommissioner } from "../modules/myProfile/commissioner.service.js";

const router = express.Router();
const commissionerOnly = requireAccountType("commissioner");

router.get("/commissioner", async (request, response) => {
  try {
    response.json(await getAllCommissioner(request.body, request.user.userId));
  } catch (error) {
    console.error("Failed to load commissioners from the database.", error);
    response.status(500).json({ message: "Failed to load commissioners." });
  }
});

router.get("/commissioner/:id", async (request, response) => {
  try {
    response.json(
      await getCommissioner(
        { ...request.body, id: request.params.id },
        request.user.userId,
      ),
    );
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load the commissioner from the database.", error);
    response.status(500).json({ message: "Failed to load commissioner." });
  }
});

router.post("/commissioner", commissionerOnly, async (request, response) => {
  try {
    response.status(201).json(await createCommissioner(request.body, request.user.userId));
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to create the commissioner in the database.", error);
    response.status(500).json({ message: "Failed to create commissioner." });
  }
});

router.put("/commissioner/:id", commissionerOnly, async (request, response) => {
  try {
    response.json(
      await updateCommissioner(
        { ...request.body, id: request.params.id },
        request.user.userId,
      ),
    );
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to update the commissioner in the database.", error);
    response.status(500).json({ message: "Failed to update commissioner." });
  }
});

router.delete("/commissioner/:id", commissionerOnly, async (request, response) => {
  try {
    await deleteCommissioner(
      { ...request.body, id: request.params.id },
      request.user.userId,
    );
    response.status(204).send();
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to delete the commissioner from the database.", error);
    response.status(500).json({ message: "Failed to delete commissioner." });
  }
});

export default router;
