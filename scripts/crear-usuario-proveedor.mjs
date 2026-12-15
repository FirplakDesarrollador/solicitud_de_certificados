// Genera una clave aleatoria para un proveedor y el SQL para crearlo o
// reiniciar su clave. No toca la base: copia el SQL en el SQL Editor de
// Supabase y entrega la clave al proveedor. Postgres guarda solo el bcrypt.
//
//   node scripts/crear-usuario-proveedor.mjs 900123456

import { generarClave } from "../lib/claves.ts";

const nit = (process.argv[2] ?? "").replace(/[.\s]/g, "").replace(/-\d$/, "");
if (!/^\d{5,12}$/.test(nit)) {
  console.error("Uso: node scripts/crear-usuario-proveedor.mjs <NIT sin dígito de verificación>");
  process.exit(1);
}

const clave = generarClave();

console.log(`NIT:   ${nit}`);
console.log(`Clave: ${clave}`);
console.log("\nSQL:\n");
console.log(
  `insert into solicitud_certificados.usuarios_proveedor (nit, clave_hash)\n` +
    `values ('${nit}', extensions.crypt('${clave}', extensions.gen_salt('bf', 10)))\n` +
    `on conflict (nit) do update set clave_hash = excluded.clave_hash, activo = true,\n` +
    `  intentos_fallidos = 0, bloqueado_hasta = null, debe_cambiar_clave = true;`,
);
