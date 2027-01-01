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
    artist: {
      findMany: (...args) => findManyMock(...args),
      findUnique: (...args) => findUniqueMock(...args),
      create: (...args) => createMock(...args),
      update: (...args) => updateMock(...args),
      delete: (...args) => deleteMock(...args),
    },
  },
}));

import artistRouter from "../../server/routes/artist.js";

function getRouteStack(method, path) {
  const layer = artistRouter.stack.find(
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

const artistUser = { userId: "artist-1", accountType: "artist" };
const commissionerUser = { userId: "commissioner-1", accountType: "commissioner" };
const sampleProfile = {
  id: "artist-1",
  surname: "Ada",
  familyName: "Lovelace",
  biography: "Digital painter",
  city: "Berlin",
  zipCode: "10115",
  country: "Germany",
  portfolioPictures: ["pic-1", "pic-2"],
};

describe("GET /artist", () => {
  const listStack = getRouteStack("get", "/artist");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns an empty array when no artists exist", async () => {
    findManyMock.mockResolvedValue([]);
    const response = createMockResponse();

    await runRouteStack(listStack, { user: artistUser }, response);

    expect(findManyMock).toHaveBeenCalledWith({
      include: {
        portfolioPictures: {
          orderBy: { position: "asc" },
        },
        artGroupMembership: {
          include: {
            artGroup: {
              select: { artStyle: true },
            },
          },
        },
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("returns all artists from the database", async () => {
    findManyMock.mockResolvedValue([sampleProfile]);
    const response = createMockResponse();

    await runRouteStack(listStack, { user: artistUser }, response);

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual([sampleProfile]);
  });

  it("returns 500 when loading artists fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findManyMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(listStack, { user: artistUser }, response);

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to load artists." });
    consoleSpy.mockRestore();
  });
});

describe("GET /artist/:id", () => {
  const getByIdStack = getRouteStack("get", "/artist/:id");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for empty or another user's id", async () => {
    const emptyIdResponse = createMockResponse();
    await runRouteStack(
      getByIdStack,
      { user: artistUser, params: { id: "" } },
      emptyIdResponse,
    );

    expect(emptyIdResponse.statusCode).toBe(403);
    expect(emptyIdResponse.body).toEqual({
      message: "You cannot access this profile.",
    });

    const otherUserResponse = createMockResponse();
    await runRouteStack(
      getByIdStack,
      { user: artistUser, params: { id: "artist-2" } },
      otherUserResponse,
    );

    expect(otherUserResponse.statusCode).toBe(403);
    expect(otherUserResponse.body).toEqual({
      message: "You cannot access this profile.",
    });
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the artist profile does not exist", async () => {
    findUniqueMock.mockResolvedValue(null);
    const response = createMockResponse();

    await runRouteStack(
      getByIdStack,
      { user: artistUser, params: { id: "artist-1" } },
      response,
    );

    expect(findUniqueMock).toHaveBeenCalledWith({
      where: { id: "artist-1" },
      include: {
        portfolioPictures: {
          orderBy: { position: "asc" },
        },
      },
    });
    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Artist not found." });
  });

  it("returns the artist profile for the owner", async () => {
    findUniqueMock.mockResolvedValue(sampleProfile);
    const response = createMockResponse();

    await runRouteStack(
      getByIdStack,
      { user: artistUser, params: { id: "artist-1" } },
      response,
    );

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual(sampleProfile);
  });

  it("returns 500 when loading the artist fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(
      getByIdStack,
      { user: artistUser, params: { id: "artist-1" } },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to load artist." });
    consoleSpy.mockRestore();
  });
});

describe("POST /artist", () => {
  const createStack = getRouteStack("post", "/artist");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for a wrong account type (commissioner)", async () => {
    const response = createMockResponse();

    await runRouteStack(
      createStack,
      { user: commissionerUser, body: sampleProfile },
      response,
    );

    expect(response.statusCode).toBe(403);
    expect(response.body).toEqual({
      message: "This account cannot access this resource.",
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("returns 400 when portfolioPictures is not an array or exceeds 4 items", async () => {
    const notArrayResponse = createMockResponse();
    await runRouteStack(
      createStack,
      {
        user: artistUser,
        body: { ...sampleProfile, portfolioPictures: "not-an-array" },
      },
      notArrayResponse,
    );

    expect(notArrayResponse.statusCode).toBe(400);
    expect(notArrayResponse.body).toEqual({
      message: "An artist can have at most 4 portfolio pictures.",
    });

    const tooManyResponse = createMockResponse();
    await runRouteStack(
      createStack,
      {
        user: artistUser,
        body: {
          ...sampleProfile,
          portfolioPictures: ["1", "2", "3", "4", "5"],
        },
      },
      tooManyResponse,
    );

    expect(tooManyResponse.statusCode).toBe(400);
    expect(tooManyResponse.body).toEqual({
      message: "An artist can have at most 4 portfolio pictures.",
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("passes undefined profile fields and empty portfolioPictures when body is empty", async () => {
    createMock.mockResolvedValue({ id: "artist-1", portfolioPictures: [] });
    const response = createMockResponse();

    await runRouteStack(
      createStack,
      { user: artistUser, body: {} },
      response,
    );

    expect(createMock).toHaveBeenCalledWith({
      data: {
        id: "artist-1",
        surname: undefined,
        familyName: undefined,
        biography: undefined,
        city: undefined,
        zipCode: undefined,
        country: undefined,
        portfolioPictures: { create: [] },
      },
      include: {
        portfolioPictures: true,
      },
    });
    expect(response.statusCode).toBe(201);
  });

  it("creates an artist using req.user.userId and ignores email/passwordHash", async () => {
    createMock.mockResolvedValue(sampleProfile);
    const response = createMockResponse();

    await runRouteStack(
      createStack,
      {
        user: artistUser,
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
        id: "artist-1",
        surname: "Ada",
        familyName: "Lovelace",
        biography: "Digital painter",
        city: "Berlin",
        zipCode: "10115",
        country: "Germany",
        portfolioPictures: {
          create: [
            { objectKey: "pic-1", position: 0 },
            { objectKey: "pic-2", position: 1 },
          ],
        },
      },
      include: {
        portfolioPictures: true,
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.body).toEqual(sampleProfile);
  });

  it("returns 500 when creating the artist fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    createMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(
      createStack,
      { user: artistUser, body: sampleProfile },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to create artist." });
    consoleSpy.mockRestore();
  });
});

describe("PUT /artist/:id", () => {
  const updateStack = getRouteStack("put", "/artist/:id");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for a wrong account type or empty/other user id", async () => {
    const commissionerResponse = createMockResponse();
    await runRouteStack(
      updateStack,
      { user: commissionerUser, params: { id: "commissioner-1" }, body: sampleProfile },
      commissionerResponse,
    );

    expect(commissionerResponse.statusCode).toBe(403);
    expect(commissionerResponse.body).toEqual({
      message: "This account cannot access this resource.",
    });

    const emptyIdResponse = createMockResponse();
    await runRouteStack(
      updateStack,
      { user: artistUser, params: { id: "" }, body: sampleProfile },
      emptyIdResponse,
    );

    expect(emptyIdResponse.statusCode).toBe(403);
    expect(emptyIdResponse.body).toEqual({
      message: "You cannot update this profile.",
    });

    const otherUserResponse = createMockResponse();
    await runRouteStack(
      updateStack,
      { user: artistUser, params: { id: "artist-2" }, body: sampleProfile },
      otherUserResponse,
    );

    expect(otherUserResponse.statusCode).toBe(403);
    expect(otherUserResponse.body).toEqual({
      message: "You cannot update this profile.",
    });
    expect(findUniqueMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("returns 400 when portfolioPictures exceeds 4 items", async () => {
    const response = createMockResponse();

    await runRouteStack(
      updateStack,
      {
        user: artistUser,
        params: { id: "artist-1" },
        body: {
          ...sampleProfile,
          portfolioPictures: ["1", "2", "3", "4", "5"],
        },
      },
      response,
    );

    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual({
      message: "An artist can have at most 4 portfolio pictures.",
    });
    expect(findUniqueMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the artist profile does not exist", async () => {
    findUniqueMock.mockResolvedValue(null);
    const response = createMockResponse();

    await runRouteStack(
      updateStack,
      { user: artistUser, params: { id: "artist-1" }, body: sampleProfile },
      response,
    );

    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Artist not found." });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("omits portfolioPictures update when body is empty", async () => {
    findUniqueMock.mockResolvedValue(sampleProfile);
    updateMock.mockResolvedValue(sampleProfile);
    const response = createMockResponse();

    await runRouteStack(
      updateStack,
      { user: artistUser, params: { id: "artist-1" }, body: {} },
      response,
    );

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "artist-1" },
      data: {
        surname: undefined,
        familyName: undefined,
        biography: undefined,
        city: undefined,
        zipCode: undefined,
        country: undefined,
      },
      include: {
        portfolioPictures: true,
      },
    });
    expect(response.statusCode).toBe(200);
  });

  it("updates allowed fields and replaces portfolioPictures with correct input", async () => {
    const updatedProfile = {
      ...sampleProfile,
      city: "Munich",
      portfolioPictures: ["pic-3"],
    };
    findUniqueMock.mockResolvedValue(sampleProfile);
    updateMock.mockResolvedValue(updatedProfile);
    const response = createMockResponse();

    await runRouteStack(
      updateStack,
      {
        user: artistUser,
        params: { id: "artist-1" },
        body: {
          ...updatedProfile,
          email: "ignored@example.com",
          passwordHash: "ignored-hash",
        },
      },
      response,
    );

    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "artist-1" },
      data: {
        surname: "Ada",
        familyName: "Lovelace",
        biography: "Digital painter",
        city: "Munich",
        zipCode: "10115",
        country: "Germany",
        portfolioPictures: {
          deleteMany: {},
          create: [{ objectKey: "pic-3", position: 0 }],
        },
      },
      include: {
        portfolioPictures: true,
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual(updatedProfile);
  });

  it("returns 500 when updating the artist fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueMock.mockResolvedValue(sampleProfile);
    updateMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(
      updateStack,
      { user: artistUser, params: { id: "artist-1" }, body: sampleProfile },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to update artist." });
    consoleSpy.mockRestore();
  });
});

describe("DELETE /artist/:id", () => {
  const deleteStack = getRouteStack("delete", "/artist/:id");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 for a wrong account type or empty/other user id", async () => {
    const commissionerResponse = createMockResponse();
    await runRouteStack(
      deleteStack,
      { user: commissionerUser, params: { id: "commissioner-1" } },
      commissionerResponse,
    );

    expect(commissionerResponse.statusCode).toBe(403);
    expect(commissionerResponse.body).toEqual({
      message: "This account cannot access this resource.",
    });

    const emptyIdResponse = createMockResponse();
    await runRouteStack(
      deleteStack,
      { user: artistUser, params: { id: "" } },
      emptyIdResponse,
    );

    expect(emptyIdResponse.statusCode).toBe(403);
    expect(emptyIdResponse.body).toEqual({
      message: "You cannot delete this profile.",
    });

    const otherUserResponse = createMockResponse();
    await runRouteStack(
      deleteStack,
      { user: artistUser, params: { id: "artist-2" } },
      otherUserResponse,
    );

    expect(otherUserResponse.statusCode).toBe(403);
    expect(otherUserResponse.body).toEqual({
      message: "You cannot delete this profile.",
    });
    expect(findUniqueMock).not.toHaveBeenCalled();
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the artist profile does not exist", async () => {
    findUniqueMock.mockResolvedValue(null);
    const response = createMockResponse();

    await runRouteStack(
      deleteStack,
      { user: artistUser, params: { id: "artist-1" } },
      response,
    );

    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({ message: "Artist not found." });
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("deletes the artist profile and returns 204 for the owner", async () => {
    findUniqueMock.mockResolvedValue(sampleProfile);
    deleteMock.mockResolvedValue(sampleProfile);
    const response = createMockResponse();

    await runRouteStack(
      deleteStack,
      { user: artistUser, params: { id: "artist-1" } },
      response,
    );

    expect(deleteMock).toHaveBeenCalledWith({
      where: { id: "artist-1" },
    });
    expect(response.statusCode).toBe(204);
    expect(response.body).toBeUndefined();
  });

  it("returns 500 when deleting the artist fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueMock.mockResolvedValue(sampleProfile);
    deleteMock.mockRejectedValue(new Error("DB error"));
    const response = createMockResponse();

    await runRouteStack(
      deleteStack,
      { user: artistUser, params: { id: "artist-1" } },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to delete artist." });
    consoleSpy.mockRestore();
  });
});
