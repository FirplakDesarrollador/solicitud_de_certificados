import type { Metadata } from "next";
import { FormularioIngreso } from "../formulario-ingreso";
import { MarcoIngreso } from "../marco-ingreso";

export const metadata: Metadata = { title: "Ingresar · Certificados Firplak" };

export default function IngresoProveedor() {
  return (
    <MarcoIngreso
      etiqueta="Portal de proveedores"
      titulo="Ingresa a tu cuenta"
      descripcion="Usa el NIT de tu empresa y tu clave para descargar tus certificados."
    >
      <FormularioIngreso tipo="proveedor" />
    </MarcoIngreso>
  );
}
