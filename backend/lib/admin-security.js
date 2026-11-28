import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import QRCode from "qrcode";
import { z } from "zod";
import { prisma } from "./db.js";
import {
  createSession,
  destroySession,
  requireRole,
  verifyPassword,
  httpError,
  isStaff,
  USER_SELECT,
} from "./auth.js";
import { privateJson, readJson, audit } from "./api.js";
import { hit, clientAddress, tooManyAttempts } from "./rateLimit.js";
import {
  authenticatorUri,
  challengeHash,
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  matchingTotpStep,
  mfaConfigured,
  newRecoveryCodes,
  recoveryHash,
} from "./mfa-crypto.js";

const CHALLENGE_COOKIE = "openlearn_admin_challenge";
const CHALLENGE_PATH = "/api/auth/mfa";
const passwordSchema = z.string().min(1).max(100);
const codeSchema = z.string().trim().min(6).max(64);
const messages = {
  invalid:
    "The verification code is incorrect or has already been used. Try a new code.",
  expired:
    "Your sign-in verification expired. Enter your email and password again.",
};

function throttle(request, userId, action) {
  const limit = hit(`mfa:${action}:${userId || clientAddress(request)}`, {
    max: action === "enroll" ? 3 : 15,
    windowMs: 600000,
  });
  return limit.allowed ? null : tooManyAttempts(limit.retryAfter);
}
async function lockedAdmin(tx, userId, expectedVersion) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  const user = await tx.user.findUnique({ where: { id: userId } });
  if (
    !isStaff(user) ||
    user.status !== "active" ||
    (expectedVersion !== undefined && user.sessionVersion !== expectedVersion)
  )
    throw httpError(401, "Your session changed. Please sign in again.");
  return user;
}
async function reauthenticate(user, password) {
  const current = await prisma.user.findUnique({ where: { id: user.id } });
  if (
    !current ||
    current.sessionVersion !== user.sessionVersion ||
    !(await verifyPassword(password, current.passwordHash))
  )
    throw httpError(
      401,
      "Your current password is incorrect. Please try again.",
    );
}
function lockState(user) {
  if (user.mfaLockedUntil && user.mfaLockedUntil > new Date())
    return {
      failure: true,
      retryAfter: Math.ceil(
        (user.mfaLockedUntil.getTime() - Date.now()) / 1000,
      ),
    };
  return null;
}
async function failedFactor(tx, user) {
  const attempts =
    (user.mfaLockedUntil && user.mfaLockedUntil <= new Date()
      ? 0
      : user.mfaFailedAttempts) + 1;
  const locked = attempts >= 5;
  await tx.user.update({
    where: { id: user.id },
    data: {
      mfaFailedAttempts: attempts,
      mfaLockedUntil: locked ? new Date(Date.now() + 600000) : null,
    },
  });
  return { failure: true, ...(locked ? { retryAfter: 600 } : {}) };
}
async function verifyFactor(tx, user, code) {
  const locked = lockState(user);
  if (locked) return locked;
  if (!user.mfaEnabledAt || !user.mfaSecret) return { failure: true };
  const secret = decryptTotpSecret(user.mfaSecret, user.id);
  const step = matchingTotpStep(secret, code, {
    lastStep: user.mfaLastStep ?? -1,
  });
  if (step !== null) {
    await tx.user.update({
      where: { id: user.id },
      data: { mfaLastStep: step, mfaFailedAttempts: 0, mfaLockedUntil: null },
    });
    return { method: "authenticator" };
  }
  const hash = recoveryHash(code, user.id);
  if (hash && user.mfaRecoveryHashes.includes(hash)) {
    await tx.user.update({
      where: { id: user.id },
      data: {
        mfaRecoveryHashes: user.mfaRecoveryHashes.filter(
          (value) => value !== hash,
        ),
        mfaFailedAttempts: 0,
        mfaLockedUntil: null,
      },
    });
    return { method: "recovery_code" };
  }
  return failedFactor(tx, user);
}
function factorFailure(outcome) {
  if (outcome.retryAfter)
    return tooManyAttempts(
      outcome.retryAfter,
      "Too many verification attempts. Wait a few minutes before trying again.",
    );
  throw httpError(401, messages.invalid);
}
async function clearChallengeCookie() {
  (await cookies()).set(CHALLENGE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: CHALLENGE_PATH,
    maxAge: 0,
  });
}
export async function beginAdminChallenge(user) {
  const locked = lockState(user);
  if (locked) return factorFailure(locked);
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 300000);
  await prisma.$transaction(async (tx) => {
    const current = await lockedAdmin(tx, user.id, user.sessionVersion);
    if (!current.mfaEnabledAt)
      throw httpError(
        409,
        "Your security settings changed. Please sign in again.",
      );
    await tx.mfaChallenge.deleteMany({ where: { userId: user.id } });
    await tx.mfaChallenge.create({
      data: {
        tokenHash: challengeHash(token),
        userId: user.id,
        sessionVersion: user.sessionVersion,
        expiresAt,
      },
    });
  });
  await destroySession();
  (await cookies()).set(CHALLENGE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: CHALLENGE_PATH,
    maxAge: 300,
  });
  return privateJson({ mfaRequired: true, expiresAt });
}
export async function completeAdminChallenge(request) {
  const limited = throttle(request, null, "login");
  if (limited) return limited;
  const { code } = z
    .object({ code: codeSchema })
    .parse(await readJson(request, 4096));
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token))
    throw httpError(401, messages.expired);
  const tokenHash = challengeHash(token);
  const challenge = await prisma.mfaChallenge.findUnique({
    where: { tokenHash },
  });
  if (!challenge || challenge.expiresAt <= new Date()) {
    await clearChallengeCookie();
    throw httpError(401, messages.expired);
  }
  const outcome = await prisma.$transaction(async (tx) => {
    const user = await lockedAdmin(
      tx,
      challenge.userId,
      challenge.sessionVersion,
    );
    const current = await tx.mfaChallenge.findUnique({ where: { tokenHash } });
    if (
      !current ||
      current.expiresAt <= new Date() ||
      current.attempts >= 5 ||
      !user.mfaEnabledAt
    )
      return { expired: true };
    await tx.mfaChallenge.update({
      where: { id: current.id },
      data: { attempts: { increment: 1 } },
    });
    const result = await verifyFactor(tx, user, code);
    if (result.failure) return result;
    await tx.mfaChallenge.delete({ where: { id: current.id } });
    const signedIn = await tx.user.update({
      where: { id: user.id },
      data: { lastSignInAt: new Date() },
      select: USER_SELECT,
    });
    await audit(
      tx,
      user,
      "admin_signed_in",
      "security",
      user.id,
      result.method === "recovery_code"
        ? "Password and a recovery code"
        : "Password and authenticator app",
    );
    return {
      user: signedIn,
      recoveryCodeUsed: result.method === "recovery_code",
    };
  });
  if (outcome.expired) {
    await clearChallengeCookie();
    throw httpError(401, messages.expired);
  }
  if (outcome.failure) return factorFailure(outcome);
  await clearChallengeCookie();
  await createSession(outcome.user, { mfaVerified: true, signIn: true });
  return privateJson({
    user: outcome.user,
    recoveryCodeUsed: outcome.recoveryCodeUsed,
  });
}
export async function cancelAdminChallenge() {
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  if (token && /^[a-f0-9]{64}$/.test(token))
    await prisma.mfaChallenge.deleteMany({
      where: { tokenHash: challengeHash(token) },
    });
  await clearChallengeCookie();
  return privateJson({ ok: true });
}
export async function getAdminSecurity() {
  const user = await requireRole("admin", "super_admin");
  const [settings, events] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: {
        mfaEnabledAt: true,
        mfaRecoveryHashes: true,
        lastSignInAt: true,
      },
    }),
    prisma.auditLog.findMany({
      where: { actorId: user.id, entityType: "security" },
      select: { id: true, action: true, detail: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
  ]);
  return privateJson({
    enabledAt: settings.mfaEnabledAt,
    recoveryCodesRemaining: settings.mfaRecoveryHashes.length,
    lastSignInAt: settings.lastSignInAt,
    setupAvailable: mfaConfigured(),
    events,
  });
}
export async function beginEnrollment(request) {
  const user = await requireRole("admin", "super_admin");
  const limited = throttle(request, user.id, "enroll");
  if (limited) return limited;
  if (!mfaConfigured())
    throw httpError(
      503,
      "Authenticator setup is not configured. Please contact your platform administrator.",
    );
  const { password } = z
    .object({ password: passwordSchema })
    .parse(await readJson(request, 4096));
  await reauthenticate(user, password);
  const secret = generateTotpSecret();
  const encrypted = encryptTotpSecret(secret, user.id);
  const expiresAt = new Date(Date.now() + 600000);
  await prisma.$transaction(async (tx) => {
    const current = await lockedAdmin(tx, user.id, user.sessionVersion);
    if (current.mfaEnabledAt)
      throw httpError(409, "Your authenticator app is already connected.");
    await tx.user.update({
      where: { id: user.id },
      data: { mfaPendingSecret: encrypted, mfaPendingExpiresAt: expiresAt },
    });
  });
  const uri = authenticatorUri(secret, user.email);
  const qrCode = await QRCode.toDataURL(uri, {
    width: 256,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#17377a", light: "#ffffff" },
  });
  return privateJson({ secret, qrCode, expiresAt });
}
export async function enableAuthenticator(request) {
  const user = await requireRole("admin", "super_admin");
  const limited = throttle(request, user.id, "confirm");
  if (limited) return limited;
  const { code } = z
    .object({
      code: z
        .string()
        .trim()
        .regex(/^\d{6}$/),
    })
    .parse(await readJson(request, 4096));
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await lockedAdmin(tx, user.id, user.sessionVersion);
    const locked = lockState(current);
    if (locked) return locked;
    if (
      current.mfaEnabledAt ||
      !current.mfaPendingSecret ||
      current.mfaPendingExpiresAt <= new Date()
    )
      throw httpError(400, "Authenticator setup expired. Start setup again.");
    const step = matchingTotpStep(
      decryptTotpSecret(current.mfaPendingSecret, current.id),
      code,
    );
    if (step === null) return failedFactor(tx, current);
    const recovery = newRecoveryCodes(user.id);
    const updated = await tx.user.update({
      where: { id: user.id },
      data: {
        mfaEnabledAt: new Date(),
        mfaSecret: current.mfaPendingSecret,
        mfaPendingSecret: null,
        mfaPendingExpiresAt: null,
        mfaRecoveryHashes: recovery.hashes,
        mfaLastStep: step,
        mfaFailedAttempts: 0,
        mfaLockedUntil: null,
        sessionVersion: { increment: 1 },
      },
      select: USER_SELECT,
    });
    await tx.mfaChallenge.deleteMany({ where: { userId: user.id } });
    await audit(
      tx,
      user,
      "mfa_enabled",
      "security",
      user.id,
      "Authenticator app enabled; previous sessions revoked",
    );
    return { user: updated, recoveryCodes: recovery.codes };
  });
  if (outcome.failure) return factorFailure(outcome);
  await createSession(outcome.user, { mfaVerified: true });
  return privateJson(outcome);
}
export async function manageAuthenticator(request, action) {
  const user = await requireRole("admin", "super_admin");
  const limited = throttle(request, user.id, "manage");
  if (limited) return limited;
  const { password, code } = z
    .object({ password: passwordSchema, code: codeSchema.optional() })
    .parse(await readJson(request, 4096));
  await reauthenticate(user, password);
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await lockedAdmin(tx, user.id, user.sessionVersion);
    if (current.mfaEnabledAt) {
      const verified = await verifyFactor(tx, current, code || "");
      if (verified.failure) return verified;
    } else if (action !== "revoke_sessions")
      throw httpError(409, "Connect your authenticator app first.");
    const data = { sessionVersion: { increment: 1 } };
    let recovery;
    if (action === "disable")
      Object.assign(data, {
        mfaEnabledAt: null,
        mfaSecret: null,
        mfaPendingSecret: null,
        mfaPendingExpiresAt: null,
        mfaRecoveryHashes: [],
        mfaLastStep: null,
        mfaFailedAttempts: 0,
        mfaLockedUntil: null,
      });
    if (action === "recovery") {
      recovery = newRecoveryCodes(user.id);
      data.mfaRecoveryHashes = recovery.hashes;
    }
    const updated = await tx.user.update({
      where: { id: user.id },
      data,
      select: USER_SELECT,
    });
    await tx.mfaChallenge.deleteMany({ where: { userId: user.id } });
    await audit(
      tx,
      user,
      action === "disable"
        ? "mfa_disabled"
        : action === "recovery"
          ? "mfa_recovery_rotated"
          : "admin_sessions_revoked",
      "security",
      user.id,
      action === "disable"
        ? "Authenticator removed after identity verification"
        : action === "recovery"
          ? "Previous recovery codes replaced"
          : "Other signed-in sessions revoked",
    );
    return {
      user: updated,
      ...(recovery ? { recoveryCodes: recovery.codes } : {}),
    };
  });
  if (outcome.failure) return factorFailure(outcome);
  await createSession(outcome.user, {
    mfaVerified: !!outcome.user.mfaEnabledAt,
  });
  return privateJson(outcome);
}
