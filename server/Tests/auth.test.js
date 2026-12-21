import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  bcryptHashMock,
  findUniqueRegistrationMock,
  findUniqueResetTokenMock,
  deleteManyResetTokenMock,
  createResetTokenMock,
  updateRegistrationMock,
  transactionMock,
  sendPasswordResetEmailMock,
  testAuthConfig,
} = vi.hoisted(() => ({
  bcryptHashMock: vi.fn(),
  findUniqueRegistrationMock: vi.fn(),
  findUniqueResetTokenMock: vi.fn(),
  deleteManyResetTokenMock: vi.fn(),
  createResetTokenMock: vi.fn(),
  updateRegistrationMock: vi.fn(),
  transactionMock: vi.fn(),
  sendPasswordResetEmailMock: vi.fn(),
  testAuthConfig: {
    secret: "test-jwt-secret-with-at-least-32-chars",
    issuer: "human-renaissance-api-test",
    audience: "human-renaissance-web-test",
    algorithm: "HS256",
    expiresIn: "15m",
  },
}));

vi.mock("bcrypt", () => ({
  default: {
    hash: (...args) => bcryptHashMock(...args),
    compare: vi.fn(),
  },
}));

vi.mock("../../server/authConfig.js", () => ({
  authConfig: testAuthConfig,
}));

vi.mock("../../server/prisma.js", () => ({
  default: {
    registration: {
      findUnique: (...args) => findUniqueRegistrationMock(...args),
    },
    passwordResetToken: {
      findUnique: (...args) => findUniqueResetTokenMock(...args),
      deleteMany: (...args) => deleteManyResetTokenMock(...args),
      create: (...args) => createResetTokenMock(...args),
    },
    $transaction: (...args) => transactionMock(...args),
  },
}));

vi.mock("../../server/services/emailService.js", () => ({
  sendPasswordResetEmail: (...args) => sendPasswordResetEmailMock(...args),
}));

import authRouter from "../../server/routes/auth.js";

const genericResetMessage =
  "If an account with that email exists, a password reset link will be sent.";
const invalidTokenMessage = "This password reset link is invalid or expired.";
const hashToken = (token) => createHash("sha256").update(token).digest("hex");

function getRouteStack(method, path) {
  const layer = authRouter.stack.find(
    (entry) => entry.route?.path === path && entry.route.methods[method],
  );
  return layer.route.stack.map((entry) => entry.handle);
}

function getRouteHandler(method, path) {
  const stack = getRouteStack(method, path);
  return stack[stack.length - 1];
}

async function runRouteStack(stack, request, response) {
  let index = 0;
  const next = async () => {
    const handler = stack[index];
    index += 1;
    if (handler) {
      await handler(request, response, next);
    }
  };
  await next();
}

function createMockResponse() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    body: undefined,
    setHeader(name, value) {
      headers[name] = value;
    },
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

describe("POST /auth/password-reset", () => {
  const requestResetHandler = getRouteHandler("post", "/auth/password-reset");

  beforeEach(() => {
    vi.clearAllMocks();
    sendPasswordResetEmailMock.mockResolvedValue(undefined);
    transactionMock.mockImplementation((operations) => Promise.all(operations));
    deleteManyResetTokenMock.mockResolvedValue({ count: 0 });
    createResetTokenMock.mockResolvedValue({});
  });

  it("returns 400 with empty or whitespace email", async () => {
    const emptyResponse = createMockResponse();
    await requestResetHandler({ body: {} }, emptyResponse);

    expect(emptyResponse.statusCode).toBe(400);
    expect(emptyResponse.body).toEqual({
      message: "A valid email is required.",
    });

    const whitespaceResponse = createMockResponse();
    await requestResetHandler({ body: { email: "   " } }, whitespaceResponse);

    expect(whitespaceResponse.statusCode).toBe(400);
    expect(whitespaceResponse.body).toEqual({
      message: "A valid email is required.",
    });
    expect(findUniqueRegistrationMock).not.toHaveBeenCalled();
    expect(sendPasswordResetEmailMock).not.toHaveBeenCalled();
  });

  it("returns generic 200 without sending email for an unknown address", async () => {
    findUniqueRegistrationMock.mockResolvedValue(null);

    const response = createMockResponse();
    await requestResetHandler(
      { body: { email: "missing@example.com" } },
      response,
    );

    expect(findUniqueRegistrationMock).toHaveBeenCalledWith({
      where: { email: "missing@example.com" },
      select: { id: true, email: true },
    });
    expect(transactionMock).not.toHaveBeenCalled();
    expect(sendPasswordResetEmailMock).not.toHaveBeenCalled();
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ message: genericResetMessage });
  });

  it("stores a hashed token and sends a reset email for an existing account", async () => {
    findUniqueRegistrationMock.mockResolvedValue({
      id: "user-1",
      email: "artist@example.com",
    });

    const response = createMockResponse();
    await requestResetHandler(
      { body: { email: "  Artist@Example.com " } },
      response,
    );

    expect(findUniqueRegistrationMock).toHaveBeenCalledWith({
      where: { email: "artist@example.com" },
      select: { id: true, email: true },
    });
    expect(deleteManyResetTokenMock).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
    expect(createResetTokenMock).toHaveBeenCalledTimes(1);
    expect(sendPasswordResetEmailMock).toHaveBeenCalledTimes(1);

    const [sentEmail, rawToken] = sendPasswordResetEmailMock.mock.calls[0];
    expect(sentEmail).toBe("artist@example.com");
    expect(rawToken).toMatch(/^[0-9a-f]{64}$/);

    const storedData = createResetTokenMock.mock.calls[0][0].data;
    expect(storedData.userId).toBe("user-1");
    expect(storedData.tokenHash).toBe(hashToken(rawToken));
    expect(storedData.expiresAt.getTime()).toBeGreaterThan(Date.now());

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ message: genericResetMessage });
  });

  it("still returns 200 and logs when sending the reset email fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueRegistrationMock.mockResolvedValue({
      id: "user-1",
      email: "artist@example.com",
    });
    sendPasswordResetEmailMock.mockRejectedValue(new Error("Resend error"));

    const response = createMockResponse();
    await requestResetHandler(
      { body: { email: "artist@example.com" } },
      response,
    );

    await Promise.resolve();

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ message: genericResetMessage });
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it("returns 500 when requesting a password reset fails unexpectedly", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueRegistrationMock.mockRejectedValue(new Error("DB error"));

    const response = createMockResponse();
    await requestResetHandler(
      { body: { email: "artist@example.com" } },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({
      message: "Failed to request password reset.",
    });
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});

describe("GET /auth/password-reset/:token", () => {
  const validateTokenHandler = getRouteHandler(
    "get",
    "/auth/password-reset/:token",
  );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 for an unknown or expired token", async () => {
    findUniqueResetTokenMock.mockResolvedValue(null);
    const missingResponse = createMockResponse();
    await validateTokenHandler(
      { params: { token: "wrong-token" } },
      missingResponse,
    );

    expect(findUniqueResetTokenMock).toHaveBeenCalledWith({
      where: { tokenHash: hashToken("wrong-token") },
      select: { expiresAt: true },
    });
    expect(missingResponse.statusCode).toBe(400);
    expect(missingResponse.body).toEqual({ message: invalidTokenMessage });

    findUniqueResetTokenMock.mockResolvedValue({
      expiresAt: new Date(Date.now() - 1000),
    });
    const expiredResponse = createMockResponse();
    await validateTokenHandler(
      { params: { token: "expired-token" } },
      expiredResponse,
    );

    expect(expiredResponse.statusCode).toBe(400);
    expect(expiredResponse.body).toEqual({ message: invalidTokenMessage });
  });

  it("returns 204 for a valid unexpired token", async () => {
    findUniqueResetTokenMock.mockResolvedValue({
      expiresAt: new Date(Date.now() + 60_000),
    });

    const response = createMockResponse();
    await validateTokenHandler({ params: { token: "valid-token" } }, response);

    expect(findUniqueResetTokenMock).toHaveBeenCalledWith({
      where: { tokenHash: hashToken("valid-token") },
      select: { expiresAt: true },
    });
    expect(response.statusCode).toBe(204);
  });

  it("returns 500 when validating a reset token fails unexpectedly", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueResetTokenMock.mockRejectedValue(new Error("DB error"));

    const response = createMockResponse();
    await validateTokenHandler({ params: { token: "valid-token" } }, response);

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({
      message: "Failed to validate password reset link.",
    });
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});

describe("POST /auth/password-reset/:token", () => {
  const confirmResetHandler = getRouteHandler(
    "post",
    "/auth/password-reset/:token",
  );

  beforeEach(() => {
    vi.clearAllMocks();
    bcryptHashMock.mockResolvedValue("new-hashed-password");
    transactionMock.mockImplementation(async (callback) =>
      callback({
        passwordResetToken: { deleteMany: deleteManyResetTokenMock },
        registration: { update: updateRegistrationMock },
      }),
    );
  });

  it("returns 400 with an empty or missing password", async () => {
    const missingResponse = createMockResponse();
    await confirmResetHandler(
      { params: { token: "valid-token" }, body: {} },
      missingResponse,
    );

    expect(missingResponse.statusCode).toBe(400);
    expect(missingResponse.body).toEqual({
      message: "A new password is required.",
    });

    const emptyResponse = createMockResponse();
    await confirmResetHandler(
      { params: { token: "valid-token" }, body: { password: "" } },
      emptyResponse,
    );

    expect(emptyResponse.statusCode).toBe(400);
    expect(emptyResponse.body).toEqual({
      message: "A new password is required.",
    });
    expect(findUniqueResetTokenMock).not.toHaveBeenCalled();
    expect(bcryptHashMock).not.toHaveBeenCalled();
  });

  it("returns 400 for an unknown or expired token", async () => {
    findUniqueResetTokenMock.mockResolvedValue(null);
    const missingTokenResponse = createMockResponse();
    await confirmResetHandler(
      { params: { token: "bad-token" }, body: { password: "new-password" } },
      missingTokenResponse,
    );

    expect(missingTokenResponse.statusCode).toBe(400);
    expect(missingTokenResponse.body).toEqual({ message: invalidTokenMessage });
    expect(bcryptHashMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();

    findUniqueResetTokenMock.mockResolvedValue({
      id: "token-1",
      userId: "user-1",
    });
    deleteManyResetTokenMock.mockResolvedValue({ count: 0 });
    const expiredResponse = createMockResponse();
    await confirmResetHandler(
      {
        params: { token: "expired-token" },
        body: { password: "new-password" },
      },
      expiredResponse,
    );

    expect(expiredResponse.statusCode).toBe(400);
    expect(expiredResponse.body).toEqual({ message: invalidTokenMessage });
    expect(updateRegistrationMock).not.toHaveBeenCalled();
  });

  it("updates the password and deletes reset tokens for a valid token", async () => {
    findUniqueResetTokenMock.mockResolvedValue({
      id: "token-1",
      userId: "user-1",
    });
    deleteManyResetTokenMock.mockResolvedValue({ count: 1 });
    updateRegistrationMock.mockResolvedValue({});

    const response = createMockResponse();
    await confirmResetHandler(
      {
        params: { token: "valid-token" },
        body: { password: "new-secure-password" },
      },
      response,
    );

    expect(findUniqueResetTokenMock).toHaveBeenCalledWith({
      where: { tokenHash: hashToken("valid-token") },
      select: { id: true, userId: true },
    });
    expect(bcryptHashMock).toHaveBeenCalledWith("new-secure-password", 12);
    expect(deleteManyResetTokenMock).toHaveBeenNthCalledWith(1, {
      where: {
        id: "token-1",
        expiresAt: { gt: expect.any(Date) },
      },
    });
    expect(updateRegistrationMock).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { passwordHash: "new-hashed-password" },
    });
    expect(deleteManyResetTokenMock).toHaveBeenNthCalledWith(2, {
      where: { userId: "user-1" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({
      message: "Password updated successfully.",
    });
  });

  it("returns 500 when resetting the password fails unexpectedly", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueResetTokenMock.mockRejectedValue(new Error("DB error"));

    const response = createMockResponse();
    await confirmResetHandler(
      {
        params: { token: "valid-token" },
        body: { password: "new-secure-password" },
      },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to reset password." });
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});

describe("POST /auth/logout", () => {
  const logoutHandler = getRouteHandler("post", "/auth/logout");

  it("clears the auth cookie and returns 204", () => {
    const response = createMockResponse();
    logoutHandler({}, response);

    expect(response.headers["Set-Cookie"]).toBe(
      "auth_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax",
    );
    expect(response.statusCode).toBe(204);
    expect(response.body).toBeUndefined();
  });
});

describe("GET /auth/me", () => {
  const meStack = getRouteStack("get", "/auth/me");
  const signToken = (payload) =>
    jwt.sign(payload, testAuthConfig.secret, {
      algorithm: testAuthConfig.algorithm,
      issuer: testAuthConfig.issuer,
      audience: testAuthConfig.audience,
      expiresIn: testAuthConfig.expiresIn,
    });

  it("returns 401 when no token is provided", async () => {
    const response = createMockResponse();
    await runRouteStack(meStack, { headers: {} }, response);

    expect(response.statusCode).toBe(401);
    expect(response.body).toEqual({ message: "Authentication required." });
  });

  it("returns 401 for an invalid Bearer or cookie token", async () => {
    const invalidBearerResponse = createMockResponse();
    await runRouteStack(
      meStack,
      { headers: { authorization: "Bearer invalid-token" } },
      invalidBearerResponse,
    );

    expect(invalidBearerResponse.statusCode).toBe(401);
    expect(invalidBearerResponse.body).toEqual({
      message: "Authentication required.",
    });

    const invalidCookieResponse = createMockResponse();
    await runRouteStack(
      meStack,
      { headers: { cookie: "auth_token=not-a-valid-jwt" } },
      invalidCookieResponse,
    );

    expect(invalidCookieResponse.statusCode).toBe(401);
    expect(invalidCookieResponse.body).toEqual({
      message: "Authentication required.",
    });
  });

  it("returns the current user for a valid auth_token cookie", async () => {
    const token = signToken({
      userId: "user-1",
      email: "artist@example.com",
      accountType: "artist",
    });
    const response = createMockResponse();
    await runRouteStack(
      meStack,
      { headers: { cookie: `theme=light; auth_token=${encodeURIComponent(token)}` } },
      response,
    );

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: "user-1",
        email: "artist@example.com",
        accountType: "artist",
      },
    });
  });

  it("returns the current user for a valid Bearer token", async () => {
    const token = signToken({
      userId: "user-2",
      email: "commissioner@example.com",
      accountType: "commissioner",
    });
    const response = createMockResponse();
    await runRouteStack(
      meStack,
      { headers: { authorization: `Bearer ${token}` } },
      response,
    );

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: "user-2",
        email: "commissioner@example.com",
        accountType: "commissioner",
      },
    });
  });
});
