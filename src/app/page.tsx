import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
export default function Page() {
  return (
    <Suspense fallback={<div className="app-loading">Carregando Bitv…</div>}>
      <AppShell />
    </Suspense>
  );
}
