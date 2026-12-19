import { Suspense } from "react";
import { OperationsDashboard } from "@/components/operations/OperationsDashboard";
import { PageHeader } from "@/components/wireframe/PageHeader";

export default function OperationsPage() {
  return (
    <>
      <PageHeader title="Opérations" />
      <Suspense>
        <OperationsDashboard />
      </Suspense>
    </>
  );
}
