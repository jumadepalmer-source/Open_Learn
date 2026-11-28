import { Suspense } from "react";
import Library from "@/components/Library";
import { currentUser } from "@backend/lib/auth";
import { redirect } from "next/navigation";
export const metadata = { title: "Saved resources" };
export default async function Page() {
  const user = await currentUser();
  if (user?.role !== "student") redirect("/dashboard");
  return (
    <Suspense fallback={<p>Loading saved resources…</p>}>
      <Library saved />
    </Suspense>
  );
}
