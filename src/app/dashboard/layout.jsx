import { redirect } from "next/navigation";
import { currentUser } from "@backend/lib/auth";
import AppShell from "@/components/AppShell";
export const dynamic = "force-dynamic";
export default async function DashboardLayout({ children }) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  return (
    <AppShell user={JSON.parse(JSON.stringify(user))}>{children}</AppShell>
  );
}
