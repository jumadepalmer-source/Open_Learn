import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { temporaryConversations } from "./conversation-store.js";
import { cookies } from "next/headers";
import { prisma } from "./db.js";
import { queueActivityNotification } from "./activity-notifications.js";
import { schedulePushDelivery } from "./schedule-push.js";
import { STAFF_ROLES, resourceScope, hasPermission } from "./permissions.js";
export {
  STAFF_ROLES,
  resourceScope,
  isStaff,
  canManageSubject,
  hasPermission,
  STAFF_PERMISSIONS,
} from "./permissions.js";

export const COOKIE_NAME = "openlearn_session";
export const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  avatarUrl: true,
  bio: true,
  educationLevel: true,
  curriculum: true,
  emailResourceUpdates: true,
  managedSubjectIds: true,
  sessionVersion: true,
  mfaEnabledAt: true,
  lastSignInAt: true,
  firstSignedInAt: true,
  emailVerifiedAt: true,
  staffPermissions: true,
  staffTitle: true,
  institution: true,
  grade: true,
  course: true,
  topic: true,
  preferredSubjectIds: true,
  preferredResourceTypes: true,
  createdAt: true,
};
const DEV_SECRET = "openlearn-local-development-only-change-before-deploying";

export function secretKey() {
  const secret = process.env.AUTH_SECRET || DEV_SECRET;
  if (
    process.env.NODE_ENV === "production" &&
    (secret === DEV_SECRET || secret.length < 32)
  )
    throw new Error("Set AUTH_SECRET to at least 32 random characters.");
  return new TextEncoder().encode(secret);
}

export const hashPassword = (plain) => bcrypt.hash(plain, 12);
export const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

export async function createSession(
  user,
  { mfaVerified = false, signIn = false } = {},
) {
  if (user.mfaEnabledAt && !mfaVerified)
    throw new Error("Administrator second-factor verification is required.");
  const previous = await sessionIdentity();
  const sessionId = randomUUID();
  if (previous?.jti && previous.sub !== user.id)
    await prisma.deviceSubscription.updateMany({
      where: { userId: previous.sub, sessionId: previous.jti },
      data: { active: false },
    });
  if (previous?.sub === user.id && previous.version !== user.sessionVersion)
    await temporaryConversations.purgeUser(user.id, user.sessionVersion);
  else if (previous)
    await temporaryConversations.purgeSession(previous.sub, previous.jti);
  const token = await new SignJWT({
    version: user.sessionVersion || 0,
    mfa: mfaVerified,
  })
    .setSubject(user.id)
    .setJti(sessionId)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey());
  if (previous?.sub === user.id && previous.jti)
    await prisma.deviceSubscription.updateMany({
      where: { userId: user.id, sessionId: previous.jti, active: true },
      data: { sessionId },
    });
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 604800,
  });
  if (signIn) {
    try {
      await prisma.$transaction((tx) =>
        queueActivityNotification(tx, user.id, "signed_in", { sessionId }),
      );
      schedulePushDelivery();
    } catch {
      console.error("The sign-in alert could not be queued.");
    }
  }
}

export async function destroySession() {
  const identity = await sessionIdentity();
  try {
    if (identity?.jti) {
      await prisma.deviceSubscription
        .updateMany({
          where: { userId: identity.sub, sessionId: identity.jti },
          data: { active: false },
        })
        .catch(() => {});
      await temporaryConversations.purgeSession(identity.sub, identity.jti);
    }
  } finally {
    // A temporary Redis outage must never leave the browser signed in.
    (await cookies()).delete(COOKIE_NAME);
  }
}

async function sessionIdentity() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    return (
      await jwtVerify(token, secretKey(), {
        issuer: "openlearn",
        audience: "openlearn-web",
        algorithms: ["HS256"],
      })
    ).payload;
  } catch {
    return null;
  }
}

export async function currentUser() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  let payload;
  try {
    ({ payload } = await jwtVerify(token, secretKey(), {
      issuer: "openlearn",
      audience: "openlearn-web",
      algorithms: ["HS256"],
    }));
  } catch {
    return null;
  }
  if (
    typeof payload.sub !== "string" ||
    typeof payload.jti !== "string" ||
    !Number.isFinite(payload.exp)
  )
    return null;
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: USER_SELECT,
  });
  if (
    !user ||
    !payload.jti ||
    user.status !== "active" ||
    !["student", ...STAFF_ROLES].includes(user.role) ||
    user.sessionVersion !== payload.version ||
    (user.mfaEnabledAt && payload.mfa !== true)
  )
    return null;
  Object.defineProperties(user, {
    sessionId: { value: payload.jti },
    sessionExpiresAt: { value: payload.exp * 1000 },
  });
  return user;
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
export async function requireUser() {
  const user = await currentUser();
  if (!user) throw httpError(401, "Please sign in to continue.");
  return user;
}
export async function requireRole(...roles) {
  const user = await requireUser();
  if (!roles.includes(user.role))
    throw httpError(403, "You do not have permission to do this.");
  return user;
}
export async function requirePermission(permission) {
  const user = await requireRole(...STAFF_ROLES);
  if (!hasPermission(user, permission))
    throw httpError(
      403,
      "Your role does not include this action. Ask your administrator to update your permissions.",
    );
  return user;
}
export async function accessibleResource(user, id) {
  const resource = await prisma.resource.findFirst({
    where: { id, ...resourceScope(user) },
    include: { subject: true, author: { select: { name: true } } },
  });
  if (!resource)
    throw httpError(
      404,
      "This resource is unavailable or you do not have access to it.",
    );
  return resource;
}
