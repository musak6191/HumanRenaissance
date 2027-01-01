import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { models, dependencies } = vi.hoisted(() => ({
  models: { artGroupArtist: {}, artScapeStroke: {} },
  dependencies: { radius: vi.fn(), distance: vi.fn(), isLand: vi.fn(), broadcast: vi.fn() },
}));

vi.mock("../prisma.js", () => ({ default: models }));
vi.mock("../socket.js", () => ({ broadcastArtScapeStroke: (...args) => dependencies.broadcast(...args) }));
vi.mock("../modules/artgroup/artscape/artscapeLandCheck.js", () => ({ isLandPoint: (...args) => dependencies.isLand(...args) }));
vi.mock("../modules/artgroup/artscape/artscapeTerritorialGrow.js", () => ({
  distanceMeters: (...args) => dependencies.distance(...args),
  getArtGroupTerritoryRadiusMeters: (...args) => dependencies.radius(...args),
}));

import router from "../routes/artscape.js";

function getRoute(method, path) {
  const layer = router.stack.find((entry) => entry.route?.path === path && entry.route.methods[method]);
  return layer.route.stack.map(({ handle }) => handle);
}

function mockResponse() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

async function run(stack, request) {
  const response = mockResponse();
  for (const handler of stack) await handler(request, response, () => {});
  return response;
}

const user = { userId: "artist-1", accountType: "artist" };
const memberGroup = { artGroup: { id: "group-1", artStyle: "Watercolor", homeLatitude: 52.52, homeLongitude: 13.405 } };
const bounds = { north: "53", south: "52", east: "14", west: "13" };
const validStroke = { points: [{ lat: 52.52, lng: 13.405 }], color: "#11aaff" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  dependencies.radius.mockResolvedValue(1000);
  dependencies.distance.mockReturnValue(10);
  dependencies.isLand.mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

describe("GET /artscape/location", () => {
  it("returns 400 when the user has no art group", async () => {
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(null);
    const response = await run(getRoute("get", "/artscape/location"), { user });
    expect(response.statusCode).toBe(400);
    expect(response.body.message).toMatch(/Join an art group/);
  });
  it("returns the art group's home area for a member", async () => {
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(memberGroup);
    const response = await run(getRoute("get", "/artscape/location"), { user });
    expect(response.body).toEqual({ artGroupId: "group-1", artStyle: "Watercolor", center: { lat: 52.52, lng: 13.405 }, radiusMeters: 1000 });
  });
  it("returns 500 for an unexpected lookup error", async () => {
    models.artGroupArtist.findUnique = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(getRoute("get", "/artscape/location"), { user })).statusCode).toBe(500);
  });
});

describe("GET /artscape/strokes", () => {
  it("rejects empty or invalid map bounds", async () => {
    models.artGroupArtist.findUnique = vi.fn();
    expect((await run(getRoute("get", "/artscape/strokes"), { user, query: {} })).statusCode).toBe(400);
    expect((await run(getRoute("get", "/artscape/strokes"), { user, query: { ...bounds, north: "-20", south: "20" } })).statusCode).toBe(400);
    expect(models.artGroupArtist.findUnique).not.toHaveBeenCalled();
  });
  it("loads strokes within valid map bounds", async () => {
    const createdAt = new Date("2026-01-01T00:00:00Z");
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(memberGroup);
    models.artScapeStroke.findMany = vi.fn().mockResolvedValue([{ id: "stroke-1", points: JSON.stringify(validStroke.points), color: "#11aaff", createdAt }]);
    const response = await run(getRoute("get", "/artscape/strokes"), { user, query: bounds });
    expect(response.body).toEqual({ strokes: [{ id: "stroke-1", points: validStroke.points, color: "#11aaff", createdAt }] });
    expect(models.artScapeStroke.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ artGroupId: "group-1", minLat: { lte: 53 }, maxLat: { gte: 52 } }) }));
  });
  it("returns empty strokes and handles a missing group", async () => {
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(memberGroup);
    models.artScapeStroke.findMany = vi.fn().mockResolvedValue([]);
    expect((await run(getRoute("get", "/artscape/strokes"), { user, query: bounds })).body).toEqual({ strokes: [] });
    models.artGroupArtist.findUnique.mockResolvedValue(null);
    expect((await run(getRoute("get", "/artscape/strokes"), { user, query: bounds })).statusCode).toBe(400);
  });
});

describe("POST /artscape/strokes", () => {
  it("rejects empty and malformed stroke payloads", async () => {
    models.artGroupArtist.findUnique = vi.fn();
    expect((await run(getRoute("post", "/artscape/strokes"), { user, body: {} })).statusCode).toBe(400);
    expect((await run(getRoute("post", "/artscape/strokes"), { user, body: { points: [{ lat: 100, lng: 0 }], color: "blue" } })).statusCode).toBe(400);
    expect(models.artGroupArtist.findUnique).not.toHaveBeenCalled();
  });
  it("saves, serializes, and broadcasts a valid stroke", async () => {
    const createdAt = new Date("2026-02-01T00:00:00Z");
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(memberGroup);
    models.artScapeStroke.create = vi.fn().mockResolvedValue({ id: "stroke-1", points: JSON.stringify(validStroke.points), color: validStroke.color, createdAt });
    const response = await run(getRoute("post", "/artscape/strokes"), { user, body: validStroke });
    expect(response.statusCode).toBe(201);
    expect(response.body.stroke).toEqual({ id: "stroke-1", points: validStroke.points, color: validStroke.color, createdAt });
    expect(dependencies.broadcast).toHaveBeenCalledWith(response.body.stroke);
  });
  it("rejects points outside the home radius, points over water, and missing-group input", async () => {
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(memberGroup);
    dependencies.distance.mockReturnValue(2000);
    expect((await run(getRoute("post", "/artscape/strokes"), { user, body: validStroke })).statusCode).toBe(400);
    dependencies.distance.mockReturnValue(10);
    dependencies.isLand.mockReturnValue(false);
    expect((await run(getRoute("post", "/artscape/strokes"), { user, body: validStroke })).body.message).toMatch(/on land/);
    models.artGroupArtist.findUnique.mockResolvedValue(null);
    expect((await run(getRoute("post", "/artscape/strokes"), { user, body: validStroke })).statusCode).toBe(400);
  });
});
