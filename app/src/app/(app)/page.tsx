import { HomeDashboard } from "@/components/home/HomeDashboard";
import { PageHeader } from "@/components/wireframe/PageHeader";

export default function HomePage() {
  return (
    <>
      <PageHeader title="Vue d'ensemble" />
      <HomeDashboard />
    </>
  );
}
