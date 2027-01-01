import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { models } = vi.hoisted(() => ({
  models: {
    artGroup: {},
    artGroupArtist: {},
    artist: {},
    artGroupJoinRequest: {},
    artGroupWar: {},
    artGroupActiveWar: {},
    commissionCompletionCredit: {},
    transaction: vi.fn(),
  },
}));

vi.mock("../prisma.js", () => ({ default: models }));
vi.mock("../middleware/accountType.js", () => ({
  requireAccountType: () => (request, response, next) => next(),
}));
vi.mock("../modules/artgroup/artscape/artscapeLandCheck.js", () => ({
  getRandomLandLocation: () => ({ latitude: 52.52, longitude: 13.405 }),
}));
vi.mock("../modules/artgroup/artscape/artscapeTerritorialGrow.js", () => ({
  getArtGroupTerritoryRadiusMeters: () => 1000,
}));

import router from "../routes/artgroup.js";
import { settleExpiredWars } from "../modules/artgroup/artgroup.service.js";

function route(method, path) {
  const layer = router.stack.find((entry) => entry.route?.path === path && entry.route.methods[method]);
  return layer.route.stack.map(({ handle }) => handle);
}

async function run(stack, request, response = mockResponse()) {
  let index = 0;
  const next = async () => {
    const handler = stack[index++];
    if (handler) await handler(request, response, next);
  };
  await next();
  return response;
}

function mockResponse() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
}

const user = { userId: "artist-1", accountType: "artist" };
const valid = { artStyle: "Watercolor", interests: ["Nature"], artistIds: [], visibility: "public" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const model of Object.values(models)) {
    if (typeof model === "object" && model !== null) {
      for (const key of Object.keys(model)) delete model[key];
    }
  }
});
afterEach(() => vi.restoreAllMocks());

describe("GET /artgroup", () => {
  it("returns an empty list for empty database results", async () => {
    models.artGroup.findMany = vi.fn().mockResolvedValue([]);
    const response = await run(route("get", "/artgroup"), { user });
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual([]);
  });
  it("returns groups while omitting board fields", async () => {
    models.artGroup.findMany = vi.fn().mockResolvedValue([{ id: "g1", artboard: "private", membersCanEditBoard: true }]);
    const response = await run(route("get", "/artgroup"), { user });
    expect(response.body).toEqual([{ id: "g1" }]);
  });
  it("returns 500 on a database error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    models.artGroup.findMany = vi.fn().mockRejectedValue(new Error("db"));
    const response = await run(route("get", "/artgroup"), { user });
    expect(response.statusCode).toBe(500);
  });
});

describe("POST /artgroup", () => {
  it("rejects empty input", async () => {
    const response = await run(route("post", "/artgroup"), { user, body: {} });
    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({ message: "An artStyle is required." });
  });
  it("rejects incorrectly shaped input", async () => {
    const response = await run(route("post", "/artgroup"), { user, body: { ...valid, interests: "Nature" } });
    expect(response.statusCode).toBe(400);
    expect(response.body.message).toMatch(/Provide valid interests/);
  });
  it("creates a group for correct input", async () => {
    models.artGroup.findMany = vi.fn().mockResolvedValue([]);
    models.artist.findMany = vi.fn().mockResolvedValue([{ id: "artist-1" }]);
    models.artGroupArtist.findMany = vi.fn().mockResolvedValue([]);
    models.artGroup.create = vi.fn().mockResolvedValue({ id: "g1", artStyle: "Watercolor" });
    const response = await run(route("post", "/artgroup"), { user, body: valid });
    expect(response.statusCode).toBe(201);
    expect(response.body).toEqual({ id: "g1", artStyle: "Watercolor" });
    expect(models.artGroup.create).toHaveBeenCalledOnce();
  });
  it("rejects duplicate styles and missing artists", async () => {
    models.artGroup.findMany = vi.fn().mockResolvedValue([{ artStyle: "watercolor" }]);
    expect((await run(route("post", "/artgroup"), { user, body: valid })).statusCode).toBe(409);
    models.artGroup.findMany.mockResolvedValue([]);
    models.artist.findMany = vi.fn().mockResolvedValue([]);
    const missing = await run(route("post", "/artgroup"), { user, body: valid });
    expect(missing.statusCode).toBe(400);
    expect(missing.body.message).toMatch(/artist profile/);
  });
});

describe("PUT /artgroup/:id", () => {
  it("rejects empty input", async () => {
    const response = await run(route("put", "/artgroup/:id"), { user, params: { id: "g1" }, body: {} });
    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({ message: "An artStyle is required." });
  });
  it("rejects incorrectly shaped input", async () => {
    const response = await run(route("put", "/artgroup/:id"), { user, params: { id: "g1" }, body: { ...valid, artistIds: "artist-2" } });
    expect(response.statusCode).toBe(400);
    expect(response.body.message).toMatch(/Provide valid artStyle/);
  });
  it("updates a group for correct input", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g1" });
    models.artist.findMany = vi.fn().mockResolvedValue([{ id: "artist-2" }]);
    models.artGroup.findMany = vi.fn().mockResolvedValue([]);
    models.artGroupArtist.findMany = vi.fn().mockResolvedValue([]);
    models.artGroup.update = vi.fn().mockResolvedValue({ id: "g1", artStyle: "Watercolor" });
    const response = await run(route("put", "/artgroup/:id"), { user, params: { id: "g1" }, body: { ...valid, artistIds: ["artist-2"] } });
    expect(response.statusCode).toBe(200);
    expect(response.body.artStyle).toBe("Watercolor");
    expect(models.artGroup.update).toHaveBeenCalledOnce();
  });
  it("rejects missing group members and an art style already in use", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g1" });
    models.artist.findMany = vi.fn().mockResolvedValue([]);
    const missingArtist = await run(route("put", "/artgroup/:id"), { user, params: { id: "g1" }, body: { ...valid, artistIds: ["artist-2"] } });
    expect(missingArtist.statusCode).toBe(400);
    models.artist.findMany.mockResolvedValue([{ id: "artist-2" }]);
    models.artGroup.findMany = vi.fn().mockResolvedValue([{ artStyle: "watercolor" }]);
    const duplicateStyle = await run(route("put", "/artgroup/:id"), { user, params: { id: "g1" }, body: { ...valid, artistIds: ["artist-2"] } });
    expect(duplicateStyle.statusCode).toBe(400);
    expect(duplicateStyle.body.message).toMatch(/already in use/);
  });
  it("returns conflict when the database rejects a duplicate group", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g1" });
    models.artist.findMany = vi.fn().mockResolvedValue([]);
    models.artGroup.findMany = vi.fn().mockResolvedValue([]);
    models.artGroupArtist.findMany = vi.fn().mockResolvedValue([]);
    models.artGroup.update = vi.fn().mockRejectedValue({ code: "P2002" });
    const response = await run(route("put", "/artgroup/:id"), { user, params: { id: "g1" }, body: valid });
    expect(response.statusCode).toBe(409);
    expect(response.body.message).toMatch(/conflicts with an existing group/);
  });
});

describe("DELETE /artgroup/:id", () => {
  it("rejects an empty id", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue(null);
    const response = await run(route("delete", "/artgroup/:id"), { user, params: { id: "" } });
    expect(response.statusCode).toBe(404);
  });
  it("returns 404 for an unknown group", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue(null);
    const response = await run(route("delete", "/artgroup/:id"), { user, params: { id: "missing" } });
    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Art group not found." });
  });
  it("deletes an existing group", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g1" });
    models.artGroup.delete = vi.fn().mockResolvedValue({ id: "g1" });
    const response = await run(route("delete", "/artgroup/:id"), { user, params: { id: "g1" } });
    expect(response.statusCode).toBe(204);
    expect(models.artGroup.delete).toHaveBeenCalledWith({ where: { id: "g1" } });
  });
  it("returns 500 when deletion fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g1" });
    models.artGroup.delete = vi.fn().mockRejectedValue(new Error("db"));
    const response = await run(route("delete", "/artgroup/:id"), { user, params: { id: "g1" } });
    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to delete art group." });
  });
});

describe("remaining art group routes", () => {
  it("validates joinable pagination and returns an empty page", async () => {
    const invalid = await run(route("get", "/artgroup/joinable"), { user, query: { take: "0" } });
    expect(invalid.statusCode).toBe(400);
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(null);
    models.artGroup.findMany = vi.fn().mockResolvedValue([]);
    const validPage = await run(route("get", "/artgroup/joinable"), { user, query: {} });
    expect(validPage.body).toEqual({ artGroups: [], hasMore: false, nextCursor: null, alreadyMember: false });
    models.artGroupArtist.findUnique.mockResolvedValue({ artGroupId: "g1" });
    expect((await run(route("get", "/artgroup/joinable"), { user, query: {} })).body.alreadyMember).toBe(true);
    models.artGroupArtist.findUnique.mockResolvedValue(null);
    models.artGroup.findMany.mockResolvedValue([{ id: "g1" }, { id: "g2" }]);
    const more = await run(route("get", "/artgroup/joinable"), { user, query: { take: "1", cursor: '{"id":"a"}' } });
    expect(more.body).toMatchObject({ hasMore: true, nextCursor: '{"id":"g1"}' });
    expect((await run(route("get", "/artgroup/joinable"), { user, query: { cursor: "bad" } })).statusCode).toBe(400);
  });

  it("returns empty/current group and administration responses", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue(null);
    expect((await run(route("get", "/artgroup/mine"), { user })).body).toEqual({ artGroup: null });
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(null);
    expect((await run(route("get", "/artgroup/administration"), { user })).body).toEqual({ artGroup: null });
    models.artGroup.findFirst.mockResolvedValue({ id: "g1", artists: [], radiusMeters: 1 });
    expect((await run(route("get", "/artgroup/mine"), { user })).body.artGroup.id).toBe("g1");
    models.artGroupArtist.findUnique.mockResolvedValue({ artGroupId: "g1" });
    models.artGroup.findUnique = vi.fn().mockResolvedValue({ id: "g1", ownerId: user.userId, visibility: "invitation" });
    models.artGroupJoinRequest.findMany = vi.fn().mockResolvedValue([{ artistId: "artist-2" }]);
    expect((await run(route("get", "/artgroup/administration"), { user })).body.joinRequests).toHaveLength(1);
  });

  it("returns not-found for inaccessible group, board, and join requests", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue(null);
    expect((await run(route("get", "/artgroup/:id"), { user, params: { id: "missing" } })).statusCode).toBe(404);
    expect((await run(route("get", "/artgroup/:id/board"), { user, params: { id: "missing" } })).statusCode).toBe(404);
    const join = await run(route("post", "/artgroup/:id/join"), { user, params: { id: "missing" }, body: {} });
    expect(join.statusCode).toBe(404);
    expect(join.body.message).toMatch(/not open for joining/);
  });

  it("handles board read/write and permissions validation", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ artboard: "board", ownerId: user.userId, artists: [{ artistId: user.userId }], membersCanEditBoard: true });
    expect((await run(route("get", "/artgroup/:id/board"), { user, params: { id: "g1" } })).body.canEdit).toBe(true);
    const invalidBoard = await run(route("put", "/artgroup/:id/board"), { user, params: { id: "g1" }, body: {} });
    expect(invalidBoard.statusCode).toBe(400);
    const invalidPermission = await run(route("patch", "/artgroup/:id/board-permissions"), { user, params: { id: "g1" }, body: {} });
    expect(invalidPermission.statusCode).toBe(400);
    models.artGroup.findUnique = vi.fn().mockResolvedValue({ id: "g1", ownerId: user.userId, artists: [{ artistId: user.userId }], membersCanEditBoard: false });
    models.artGroup.update = vi.fn().mockResolvedValue({ artboard: "data:image/png;base64,QQ==" });
    const saved = await run(route("put", "/artgroup/:id/board"), { user, params: { id: "g1" }, body: { artboard: "data:image/png;base64,QQ==" } });
    expect(saved.statusCode).toBe(200);
    models.artGroup.updateMany = vi.fn().mockResolvedValue({ count: 1 });
    expect((await run(route("patch", "/artgroup/:id/board-permissions"), { user, params: { id: "g1" }, body: { membersCanEditBoard: true } })).body).toEqual({ membersCanEditBoard: true });
  });

  it("handles Art-war validation, membership absence, and successful declaration", async () => {
    expect((await run(route("post", "/artgroup/war"), { user, body: {} })).statusCode).toBe(400);
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(null);
    expect((await run(route("get", "/artgroup/war"), { user })).statusCode).toBe(404);
    expect((await run(route("post", "/artgroup/war"), { user, body: { opponentArtGroupId: "g2" } })).statusCode).toBe(404);
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue({ artGroupId: "g1", artGroup: { ownerId: user.userId } });
    models.artGroupWar.findMany = vi.fn().mockResolvedValue([]);
    models.$transaction = vi.fn(async (callback) => callback({
      artGroup: { findUnique: vi.fn().mockResolvedValue({ id: "g2" }) },
      artGroupActiveWar: { findMany: vi.fn().mockResolvedValue([]), createMany: vi.fn().mockResolvedValue({ count: 2 }) },
      artGroupWar: { create: vi.fn().mockResolvedValue({ id: "w1" }) },
    }));
    const created = await run(route("post", "/artgroup/war"), { user, body: { opponentArtGroupId: "g2" } });
    expect(created.statusCode).toBe(201);
    expect(created.body.war).toEqual({ id: "w1" });
    models.$transaction.mockImplementation(async (callback) => callback({
      artGroup: { findUnique: vi.fn().mockResolvedValue(null) },
    }));
    expect((await run(route("post", "/artgroup/war"), { user, body: { opponentArtGroupId: "g2" } })).statusCode).toBe(404);
    models.$transaction.mockImplementation(async (callback) => callback({
      artGroup: { findUnique: vi.fn().mockResolvedValue({ id: "g2" }) },
      artGroupActiveWar: { findMany: vi.fn().mockResolvedValue([{ artGroupId: "g2" }]) },
    }));
    expect((await run(route("post", "/artgroup/war"), { user, body: { opponentArtGroupId: "g2" } })).statusCode).toBe(409);
    models.$transaction.mockRejectedValue(Object.assign(new Error("conflict"), { code: "P2034" }));
    expect((await run(route("post", "/artgroup/war"), { user, body: { opponentArtGroupId: "g2" } })).statusCode).toBe(409);
    models.artGroupArtist.findUnique.mockResolvedValue({ artGroupId: "g1", artGroup: { ownerId: user.userId } });
    models.artGroupActiveWar.findUnique = vi.fn().mockResolvedValue(null);
    models.artGroupWar.findFirst = vi.fn().mockResolvedValue(null);
    models.artGroup.findMany = vi.fn().mockResolvedValue([]);
    expect((await run(route("get", "/artgroup/war"), { user })).body.war).toBeNull();
    models.artGroupActiveWar.findUnique.mockResolvedValue({ war: { challengerArtGroupId: "g1", challengedArtGroupId: "g2", startedAt: new Date(0), endsAt: new Date(Date.now() + 100000) } });
    models.commissionCompletionCredit = { count: vi.fn().mockResolvedValue(2) };
    expect((await run(route("get", "/artgroup/war"), { user })).body.war.status).toBe("active");
  });

  it("returns 404 for absent invitation group and handles member removal self-check", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue(null);
    const accept = await run(route("post", "/artgroup/:id/requests/:artistId/accept"), { user, params: { id: "g1", artistId: "artist-2" } });
    expect(accept.statusCode).toBe(404);
    const decline = await run(route("delete", "/artgroup/:id/requests/:artistId"), { user, params: { id: "g1", artistId: "artist-2" } });
    expect(decline.statusCode).toBe(404);
    const selfRemoval = await run(route("delete", "/artgroup/:id/members/:artistId"), { user, params: { id: "g1", artistId: user.userId } });
    expect(selfRemoval.statusCode).toBe(400);
    models.artGroup.findFirst.mockResolvedValue({ id: "g1" });
    models.artGroupJoinRequest.deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    expect((await run(route("delete", "/artgroup/:id/requests/:artistId"), { user, params: { id: "g1", artistId: "artist-2" } })).statusCode).toBe(204);
    models.artGroupArtist.deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    expect((await run(route("delete", "/artgroup/:id/members/:artistId"), { user, params: { id: "g1", artistId: "artist-2" } })).statusCode).toBe(204);
    models.artGroupJoinRequest.findUnique = vi.fn().mockResolvedValue({ artistId: "artist-2" });
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(null);
    models.artGroupArtist.create = vi.fn().mockReturnValue(Promise.resolve());
    models.artGroupJoinRequest.delete = vi.fn().mockReturnValue(Promise.resolve());
    models.$transaction = vi.fn().mockResolvedValue([]);
    expect((await run(route("post", "/artgroup/:id/requests/:artistId/accept"), { user, params: { id: "g1", artistId: "artist-2" } })).body).toEqual({ accepted: true });
  });

  it("validates leave request and reports missing groups", async () => {
    const invalid = await run(route("delete", "/artgroup/:id/leave"), { user, params: { id: "g1" }, body: { deleteArtGroup: "yes" } });
    expect(invalid.statusCode).toBe(400);
    models.$transaction = vi.fn(async (callback) => callback({ artGroup: { findUnique: vi.fn().mockResolvedValue(null) } }));
    const missing = await run(route("delete", "/artgroup/:id/leave"), { user, params: { id: "g1" }, body: {} });
    expect(missing.statusCode).toBe(404);
    models.$transaction = vi.fn(async (callback) => callback({
      artGroup: { findUnique: vi.fn().mockResolvedValue({ ownerId: user.userId }), deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      artGroupArtist: { findUnique: vi.fn().mockResolvedValue({ artGroupId: "g1" }) },
    }));
    expect((await run(route("delete", "/artgroup/:id/leave"), { user, params: { id: "g1" }, body: { deleteArtGroup: true } })).statusCode).toBe(204);
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g1", visibility: "public", artboard: "private", membersCanEditBoard: true, ownerId: "artist-2" });
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(null);
    models.artGroupJoinRequest.findUnique = vi.fn().mockResolvedValue({ artistId: user.userId });
    const detail = await run(route("get", "/artgroup/:id"), { user, params: { id: "g1" } });
    expect(detail.body).toMatchObject({ alreadyMember: false, alreadyRequested: true, artboard: null });
    models.artGroup.findFirst.mockResolvedValue({ id: "g1", visibility: "public" });
    models.artist.findUnique = vi.fn().mockResolvedValue({ id: user.userId });
    models.artGroupArtist.findUnique.mockResolvedValue(null);
    models.artGroupArtist.create = vi.fn().mockResolvedValue({ artGroupId: "g1" });
    expect((await run(route("post", "/artgroup/:id/join"), { user, params: { id: "g1" } })).statusCode).toBe(201);
  });

  it("settles an expired war and cleans up already-settled wars", async () => {
    const deleteActive = vi.fn().mockResolvedValue({ count: 1 });
    const updateWar = vi.fn().mockResolvedValue({ count: 1 });
    const transaction = {
      artGroupWar: {
        findUnique: vi.fn().mockResolvedValue({ id: "w1", endsAt: new Date(0), startedAt: new Date(-1000), challengerArtGroupId: "g1", challengedArtGroupId: "g2", completedAt: null }),
        updateMany: updateWar,
      },
      commissionCompletionCredit: { count: vi.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(1) },
      artGroupActiveWar: { deleteMany: deleteActive },
    };
    models.artGroupWar.findMany = vi.fn().mockResolvedValue([{ id: "w1" }]);
    models.$transaction = vi.fn(async (callback) => callback(transaction));
    await settleExpiredWars();
    expect(updateWar).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ winnerArtGroupId: "g1", challengerScore: 3, challengedScore: 1 }) }));
    expect(deleteActive).toHaveBeenCalledOnce();
  });

  it("leaves as a member or transfers ownership to a current member", async () => {
    const createTx = ({ ownerId, nextMember = { artistId: "artist-2" } }) => ({
      artGroup: { findUnique: vi.fn().mockResolvedValue({ ownerId }), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      artGroupArtist: { findUnique: vi.fn().mockResolvedValueOnce({ artGroupId: "g1" }).mockResolvedValueOnce(nextMember), deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    });
    models.$transaction = vi.fn(async (callback) => callback(createTx({ ownerId: "artist-2" })));
    expect((await run(route("delete", "/artgroup/:id/leave"), { user, params: { id: "g1" }, body: {} })).statusCode).toBe(204);
    models.$transaction = vi.fn(async (callback) => callback(createTx({ ownerId: user.userId })));
    expect((await run(route("delete", "/artgroup/:id/leave"), { user, params: { id: "g1" }, body: { nextOwnerId: "artist-2" } })).statusCode).toBe(204);
  });

  it("requests to join invitation-only groups and rejects missing profiles", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g2", visibility: "invitation" });
    models.artist.findUnique = vi.fn().mockResolvedValue(null);
    expect((await run(route("post", "/artgroup/:id/join"), { user, params: { id: "g2" } })).statusCode).toBe(404);
    models.artist.findUnique.mockResolvedValue({ id: user.userId });
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue(null);
    models.artGroupJoinRequest.create = vi.fn().mockResolvedValue({ artGroupId: "g2" });
    const requested = await run(route("post", "/artgroup/:id/join"), { user, params: { id: "g2" } });
    expect(requested.statusCode).toBe(202);
    expect(requested.body.requested).toBe(true);
  });

  it("covers remaining Art-war outcomes and expired-war cleanup branches", async () => {
    models.artGroupWar.findMany = vi.fn().mockResolvedValue([{ id: "old" }, { id: "done" }, { id: "future" }]);
    const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      artGroupWar: {
        findUnique: vi.fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: "done", completedAt: new Date(0), endsAt: new Date(0) })
          .mockResolvedValueOnce({ id: "future", completedAt: null, endsAt: new Date(Date.now() + 100000) }),
      },
      artGroupActiveWar: { deleteMany },
    };
    models.$transaction = vi.fn(async (callback) => callback(tx));
    await settleExpiredWars();
    expect(deleteMany).toHaveBeenCalledOnce();
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue({ artGroupId: "g1", artGroup: { ownerId: "artist-2" } });
    models.artGroupActiveWar.findUnique = vi.fn().mockResolvedValue(null);
    models.artGroupWar.findFirst = vi.fn().mockResolvedValue({ id: "w0" });
    models.artGroup.findMany = vi.fn().mockResolvedValue([{ id: "g2", activeWars: [{ warId: "w2" }], _count: { artists: 3 } }]);
    const previous = await run(route("get", "/artgroup/war"), { user });
    expect(previous.body).toMatchObject({ canDeclareWar: false, war: { status: "completed" }, opponents: [{ atWar: true, memberCount: 3 }] });
    models.artGroupArtist.findUnique.mockResolvedValue({ artGroupId: "g1", artGroup: { ownerId: "artist-2" } });
    expect((await run(route("post", "/artgroup/war"), { user, body: { opponentArtGroupId: "g2" } })).statusCode).toBe(403);
    models.artGroupArtist.findUnique.mockResolvedValue({ artGroupId: "g1", artGroup: { ownerId: user.userId } });
    expect((await run(route("post", "/artgroup/war"), { user, body: { opponentArtGroupId: "g1" } })).statusCode).toBe(400);
  });

  it("covers board access denials and art-group lookup errors", async () => {
    models.artGroup.findUnique = vi.fn().mockResolvedValue({ id: "g1", ownerId: "artist-2", membersCanEditBoard: false, artists: [{ artistId: user.userId }] });
    const denied = await run(route("put", "/artgroup/:id/board"), { user, params: { id: "g1" }, body: { artboard: "data:image/png;base64,QQ==" } });
    expect(denied.statusCode).toBe(403);
    models.artGroup.findUnique.mockResolvedValue(null);
    expect((await run(route("put", "/artgroup/:id/board"), { user, params: { id: "g1" }, body: { artboard: "data:image/png;base64,QQ==" } })).statusCode).toBe(403);
    models.artGroup.updateMany = vi.fn().mockResolvedValue({ count: 0 });
    expect((await run(route("patch", "/artgroup/:id/board-permissions"), { user, params: { id: "g1" }, body: { membersCanEditBoard: false } })).statusCode).toBe(404);
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g1", artboard: null, membersCanEditBoard: false, ownerId: "artist-2", artists: [] });
    expect((await run(route("get", "/artgroup/:id/board"), { user, params: { id: "g1" } })).body.canEdit).toBe(false);
  });

  it("covers missing and conflicting invitation/member operations", async () => {
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g1" });
    models.artGroupJoinRequest.findUnique = vi.fn().mockResolvedValue(null);
    expect((await run(route("post", "/artgroup/:id/requests/:artistId/accept"), { user, params: { id: "g1", artistId: "artist-2" } })).statusCode).toBe(404);
    models.artGroupJoinRequest.findUnique.mockResolvedValue({ artistId: "artist-2" });
    models.artGroupArtist.findUnique = vi.fn().mockResolvedValue({ artGroupId: "g2" });
    expect((await run(route("post", "/artgroup/:id/requests/:artistId/accept"), { user, params: { id: "g1", artistId: "artist-2" } })).statusCode).toBe(409);
    models.artGroupJoinRequest.deleteMany = vi.fn().mockResolvedValue({ count: 0 });
    expect((await run(route("delete", "/artgroup/:id/requests/:artistId"), { user, params: { id: "g1", artistId: "artist-2" } })).statusCode).toBe(404);
    models.artGroupArtist.deleteMany = vi.fn().mockResolvedValue({ count: 0 });
    expect((await run(route("delete", "/artgroup/:id/members/:artistId"), { user, params: { id: "g1", artistId: "artist-2" } })).statusCode).toBe(404);
  });

  it("returns 500 when GET route database calls reject", async () => {
    models.artGroup.findMany = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("get", "/artgroup"), { user })).statusCode).toBe(500);
    models.artGroupArtist.findUnique = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("get", "/artgroup/joinable"), { user, query: {} })).statusCode).toBe(500);
    expect((await run(route("get", "/artgroup/war"), { user })).statusCode).toBe(500);
    models.artGroup.findFirst = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("get", "/artgroup/mine"), { user })).statusCode).toBe(500);
    models.artGroupArtist.findUnique = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("get", "/artgroup/administration"), { user })).statusCode).toBe(500);
    expect((await run(route("get", "/artgroup/:id/board"), { user, params: { id: "g1" } })).statusCode).toBe(500);
    expect((await run(route("get", "/artgroup/:id"), { user, params: { id: "g1" } })).statusCode).toBe(500);
  });

  it("returns 500 when mutation route database calls reject", async () => {
    models.artGroupArtist.findUnique = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("post", "/artgroup/war"), { user, body: { opponentArtGroupId: "g2" } })).statusCode).toBe(500);
    models.artGroup.findUnique = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("put", "/artgroup/:id/board"), { user, params: { id: "g1" }, body: { artboard: "data:image/png;base64,QQ==" } })).statusCode).toBe(500);
    models.artGroup.updateMany = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("patch", "/artgroup/:id/board-permissions"), { user, params: { id: "g1" }, body: { membersCanEditBoard: true } })).statusCode).toBe(500);
    models.artGroup.findFirst = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("post", "/artgroup/:id/requests/:artistId/accept"), { user, params: { id: "g1", artistId: "artist-2" } })).statusCode).toBe(500);
    expect((await run(route("delete", "/artgroup/:id/requests/:artistId"), { user, params: { id: "g1", artistId: "artist-2" } })).statusCode).toBe(500);
    expect((await run(route("delete", "/artgroup/:id/members/:artistId"), { user, params: { id: "g1", artistId: "artist-2" } })).statusCode).toBe(500);
    models.$transaction.mockRejectedValue(new Error("db"));
    expect((await run(route("delete", "/artgroup/:id/leave"), { user, params: { id: "g1" }, body: {} })).statusCode).toBe(500);
    expect((await run(route("post", "/artgroup/:id/join"), { user, params: { id: "g1" } })).statusCode).toBe(500);
    models.artGroup.findMany = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("post", "/artgroup"), { user, body: valid })).statusCode).toBe(500);
    models.artGroup.findFirst = vi.fn().mockResolvedValue({ id: "g1" });
    models.artist.findMany = vi.fn().mockResolvedValue([{ id: user.userId }]);
    models.artGroup.findMany = vi.fn().mockResolvedValue([]);
    models.artGroupArtist.findMany = vi.fn().mockResolvedValue([]);
    models.artGroup.update = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("put", "/artgroup/:id"), { user, params: { id: "g1" }, body: valid })).statusCode).toBe(500);
  });
});
