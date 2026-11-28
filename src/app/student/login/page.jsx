import AuthScreen from "@/components/AuthScreen";
import { safeNext } from "@backend/lib/validation";
export const metadata = { title: "Student sign in" };
export const dynamic = "force-dynamic";
export default async function StudentLogin({ searchParams }) {
  const params = await searchParams;
  return <AuthScreen mode="student" next={safeNext(params.next)} />;
}
