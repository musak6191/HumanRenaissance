import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendMock, renderMock, resendConstructor } = vi.hoisted(() => ({
  sendMock: vi.fn(),
  renderMock: vi.fn(),
  resendConstructor: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: class MockResend {
    constructor(apiKey) {
      resendConstructor(apiKey);
      this.emails = { send: (...args) => sendMock(...args) };
    }
  },
}));
vi.mock("@react-email/render", () => ({ render: (...args) => renderMock(...args) }));
vi.mock("../services/PasswordResetEmail.js", () => ({ default: () => null }));

import { sendPasswordResetEmail } from "../services/emailService.js";

const envKeys = ["RESEND_API_KEY", "RESEND_FROM_EMAIL", "FRONTEND_URL"];
let previousEnv;

beforeEach(() => {
  previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  vi.clearAllMocks();
  process.env.RESEND_API_KEY = "resend-test-key";
  process.env.RESEND_FROM_EMAIL = "no-reply@example.test";
  process.env.FRONTEND_URL = "https://human.example.test/base";
  renderMock.mockResolvedValue("<html>reset</html>");
  sendMock.mockResolvedValue({ error: null });
});

afterEach(() => {
  for (const key of envKeys) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
});

describe("sendPasswordResetEmail", () => {
  it("rejects when the API key is empty or missing", async () => {
    delete process.env.RESEND_API_KEY;
    await expect(sendPasswordResetEmail("artist@example.test", "token-1")).rejects.toThrow("RESEND_API_KEY is not configured.");
    process.env.RESEND_API_KEY = "";
    await expect(sendPasswordResetEmail("artist@example.test", "token-1")).rejects.toThrow("RESEND_API_KEY is not configured.");
    expect(resendConstructor).not.toHaveBeenCalled();
  });

  it("rejects when the sender address is missing", async () => {
    delete process.env.RESEND_FROM_EMAIL;
    await expect(sendPasswordResetEmail("artist@example.test", "token-1")).rejects.toThrow("RESEND_FROM_EMAIL is not configured.");
    expect(renderMock).not.toHaveBeenCalled();
  });

  it("renders and sends a reset email using the configured URL and correct inputs", async () => {
    await expect(sendPasswordResetEmail("artist@example.test", "reset token/123")).resolves.toBeUndefined();
    expect(resendConstructor).toHaveBeenCalledWith("resend-test-key");
    expect(renderMock).toHaveBeenCalledOnce();
    const email = sendMock.mock.calls[0][0];
    expect(email).toEqual({
      from: "no-reply@example.test",
      to: "artist@example.test",
      subject: "Reset your Human Renaissance password",
      html: "<html>reset</html>",
    });
    const emailComponent = renderMock.mock.calls[0][0];
    expect(emailComponent.props.resetUrl).toBe("https://human.example.test/reset-password?token=reset+token%2F123");
  });

  it("passes empty email and token through, and rejects a Resend service error", async () => {
    await sendPasswordResetEmail("", "");
    expect(sendMock.mock.calls[0][0].to).toBe("");
    expect(renderMock.mock.calls[0][0].props.resetUrl).toBe("https://human.example.test/reset-password?token=");

    sendMock.mockResolvedValueOnce({ error: { message: "invalid recipient" } });
    await expect(sendPasswordResetEmail("not-an-email", "bad-token")).rejects.toThrow("Resend failed to send the password reset email: invalid recipient");
  });
});
