import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "krona | Connexion",
};

export default function LoginPage() {
  return (
    <div className="fixed inset-x-0 top-0 flex h-[var(--app-height,100dvh)] items-center justify-center px-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
