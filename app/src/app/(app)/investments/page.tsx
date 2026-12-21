import type { Metadata } from "next";
import { InvestmentsDashboard } from "@/components/investments/InvestmentsDashboard";

export const metadata: Metadata = { title: "Investissements" };

export default function InvestmentsPage() {
  return <InvestmentsDashboard />;
}
