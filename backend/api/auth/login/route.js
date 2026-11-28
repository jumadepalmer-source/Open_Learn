import { randomBytes } from "node:crypto";
import { prisma } from "@backend/lib/db";
import {
  createSession,
  hashPassword,
  verifyPassword,
  isStaff,
  httpError,
} from "@backend/lib/auth";
import { api, readJson, privateJson } from "@backend/lib/api";
import { credentialsInput } from "@backend/lib/validation";
import { beginAdminChallenge } from "@backend/lib/admin-security";
import {
  hit,
  reset,
  clientAddress,
  tooManyAttempts,
} from "@backend/lib/rateLimit";
export const runtime = "nodejs";
const dummyHash = hashPassword(randomBytes(32).toString("hex"));
export const POST = api(async (request) => {
  const { email, password } = credentialsInput.parse(
    await readJson(request, 4096),
  );
  const addressLimit = hit(`login:ip:${clientAddress(request)}`, {
    max: 30,
    windowMs: 600000,
  });
  const accountKey = `login:email:${email}`;
  const accountLimit = hit(accountKey, { max: 8, windowMs: 600000 });
  if (!addressLimit.allowed || !accountLimit.allowed)
    return tooManyAttempts(
      Math.max(addressLimit.retryAfter, accountLimit.retryAfter),
    );
  const user = await prisma.user.findUnique({ where: { email } });
  const valid = await verifyPassword(
    password,
    user?.passwordHash || (await dummyHash),
  );
  if (valid && isStaff(user) && user.status === "pending_review")
    throw httpError(
      403,
      "Your administrator profile is awaiting approval. We’ll email you when it has been reviewed.",
    );
  if (valid && isStaff(user) && user.status === "rejected")
    throw httpError(
      403,
      "Your administrator profile has not been approved. Contact the person who invited you for help.",
    );
  if (!valid || !isStaff(user) || user.status !== "active")
    throw httpError(
      401,
      "Email or password is incorrect. Students should continue with Google.",
    );
  reset(accountKey);
  if (user.mfaEnabledAt) return beginAdminChallenge(user);
  const signedIn = await prisma.$transaction(async (tx) => {
    const saved = await tx.user.updateMany({
      where: {
        id: user.id,
        sessionVersion: user.sessionVersion,
        passwordHash: user.passwordHash,
        status: "active",
        mfaEnabledAt: null,
      },
      data: { lastSignInAt: new Date() },
    });
    if (!saved.count)
      throw httpError(401, "Your account changed. Please sign in again.");
    const updated = await tx.user.findUnique({ where: { id: user.id } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "admin_signed_in",
        entityType: "security",
        entityId: user.id,
        detail: "Password sign-in",
      },
    });
    return updated;
  });
  await createSession(signedIn, { signIn: true });
  return privateJson({
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});
