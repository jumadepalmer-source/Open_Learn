import { Suspense } from "react";
import Library from "@/components/Library";
export const metadata = { title: "Resource library" };
export default function Page() {
  return (
    <Suspense fallback={<p>Loading resources…</p>}>
      <Library />
    </Suspense>
  );
}
