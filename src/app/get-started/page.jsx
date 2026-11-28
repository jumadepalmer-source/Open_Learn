import { redirect } from "next/navigation";
import { safeNext } from "@backend/lib/validation";
export default async function GetStarted({ searchParams }) {
  const params = await searchParams;
  redirect(`/login?next=${encodeURIComponent(safeNext(params.next))}`);
}
