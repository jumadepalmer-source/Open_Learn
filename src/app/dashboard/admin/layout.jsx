import { redirect } from "next/navigation";
import { currentUser, isStaff } from "@backend/lib/auth";
export default async function AdminLayout({ children }) {
  const user = await currentUser();
  if (!isStaff(user)) redirect("/dashboard");
  return children;
}
