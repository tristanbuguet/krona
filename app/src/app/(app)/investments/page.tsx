import { InvestmentsDashboard } from "@/components/investments/InvestmentsDashboard";
import { PageHeader } from "@/components/wireframe/PageHeader";

export default function InvestmentsPage() {
  return (
    <>
      <PageHeader title="Investissements" />
      <InvestmentsDashboard />
    </>
  );
}
