import { Suspense } from "react";
import type { Metadata } from "next";
import { OperationsDashboard } from "@/components/operations/OperationsDashboard";

export const metadata: Metadata = { title: "Opérations" };

export default function OperationsPage() {
  return (
    <Suspense>
      <OperationsDashboard />
    </Suspense>
  );
}
