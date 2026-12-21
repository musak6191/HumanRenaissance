// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replaceMock = vi.fn();
const authFetchMock = vi.fn();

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

import RegisterPage from "../../app/register/page.jsx";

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
