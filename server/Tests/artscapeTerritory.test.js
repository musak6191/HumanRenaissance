import assert from "node:assert/strict";
import test from "node:test";
import {
  baseTerritoryRadiusMeters,
  calculateTerritoryRadiusMeters,
  distanceMeters,
} from "../services/artscapeTerritory.js";

function groupAtDistance(distance, commissionCompletionCount = 0) {
  return {
    homeLatitude: 0,
    homeLongitude: (distance / 6371000) * (180 / Math.PI),
    commissionCompletionCount,
  };
}

test("adds 100 meters per completion credit without another territory nearby", () => {
  const radius = calculateTerritoryRadiusMeters(
    { homeLatitude: 0, homeLongitude: 0, commissionCompletionCount: 12 },
    [],
  );

  assert.equal(radius, baseTerritoryRadiusMeters + 1200);
});

test("stops growth at the edge of another group's credited territory", () => {
  const artGroup = {
    homeLatitude: 0,
    homeLongitude: 0,
    commissionCompletionCount: 100,
  };
  const otherArtGroup = groupAtDistance(40000, 20);

  assert.ok(
    Math.abs(calculateTerritoryRadiusMeters(artGroup, [otherArtGroup]) - 23000) <
      1e-6,
  );
});

test("keeps the existing base radius when groups' base territories already overlap", () => {
  const radius = calculateTerritoryRadiusMeters(
    { homeLatitude: 0, homeLongitude: 0, commissionCompletionCount: 100 },
    [groupAtDistance(20000)],
  );

  assert.equal(radius, baseTerritoryRadiusMeters);
});

test("measures territorial boundaries across longitude", () => {
  const distance = 32000;
  const point = groupAtDistance(distance);
  assert.ok(
    Math.abs(
      distanceMeters(
        { lat: 0, lng: 0 },
        { lat: point.homeLatitude, lng: point.homeLongitude },
      ) - distance,
    ) < 0.01,
  );
});
