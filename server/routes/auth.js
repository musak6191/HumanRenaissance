import bcrypt from "bcrypt";
import express from "express";
import jwt from "jsonwebtoken";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { authConfig } from "../authConfig.js";
import authenticate from "../middleware/authenticate.js";
import prisma from "../prisma.js";
import { sendPasswordResetEmail } from "../services/emailService.js";

const router = express.Router();
const invalidCredentialsMessage = "Invalid email or password.";
const passwordResetRequestMessage =
  "If an account with that email exists, a password reset link will be sent.";
const passwordResetTokenLifetimeMs = 60 * 60 * 1000;
const normalizeEmail = (email) => email.trim().toLowerCase();
const hashPasswordResetToken = (token) =>
  createHash("sha256").update(token).digest("hex");
const createAuthToken = (user) =>
  jwt.sign(
    {
      userId: user.id,
      email: user.email,
      accountType: user.accountType,
    },
    authConfig.secret,
    {
      algorithm: authConfig.algorithm,
      audience: authConfig.audience,
      expiresIn: authConfig.expiresIn,
      issuer: authConfig.issuer,
    },
  );

function serializeCookie(token) {
  return `auth_token=${encodeURIComponent(token)}; Max-Age=900; Path=/; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}

function clearAuthenticationCookie() {
  return "auth_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax";
}

router.post("/auth/register", async (request, response) => {
  const {
    email,
    password,
    accountType,
    surname,
    familyName,
    country,
    postalCode,
    city,
  } = request.body;

  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password ||
    typeof surname !== "string" ||
    !surname.trim() ||
    typeof familyName !== "string" ||
    !familyName.trim() ||
    typeof country !== "string" ||
    !country.trim() ||
    typeof postalCode !== "string" ||
    !postalCode.trim() ||
    typeof city !== "string" ||
    !city.trim() ||
    !["artist", "commissioner"].includes(accountType)
  ) {
    response.status(400).json({
      message: "Complete registration details and a valid account type are required.",
    });
    return;
  }

  try {
    const user = await prisma.$transaction(async (transaction) => {
      const registration = await transaction.registration.create({
        data: {
          id: randomUUID(),
          email: normalizeEmail(email),
          passwordHash: await bcrypt.hash(password, 12),
          accountType,
        },
        select: { id: true, email: true, accountType: true },
      });

      if (accountType === "artist") {
        await transaction.artist.create({
          data: {
            id: registration.id,
            surname,
            familyName,
            country,
            zipCode: postalCode,
            city,
          },
        });
      } else {
        await transaction.commissioner.create({
          data: {
            id: registration.id,
            surname,
            familyName,
            country,
            zipCode: postalCode,
            city,
          },
        });
      }

      return registration;
    });

    response.setHeader("Set-Cookie", serializeCookie(createAuthToken(user)));
    response.status(201).json({ user });
  } catch (error) {
    if (error?.code === "P2002") {
      response.status(409).json({ message: "The email is already in use." });
      return;
    }

    console.error("Failed to register the user.", error);
    response.status(500).json({ message: "Failed to register user." });
  }
});

router.post("/auth/login", async (request, response) => {
  const { email, password } = request.body;

  if (typeof email !== "string" || typeof password !== "string") {
    response.status(401).json({ message: invalidCredentialsMessage });
    return;
  }

  try {
    const user = await prisma.registration.findUnique({
      where: { email: normalizeEmail(email) },
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      response.status(401).json({ message: invalidCredentialsMessage });
      return;
    }

    response.setHeader("Set-Cookie", serializeCookie(createAuthToken(user)));
    response.json({
      user: { id: user.id, email: user.email, accountType: user.accountType },
    });
  } catch (error) {
    console.error("Failed to log in the user.", error);
    response.status(500).json({ message: "Failed to log in." });
  }
});

router.post("/auth/password-reset", async (request, response) => {
  const { email } = request.body;

  if (typeof email !== "string" || !email.trim()) {
    response.status(400).json({ message: "A valid email is required." });
    return;
  }

  try {
    const user = await prisma.registration.findUnique({
      where: { email: normalizeEmail(email) },
      select: { id: true, email: true },
    });

    if (user) {
      const token = randomBytes(32).toString("hex");
      await prisma.$transaction([
        prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
        prisma.passwordResetToken.create({
          data: {
            id: randomUUID(),
            tokenHash: hashPasswordResetToken(token),
            userId: user.id,
            expiresAt: new Date(Date.now() + passwordResetTokenLifetimeMs),
          },
        }),
      ]);

      sendPasswordResetEmail(user.email, token).catch((error) => {
        console.error("Failed to send a password reset email.", error);
      });
    }

    response.json({ message: passwordResetRequestMessage });
  } catch (error) {
    console.error("Failed to request a password reset.", error);
    response.status(500).json({ message: "Failed to request password reset." });
  }
});

router.get("/auth/password-reset/:token", async (request, response) => {
  try {
    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashPasswordResetToken(request.params.token) },
      select: { expiresAt: true },
    });

    if (!resetToken || resetToken.expiresAt <= new Date()) {
      response.status(400).json({ message: "This password reset link is invalid or expired." });
      return;
    }

    response.status(204).send();
  } catch (error) {
    console.error("Failed to validate a password reset token.", error);
    response.status(500).json({ message: "Failed to validate password reset link." });
  }
});

router.post("/auth/password-reset/:token", async (request, response) => {
  const { password } = request.body;

  if (typeof password !== "string" || !password) {
    response.status(400).json({ message: "A new password is required." });
    return;
  }

  try {
    const tokenHash = hashPasswordResetToken(request.params.token);
    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true },
    });

    if (!resetToken) {
      response.status(400).json({ message: "This password reset link is invalid or expired." });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const consumed = await prisma.$transaction(async (transaction) => {
      const result = await transaction.passwordResetToken.deleteMany({
        where: {
          id: resetToken.id,
          expiresAt: { gt: new Date() },
        },
      });

      if (result.count !== 1) {
        return false;
      }

      await transaction.registration.update({
        where: { id: resetToken.userId },
        data: { passwordHash },
      });
      await transaction.passwordResetToken.deleteMany({
        where: { userId: resetToken.userId },
      });
      return true;
    });

    if (!consumed) {
      response.status(400).json({ message: "This password reset link is invalid or expired." });
      return;
    }

    response.json({ message: "Password updated successfully." });
  } catch (error) {
    console.error("Failed to reset the user's password.", error);
    response.status(500).json({ message: "Failed to reset password." });
  }
});

router.post("/auth/logout", (_request, response) => {
  response.setHeader("Set-Cookie", clearAuthenticationCookie());
  response.status(204).send();
});

router.get("/auth/me", authenticate, (request, response) => {
  response.json({
    user: {
      id: request.user.userId,
      email: request.user.email,
      accountType: request.user.accountType,
    },
  });
});

export default router;
