// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replaceMock = vi.fn();
const authFetchMock = vi.fn();
const requestPushNotificationsMock = vi.fn();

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

import LoginPage from "../../app/login/page.jsx";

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
