import { redirect } from "next/navigation";
import { currentUser } from "@backend/lib/auth";
import AccountsPage from "@/components/AccountsPage";
export const metadata = { title: "Platform accounts" };
export default async function Page() {
  if ((await currentUser())?.role !== "super_admin") redirect("/dashboard");
  return <AccountsPage />;
}
