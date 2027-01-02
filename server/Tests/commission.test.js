import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  prismaMock,
  activeCommissionWhereMock,
} = vi.hoisted(() => ({
  prismaMock: {
    commission: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    commissionTask: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    commissionApplicant: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    commissionDeclinedApplicant: {
      upsert: vi.fn(),
      findMany: vi.fn(),
    },
    commissionCompletionCredit: {
      createMany: vi.fn(),
      upsert: vi.fn(),
    },
    commissioner: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
    },
    artist: {
      findMany: vi.fn(),
    },
    artGroup: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    artGroupArtist: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    chat: {
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
    retainer: { create: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    retainerCycle: { create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() },
    retainerCycleOffer: { create: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
  activeCommissionWhereMock: vi.fn(),
}));

vi.mock("../../server/prisma.js", () => ({
  default: prismaMock,
}));

vi.mock("../../server/modules/commission/chat.service.js", () => ({
  activeCommissionWhere: (...args) => activeCommissionWhereMock(...args),
}));

import commissionRouter from "../../server/modules/commission/commission.routes.js";
import { createCommissionForRetainer } from "../../server/modules/commission/commission.service.js";

function matchesPath(routePath, targetPath) {
  return Array.isArray(routePath)
    ? routePath.includes(targetPath)
    : routePath === targetPath;
}

function getRouteStack(method, path) {
  const layer = commissionRouter.stack.find(
    (entry) => matchesPath(entry.route?.path, path) && entry.route.methods[method],
  );
  return layer.route.stack.map((entry) => entry.handle);
}

async function runRouteStack(stack, request) {
  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });
  const response = {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      resolveDone();
      return this;
    },
    send(payload) {
      this.body = payload;
      resolveDone();
      return this;
    },
  };

  let index = 0;
  const next = async () => {
    const handler = stack[index];
    index += 1;
    if (handler) {
      await handler(request, response, next);
    } else {
      resolveDone();
    }
  };
  await next();
  await done;
  return response;
}

const commissionerUser = { userId: "commissioner-1", accountType: "commissioner" };
const artistUser = { userId: "artist-1", accountType: "artist" };

const baseCommissionRecord = {
  id: "commission-1",
  commissionerId: "commissioner-1",
  prompt: "Paint a sunset",
  budget: 250,
  timeline: "2 weeks",
  started: false,
  fusionCommission: false,
  enteredAt: new Date("2026-12-01T10:00:00.000Z"),
  startedAt: null,
  completedAt: null,
  artists: [],
  applicants: [],
  artGroups: [],
  declinedApplicants: [],
};

describe("Commission tasks routes", () => {
  const getTasksStack = getRouteStack("get", "/:id/tasks");
  const createTaskStack = getRouteStack("post", "/:id/tasks");
  const updateTaskStack = getRouteStack("put", "/:id/tasks/:taskId");
  const deleteTaskStack = getRouteStack("delete", "/:id/tasks/:taskId");

  beforeEach(() => {
    vi.clearAllMocks();
    activeCommissionWhereMock.mockReturnValue({
      completedAt: null,
      commissionerId: "commissioner-1",
    });
  });

  describe("GET /commission/:id/tasks", () => {
    it("returns 403 when user cannot access commission tasks", async () => {
      activeCommissionWhereMock.mockReturnValue(null);
      const response = await runRouteStack(getTasksStack, {
        user: commissionerUser,
        params: { id: "commission-1" },
      });

      expect(response.statusCode).toBe(403);
      expect(response.body).toEqual({
        message: "Only commission participants can access tasks.",
      });
      expect(prismaMock.commission.findFirst).not.toHaveBeenCalled();
    });

    it("returns 404 when commission is missing or empty id is given", async () => {
      prismaMock.commission.findFirst.mockResolvedValue(null);
      const response = await runRouteStack(getTasksStack, {
        user: commissionerUser,
        params: { id: "" },
      });

      expect(response.statusCode).toBe(404);
      expect(response.body).toEqual({
        message: "Commission not found or is no longer active.",
      });
    });

    it("returns tasks for an active commission", async () => {
      const tasks = [{ id: "task-1", text: "Sketch draft", completed: false }];
      prismaMock.commission.findFirst.mockResolvedValue({ id: "commission-1" });
      prismaMock.commissionTask.findMany.mockResolvedValue(tasks);

      const response = await runRouteStack(getTasksStack, {
        user: commissionerUser,
        params: { id: "commission-1" },
      });

      expect(response.statusCode).toBe(200);
      expect(response.body).toEqual(tasks);
    });

    it("returns 500 when loading tasks fails", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      prismaMock.commission.findFirst.mockRejectedValue(new Error("DB error"));

      const response = await runRouteStack(getTasksStack, {
        user: commissionerUser,
        params: { id: "commission-1" },
      });

      expect(response.statusCode).toBe(500);
      expect(response.body).toEqual({
        message: "Failed to load commission tasks.",
      });
      consoleSpy.mockRestore();
    });
  });

  describe("POST /commission/:id/tasks", () => {
    it("returns 403 when user is not a participant", async () => {
      activeCommissionWhereMock.mockReturnValue(null);
      const response = await runRouteStack(createTaskStack, {
        user: artistUser,
        params: { id: "commission-1" },
        body: { text: "Draft" },
      });

      expect(response.statusCode).toBe(403);
      expect(response.body).toEqual({
        message: "Only commission participants can manage tasks.",
      });
    });

    it("returns 400 for empty or overlong task text", async () => {
      const emptyResponse = await runRouteStack(createTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1" },
        body: {},
      });
      expect(emptyResponse.statusCode).toBe(400);
      expect(emptyResponse.body).toEqual({
        message: "A task between 1 and 160 characters is required.",
      });

      const whitespaceResponse = await runRouteStack(createTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1" },
        body: { text: "   " },
      });
      expect(whitespaceResponse.statusCode).toBe(400);

      const tooLongResponse = await runRouteStack(createTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1" },
        body: { text: "a".repeat(161) },
      });
      expect(tooLongResponse.statusCode).toBe(400);
      expect(prismaMock.commissionTask.create).not.toHaveBeenCalled();
    });

    it("returns 404 when the commission is not found", async () => {
      prismaMock.commission.findFirst.mockResolvedValue(null);
      const response = await runRouteStack(createTaskStack, {
        user: commissionerUser,
        params: { id: "missing" },
        body: { text: "Finish lineart" },
      });

      expect(response.statusCode).toBe(404);
    });

    it("creates a trimmed task with correct input", async () => {
      prismaMock.commission.findFirst.mockResolvedValue({ id: "commission-1" });
      prismaMock.commissionTask.create.mockImplementation(async ({ data }) => ({
        ...data,
        completed: false,
      }));

      const response = await runRouteStack(createTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1" },
        body: { text: "  Finish lineart  " },
      });

      expect(response.statusCode).toBe(201);
      expect(response.body).toMatchObject({
        commissionId: "commission-1",
        text: "Finish lineart",
        completed: false,
      });
    });

    it("returns 500 when creating a task fails", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      prismaMock.commission.findFirst.mockRejectedValue(new Error("DB error"));

      const response = await runRouteStack(createTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1" },
        body: { text: "Finish lineart" },
      });

      expect(response.statusCode).toBe(500);
      expect(response.body).toEqual({
        message: "Failed to create commission task.",
      });
      consoleSpy.mockRestore();
    });
  });

  describe("PUT /commission/:id/tasks/:taskId", () => {
    it("returns 400 when completed is missing or not a boolean", async () => {
      const emptyResponse = await runRouteStack(updateTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1", taskId: "task-1" },
        body: {},
      });
      expect(emptyResponse.statusCode).toBe(400);
      expect(emptyResponse.body).toEqual({
        message: "A valid completed value is required.",
      });

      const wrongTypeResponse = await runRouteStack(updateTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1", taskId: "task-1" },
        body: { completed: "yes" },
      });
      expect(wrongTypeResponse.statusCode).toBe(400);
      expect(prismaMock.commissionTask.update).not.toHaveBeenCalled();
    });

    it("returns 404 when task does not exist", async () => {
      prismaMock.commissionTask.findFirst.mockResolvedValue(null);
      const response = await runRouteStack(updateTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1", taskId: "missing" },
        body: { completed: true },
      });

      expect(response.statusCode).toBe(404);
      expect(response.body).toEqual({
        message: "Task not found or commission is no longer active.",
      });
    });

    it("updates the task with correct input", async () => {
      const task = { id: "task-1", text: "Sketch", completed: false };
      prismaMock.commissionTask.findFirst.mockResolvedValue(task);
      prismaMock.commissionTask.update.mockResolvedValue({
        ...task,
        completed: true,
      });

      const response = await runRouteStack(updateTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1", taskId: "task-1" },
        body: { completed: true },
      });

      expect(response.statusCode).toBe(200);
      expect(response.body).toEqual({ ...task, completed: true });
    });

    it("returns 500 when updating a task fails", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      prismaMock.commissionTask.findFirst.mockRejectedValue(new Error("DB error"));

      const response = await runRouteStack(updateTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1", taskId: "task-1" },
        body: { completed: true },
      });

      expect(response.statusCode).toBe(500);
      expect(response.body).toEqual({
        message: "Failed to update commission task.",
      });
      consoleSpy.mockRestore();
    });
  });

  describe("DELETE /commission/:id/tasks/:taskId", () => {
    it("returns 404 when task is not found", async () => {
      prismaMock.commissionTask.deleteMany.mockResolvedValue({ count: 0 });
      const response = await runRouteStack(deleteTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1", taskId: "missing" },
      });

      expect(response.statusCode).toBe(404);
      expect(response.body).toEqual({
        message: "Task not found or commission is no longer active.",
      });
    });

    it("deletes the task and returns 204", async () => {
      prismaMock.commissionTask.deleteMany.mockResolvedValue({ count: 1 });
      const response = await runRouteStack(deleteTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1", taskId: "task-1" },
      });

      expect(response.statusCode).toBe(204);
      expect(response.body).toBeUndefined();
    });

    it("returns 500 when deleting a task fails", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      prismaMock.commissionTask.deleteMany.mockRejectedValue(new Error("DB error"));

      const response = await runRouteStack(deleteTaskStack, {
        user: commissionerUser,
        params: { id: "commission-1", taskId: "task-1" },
      });

      expect(response.statusCode).toBe(500);
      expect(response.body).toEqual({
        message: "Failed to delete commission task.",
      });
      consoleSpy.mockRestore();
    });
  });
});

describe("POST /commission/:id/close", () => {
  const closeStack = getRouteStack("post", "/:id/close");

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.$transaction.mockImplementation(async (callback) =>
      callback(prismaMock),
    );
  });

  it("returns 403 for an artist account", async () => {
    const response = await runRouteStack(closeStack, {
      user: artistUser,
      params: { id: "commission-1" },
    });

    expect(response.statusCode).toBe(403);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("returns 404 for empty or non-existent commission id", async () => {
    prismaMock.commission.findFirst.mockResolvedValue(null);
    const response = await runRouteStack(closeStack, {
      user: commissionerUser,
      params: { id: "" },
    });

    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Commission not found." });
  });

  it("returns 409 when commission is already closed", async () => {
    prismaMock.commission.findFirst.mockResolvedValue({
      id: "commission-1",
      completedAt: new Date(),
      artists: [],
    });
    const response = await runRouteStack(closeStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
    });

    expect(response.statusCode).toBe(409);
    expect(response.body).toEqual({
      message: "This commission is already closed.",
    });
  });

  it("closes the commission, awards unique art group completion credits, and returns 204", async () => {
    prismaMock.commission.findFirst.mockResolvedValue({
      id: "commission-1",
      completedAt: null,
      artists: [
        { artist: { artGroupMembership: { artGroupId: "group-1" } } },
        { artist: { artGroupMembership: { artGroupId: "group-1" } } },
        { artist: { artGroupMembership: { artGroupId: "group-2" } } },
        { artist: { artGroupMembership: null } },
      ],
    });
    prismaMock.commission.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.commissionCompletionCredit.createMany.mockResolvedValue({
      count: 2,
    });

    const response = await runRouteStack(closeStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
    });

    expect(prismaMock.commissionCompletionCredit.createMany).toHaveBeenCalledWith({
      data: [
        { commissionId: "commission-1", artGroupId: "group-1" },
        { commissionId: "commission-1", artGroupId: "group-2" },
      ],
    });
    expect(response.statusCode).toBe(204);
  });

  it("returns 500 when closing the commission fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.$transaction.mockRejectedValue(new Error("DB error"));

    const response = await runRouteStack(closeStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
    });

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to close commission." });
    consoleSpy.mockRestore();
  });
});

describe("GET /commission and GET /commission/artgroup and GET /commission/:id", () => {
  const listStack = getRouteStack("get", "/");
  const artgroupStack = getRouteStack("get", "/artgroup");
  const getByIdStack = getRouteStack("get", "/:id");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns empty array for commissioner with no commissions", async () => {
    prismaMock.commission.findMany.mockResolvedValue([]);
    const response = await runRouteStack(listStack, { user: commissionerUser });

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("returns serialized commissions with unread message status for commissioner", async () => {
    prismaMock.commission.findMany.mockResolvedValue([
      {
        ...baseCommissionRecord,
        started: true,
        artists: [{ artistId: "artist-1" }],
      },
    ]);
    prismaMock.chat.findMany.mockResolvedValue([
      {
        commissionId: "commission-1",
        createdAt: new Date("2026-12-01T10:00:00.000Z"),
        readStates: [],
        messages: [
          { id: "msg-1", sentAt: new Date("2026-12-01T11:00:00.000Z") },
        ],
      },
    ]);

    const response = await runRouteStack(listStack, { user: commissionerUser });

    expect(response.statusCode).toBe(200);
    expect(response.body[0]).toMatchObject({
      id: "commission-1",
      artistIds: ["artist-1"],
      applicantIds: [],
      artGroupIds: [],
      declinedApplicantIds: [],
      hasUnreadMessages: true,
    });
  });

  it("returns available commissions for an artist", async () => {
    prismaMock.artGroupArtist.findUnique.mockResolvedValue({
      artGroupId: "group-1",
    });
    prismaMock.commission.findMany.mockResolvedValue([baseCommissionRecord]);

    const response = await runRouteStack(listStack, { user: artistUser });

    expect(response.statusCode).toBe(200);
    expect(response.body[0]).toMatchObject({
      id: "commission-1",
      hasUnreadMessages: false,
    });
  });

  it("GET /commission/artgroup enforces artistOnly and returns empty when not in a group", async () => {
    const forbiddenResponse = await runRouteStack(artgroupStack, {
      user: commissionerUser,
    });
    expect(forbiddenResponse.statusCode).toBe(403);

    prismaMock.artGroupArtist.findUnique.mockResolvedValue(null);
    const noGroupResponse = await runRouteStack(artgroupStack, {
      user: artistUser,
    });
    expect(noGroupResponse.statusCode).toBe(200);
    expect(noGroupResponse.body).toEqual([]);
    expect(prismaMock.commission.findMany).not.toHaveBeenCalled();

    prismaMock.artGroupArtist.findUnique.mockResolvedValue({
      artGroupId: "group-1",
    });
    prismaMock.commission.findMany.mockResolvedValue([baseCommissionRecord]);
    const groupResponse = await runRouteStack(artgroupStack, {
      user: artistUser,
    });
    expect(groupResponse.statusCode).toBe(200);
    expect(groupResponse.body).toHaveLength(1);
  });

  it("GET /commission/:id returns 404 for empty/wrong id and 200 for accessible commission", async () => {
    prismaMock.commission.findFirst.mockResolvedValue(null);
    const missingResponse = await runRouteStack(getByIdStack, {
      user: commissionerUser,
      params: { id: "" },
    });
    expect(missingResponse.statusCode).toBe(404);
    expect(missingResponse.body).toEqual({ message: "Commission not found." });

    prismaMock.artGroupArtist.findUnique.mockResolvedValue(null);
    prismaMock.commission.findFirst.mockResolvedValue({
      ...baseCommissionRecord,
      applicants: [{ artistId: "artist-1" }],
    });
    const okResponse = await runRouteStack(getByIdStack, {
      user: artistUser,
      params: { id: "commission-1" },
    });
    expect(okResponse.statusCode).toBe(200);
    expect(okResponse.body).toMatchObject({
      id: "commission-1",
      applicantIds: ["artist-1"],
    });
  });

  it("returns 500 when loading commission lists or details fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.commission.findMany.mockRejectedValue(new Error("DB error"));
    prismaMock.commission.findFirst.mockRejectedValue(new Error("DB error"));
    prismaMock.artGroupArtist.findUnique.mockResolvedValue({
      artGroupId: "group-1",
    });

    const listResponse = await runRouteStack(listStack, {
      user: commissionerUser,
    });
    expect(listResponse.statusCode).toBe(500);
    expect(listResponse.body).toEqual({
      message: "Failed to load commissions.",
    });

    const artgroupResponse = await runRouteStack(artgroupStack, {
      user: artistUser,
    });
    expect(artgroupResponse.statusCode).toBe(500);
    expect(artgroupResponse.body).toEqual({
      message: "Failed to load art-group commissions.",
    });

    const detailResponse = await runRouteStack(getByIdStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
    });
    expect(detailResponse.statusCode).toBe(500);
    expect(detailResponse.body).toEqual({
      message: "Failed to load commission.",
    });
    consoleSpy.mockRestore();
  });
});

describe("POST /commission/:id/apply and decline", () => {
  const applyStack = getRouteStack("post", "/:id/apply");
  const declineStack = getRouteStack(
    "post",
    "/:id/applicants/:artistId/decline",
  );

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.$transaction.mockImplementation(async (callback) =>
      callback(prismaMock),
    );
  });

  it("apply returns 403 for commissioner, 404 when unavailable, 409 for duplicate, and 201 when valid", async () => {
    const forbiddenResponse = await runRouteStack(applyStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
    });
    expect(forbiddenResponse.statusCode).toBe(403);

    prismaMock.artGroupArtist.findUnique.mockResolvedValue(null);
    prismaMock.commission.findFirst.mockResolvedValue(null);
    const unavailableResponse = await runRouteStack(applyStack, {
      user: artistUser,
      params: { id: "missing" },
    });
    expect(unavailableResponse.statusCode).toBe(404);
    expect(unavailableResponse.body).toEqual({
      message: "Commission is no longer available.",
    });

    prismaMock.commission.findFirst.mockResolvedValue(baseCommissionRecord);
    prismaMock.commissionApplicant.findUnique.mockResolvedValue({
      commissionId: "commission-1",
      artistId: "artist-1",
    });
    const duplicateResponse = await runRouteStack(applyStack, {
      user: artistUser,
      params: { id: "commission-1" },
    });
    expect(duplicateResponse.statusCode).toBe(409);
    expect(duplicateResponse.body).toEqual({
      message: "You have already applied to this commission.",
    });

    prismaMock.commissionApplicant.findUnique.mockResolvedValue(null);
    prismaMock.commissionApplicant.create.mockResolvedValue({});
    const createdResponse = await runRouteStack(applyStack, {
      user: artistUser,
      params: { id: "commission-1" },
    });
    expect(createdResponse.statusCode).toBe(201);
    expect(createdResponse.body).toEqual({
      message: "Application sent successfully.",
    });
  });

  it("decline returns 403 for artist, 404 when applicant missing, and 200 when valid", async () => {
    const forbiddenResponse = await runRouteStack(declineStack, {
      user: artistUser,
      params: { id: "commission-1", artistId: "artist-1" },
    });
    expect(forbiddenResponse.statusCode).toBe(403);

    prismaMock.commission.findFirst.mockResolvedValue(null);
    const missingResponse = await runRouteStack(declineStack, {
      user: commissionerUser,
      params: { id: "commission-1", artistId: "unknown" },
    });
    expect(missingResponse.statusCode).toBe(404);
    expect(missingResponse.body).toEqual({ message: "Applicant not found." });

    prismaMock.commission.findFirst.mockResolvedValue({ id: "commission-1" });
    prismaMock.commissionDeclinedApplicant.upsert.mockResolvedValue({});
    prismaMock.commissionDeclinedApplicant.findMany.mockResolvedValue([
      { artistId: "artist-1" },
    ]);
    const okResponse = await runRouteStack(declineStack, {
      user: commissionerUser,
      params: { id: "commission-1", artistId: "artist-1" },
    });
    expect(okResponse.statusCode).toBe(200);
    expect(okResponse.body).toEqual({ declinedApplicantIds: ["artist-1"] });
  });

  it("returns 500 when apply or decline fails unexpectedly", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.artGroupArtist.findUnique.mockRejectedValue(new Error("DB error"));
    const applyResponse = await runRouteStack(applyStack, {
      user: artistUser,
      params: { id: "commission-1" },
    });
    expect(applyResponse.statusCode).toBe(500);
    expect(applyResponse.body).toEqual({ message: "Failed to send portfolio." });

    prismaMock.$transaction.mockRejectedValue(new Error("DB error"));
    const declineResponse = await runRouteStack(declineStack, {
      user: commissionerUser,
      params: { id: "commission-1", artistId: "artist-1" },
    });
    expect(declineResponse.statusCode).toBe(500);
    expect(declineResponse.body).toEqual({
      message: "Failed to decline applicant.",
    });
    consoleSpy.mockRestore();
  });
});

describe("POST /commission", () => {
  const createStack = getRouteStack("post", "/");
  const validBody = {
    prompt: "  Paint a portrait  ",
    budget: 300,
    timeline: "1 week",
    fusionCommission: false,
    artGroupIds: ["group-1"],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.commissioner.upsert.mockResolvedValue({ id: "commissioner-1" });
    prismaMock.artist.findMany.mockResolvedValue([]);
    prismaMock.artGroup.findMany.mockResolvedValue([]);
  });

  it("returns 403 for an artist account", async () => {
    const response = await runRouteStack(createStack, {
      user: artistUser,
      body: validBody,
    });

    expect(response.statusCode).toBe(403);
    expect(prismaMock.commission.create).not.toHaveBeenCalled();
  });

  it("returns 400 with empty input", async () => {
    const response = await runRouteStack(createStack, {
      user: commissionerUser,
      body: {},
    });

    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({ message: "A prompt is required." });
    expect(prismaMock.commission.create).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid budget, fusionCommission, artGroupIds, or fusion artist cap", async () => {
    const badBudget = await runRouteStack(createStack, {
      user: commissionerUser,
      body: { ...validBody, budget: -5 },
    });
    expect(badBudget.statusCode).toBe(400);
    expect(badBudget.body).toEqual({ message: "A valid gage is required." });

    const badFusion = await runRouteStack(createStack, {
      user: commissionerUser,
      body: { ...validBody, fusionCommission: "false" },
    });
    expect(badFusion.statusCode).toBe(400);
    expect(badFusion.body).toEqual({
      message: "A valid fusion commission value is required.",
    });

    const tooManyGroups = await runRouteStack(createStack, {
      user: commissionerUser,
      body: { ...validBody, artGroupIds: ["g1", "g2", "g3"] },
    });
    expect(tooManyGroups.statusCode).toBe(400);

    const tooManyArtists = await runRouteStack(createStack, {
      user: commissionerUser,
      body: {
        ...validBody,
        fusionCommission: true,
        artistIds: ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9"],
      },
    });
    expect(tooManyArtists.statusCode).toBe(400);
    expect(tooManyArtists.body).toEqual({
      message: "A fusion commission can have at most 8 artists.",
    });
  });

  it("returns 400 when referenced artists, applicants, or art groups do not exist", async () => {
    prismaMock.artGroup.findMany.mockResolvedValue([]);
    const response = await runRouteStack(createStack, {
      user: commissionerUser,
      body: validBody,
    });

    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({
      message:
        "The requested artists, applicants, and art groups must be valid.",
    });
    expect(prismaMock.commission.create).not.toHaveBeenCalled();
  });

  it("creates and returns a serialized commission with correct input", async () => {
    prismaMock.artGroup.findMany.mockResolvedValue([{ id: "group-1" }]);
    prismaMock.commission.create.mockResolvedValue({
      ...baseCommissionRecord,
      prompt: "Paint a portrait",
      budget: 300,
      artGroups: [{ artGroupId: "group-1" }],
    });

    const response = await runRouteStack(createStack, {
      user: commissionerUser,
      body: validBody,
    });

    expect(response.statusCode).toBe(201);
    expect(response.body).toMatchObject({
      prompt: "Paint a portrait",
      budget: 300,
      artGroupIds: ["group-1"],
      artistIds: [],
    });
  });

  it("returns 500 when creating the commission fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.artGroup.findMany.mockResolvedValue([{ id: "group-1" }]);
    prismaMock.commission.create.mockRejectedValue(new Error("DB error"));

    const response = await runRouteStack(createStack, {
      user: commissionerUser,
      body: validBody,
    });

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to create commission." });
    consoleSpy.mockRestore();
  });
});

describe("PUT /commission/:id", () => {
  const updateStack = getRouteStack("put", "/:id");
  const validUpdateBody = {
    prompt: "Updated portrait",
    commissionerId: "commissioner-1",
    artistIds: ["artist-1"],
    started: true,
    fusionCommission: false,
    budget: 400,
    timeline: "3 weeks",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.$transaction.mockImplementation(async (callback) =>
      callback(prismaMock),
    );
  });

  it("returns 403 for artist account or mismatched commissionerId", async () => {
    const artistResponse = await runRouteStack(updateStack, {
      user: artistUser,
      params: { id: "commission-1" },
      body: validUpdateBody,
    });
    expect(artistResponse.statusCode).toBe(403);

    const otherCommissionerResponse = await runRouteStack(updateStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
      body: { ...validUpdateBody, commissionerId: "commissioner-2" },
    });
    expect(otherCommissionerResponse.statusCode).toBe(403);
    expect(otherCommissionerResponse.body).toEqual({
      message: "You cannot update a commission for another user.",
    });
  });

  it("returns 400 for empty or invalid update details", async () => {
    const emptyResponse = await runRouteStack(updateStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
      body: {},
    });
    expect(emptyResponse.statusCode).toBe(400);

    const badGroupsResponse = await runRouteStack(updateStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
      body: { ...validUpdateBody, artGroupIds: ["g1", "g1"] },
    });
    expect(badGroupsResponse.statusCode).toBe(400);
    expect(badGroupsResponse.body).toEqual({
      message: "A commission can target at most two unique art groups.",
    });
  });

  it("returns 404 when commission does not exist", async () => {
    prismaMock.commission.findFirst.mockResolvedValue(null);
    prismaMock.commissioner.findUnique.mockResolvedValue({
      id: "commissioner-1",
    });
    prismaMock.artist.findMany.mockResolvedValue([{ id: "artist-1" }]);

    const response = await runRouteStack(updateStack, {
      user: commissionerUser,
      params: { id: "missing" },
      body: validUpdateBody,
    });

    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Commission not found." });
  });

  it("returns 400 when changing fusion setting or assigning non-applicant artist", async () => {
    prismaMock.commission.findFirst.mockResolvedValue({
      ...baseCommissionRecord,
      fusionCommission: true,
      applicants: [{ artistId: "artist-1" }],
    });
    prismaMock.commissioner.findUnique.mockResolvedValue({
      id: "commissioner-1",
    });
    prismaMock.artist.findMany.mockResolvedValue([{ id: "artist-1" }]);

    const fusionChangeResponse = await runRouteStack(updateStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
      body: validUpdateBody,
    });
    expect(fusionChangeResponse.statusCode).toBe(400);
    expect(fusionChangeResponse.body).toEqual({
      message: "A commission's fusion setting cannot be changed after creation.",
    });

    prismaMock.commission.findFirst.mockResolvedValue({
      ...baseCommissionRecord,
      applicants: [],
      artists: [],
    });
    const ineligibleArtistResponse = await runRouteStack(updateStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
      body: validUpdateBody,
    });
    expect(ineligibleArtistResponse.statusCode).toBe(400);
    expect(ineligibleArtistResponse.body).toEqual({
      message: "Only artists who applied to this commission can be assigned.",
    });
  });

  it("updates the commission and ensures a chat when started with correct input", async () => {
    prismaMock.commission.findFirst.mockResolvedValue({
      ...baseCommissionRecord,
      applicants: [{ artistId: "artist-1" }],
      artists: [],
    });
    prismaMock.commissioner.findUnique.mockResolvedValue({
      id: "commissioner-1",
    });
    prismaMock.artist.findMany.mockResolvedValue([{ id: "artist-1" }]);
    prismaMock.commission.update.mockResolvedValue({
      ...baseCommissionRecord,
      prompt: "Updated portrait",
      started: true,
      artists: [{ artistId: "artist-1" }],
    });
    const response = await runRouteStack(updateStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
      body: validUpdateBody,
    });

    expect(prismaMock.chat.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { commissionId: "commission-1" },
        create: expect.objectContaining({
          commissionId: "commission-1",
          artistId: "artist-1",
          commissionerId: "commissioner-1",
        }),
        update: {},
      }),
    );
    expect(response.statusCode).toBe(200);
    expect(response.body).toMatchObject({
      prompt: "Updated portrait",
      started: true,
      artistIds: ["artist-1"],
    });
  });

  it("returns 500 when updating the commission fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.commission.findFirst.mockRejectedValue(new Error("DB error"));

    const response = await runRouteStack(updateStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
      body: validUpdateBody,
    });

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to update commission." });
    consoleSpy.mockRestore();
  });
});

describe("DELETE /commission/:id", () => {
  const deleteStack = getRouteStack("delete", "/:id");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for an artist account", async () => {
    const response = await runRouteStack(deleteStack, {
      user: artistUser,
      params: { id: "commission-1" },
    });

    expect(response.statusCode).toBe(403);
    expect(prismaMock.commission.deleteMany).not.toHaveBeenCalled();
  });

  it("returns 404 for empty or non-existent commission id", async () => {
    prismaMock.commission.deleteMany.mockResolvedValue({ count: 0 });
    const response = await runRouteStack(deleteStack, {
      user: commissionerUser,
      params: { id: "" },
    });

    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Commission not found." });
  });

  it("deletes the commission and returns 204", async () => {
    prismaMock.commission.deleteMany.mockResolvedValue({ count: 1 });
    const response = await runRouteStack(deleteStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
    });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBeUndefined();
  });

  it("returns 500 when deleting the commission fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.commission.deleteMany.mockRejectedValue(new Error("DB error"));

    const response = await runRouteStack(deleteStack, {
      user: commissionerUser,
      params: { id: "commission-1" },
    });

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to delete commission." });
    consoleSpy.mockRestore();
  });
});

describe("retainer.service.createRetainer", () => {
  it("rejects empty and invalid retainer details, then creates a retainer for correct input", async () => {
    const { createRetainer, CommissionServiceError } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));

    await expect(createRetainer("commissioner-1", {})).rejects.toMatchObject({
      name: "CommissionServiceError",
      status: 400,
      message: "A prompt is required.",
    });
    expect(CommissionServiceError).toBeTypeOf("function");

    await expect(
      createRetainer("commissioner-1", {
        prompt: "Portrait",
        budget: 100,
        cadence: "DAILY",
        artGroupId: "group-1",
      }),
    ).rejects.toMatchObject({ status: 400, message: "Cadence must be WEEKLY or MONTHLY." });

    prismaMock.artGroup.findUnique.mockResolvedValue(null);
    await expect(
      createRetainer("commissioner-1", {
        prompt: "Portrait",
        budget: 100,
        cadence: "WEEKLY",
        artGroupId: "missing-group",
      }),
    ).rejects.toMatchObject({ status: 404, message: "Art group not found." });

    prismaMock.artGroup.findUnique.mockResolvedValue({ id: "group-1" });
    prismaMock.retainer.create.mockResolvedValue({ id: "retainer-1", prompt: "Portrait" });
    const created = await createRetainer("commissioner-1", {
      prompt: " Portrait ",
      budget: 100,
      cadence: "WEEKLY",
      artGroupId: "group-1",
      timeline: "  2 weeks  ",
    });
    expect(created).toMatchObject({ id: "retainer-1", prompt: "Portrait", cycles: [] });
    expect(prismaMock.retainer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        commissionerId: "commissioner-1",
        artGroupId: "group-1",
        prompt: "Portrait",
        budget: 100,
        cadence: "WEEKLY",
        timeline: "2 weeks",
        nextCycleAt: expect.any(Date),
      }),
    });
  });
});

describe("retainer.service rotateCycle via processDueRetainerCycles", () => {
  it("expires pending offers, completes the commission, credits the art group, and rotates the cycle", async () => {
    const { processDueRetainerCycles } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    const now = new Date("2026-06-20T12:00:00.000Z");
    const cycleEndsAt = new Date("2026-06-10T12:00:00.000Z");
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));
    prismaMock.retainer.findMany.mockResolvedValue([{ id: "retainer-1" }]);
    prismaMock.retainer.findUnique.mockResolvedValue({
      id: "retainer-1", active: true, artGroupId: "group-1", commissionerId: "commissioner-1",
      prompt: "Portrait", budget: 120, cadence: "WEEKLY", nextCycleAt: cycleEndsAt,
      cycles: [{ id: "cycle-1", cycleNumber: 1, startsAt: new Date("2026-06-03T12:00:00Z"), endsAt: cycleEndsAt, status: "ACTIVE", currentArtistId: "artist-1", commissionId: "commission-1" }],
    });
    prismaMock.commission.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.artGroupArtist.findMany.mockResolvedValue([{ artistId: "artist-2" }]);
    prismaMock.retainerCycle.create.mockResolvedValue({ id: "cycle-2", endsAt: new Date("2026-06-27T12:00:00Z"), currentArtistId: "artist-2" });

    await processDueRetainerCycles(now);

    expect(prismaMock.retainerCycleOffer.updateMany).toHaveBeenCalledWith({
      where: { cycleId: "cycle-1", status: "PENDING" },
      data: { status: "EXPIRED", respondedAt: cycleEndsAt },
    });
    expect(prismaMock.commission.updateMany).toHaveBeenCalledWith({
      where: { id: "commission-1", completedAt: null },
      data: { completedAt: cycleEndsAt },
    });
    expect(prismaMock.commissionCompletionCredit.upsert).toHaveBeenCalledWith({
      where: { commissionId_artGroupId: { commissionId: "commission-1", artGroupId: "group-1" } },
      create: { commissionId: "commission-1", artGroupId: "group-1" },
      update: {},
    });
    expect(prismaMock.retainerCycle.updateMany).toHaveBeenCalledWith({
      where: { id: "cycle-1", status: { in: ["OFFERING", "ACTIVE", "NO_ARTISTS"] } },
      data: { status: "ROTATED" },
    });
  });
});

describe("retainer.service assignNextArtist via respondToRetainerOffer", () => {
  it("offers the next not-yet-offered artist after a decline", async () => {
    const { respondToRetainerOffer } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));
    prismaMock.retainerCycle.findFirst.mockResolvedValue({
      id: "cycle-1", status: "OFFERING", endsAt: new Date("2099-01-01T00:00:00Z"), currentArtistId: "artist-1",
      retainer: { active: true, approvedAt: new Date(), artGroupId: "group-1", commissionerId: "commissioner-1", prompt: "Portrait", budget: 120, timeline: null },
    });
    prismaMock.retainerCycleOffer.findUnique.mockResolvedValue({ id: "offer-1", status: "PENDING" });
    prismaMock.retainerCycleOffer.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.artGroupArtist.findUnique.mockResolvedValue({ artistId: "artist-1" });
    prismaMock.artGroupArtist.findMany.mockResolvedValue([{ artistId: "artist-1" }, { artistId: "artist-2" }]);
    prismaMock.retainerCycleOffer.findMany.mockResolvedValue([{ artistId: "artist-1" }]);
    prismaMock.retainerCycleOffer.create.mockResolvedValue({});
    prismaMock.retainerCycle.update.mockResolvedValue({});

    const result = await respondToRetainerOffer("retainer-1", "cycle-1", "artist-1", "decline");

    expect(result).toMatchObject({ outcome: "declined", cycleId: "cycle-1", status: "OFFERING", currentArtistId: "artist-2" });
    expect(prismaMock.retainerCycleOffer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ cycleId: "cycle-1", artistId: "artist-2", status: "PENDING" }),
    });
    expect(prismaMock.retainerCycle.update).toHaveBeenCalledWith({
      where: { id: "cycle-1" }, data: { currentArtistId: "artist-2" },
    });
  });

  it("marks the cycle NO_ARTISTS when every group member already received an offer", async () => {
    const { respondToRetainerOffer } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));
    prismaMock.retainerCycle.findFirst.mockResolvedValue({
      id: "cycle-1", status: "OFFERING", endsAt: new Date("2099-01-01T00:00:00Z"), currentArtistId: "artist-1",
      retainer: { active: true, approvedAt: new Date(), artGroupId: "group-1" },
    });
    prismaMock.retainerCycleOffer.findUnique.mockResolvedValue({ id: "offer-1", status: "PENDING" });
    prismaMock.retainerCycleOffer.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.artGroupArtist.findUnique.mockResolvedValue({ artistId: "artist-1" });
    prismaMock.artGroupArtist.findMany.mockResolvedValue([{ artistId: "artist-1" }]);
    prismaMock.retainerCycleOffer.findMany.mockResolvedValue([{ artistId: "artist-1" }]);
    prismaMock.retainerCycle.update.mockResolvedValue({});

    const result = await respondToRetainerOffer("retainer-1", "cycle-1", "artist-1", "decline");

    expect(result).toEqual({ outcome: "declined", cycleId: "cycle-1", status: "NO_ARTISTS", currentArtistId: null });
    expect(prismaMock.retainerCycle.update).toHaveBeenCalledWith({
      where: { id: "cycle-1" }, data: { status: "NO_ARTISTS", currentArtistId: null },
    });
    expect(prismaMock.retainerCycleOffer.create).not.toHaveBeenCalled();
  });
});

describe("retainer.service.approveRetainer", () => {
  it("rejects missing, inactive, already-approved, and concurrently approved retainers", async () => {
    const { approveRetainer } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));

    prismaMock.retainer.findFirst.mockResolvedValue(null);
    await expect(approveRetainer("owner-1", "missing")).rejects.toMatchObject({ status: 404 });
    prismaMock.retainer.findFirst.mockResolvedValue({ id: "r1", active: false, cycles: [] });
    await expect(approveRetainer("owner-1", "r1")).rejects.toMatchObject({ status: 409, message: "This retainer is inactive." });
    prismaMock.retainer.findFirst.mockResolvedValue({ id: "r1", active: true, approvedAt: new Date(), cycles: [] });
    await expect(approveRetainer("owner-1", "r1")).rejects.toMatchObject({ status: 409, message: "This retainer has already been approved." });
    prismaMock.retainer.findFirst.mockResolvedValue({ id: "r1", active: true, approvedAt: null, cycles: [] });
    prismaMock.retainer.updateMany.mockResolvedValue({ count: 0 });
    await expect(approveRetainer("owner-1", "r1")).rejects.toMatchObject({ status: 409, message: "This retainer has already been approved." });
  });

  it("approves a retainer, creates its first cycle, and offers it to a group artist", async () => {
    const { approveRetainer } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));
    prismaMock.retainer.findFirst.mockResolvedValue({
      id: "r1", active: true, approvedAt: null, artGroupId: "group-1", cadence: "WEEKLY", cycles: [],
    });
    prismaMock.retainer.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.artGroupArtist.findMany.mockResolvedValue([{ artistId: "artist-1" }]);
    prismaMock.retainerCycle.create.mockResolvedValue({ id: "cycle-1", endsAt: new Date("2099-01-01T00:00:00Z"), status: "OFFERING", currentArtistId: "artist-1" });
    prismaMock.retainerCycleOffer.create.mockResolvedValue({ id: "offer-1" });
    prismaMock.retainer.update.mockResolvedValue({ id: "r1", active: true, approvedAt: new Date() });

    const approved = await approveRetainer("owner-1", "r1");

    expect(approved).toMatchObject({ id: "r1", cycles: [{ id: "cycle-1", status: "OFFERING", currentArtistId: "artist-1" }] });
    expect(prismaMock.retainerCycleOffer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ cycleId: "cycle-1", artistId: "artist-1", status: "PENDING" }),
    });
    expect(prismaMock.retainer.update).toHaveBeenCalledWith({
      where: { id: "r1" }, data: { nextCycleAt: new Date("2099-01-01T00:00:00Z") },
    });
  });
});

describe("retainer.service.listCommissionerRetainers", () => {
  it("returns the commissioner's retainers with art-group and cycle details", async () => {
    const { listCommissionerRetainers } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    const retainers = [{ id: "retainer-1", commissionerId: "commissioner-1", cycles: [] }];
    prismaMock.retainer.findMany.mockResolvedValue(retainers);

    const result = await listCommissionerRetainers("commissioner-1");

    expect(result).toBe(retainers);
    expect(prismaMock.retainer.findMany).toHaveBeenCalledWith({
      where: { commissionerId: "commissioner-1" },
      include: {
        artGroup: { select: { id: true, artStyle: true } },
        cycles: expect.objectContaining({
          orderBy: { cycleNumber: "desc" },
          take: 10,
          include: expect.objectContaining({
            currentArtist: { select: { id: true, surname: true, familyName: true } },
            offers: expect.objectContaining({ orderBy: { offeredAt: "asc" } }),
          }),
        }),
      },
      orderBy: { createdAt: "desc" },
    });
  });

  it("returns an empty list when no retainers are found", async () => {
    const { listCommissionerRetainers } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    prismaMock.retainer.findMany.mockResolvedValue([]);

    await expect(listCommissionerRetainers("commissioner-1")).resolves.toEqual([]);
  });
});

describe("retainer.service listArtGroupRetainers and listPendingRetainerOffers", () => {
  it("returns empty results when the artist has no group or no pending offers", async () => {
    const { listArtGroupRetainers, listPendingRetainerOffers } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    prismaMock.artGroupArtist.findUnique.mockResolvedValue(null);
    await expect(listArtGroupRetainers("artist-1")).resolves.toEqual([]);
    expect(prismaMock.retainer.findMany).not.toHaveBeenCalled();
    prismaMock.retainerCycleOffer.findMany.mockResolvedValue([]);
    await expect(listPendingRetainerOffers("artist-1")).resolves.toEqual([]);
  });

  it("queries group retainers and pending offers for correct artist input", async () => {
    const { listArtGroupRetainers, listPendingRetainerOffers } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    prismaMock.artGroupArtist.findUnique.mockResolvedValue({ artGroupId: "group-1" });
    prismaMock.retainer.findMany.mockResolvedValue([{ id: "retainer-1" }]);
    prismaMock.retainerCycleOffer.findMany.mockResolvedValue([{ id: "offer-1" }]);
    await expect(listArtGroupRetainers("artist-1")).resolves.toEqual([{ id: "retainer-1" }]);
    expect(prismaMock.retainer.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { artGroupId: "group-1", active: true } }));
    await expect(listPendingRetainerOffers("artist-1")).resolves.toEqual([{ id: "offer-1" }]);
    expect(prismaMock.retainerCycleOffer.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ artistId: "artist-1", status: "PENDING" }) }));
  });

  it("propagates wrong/malformed artist lookup failures", async () => {
    const { listArtGroupRetainers, listPendingRetainerOffers } = await vi.importActual(
      "../../server/modules/retainer/retainer.service.js",
    );
    prismaMock.artGroupArtist.findUnique.mockRejectedValue(new Error("bad artist lookup"));
    await expect(listArtGroupRetainers("")).rejects.toThrow("bad artist lookup");
    prismaMock.retainerCycleOffer.findMany.mockRejectedValue(new Error("bad offer lookup"));
    await expect(listPendingRetainerOffers("")).rejects.toThrow("bad offer lookup");
  });
});

describe("retainer.service.updateRetainer", () => {
  it("rejects empty and invalid changes, then updates valid changes", async () => {
    const { updateRetainer } = await vi.importActual("../../server/modules/retainer/retainer.service.js");
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));
    await expect(updateRetainer("commissioner-1", "r1", {})).rejects.toMatchObject({ status: 400 });
    await expect(updateRetainer("commissioner-1", "r1", { budget: -1 })).rejects.toMatchObject({ status: 400, message: "A valid gage is required." });
    prismaMock.retainer.findFirst.mockResolvedValue({ id: "r1", active: true, cycles: [] });
    prismaMock.retainer.update.mockResolvedValue({ id: "r1", prompt: "Updated", budget: 200 });
    await expect(updateRetainer("commissioner-1", "r1", { prompt: " Updated ", budget: 200 })).resolves.toEqual({ id: "r1", prompt: "Updated", budget: 200 });
    expect(prismaMock.retainer.update).toHaveBeenCalledWith({ where: { id: "r1" }, data: { prompt: "Updated", budget: 200 } });
  });

  it("returns not found for an empty/nonexistent retainer", async () => {
    const { updateRetainer } = await vi.importActual("../../server/modules/retainer/retainer.service.js");
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));
    prismaMock.retainer.findFirst.mockResolvedValue(null);
    await expect(updateRetainer("commissioner-1", "", { active: false })).rejects.toMatchObject({ status: 404 });
  });
});

describe("retainer.service.cancelRetainer", () => {
  it("handles empty and unauthorized inputs, and cancels an active retainer", async () => {
    const { cancelRetainer } = await vi.importActual("../../server/modules/retainer/retainer.service.js");
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));
    prismaMock.retainer.findUnique.mockResolvedValue(null);
    await expect(cancelRetainer("commissioner-1", "")).rejects.toMatchObject({ status: 404 });
    prismaMock.retainer.findUnique.mockResolvedValue({ id: "r1", commissionerId: "other", active: true, artGroup: { ownerId: "owner" }, cycles: [] });
    await expect(cancelRetainer("stranger", "r1")).rejects.toMatchObject({ status: 403 });
    prismaMock.retainer.findUnique.mockResolvedValue({ id: "r1", commissionerId: "commissioner-1", active: true, artGroup: { ownerId: "owner" }, cycles: [{ id: "cycle-1", status: "OFFERING" }] });
    prismaMock.retainer.update.mockResolvedValue({});
    prismaMock.retainerCycleOffer.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.retainerCycle.updateMany.mockResolvedValue({ count: 1 });
    await expect(cancelRetainer("commissioner-1", "r1")).resolves.toMatchObject({ id: "r1", active: false });
    expect(prismaMock.retainerCycleOffer.updateMany).toHaveBeenCalled();
    expect(prismaMock.retainerCycle.updateMany).toHaveBeenCalled();
  });
});

describe("retainer.service.respondToRetainerOffer", () => {
  it("rejects empty/invalid decisions and unavailable offers, and accepts a valid offer", async () => {
    const { respondToRetainerOffer } = await vi.importActual("../../server/modules/retainer/retainer.service.js");
    prismaMock.$transaction.mockImplementation((callback) => callback(prismaMock));
    await expect(respondToRetainerOffer("", "", "", "")).rejects.toMatchObject({ status: 400 });
    prismaMock.retainerCycle.findFirst.mockResolvedValue(null);
    await expect(respondToRetainerOffer("r1", "missing", "artist-1", "accept")).rejects.toMatchObject({ status: 404 });
    prismaMock.retainerCycle.findFirst.mockResolvedValue({ id: "cycle-1", status: "OFFERING", endsAt: new Date("2099-01-01"), currentArtistId: "artist-1", retainer: { active: true, approvedAt: new Date(), artGroupId: "group-1", commissionerId: "commissioner-1", prompt: "Portrait", budget: 100, timeline: null } });
    prismaMock.retainerCycleOffer.findUnique.mockResolvedValue({ id: "offer-1", status: "PENDING" });
    prismaMock.retainerCycleOffer.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.artGroupArtist.findUnique.mockResolvedValue({ artistId: "artist-1" });
    prismaMock.commission.create.mockResolvedValue({ id: "commission-1" });
    prismaMock.chat.upsert.mockResolvedValue({ id: "chat-1" });
    prismaMock.retainerCycle.update.mockResolvedValue({});
    await expect(respondToRetainerOffer("r1", "cycle-1", "artist-1", "accept")).resolves.toMatchObject({ outcome: "accepted", commission: { id: "commission-1" } });
    expect(prismaMock.commission.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        commissionerId: "commissioner-1",
        prompt: "Portrait",
        budget: 100,
        timeline: null,
        started: true,
        fusionCommission: false,
        artists: { create: { artistId: "artist-1" } },
        artGroups: { create: { artGroupId: "group-1" } },
        enteredAt: expect.any(Date),
        startedAt: expect.any(Date),
      }),
    });
    expect(prismaMock.chat.upsert).toHaveBeenCalledOnce();
  });
});
