import ResourceDetail from "@/components/ResourceDetail";
export const metadata = { title: "Learning resource" };
export default async function Page({ params }) {
  return <ResourceDetail id={(await params).id} />;
}
