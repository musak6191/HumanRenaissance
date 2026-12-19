import React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Text,
} from "@react-email/components";

export default function PasswordResetEmail({ resetUrl }) {
  return React.createElement(
    Html,
    null,
    React.createElement(Head),
    React.createElement(Preview, null, "Reset your Human Renaissance password"),
    React.createElement(
      Body,
      { style: { backgroundColor: "#f7f5f0", fontFamily: "Arial, sans-serif" } },
      React.createElement(
        Container,
        { style: { margin: "40px auto", padding: "32px", maxWidth: "520px" } },
        React.createElement(
          Heading,
          { style: { color: "#4a4a4a", fontSize: "28px", fontWeight: "400" } },
          "Reset your password",
        ),
        React.createElement(
          Text,
          { style: { color: "#4a4a4a", fontSize: "16px", lineHeight: "24px" } },
          "We received a request to reset the password for your Human Renaissance account. Use the button below to choose a new password. This link expires in one hour.",
        ),
        React.createElement(
          Button,
          {
            href: resetUrl,
            style: {
              backgroundColor: "#ff8800",
              borderRadius: "4px",
              color: "#ffffff",
              display: "inline-block",
              padding: "12px 20px",
              textDecoration: "none",
            },
          },
          "Set a new password",
        ),
        React.createElement(
          Text,
          { style: { color: "#666666", fontSize: "14px", lineHeight: "21px" } },
          "If you did not request a password reset, you can ignore this email.",
        ),
      ),
    ),
  );
}
