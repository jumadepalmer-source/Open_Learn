import { prisma } from "./db.js";
import { httpError } from "./errors.js";
import { queueStudentWelcome } from "./mail-notifications.js";
export async function googleStudent(profile) {
  const signIn = () =>
    prisma.$transaction(async (tx) => {
      let user = await tx.user.findUnique({
        where: { googleSubject: profile.subject },
      });
      if (!user)
        user = await tx.user.findUnique({ where: { email: profile.email } });
      if (
        user &&
        (user.role !== "student" ||
          user.status !== "active" ||
          (user.googleSubject && user.googleSubject !== profile.subject))
      )
        throw httpError(403, "This account cannot use student sign-in.");
      if (!user)
        user = await tx.user.create({
          data: {
            name: profile.name,
            email: profile.email,
            googleSubject: profile.subject,
            avatarUrl: profile.avatarUrl,
            role: "student",
          },
        });
      await queueStudentWelcome(tx, user);
      return tx.user.update({
        where: { id: user.id },
        data: {
          googleSubject: profile.subject,
          avatarUrl: profile.avatarUrl,
          lastSignInAt: new Date(),
          emailVerifiedAt: user.emailVerifiedAt || new Date(),
        },
      });
    });
  try {
    return await signIn();
  } catch (error) {
    if (error.code !== "P2002") throw error;
    return signIn();
  }
}
