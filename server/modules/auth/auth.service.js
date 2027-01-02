import bcrypt from "bcrypt";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import prisma from "../../prisma.js";
import { sendPasswordResetEmail } from "../../services/emailService.js";
import { createArtistForAuth } from "../myProfile/artist.service.js";
import { createCommissionerForAuth } from "../myProfile/commissioner.service.js";

const passwordResetRequestMessage =
  "If an account with that email exists, a password reset link will be sent.";
const passwordResetTokenLifetimeMs = 60 * 60 * 1000;
export const hashPasswordResetToken = (token) =>
  createHash("sha256").update(token).digest("hex");

export class AuthServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "AuthServiceError";
    this.status = status;
  }
}

export const normalizeEmail = (email) => email.trim().toLowerCase();

export async function loginUser(data) {
  const credentials =
    data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const { email, password } = credentials;

  if (typeof email !== "string" || typeof password !== "string") {
    throw new AuthServiceError(401, "Invalid email or password.");
  }

  const user = await prisma.registration.findUnique({
    where: { email: normalizeEmail(email) },
  });

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AuthServiceError(401, "Invalid email or password.");
  }

  return user;
}

export async function resetPassword(data) {
  const resetData =
    data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const { email } = resetData;

  if (typeof email !== "string" || !email.trim()) {
    throw new AuthServiceError(400, "A valid email is required.");
  }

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

  return { message: passwordResetRequestMessage };
}

export async function createPWToken(data, token) {
  const resetData =
    data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const { password } = resetData;

  if (typeof password !== "string" || !password) {
    throw new AuthServiceError(400, "A new password is required.");
  }
  if (typeof token !== "string" || !token) {
    throw new AuthServiceError(400, "This password reset link is invalid or expired.");
  }

  const tokenHash = hashPasswordResetToken(token);
  const resetToken = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true },
  });

  if (!resetToken) {
    throw new AuthServiceError(400, "This password reset link is invalid or expired.");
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
    throw new AuthServiceError(400, "This password reset link is invalid or expired.");
  }

  return { message: "Password updated successfully." };
}

export async function getPWToken(token) {
  if (typeof token !== "string" || !token) {
    throw new AuthServiceError(400, "This password reset link is invalid or expired.");
  }

  const resetToken = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashPasswordResetToken(token) },
    select: { expiresAt: true },
  });

  if (!resetToken || resetToken.expiresAt <= new Date()) {
    throw new AuthServiceError(400, "This password reset link is invalid or expired.");
  }

  return resetToken;
}

export async function registerUser(data, userId) {
  const registrationData =
    data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const {
    email,
    password,
    accountType,
    surname,
    familyName,
    country,
    postalCode,
    city,
  } = registrationData;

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
    throw new AuthServiceError(
      400,
      "Complete registration details and a valid account type are required.",
    );
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      const registration = await transaction.registration.create({
        data: {
          id: userId,
          email: normalizeEmail(email),
          passwordHash: await bcrypt.hash(password, 12),
          accountType,
        },
        select: { id: true, email: true, accountType: true },
      });

      const profileData = {
        surname,
        familyName,
        country,
        zipCode: postalCode,
        city,
      };

      if (accountType === "artist") {
        await createArtistForAuth(registration.id, transaction, profileData);
      } else {
        await createCommissionerForAuth(registration.id, transaction, profileData);
      }

      return registration;
    });
  } catch (error) {
    if (error?.code === "P2002") {
      throw new AuthServiceError(409, "The email is already in use.");
    }
    throw error;
  }
}
