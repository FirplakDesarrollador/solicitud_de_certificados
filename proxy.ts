import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_SESION, destinoPara, leerSesion, secretoValido } from "@/lib/sesion";

// Primera barrera: manda al ingreso a quien no tiene sesión. Cada página y cada
// acción del servidor vuelve a verificar la sesión por su cuenta.
export function proxy(request: NextRequest) {
  const secreto = process.env.SESION_SECRETO;
  const sesion = secretoValido(secreto) ? leerSesion(request.cookies.get(COOKIE_SESION)?.value, secreto) : null;
  const destino = destinoPara(request.nextUrl.pathname, sesion);
  if (destino.tipo === "seguir") return NextResponse.next();
  return NextResponse.redirect(new URL(destino.a, request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)"],
};
