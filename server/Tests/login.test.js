// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  replaceMock,
  authFetchMock,
  requestPushNotificationsMock,
  findUniqueRegistrationMock,
  bcryptCompareMock,
  testAuthConfig,
} = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  authFetchMock: vi.fn(),
  requestPushNotificationsMock: vi.fn(),
  findUniqueRegistrationMock: vi.fn(),
  bcryptCompareMock: vi.fn(),
  testAuthConfig: {
    secret: "test-jwt-secret-with-at-least-32-chars",
    issuer: "human-renaissance-api-test",
    audience: "human-renaissance-web-test",
    algorithm: "HS256",
    expiresIn: "15m",
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }) =>
    createElement("a", { href, ...props }, children),
}));

vi.mock("../../app/lib/authFetch", () => ({
  apiBaseUrl: "http://localhost:3000",
  authFetch: (...args) => authFetchMock(...args),
}));

vi.mock("../../app/lib/pushNotifications", () => ({
  requestPushNotifications: (...args) => requestPushNotificationsMock(...args),
}));

vi.mock("bcrypt", () => ({
  default: {
    compare: (...args) => bcryptCompareMock(...args),
    hash: vi.fn(),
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
  },
}));

vi.mock("../../server/services/emailService.js", () => ({
  sendPasswordResetEmail: vi.fn(),
}));

import LoginPage from "../../app/login/page.jsx";
import authRouter from "../../server/routes/auth.js";

function getPostLoginHandler() {
  const layer = authRouter.stack.find(
    (entry) => entry.route?.path === "/auth/login" && entry.route.methods.post,
  );
  return layer.route.stack[layer.route.stack.length - 1].handle;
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

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/login");
  });

  it("does not submit with empty input", async () => {
    const user = userEvent.setup();
    render(createElement(LoginPage));

    const emailInput = screen.getByLabelText("Email");
    const passwordInput = screen.getByLabelText("Password");
    const submitButton = screen.getByRole("button", { name: "Submit login" });

    expect(emailInput).toBeRequired();
    expect(passwordInput).toBeRequired();

    await user.click(submitButton);

    expect(emailInput.validity.valueMissing).toBe(true);
    expect(passwordInput.validity.valueMissing).toBe(true);
    expect(authFetchMock).not.toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("logs in and redirects with correct input", async () => {
    const user = userEvent.setup();
    authFetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        user: {
          id: "user-1",
          email: "artist@example.com",
          accountType: "artist",
        },
      }),
    });
    requestPushNotificationsMock.mockResolvedValue(undefined);

    render(createElement(LoginPage));

    await user.type(screen.getByLabelText("Email"), "artist@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-password");
    await user.click(screen.getByRole("button", { name: "Submit login" }));

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/");
    });

    expect(authFetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        redirectOnUnauthorized: false,
        body: JSON.stringify({
          email: "artist@example.com",
          password: "correct-password",
        }),
      },
    );
    expect(requestPushNotificationsMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an error and does not redirect with wrong input", async () => {
    const user = userEvent.setup();
    authFetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: "Invalid email or password." }),
    });

    render(createElement(LoginPage));

    await user.type(screen.getByLabelText("Email"), "artist@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Submit login" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Invalid email or password.");
    expect(requestPushNotificationsMock).not.toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Submit login" }),
    ).not.toBeDisabled();
  });
});

describe("POST /auth/login", () => {
  const loginHandler = getPostLoginHandler();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 with empty input", async () => {
    const missingBodyResponse = createMockResponse();
    await loginHandler({ body: {} }, missingBodyResponse);

    expect(missingBodyResponse.statusCode).toBe(401);
    expect(missingBodyResponse.body).toEqual({
      message: "Invalid email or password.",
    });
    expect(findUniqueRegistrationMock).not.toHaveBeenCalled();
    expect(missingBodyResponse.headers["Set-Cookie"]).toBeUndefined();

    findUniqueRegistrationMock.mockResolvedValue(null);
    const blankFieldsResponse = createMockResponse();
    await loginHandler({ body: { email: "", password: "" } }, blankFieldsResponse);

    expect(blankFieldsResponse.statusCode).toBe(401);
    expect(blankFieldsResponse.body).toEqual({
      message: "Invalid email or password.",
    });
    expect(findUniqueRegistrationMock).toHaveBeenCalledWith({
      where: { email: "" },
    });
    expect(blankFieldsResponse.headers["Set-Cookie"]).toBeUndefined();
  });

  it("returns 401 with wrong input", async () => {
    findUniqueRegistrationMock.mockResolvedValue(null);
    const unknownUserResponse = createMockResponse();
    await loginHandler(
      { body: { email: "missing@example.com", password: "any-password" } },
      unknownUserResponse,
    );

    expect(unknownUserResponse.statusCode).toBe(401);
    expect(unknownUserResponse.body).toEqual({
      message: "Invalid email or password.",
    });
    expect(bcryptCompareMock).not.toHaveBeenCalled();
    expect(unknownUserResponse.headers["Set-Cookie"]).toBeUndefined();

    findUniqueRegistrationMock.mockResolvedValue({
      id: "user-1",
      email: "artist@example.com",
      passwordHash: "hashed-password",
      accountType: "artist",
    });
    bcryptCompareMock.mockResolvedValue(false);

    const wrongPasswordResponse = createMockResponse();
    await loginHandler(
      { body: { email: "artist@example.com", password: "wrong-password" } },
      wrongPasswordResponse,
    );

    expect(bcryptCompareMock).toHaveBeenCalledWith(
      "wrong-password",
      "hashed-password",
    );
    expect(wrongPasswordResponse.statusCode).toBe(401);
    expect(wrongPasswordResponse.body).toEqual({
      message: "Invalid email or password.",
    });
    expect(wrongPasswordResponse.headers["Set-Cookie"]).toBeUndefined();
  });

  it("sets an auth cookie and returns the user with correct input", async () => {
    findUniqueRegistrationMock.mockResolvedValue({
      id: "user-1",
      email: "artist@example.com",
      passwordHash: "hashed-password",
      accountType: "artist",
    });
    bcryptCompareMock.mockResolvedValue(true);

    const response = createMockResponse();
    await loginHandler(
      {
        body: { email: "  Artist@Example.com ", password: "correct-password" },
      },
      response,
    );

    expect(findUniqueRegistrationMock).toHaveBeenCalledWith({
      where: { email: "artist@example.com" },
    });
    expect(bcryptCompareMock).toHaveBeenCalledWith(
      "correct-password",
      "hashed-password",
    );
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: "user-1",
        email: "artist@example.com",
        accountType: "artist",
      },
    });

    const cookie = response.headers["Set-Cookie"];
    expect(cookie).toContain("auth_token=");
    expect(cookie).toContain("Max-Age=900");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");

    const encodedToken = cookie.match(/auth_token=([^;]+)/)[1];
    const payload = jwt.verify(
      decodeURIComponent(encodedToken),
      testAuthConfig.secret,
      {
        algorithms: [testAuthConfig.algorithm],
        issuer: testAuthConfig.issuer,
        audience: testAuthConfig.audience,
      },
    );
    expect(payload).toMatchObject({
      userId: "user-1",
      email: "artist@example.com",
      accountType: "artist",
    });
  });

  it("returns 500 when login fails unexpectedly", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUniqueRegistrationMock.mockRejectedValue(new Error("DB error"));

    const response = createMockResponse();
    await loginHandler(
      { body: { email: "artist@example.com", password: "correct-password" } },
      response,
    );

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to log in." });
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
