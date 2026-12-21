// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  replaceMock,
  authFetchMock,
  bcryptHashMock,
  transactionMock,
  registrationCreateMock,
  artistCreateMock,
  commissionerCreateMock,
  testAuthConfig,
} = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  authFetchMock: vi.fn(),
  bcryptHashMock: vi.fn(),
  transactionMock: vi.fn(),
  registrationCreateMock: vi.fn(),
  artistCreateMock: vi.fn(),
  commissionerCreateMock: vi.fn(),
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

vi.mock("../../app/lib/usePostalCityLookup", () => ({
  usePostalCityLookup: () => "",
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
    $transaction: (...args) => transactionMock(...args),
  },
}));

vi.mock("../../server/services/emailService.js", () => ({
  sendPasswordResetEmail: vi.fn(),
}));

import RegisterPage from "../../app/register/page.jsx";
import authRouter from "../../server/routes/auth.js";

function getPostRegisterHandler() {
  const layer = authRouter.stack.find(
    (entry) => entry.route?.path === "/auth/register" && entry.route.methods.post,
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

async function completeStepsThroughAccountType(
  user,
  {
    surname = "Ada",
    familyName = "Lovelace",
    email = "ada@example.com",
    password = "secure-password",
    country = "Germany",
    postalCode = "10115",
    city = "Berlin",
    accountType = "Artist",
  } = {},
) {
  await user.type(screen.getByLabelText("Surname"), surname);
  await user.type(screen.getByLabelText("Family Name"), familyName);
  await user.click(screen.getByRole("button", { name: "Continue registration" }));

  await user.type(screen.getByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Continue registration" }));

  await user.type(screen.getByLabelText("Country"), country);
  await user.type(screen.getByLabelText("Postal ZIP-Code"), postalCode);
  await user.type(screen.getByLabelText("City"), city);
  await user.click(screen.getByRole("button", { name: "Continue registration" }));

  await user.click(screen.getByLabelText(accountType));
  await user.click(screen.getByRole("button", { name: "Continue registration" }));
}

describe("RegisterPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not advance or submit with empty input", async () => {
    const user = userEvent.setup();
    render(createElement(RegisterPage));

    const surnameInput = screen.getByLabelText("Surname");
    const familyNameInput = screen.getByLabelText("Family Name");

    expect(surnameInput).toBeRequired();
    expect(familyNameInput).toBeRequired();

    await user.click(
      screen.getByRole("button", { name: "Continue registration" }),
    );

    expect(surnameInput.validity.valueMissing).toBe(true);
    expect(familyNameInput.validity.valueMissing).toBe(true);
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(authFetchMock).not.toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("blocks invalid email format on step 2", async () => {
    const user = userEvent.setup();
    render(createElement(RegisterPage));

    await user.type(screen.getByLabelText("Surname"), "Ada");
    await user.type(screen.getByLabelText("Family Name"), "Lovelace");
    await user.click(
      screen.getByRole("button", { name: "Continue registration" }),
    );

    const emailInput = screen.getByLabelText("Email");
    await user.type(emailInput, "not-an-email");
    await user.type(screen.getByLabelText("Password"), "secure-password");
    await user.click(
      screen.getByRole("button", { name: "Continue registration" }),
    );

    expect(emailInput.validity.typeMismatch).toBe(true);
    expect(screen.queryByLabelText("Country")).not.toBeInTheDocument();
    expect(authFetchMock).not.toHaveBeenCalled();
  });

  it("shows an error and does not redirect when registration fails", async () => {
    const user = userEvent.setup();
    authFetchMock.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ message: "The email is already in use." }),
    });

    render(createElement(RegisterPage));
    await completeStepsThroughAccountType(user);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The email is already in use.");
    expect(replaceMock).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Continue registration" }),
    ).not.toBeDisabled();
  });

  it("registers an artist and redirects to home with correct input", async () => {
    const user = userEvent.setup();
    authFetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        user: {
          id: "user-1",
          email: "ada@example.com",
          accountType: "artist",
        },
      }),
    });

    render(createElement(RegisterPage));
    await completeStepsThroughAccountType(user, { country: "germany" });

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/");
    });

    expect(authFetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/auth/register",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirectOnUnauthorized: false,
        body: JSON.stringify({
          surname: "Ada",
          familyName: "Lovelace",
          email: "ada@example.com",
          password: "secure-password",
          country: "Germany",
          postalCode: "10115",
          city: "Berlin",
          accountType: "artist",
        }),
      },
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("redirects a commissioner to the commissions screen with correct input", async () => {
    const user = userEvent.setup();
    authFetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        user: {
          id: "user-2",
          email: "grace@example.com",
          accountType: "commissioner",
        },
      }),
    });

    render(createElement(RegisterPage));
    await completeStepsThroughAccountType(user, {
      surname: "Grace",
      familyName: "Hopper",
      email: "grace@example.com",
      accountType: "Commissioner",
    });

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/?screen=commissions");
    });
  });
});

describe("POST /auth/register", () => {
  const registerHandler = getPostRegisterHandler();
  const validRegistrationBody = {
    email: "  Ada@Example.com ",
    password: "secure-password",
    accountType: "artist",
    surname: "Ada",
    familyName: "Lovelace",
    country: "Germany",
    postalCode: "10115",
    city: "Berlin",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    bcryptHashMock.mockResolvedValue("hashed-password");
    transactionMock.mockImplementation(async (callback) =>
      callback({
        registration: { create: registrationCreateMock },
        artist: { create: artistCreateMock },
        commissioner: { create: commissionerCreateMock },
      }),
    );
  });

  it("returns 400 with empty input", async () => {
    const emptyResponse = createMockResponse();
    await registerHandler({ body: {} }, emptyResponse);

    expect(emptyResponse.statusCode).toBe(400);
    expect(emptyResponse.body).toEqual({
      message:
        "Complete registration details and a valid account type are required.",
    });
    expect(transactionMock).not.toHaveBeenCalled();
    expect(bcryptHashMock).not.toHaveBeenCalled();
    expect(emptyResponse.headers["Set-Cookie"]).toBeUndefined();

    const whitespaceResponse = createMockResponse();
    await registerHandler(
      {
        body: {
          ...validRegistrationBody,
          email: "   ",
          password: "",
        },
      },
      whitespaceResponse,
    );

    expect(whitespaceResponse.statusCode).toBe(400);
    expect(whitespaceResponse.body).toEqual({
      message:
        "Complete registration details and a valid account type are required.",
    });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid accountType and 409 for duplicate email", async () => {
    const invalidTypeResponse = createMockResponse();
    await registerHandler(
      {
        body: {
          ...validRegistrationBody,
          accountType: "admin",
        },
      },
      invalidTypeResponse,
    );

    expect(invalidTypeResponse.statusCode).toBe(400);
    expect(invalidTypeResponse.body).toEqual({
      message:
        "Complete registration details and a valid account type are required.",
    });
    expect(transactionMock).not.toHaveBeenCalled();

    transactionMock.mockRejectedValue({ code: "P2002" });
    const duplicateResponse = createMockResponse();
    await registerHandler({ body: validRegistrationBody }, duplicateResponse);

    expect(duplicateResponse.statusCode).toBe(409);
    expect(duplicateResponse.body).toEqual({
      message: "The email is already in use.",
    });
    expect(duplicateResponse.headers["Set-Cookie"]).toBeUndefined();
  });

  it("creates an artist registration and sets an auth cookie with correct input", async () => {
    registrationCreateMock.mockImplementation(async ({ data }) => ({
      id: data.id,
      email: data.email,
      accountType: data.accountType,
    }));

    const response = createMockResponse();
    await registerHandler({ body: validRegistrationBody }, response);

    expect(bcryptHashMock).toHaveBeenCalledWith("secure-password", 12);
    expect(registrationCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: "ada@example.com",
        passwordHash: "hashed-password",
        accountType: "artist",
      }),
      select: { id: true, email: true, accountType: true },
    });
    expect(artistCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        surname: "Ada",
        familyName: "Lovelace",
        country: "Germany",
        zipCode: "10115",
        city: "Berlin",
      }),
    });
    expect(commissionerCreateMock).not.toHaveBeenCalled();
    expect(response.statusCode).toBe(201);
    expect(response.body.user).toMatchObject({
      email: "ada@example.com",
      accountType: "artist",
    });

    const cookie = response.headers["Set-Cookie"];
    expect(cookie).toContain("auth_token=");
    expect(cookie).toContain("HttpOnly");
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
      userId: response.body.user.id,
      email: "ada@example.com",
      accountType: "artist",
    });
  });

  it("creates a commissioner profile when accountType is commissioner", async () => {
    registrationCreateMock.mockImplementation(async ({ data }) => ({
      id: data.id,
      email: data.email,
      accountType: data.accountType,
    }));

    const response = createMockResponse();
    await registerHandler(
      {
        body: {
          ...validRegistrationBody,
          email: "grace@example.com",
          surname: "Grace",
          familyName: "Hopper",
          accountType: "commissioner",
        },
      },
      response,
    );

    expect(commissionerCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        surname: "Grace",
        familyName: "Hopper",
        country: "Germany",
        zipCode: "10115",
        city: "Berlin",
      }),
    });
    expect(artistCreateMock).not.toHaveBeenCalled();
    expect(response.statusCode).toBe(201);
    expect(response.body.user).toMatchObject({
      email: "grace@example.com",
      accountType: "commissioner",
    });
  });

  it("returns 500 when registration fails unexpectedly", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    transactionMock.mockRejectedValue(new Error("DB error"));

    const response = createMockResponse();
    await registerHandler({ body: validRegistrationBody }, response);

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to register user." });
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
