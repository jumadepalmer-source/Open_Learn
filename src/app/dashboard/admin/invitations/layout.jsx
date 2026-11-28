import { redirect } from "next/navigation";
import { currentUser, hasPermission } from "@backend/lib/auth";
export default async function Layout({ children }) {
  if (!hasPermission(await currentUser(), "invitations"))
    redirect("/dashboard");
  return children;
}
