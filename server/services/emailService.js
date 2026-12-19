import React from "react";
import { Resend } from "resend";
import { render } from "@react-email/render";
import PasswordResetEmail from "../emails/PasswordResetEmail.js";

export async function sendPasswordResetEmail(email, token) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";

  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not configured.");
  }
  if (!from) {
    throw new Error("RESEND_FROM_EMAIL is not configured.");
  }

  const resetUrl = new URL("/reset-password", frontendUrl);
  resetUrl.searchParams.set("token", token);
  const html = await render(
    React.createElement(PasswordResetEmail, { resetUrl: resetUrl.toString() }),
  );
  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from,
    to: email,
    subject: "Reset your Human Renaissance password",
    html,
  });

  if (error) {
    throw new Error(`Resend failed to send the password reset email: ${error.message}`);
  }
}
