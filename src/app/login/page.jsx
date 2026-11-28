import { redirect } from "next/navigation";
import RoleSelection from "@/components/RoleSelection";
import { currentUser } from "@backend/lib/auth";
import { safeNext } from "@backend/lib/validation";
export const metadata = { title: "Choose your space" };
export const dynamic = "force-dynamic";
export default async function StudentLogin({ searchParams }) {
  const params = await searchParams;
  if (params.mode === "admin")
    redirect(`/admin/login?next=${encodeURIComponent(safeNext(params.next))}`);
  const next = safeNext(params.next);
  if (await currentUser()) redirect(next);
  return <RoleSelection next={next} />;
}
