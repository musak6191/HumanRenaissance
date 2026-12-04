import { randomUUID } from "node:crypto";
import express from "express";
import prisma from "../prisma.js";
import { broadcastArtScapeStroke } from "../socket.js";

const router = express.Router();
const radiusMeters = 15000;
const earthRadiusMeters = 6371000;
const locationCache = new Map();
let geocodeQueue = Promise.resolve();
let lastGeocodeAt = 0;

function distanceMeters(first, second) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDifference = radians(second.lat - first.lat);
  const longitudeDifference = radians(second.lng - first.lng);
  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(first.lat)) *
      Math.cos(radians(second.lat)) *
      Math.sin(longitudeDifference / 2) ** 2;
  const boundedA = Math.min(1, Math.max(0, a));
  return (
    earthRadiusMeters *
    2 *
    Math.atan2(Math.sqrt(boundedA), Math.sqrt(1 - boundedA))
  );
}

async function getProfile(user) {
  const model = user.accountType === "artist" ? prisma.artist : prisma.commissioner;
  const profile = await model.findUnique({
    where: { id: user.userId },
    select: { city: true, country: true },
  });
  if (!profile?.city?.trim() || !profile?.country?.trim()) {
    const error = new Error("Add your city and country to your profile to use Artscape.");
    error.status = 400;
    throw error;
  }
  return {
    city: profile.city.trim(),
    country: profile.country.trim(),
  };
}

async function geocodeLocation({ city, country }) {
  const key = `${city.toLocaleLowerCase()}|${country.toLocaleLowerCase()}`;
  if (locationCache.has(key)) return locationCache.get(key);

  const geocodeRequest = geocodeQueue.then(async () => {
    const wait = Math.max(0, 1000 - (Date.now() - lastGeocodeAt));
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastGeocodeAt = Date.now();

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("city", city);
    url.searchParams.set("country", country);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    const response = await fetch(url, {
      headers: { "User-Agent": "HumanRenaissance/1.0 (Artscape map)" },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      throw new Error("The location service could not find your profile city.");
    }
    const results = await response.json();
    const latitude = Number(results[0]?.lat);
    const longitude = Number(results[0]?.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      const error = new Error("Your profile city could not be found on the map.");
      error.status = 400;
      throw error;
    }
    return { lat: latitude, lng: longitude };
  });
  locationCache.set(key, geocodeRequest);
  geocodeQueue = geocodeRequest.catch(() => {});

  try {
    const center = await geocodeRequest;
    locationCache.set(key, center);
    return center;
  } catch (error) {
    locationCache.delete(key);
    if (error.status) throw error;
    console.error("Failed to locate the Artscape profile city.", error);
    const serviceError = new Error("The location service is temporarily unavailable.");
    serviceError.status = 503;
    throw serviceError;
  }
}

async function getHomeArea(user) {
  const profileLocation = await getProfile(user);
  const center = await geocodeLocation(profileLocation);
  return { ...profileLocation, center, radiusMeters };
}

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

function serializeStroke(stroke) {
  return {
    id: stroke.id,
    points: JSON.parse(stroke.points),
    color: stroke.color,
    createdAt: stroke.createdAt,
  };
}

router.get("/artscape/location", async (request, response) => {
  try {
    response.json(await getHomeArea(request.user));
  } catch (error) {
    if (error.status) {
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

  const longitudeWhere =
    bounds.west <= bounds.east
      ? {
          minLon: { lte: bounds.east },
          maxLon: { gte: bounds.west },
        }
      : {
          OR: [
            { minLon: { lte: bounds.east } },
            { maxLon: { gte: bounds.west } },
          ],
        };
  try {
    const strokes = await prisma.artScapeStroke.findMany({
      where: {
        minLat: { lte: bounds.north },
        maxLat: { gte: bounds.south },
        ...longitudeWhere,
      },
      orderBy: { createdAt: "asc" },
    });
    response.json({ strokes: strokes.map(serializeStroke) });
  } catch (error) {
    console.error("Failed to load Artscape strokes.", error);
    response.status(500).json({ message: "Failed to load shared artwork." });
  }
});

router.post("/artscape/strokes", async (request, response) => {
  const { points, color } = request.body;
  if (
    !Array.isArray(points) ||
    points.length < 1 ||
    points.length > 10000 ||
    points.some(
      (point) =>
        !point ||
        !Number.isFinite(point.lat) ||
        !Number.isFinite(point.lng) ||
        point.lat < -90 ||
        point.lat > 90 ||
        point.lng < -180 ||
        point.lng > 180,
    ) ||
    typeof color !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(color)
  ) {
    response.status(400).json({ message: "The stroke data is invalid." });
    return;
  }

  try {
    const homeArea = await getHomeArea(request.user);
    if (
      points.some((point) => distanceMeters(homeArea.center, point) > homeArea.radiusMeters)
    ) {
      response.status(400).json({
        message: "Strokes must stay within 15 km of your profile city.",
      });
      return;
    }

    const stroke = await prisma.artScapeStroke.create({
      data: {
        id: randomUUID(),
        authorId: request.user.userId,
        points: JSON.stringify(points),
        color,
        minLat: Math.min(...points.map(({ lat }) => lat)),
        maxLat: Math.max(...points.map(({ lat }) => lat)),
        minLon: Math.min(...points.map(({ lng }) => lng)),
        maxLon: Math.max(...points.map(({ lng }) => lng)),
      },
    });
    const result = serializeStroke(stroke);
    broadcastArtScapeStroke(result);
    response.status(201).json({ stroke: result });
  } catch (error) {
    if (error.status) {
      response.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Failed to save an Artscape stroke.", error);
    response.status(500).json({ message: "Failed to save your stroke." });
  }
});

export default router;
