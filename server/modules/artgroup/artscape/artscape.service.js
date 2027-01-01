import { randomUUID } from "node:crypto";
import prisma from "../../../prisma.js";
import { broadcastArtScapeStroke } from "../../../socket.js";
import { isLandPoint } from "./artscapeLandCheck.js";
import {
  distanceMeters,
  getArtGroupTerritoryRadiusMeters,
} from "./artscapeTerritorialGrow.js";

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

async function getArtGroup(user) {
  const membership = await prisma.artGroupArtist.findUnique({
    where: { artistId: user.userId },
    select: {
      artGroup: {
        select: {
          id: true,
          artStyle: true,
          homeLatitude: true,
          homeLongitude: true,
        },
      },
    },
  });
  if (!membership) {
    throw badRequest("Join an art group to use Artscape.");
  }
  return membership.artGroup;
}

async function getHomeArea(user) {
  const artGroup = await getArtGroup(user);
  return {
    artGroupId: artGroup.id,
    artStyle: artGroup.artStyle,
    center: { lat: artGroup.homeLatitude, lng: artGroup.homeLongitude },
    radiusMeters: await getArtGroupTerritoryRadiusMeters(prisma, artGroup.id),
  };
}

function serializeStroke(stroke) {
  return {
    id: stroke.id,
    points: JSON.parse(stroke.points),
    color: stroke.color,
    createdAt: stroke.createdAt,
  };
}

export async function getArtScapeHomeArea(user) {
  return getHomeArea(user);
}

export async function getArtScapeStrokes(user, bounds) {
  const artGroup = await getArtGroup(user);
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
  const strokes = await prisma.artScapeStroke.findMany({
    where: {
      artGroupId: artGroup.id,
      minLat: { lte: bounds.north },
      maxLat: { gte: bounds.south },
      ...longitudeWhere,
    },
    orderBy: { createdAt: "asc" },
  });
  return strokes.map(serializeStroke);
}

export async function createArtScapeStroke(user, points, color) {
  const homeArea = await getHomeArea(user);
  if (
    points.some((point) => distanceMeters(homeArea.center, point) > homeArea.radiusMeters)
  ) {
    throw badRequest(
      `Strokes must stay within ${(homeArea.radiusMeters / 1000).toFixed(1)} km of your art group's home location.`,
    );
  }
  if (points.some((point) => !isLandPoint(point))) {
    throw badRequest("Every stroke point must be on land.");
  }

  const stroke = await prisma.artScapeStroke.create({
    data: {
      id: randomUUID(),
      artGroupId: homeArea.artGroupId,
      authorId: user.userId,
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
  return result;
}
