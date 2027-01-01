import { beforeEach, describe, expect, it, vi } from "vitest";

const { svc } = vi.hoisted(() => ({
  svc: {
    approveRetainer: vi.fn(), cancelRetainer: vi.fn(), createRetainer: vi.fn(),
    listArtGroupRetainers: vi.fn(), listCommissionerRetainers: vi.fn(), listPendingRetainerOffers: vi.fn(),
    respondToRetainerOffer: vi.fn(), updateRetainer: vi.fn(),
  },
}));

vi.mock("../modules/retainer/retainer.service.js", () => ({
  ...svc,
  CommissionServiceError: class CommissionServiceError extends Error { constructor(status, message) { super(message); this.status = status; } },
}));
vi.mock("../middleware/accountType.js", () => ({
  requireAccountType: (type) => (request, response, next) => {
    if (request.user?.accountType !== type) return response.status(403).json({ message: "This account cannot access this resource." });
    next();
  },
}));

import router from "../routes/retainer.js";
import { CommissionServiceError } from "../modules/retainer/retainer.service.js";

function route(method, path) {
  const layer = router.stack.find((entry) => entry.route?.path === path && entry.route.methods[method]);
  return layer.route.stack.map(({ handle }) => handle);
}
function makeResponse() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
async function run(stack, request) {
  const response = makeResponse();
  let index = 0;
  const next = async () => { const handler = stack[index++]; if (handler) await handler(request, response, next); };
  await next();
  return response;
}

const commissioner = { userId: "commissioner-1", accountType: "commissioner" };
const artist = { userId: "artist-1", accountType: "artist" };
const params = { id: "retainer-1", cycleId: "cycle-1" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("retainer list routes", () => {
  it("returns empty results when services have no retainers or offers", async () => {
    svc.listCommissionerRetainers.mockResolvedValue([]);
    svc.listArtGroupRetainers.mockResolvedValue([]);
    svc.listPendingRetainerOffers.mockResolvedValue([]);
    expect((await run(route("get", "/retainers"), { user: commissioner })).body).toEqual([]);
    expect((await run(route("get", "/retainers/artgroup"), { user: artist })).body).toEqual([]);
    expect((await run(route("get", "/retainers/offers"), { user: artist })).body).toEqual([]);
  });
  it("returns correct results and passes the authenticated user ID", async () => {
    svc.listCommissionerRetainers.mockResolvedValue([{ id: "r1" }]);
    svc.listArtGroupRetainers.mockResolvedValue([{ id: "r2" }]);
    svc.listPendingRetainerOffers.mockResolvedValue([{ id: "o1" }]);
    expect((await run(route("get", "/retainers"), { user: commissioner })).body).toEqual([{ id: "r1" }]);
    expect((await run(route("get", "/retainers/artgroup"), { user: artist })).body).toEqual([{ id: "r2" }]);
    expect((await run(route("get", "/retainers/offers"), { user: artist })).body).toEqual([{ id: "o1" }]);
    expect(svc.listCommissionerRetainers).toHaveBeenCalledWith("commissioner-1");
    expect(svc.listArtGroupRetainers).toHaveBeenCalledWith("artist-1");
  });
  it("rejects wrong account types", async () => {
    expect((await run(route("get", "/retainers"), { user: artist })).statusCode).toBe(403);
    expect((await run(route("get", "/retainers/artgroup"), { user: commissioner })).statusCode).toBe(403);
    expect((await run(route("get", "/retainers/offers"), { user: commissioner })).statusCode).toBe(403);
  });
});

describe("retainer create and update routes", () => {
  it("passes empty create/update bodies to service validation", async () => {
    svc.createRetainer.mockRejectedValue(new CommissionServiceError(400, "A prompt is required."));
    svc.updateRetainer.mockRejectedValue(new CommissionServiceError(400, "Provide at least one retainer field to update."));
    expect((await run(route("post", "/retainers"), { user: commissioner, body: {} })).statusCode).toBe(400);
    expect((await run(route("patch", "/retainers/:id"), { user: commissioner, params, body: {} })).statusCode).toBe(400);
  });
  it("returns 403 for wrong account input and succeeds with correct input", async () => {
    const body = { prompt: "Portrait", budget: 120, cadence: "WEEKLY", artGroupId: "group-1" };
    expect((await run(route("post", "/retainers"), { user: artist, body })).statusCode).toBe(403);
    svc.createRetainer.mockResolvedValue({ id: "r1" });
    expect((await run(route("post", "/retainers"), { user: commissioner, body })).statusCode).toBe(201);
    expect(svc.createRetainer).toHaveBeenCalledWith("commissioner-1", body);
    svc.updateRetainer.mockResolvedValue({ id: "r1", prompt: "Updated" });
    const updated = await run(route("patch", "/retainers/:id"), { user: commissioner, params, body: { prompt: "Updated" } });
    expect(updated.body).toEqual({ id: "r1", prompt: "Updated" });
  });
});

describe("retainer approval, cancellation, and offer routes", () => {
  it("rejects wrong account types and empty offer outcomes", async () => {
    expect((await run(route("post", "/retainers/:id/approve"), { user: commissioner, params })).statusCode).toBe(403);
    expect((await run(route("post", "/retainers/:id/cycles/:cycleId/accept"), { user: commissioner, params })).statusCode).toBe(403);
    svc.respondToRetainerOffer.mockResolvedValue({ outcome: "reassigned", cycleId: "cycle-1" });
    const emptyAccept = await run(route("post", "/retainers/:id/cycles/:cycleId/accept"), { user: artist, params });
    expect(emptyAccept.statusCode).toBe(409);
    expect(emptyAccept.body.outcome).toBe("reassigned");
  });
  it("returns correct approval, cancellation, accept, and decline results", async () => {
    svc.approveRetainer.mockResolvedValue({ id: "r1", approvedAt: new Date() });
    expect((await run(route("post", "/retainers/:id/approve"), { user: artist, params })).statusCode).toBe(200);
    svc.cancelRetainer.mockResolvedValue({ id: "r1", active: false });
    expect((await run(route("post", "/retainers/:id/cancel"), { user: commissioner, params })).body).toEqual({ id: "r1", active: false });
    svc.respondToRetainerOffer.mockResolvedValue({ outcome: "accepted", commission: { id: "c1" } });
    const accepted = await run(route("post", "/retainers/:id/cycles/:cycleId/accept"), { user: artist, params });
    expect(accepted.statusCode).toBe(201);
    expect(svc.respondToRetainerOffer).toHaveBeenCalledWith("retainer-1", "cycle-1", "artist-1", "accept");
    svc.respondToRetainerOffer.mockResolvedValue({ outcome: "declined", cycleId: "cycle-1" });
    expect((await run(route("post", "/retainers/:id/cycles/:cycleId/decline"), { user: artist, params })).body.outcome).toBe("declined");
  });
});

describe("retainer route 500 error handling", () => {
  it("returns 500 for unexpected failures from every retainer service route", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failingRoutes = [
      ["get", "/retainers", commissioner, {}, "listCommissionerRetainers"],
      ["get", "/retainers/artgroup", artist, {}, "listArtGroupRetainers"],
      ["get", "/retainers/offers", artist, {}, "listPendingRetainerOffers"],
      ["post", "/retainers", commissioner, { body: { prompt: "x" } }, "createRetainer"],
      ["post", "/retainers/:id/cancel", commissioner, { params }, "cancelRetainer"],
      ["post", "/retainers/:id/approve", artist, { params }, "approveRetainer"],
      ["patch", "/retainers/:id", commissioner, { params, body: { prompt: "x" } }, "updateRetainer"],
      ["post", "/retainers/:id/cycles/:cycleId/accept", artist, { params }, "respondToRetainerOffer"],
      ["post", "/retainers/:id/cycles/:cycleId/decline", artist, { params }, "respondToRetainerOffer"],
    ];

    for (const [method, path, user, rest, serviceName] of failingRoutes) {
      svc[serviceName].mockRejectedValueOnce(new Error("unexpected service failure"));
      const response = await run(route(method, path), { user, ...rest });
      expect(response.statusCode, `${method.toUpperCase()} ${path}`).toBe(500);
      expect(response.body).toEqual({ message: "Failed to process retainer request." });
    }
  });
});
