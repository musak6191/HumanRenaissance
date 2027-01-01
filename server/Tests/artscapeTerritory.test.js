import { expect, test } from "vitest";
import {
  baseTerritoryRadiusMeters,
  calculateTerritoryRadiusMeters,
  distanceMeters,
} from "../modules/artgroup/artscape/artscapeTerritorialGrow.js";

function groupAtDistance(distance, commissionCompletionCount = 0) {
  return {
    homeLatitude: 0,
    homeLongitude: (distance / 6371000) * (180 / Math.PI),
    commissionCompletionCount,
  };
}

test("adds 300 meters per completion credit without another territory nearby", () => {
  const radius = calculateTerritoryRadiusMeters(
    { homeLatitude: 0, homeLongitude: 0, commissionCompletionCount: 12 },
    [],
  );

  expect(radius).toBe(baseTerritoryRadiusMeters + 3600);
});

test("stops growth at the edge of another group's credited territory", () => {
  const artGroup = {
    homeLatitude: 0,
    homeLongitude: 0,
    commissionCompletionCount: 100,
  };
  const otherArtGroup = groupAtDistance(40000, 20);

  expect(calculateTerritoryRadiusMeters(artGroup, [otherArtGroup])).toBeCloseTo(
    19000,
    6,
  );
});

test("keeps the existing base radius when groups' base territories already overlap", () => {
  const radius = calculateTerritoryRadiusMeters(
    { homeLatitude: 0, homeLongitude: 0, commissionCompletionCount: 100 },
    [groupAtDistance(20000)],
  );

  expect(radius).toBe(baseTerritoryRadiusMeters);
});

test("measures territorial boundaries across longitude", () => {
  const distance = 32000;
  const point = groupAtDistance(distance);
  expect(
    distanceMeters(
      { lat: 0, lng: 0 },
      { lat: point.homeLatitude, lng: point.homeLongitude },
    ),
  ).toBeCloseTo(distance, 2);
});
