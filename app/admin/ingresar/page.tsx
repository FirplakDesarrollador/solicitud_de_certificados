import type { Metadata } from "next";
import { FormularioIngreso } from "../../formulario-ingreso";
import { MarcoIngreso } from "../../marco-ingreso";

export const metadata: Metadata = { title: "Administración · Certificados Firplak" };

export default function IngresoAdmin() {
  return (
    <MarcoIngreso
      etiqueta="Administración"
      pie="Acceso restringido al equipo de Firplak."
      titulo="Ingreso para el equipo Firplak"
      descripcion="Entra con tu usuario de Supabase para ver las solicitudes, las descargas y los proveedores."
    >
      <FormularioIngreso tipo="admin" />
    </MarcoIngreso>
  );
}
