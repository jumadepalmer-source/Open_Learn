import { redirect } from "next/navigation";
import { currentUser } from "@backend/lib/auth";
import EmailDesigns from "@/components/EmailDesigns";
export const metadata = { title: "Email designs" };
export default async function Page() {
  const user = await currentUser();
  if (user?.role !== "super_admin") redirect("/dashboard");
  return <EmailDesigns />;
}
