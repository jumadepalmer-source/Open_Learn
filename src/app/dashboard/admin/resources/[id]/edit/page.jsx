import ResourceForm from "@/components/ResourceForm";
export const metadata = { title: "Edit learning resource" };
export default async function Page({ params }) {
  return <ResourceForm id={(await params).id} />;
}
