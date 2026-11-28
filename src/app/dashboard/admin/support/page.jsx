import { requireRole } from "@backend/lib/auth";
import SupportAdministration from "@/components/SupportAdministration";
export const metadata = { title: "Community support" };
export default async function Page() {
  await requireRole("super_admin");
  return <SupportAdministration />;
}
