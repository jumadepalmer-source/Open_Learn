import { Suspense } from "react";
import Library from "@/components/Library";
export const metadata = { title: "Manage resources" };
export default function Page() {
  return (
    <Suspense fallback={<p>Loading resource management…</p>}>
      <Library manage />
    </Suspense>
  );
}
