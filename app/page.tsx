import { FormularioSolicitud } from "./formulario-solicitud";

export default function Inicio() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          Solicitud de certificados
        </h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Escribe el NIT del proveedor y el correo donde quieres recibir el certificado.
        </p>
      </header>
      <FormularioSolicitud />
    </main>
  );
}
