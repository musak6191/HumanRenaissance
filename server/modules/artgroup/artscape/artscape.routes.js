import express from "express";
import {
  createArtScapeStroke,
  getArtScapeHomeArea,
  getArtScapeStrokes,
  isValidStroke,
  parseBounds,
} from "./artscape.service.js";

const router = express.Router();

router.get("/location", async (request, response) => {
  try {
    response.json(await getArtScapeHomeArea(request.user));
  } catch (error) {
    if (error?.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load the Artscape home area.", error);
    response.status(500).json({ message: "Failed to load your Artscape home area." });
  }
});

router.get("/strokes", async (request, response) => {
  const bounds = parseBounds(request.query);
  if (!bounds) {
    response.status(400).json({ message: "Valid map bounds are required." });
    return;
  }

  try {
    const strokes = await getArtScapeStrokes(request.user, bounds);
    response.json({ strokes });
  } catch (error) {
    if (error?.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to load Artscape strokes.", error);
    response.status(500).json({ message: "Failed to load shared artwork." });
  }
});

router.post("/strokes", async (request, response) => {
  const { points, color } = request.body;
  if (!isValidStroke({ points, color })) {
    response.status(400).json({ message: "The stroke data is invalid." });
    return;
  }

  try {
    const stroke = await createArtScapeStroke(request.user, points, color);
    response.status(201).json({ stroke });
  } catch (error) {
    if (error?.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to save an Artscape stroke.", error);
    response.status(500).json({ message: "Failed to save your stroke." });
  }
});

export default router;
