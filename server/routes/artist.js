import express from "express";
import { requireAccountType } from "../middleware/accountType.js";
import { createArtist, deleteArtist, getAllArtist, getArtist, updateArtist } from "../modules/myProfile/artist.service.js";

const router = express.Router();
const artistOnly = requireAccountType("artist");

router.get("/artist", async (request, response) => {
  try {
    response.json(await getAllArtist(request.body, request.user.userId));
  } catch (error) {
    console.error("Failed to load artists from the database.", error);
    response.status(500).json({ message: "Failed to load artists." });
  }
});

router.get("/artist/:id", async (request, response) => {
  try {
    response.json(
      await getArtist(
        { ...request.body, id: request.params.id },
        request.user.userId,
      ),
    );
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load the artist from the database.", error);
    response.status(500).json({ message: "Failed to load artist." });
  }
});

router.post("/artist", artistOnly, async (request, response) => {
  try {
    response.status(201).json(await createArtist(request.body, request.user.userId));
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to create the artist in the database.", error);
    response.status(500).json({ message: "Failed to create artist." });
  }
});

router.put("/artist/:id", artistOnly, async (request, response) => {
  try {
    response.json(
      await updateArtist(
        { ...request.body, id: request.params.id },
        request.user.userId,
      ),
    );
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to update the artist in the database.", error);
    response.status(500).json({ message: "Failed to update artist." });
  }
});

router.delete("/artist/:id", artistOnly, async (request, response) => {
  try {
    await deleteArtist(
      { ...request.body, id: request.params.id },
      request.user.userId,
    );
    response.status(204).send();
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to delete the artist from the database.", error);
    response.status(500).json({ message: "Failed to delete artist." });
  }
});

export default router;
