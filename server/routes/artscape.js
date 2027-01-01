import express from "express";
import {
  createArtScapeStroke,
  getArtScapeHomeArea,
  getArtScapeStrokes,
} from "../modules/artgroup/artscape/artscape.service.js";

const router = express.Router();

function parseBounds(query) {
  const bounds = {
    north: Number(query.north),
    south: Number(query.south),
    east: Number(query.east),
    west: Number(query.west),
  };
  if (
    Object.values(bounds).some((value) => !Number.isFinite(value)) ||
    bounds.north < bounds.south ||
    bounds.north > 90 ||
    bounds.south < -90 ||
    bounds.east < -540 ||
    bounds.east > 540 ||
    bounds.west < -540 ||
    bounds.west > 540
  ) {
    return null;
  }
  return bounds;
}

function isValidStroke({ points, color }) {
  return (
    Array.isArray(points) &&
    points.length >= 1 &&
    points.length <= 10000 &&
    !points.some(
      (point) =>
        !point ||
        !Number.isFinite(point.lat) ||
        !Number.isFinite(point.lng) ||
        point.lat < -90 ||
        point.lat > 90 ||
        point.lng < -180 ||
        point.lng > 180,
    ) &&
    typeof color === "string" &&
    /^#[0-9a-f]{6}$/i.test(color)
  );
}

router.get("/artscape/location", async (request, response) => {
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

router.get("/artscape/strokes", async (request, response) => {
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

router.post("/artscape/strokes", async (request, response) => {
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
