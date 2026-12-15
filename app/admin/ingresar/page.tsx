import type { Metadata } from "next";
import { FormularioIngreso } from "../../formulario-ingreso";

export const metadata: Metadata = { title: "Administración · Solicitud de certificados" };

export default function IngresoAdmin() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-6 py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Administración</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Ingreso para el equipo de Firplak con tu usuario de Supabase.
        </p>
      </header>
      <FormularioIngreso tipo="admin" />
    </main>
  );
}
