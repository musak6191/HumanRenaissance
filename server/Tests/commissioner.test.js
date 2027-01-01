import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  findManyMock,
  findUniqueMock,
  createMock,
  updateMock,
  deleteMock,
} = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  findUniqueMock: vi.fn(),
  createMock: vi.fn(),
  updateMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock("../../server/prisma.js", () => ({
  default: {
    commissioner: {
      findMany: (...args) => findManyMock(...args),
      findUnique: (...args) => findUniqueMock(...args),
      create: (...args) => createMock(...args),
      update: (...args) => updateMock(...args),
      delete: (...args) => deleteMock(...args),
    },
  },
}));

import commissionerRouter from "../../server/routes/commissioner.js";

function getRouteStack(method, path) {
  const layer = commissionerRouter.stack.find(
    (entry) => entry.route?.path === path && entry.route.methods[method],
  );
  return layer.route.stack.map((entry) => entry.handle);
}

async function runRouteStack(stack, request, response) {
  let index = 0;
  let pendingHandler;
  const next = () => {
    const handler = stack[index];
    index += 1;
    if (handler) {
      pendingHandler = Promise.resolve(handler(request, response, next));
      return pendingHandler;
    }
  };
  const firstHandler = stack[index];
  index += 1;
  if (firstHandler) {
    await firstHandler(request, response, next);
  }
  if (pendingHandler) {
    await pendingHandler;
  }
}

function createMockResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
  };
}

const commissionerUser = { userId: "commissioner-1", accountType: "commissioner" };
const artistUser = { userId: "artist-1", accountType: "artist" };
const sampleProfile = {
  id: "commissioner-1",
  surname: "Grace",
  familyName: "Hopper",
  biography: "Art collector",
  city: "Berlin",
  zipCode: "10115",
  country: "Germany",
};

describe("GET /commissioner", () => {
  const listStack = getRouteStack("get", "/commissioner");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns an empty array when the user has no commissioner profile", async () => {
    findManyMock.mockResolvedValue([]);
    const response = createMockResponse();

    await runRouteStack(listStack, { user: commissionerUser }, response);

    expect(findManyMock).toHaveBeenCalledWith({
      where: { id: "commissioner-1" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("returns the current user's commissioner profile", async () => {
    findManyMock.mockResolvedValue([sampleProfile]);
    const response = createMockResponse();

    await runRouteStack(listStack, { user: commissionerUser }, response);

    expect(findManyMock).toHaveBeenCalledWith({
      where: { id: "commissioner-1" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual([sampleProfile]);
  });

  it("returns 500 when loading commissioners fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findManyMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(listStack, { user: commissionerUser }, response);

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to load commissioners." });
    consoleSpy.mockRestore();
  });
});

describe("GET /commissioner/:id", () => {
  const getByIdStack = getRouteStack("get", "/commissioner/:id");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for empty or another user's id", async () => {
    const emptyIdResponse = createMockResponse();
    await runRouteStack(
      getByIdStack,
      { user: commissionerUser, params: { id: "" } },
      emptyIdResponse,
    );

    expect(emptyIdResponse.statusCode).toBe(403);
    expect(emptyIdResponse.body).toEqual({
      message: "You cannot access this profile.",
    });

    const otherUserResponse = createMockResponse();
    await runRouteStack(
      getByIdStack,
      { user: commissionerUser, params: { id: "commissioner-2" } },
      otherUserResponse,
    );

    expect(otherUserResponse.statusCode).toBe(403);
    expect(otherUserResponse.body).toEqual({
      message: "You cannot access this profile.",
    });
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the user's profile does not exist", async () => {
    findUniqueMock.mockResolvedValue(null);
    const response = createMockResponse();

    await runRouteStack(
      getByIdStack,
      { user: commissionerUser, params: { id: "commissioner-1" } },
      response,
    );

    expect(findUniqueMock).toHaveBeenCalledWith({
      where: { id: "commissioner-1" },
    });
    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Commissioner not found." });
  });

  it("returns the commissioner profile for the owner", async () => {
    findUniqueMock.mockResolvedValue(sampleProfile);
    const response = createMockResponse();

    await runRouteStack(
      getByIdStack,
      { user: commissionerUser, params: { id: "commissioner-1" } },
      response,
    );

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual(sampleProfile);
  });

  it("returns 500 when loading the commissioner fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(
      getByIdStack,
      { user: commissionerUser, params: { id: "commissioner-1" } },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to load commissioner." });
    consoleSpy.mockRestore();
  });
});

describe("POST /commissioner", () => {
  const createStack = getRouteStack("post", "/commissioner");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for a wrong account type (artist)", async () => {
    const response = createMockResponse();

    await runRouteStack(
      createStack,
      { user: artistUser, body: sampleProfile },
      response,
    );

    expect(response.statusCode).toBe(403);
    expect(response.body).toEqual({
      message: "This account cannot access this resource.",
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("passes undefined profile fields to prisma when body is empty", async () => {
    createMock.mockResolvedValue({ id: "commissioner-1" });
    const response = createMockResponse();

    await runRouteStack(
      createStack,
      { user: commissionerUser, body: {} },
      response,
    );

    expect(createMock).toHaveBeenCalledWith({
      data: {
        id: "commissioner-1",
        surname: undefined,
        familyName: undefined,
        biography: undefined,
        city: undefined,
        zipCode: undefined,
        country: undefined,
      },
    });
    expect(response.statusCode).toBe(201);
  });

  it("creates a commissioner using req.user.userId and ignores email/passwordHash", async () => {
    createMock.mockResolvedValue(sampleProfile);
    const response = createMockResponse();

    await runRouteStack(
      createStack,
      {
        user: commissionerUser,
        body: {
          ...sampleProfile,
          id: "spoofed-id",
          email: "spoof@example.com",
          passwordHash: "spoof-hash",
        },
      },
      response,
    );

    expect(createMock).toHaveBeenCalledWith({
      data: {
        id: "commissioner-1",
        surname: "Grace",
        familyName: "Hopper",
        biography: "Art collector",
        city: "Berlin",
        zipCode: "10115",
        country: "Germany",
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.body).toEqual(sampleProfile);
  });

  it("returns 500 when creating the commissioner fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    createMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(
      createStack,
      { user: commissionerUser, body: sampleProfile },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to create commissioner." });
    consoleSpy.mockRestore();
  });
});

describe("PUT /commissioner/:id", () => {
  const updateStack = getRouteStack("put", "/commissioner/:id");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for a wrong account type or another user's id", async () => {
    const artistResponse = createMockResponse();
    await runRouteStack(
      updateStack,
      { user: artistUser, params: { id: "artist-1" }, body: sampleProfile },
      artistResponse,
    );

    expect(artistResponse.statusCode).toBe(403);
    expect(artistResponse.body).toEqual({
      message: "This account cannot access this resource.",
    });

    const emptyIdResponse = createMockResponse();
    await runRouteStack(
      updateStack,
      { user: commissionerUser, params: { id: "" }, body: sampleProfile },
      emptyIdResponse,
    );

    expect(emptyIdResponse.statusCode).toBe(403);
    expect(emptyIdResponse.body).toEqual({
      message: "You cannot update this profile.",
    });

    const otherUserResponse = createMockResponse();
    await runRouteStack(
      updateStack,
      {
        user: commissionerUser,
        params: { id: "commissioner-2" },
        body: sampleProfile,
      },
      otherUserResponse,
    );

    expect(otherUserResponse.statusCode).toBe(403);
    expect(otherUserResponse.body).toEqual({
      message: "You cannot update this profile.",
    });
    expect(findUniqueMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the commissioner profile does not exist", async () => {
    findUniqueMock.mockResolvedValue(null);
    const response = createMockResponse();

    await runRouteStack(
      updateStack,
      {
        user: commissionerUser,
        params: { id: "commissioner-1" },
        body: sampleProfile,
      },
      response,
    );

    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Commissioner not found." });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("updates allowed fields with correct input and ignores email/passwordHash", async () => {
    const updatedProfile = { ...sampleProfile, city: "Munich" };
    findUniqueMock.mockResolvedValue(sampleProfile);
    updateMock.mockResolvedValue(updatedProfile);
    const response = createMockResponse();

    await runRouteStack(
      updateStack,
      {
        user: commissionerUser,
        params: { id: "commissioner-1" },
        body: {
          ...updatedProfile,
          email: "ignored@example.com",
          passwordHash: "ignored-hash",
        },
      },
      response,
    );

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "commissioner-1" },
      data: {
        surname: "Grace",
        familyName: "Hopper",
        biography: "Art collector",
        city: "Munich",
        zipCode: "10115",
        country: "Germany",
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual(updatedProfile);
  });

  it("passes undefined fields to prisma update when body is empty", async () => {
    findUniqueMock.mockResolvedValue(sampleProfile);
    updateMock.mockResolvedValue(sampleProfile);
    const response = createMockResponse();

    await runRouteStack(
      updateStack,
      {
        user: commissionerUser,
        params: { id: "commissioner-1" },
        body: {},
      },
      response,
    );

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "commissioner-1" },
      data: {
        surname: undefined,
        familyName: undefined,
        biography: undefined,
        city: undefined,
        zipCode: undefined,
        country: undefined,
      },
    });
    expect(response.statusCode).toBe(200);
  });

  it("returns 500 when updating the commissioner fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueMock.mockResolvedValue(sampleProfile);
    updateMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(
      updateStack,
      {
        user: commissionerUser,
        params: { id: "commissioner-1" },
        body: sampleProfile,
      },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to update commissioner." });
    consoleSpy.mockRestore();
  });
});

describe("DELETE /commissioner/:id", () => {
  const deleteStack = getRouteStack("delete", "/commissioner/:id");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for a wrong account type or empty/other user id", async () => {
    const artistResponse = createMockResponse();
    await runRouteStack(
      deleteStack,
      { user: artistUser, params: { id: "artist-1" } },
      artistResponse,
    );

    expect(artistResponse.statusCode).toBe(403);
    expect(artistResponse.body).toEqual({
      message: "This account cannot access this resource.",
    });

    const emptyIdResponse = createMockResponse();
    await runRouteStack(
      deleteStack,
      { user: commissionerUser, params: { id: "" } },
      emptyIdResponse,
    );

    expect(emptyIdResponse.statusCode).toBe(403);
    expect(emptyIdResponse.body).toEqual({
      message: "You cannot delete this profile.",
    });

    const otherUserResponse = createMockResponse();
    await runRouteStack(
      deleteStack,
      { user: commissionerUser, params: { id: "commissioner-2" } },
      otherUserResponse,
    );

    expect(otherUserResponse.statusCode).toBe(403);
    expect(otherUserResponse.body).toEqual({
      message: "You cannot delete this profile.",
    });
    expect(findUniqueMock).not.toHaveBeenCalled();
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the commissioner profile does not exist", async () => {
    findUniqueMock.mockResolvedValue(null);
    const response = createMockResponse();

    await runRouteStack(
      deleteStack,
      { user: commissionerUser, params: { id: "commissioner-1" } },
      response,
    );

    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Commissioner not found." });
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("deletes the commissioner profile and returns 204 for the owner", async () => {
    findUniqueMock.mockResolvedValue(sampleProfile);
    deleteMock.mockResolvedValue(sampleProfile);
    const response = createMockResponse();

    await runRouteStack(
      deleteStack,
      { user: commissionerUser, params: { id: "commissioner-1" } },
      response,
    );

    expect(deleteMock).toHaveBeenCalledWith({
      where: { id: "commissioner-1" },
    });
    expect(response.statusCode).toBe(204);
    expect(response.body).toBeUndefined();
  });

  it("returns 500 when deleting the commissioner fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueMock.mockResolvedValue(sampleProfile);
    deleteMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(
      deleteStack,
      { user: commissionerUser, params: { id: "commissioner-1" } },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to delete commissioner." });
    consoleSpy.mockRestore();
  });
});
