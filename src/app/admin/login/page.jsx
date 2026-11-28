import AuthScreen from "@/components/AuthScreen";
export const metadata = { title: "Administrator sign in" };
export const dynamic = "force-dynamic";
export default async function AdministratorLogin({ searchParams }) {
  const params = await searchParams;
  return <AuthScreen mode="admin" next={params.next} />;
}
