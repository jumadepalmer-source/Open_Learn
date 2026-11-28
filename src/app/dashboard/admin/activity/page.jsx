import { redirect } from "next/navigation";
import { currentUser } from "@backend/lib/auth";
import ActivityPage from "@/components/ActivityPage";
export const metadata = { title: "Platform activity" };
export default async function Page() {
  if ((await currentUser())?.role !== "super_admin") redirect("/dashboard");
  return <ActivityPage />;
}
