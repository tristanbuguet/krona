import { Suspense } from "react";
import { OperationsDashboard } from "@/components/operations/OperationsDashboard";

export default function OperationsPage() {
  return (
    <Suspense>
      <OperationsDashboard />
    </Suspense>
  );
}
