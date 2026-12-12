import { sql } from "../sql";

// Estado de lo que hace falta para que las Wallets y los avisos del club anden, para el panel del admin.
// Solo dice SI algo está cargado o aplicado, nunca su valor: ni claves, ni certificados, ni datos de socios.

export type ChequeoEstado = { clave: string; titulo: string; ok: boolean; detalle: string; accion?: string };

const TABLAS = [
  { tabla: "avisos_club", migracion: "026", para: "registro de los avisos a socios" },
  { tabla: "avisos_envios", migracion: "026", para: "a quién llegó cada aviso" },
  { tabla: "club_ajustes", migracion: "027", para: "avisos automáticos y link de campaña" },
  { tabla: "apple_dispositivos", migracion: "025", para: "actualización automática del pase de Apple" },
  { tabla: "apple_registros", migracion: "025", para: "qué iPhone tiene qué pase" },
] as const;

async function existeTabla(tabla: string): Promise<boolean> {
  try {
    const [f] = await sql<{ ok: boolean }[]>`SELECT to_regclass(${`public.${tabla}`}) IS NOT NULL AS ok`;
    return Boolean(f?.ok);
  } catch {
    return false;
  }
}

async function existeColumna(tabla: string, columna: string): Promise<boolean> {
  try {
    const [f] = await sql<{ ok: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${tabla} AND column_name = ${columna}) AS ok`;
    return Boolean(f?.ok);
  } catch {
    return false;
  }
}

const cargada = (nombre: string): boolean => Boolean(process.env[nombre]);

export async function estadoWalletYAvisos(): Promise<ChequeoEstado[]> {
  const out: ChequeoEstado[] = [];

  for (const t of TABLAS) {
    const ok = await existeTabla(t.tabla);
    out.push({
      clave: `tabla-${t.tabla}`,
      titulo: `Tabla ${t.tabla}`,
      ok,
      detalle: ok ? `Aplicada (${t.para}).` : `Falta: ${t.para}.`,
      accion: ok ? undefined : `Correr db/migrations/${t.migracion}_*.sql en el SQL Editor de Neon (branch production).`,
    });
  }
  const interm = await existeColumna("beneficios", "intermedio");
  out.push({
    clave: "col-intermedio",
    titulo: "Premios intermedios",
    ok: interm,
    detalle: interm ? "Aplicada (migración 028)." : "Falta la migración 028: el constructor avisa al guardar un premio intermedio.",
    accion: interm ? undefined : "Correr db/migrations/028_premio_intermedio.sql en Neon.",
  });

  const flags: { nombre: string; titulo: string; siFalta: string }[] = [
    { nombre: "LOYALTY_ENABLED", titulo: "Club de clientes habilitado", siFalta: "Sin esto /l/<comercio> da 404." },
    { nombre: "CRON_SECRET", titulo: "Tareas programadas (lunes 9:00)", siFalta: "Sin esto el cron del lunes responde 503 y no sale el \"te extrañamos\"." },
  ];
  for (const f of flags) {
    const ok = f.nombre === "LOYALTY_ENABLED" ? process.env[f.nombre] === "true" : cargada(f.nombre);
    out.push({ clave: `env-${f.nombre}`, titulo: f.titulo, ok, detalle: ok ? "Cargada." : f.siFalta, accion: ok ? undefined : `Cargar ${f.nombre} en Vercel (Production) y hacer Redeploy.` });
  }

  const avisos = process.env.LOYALTY_AVISOS_HABILITADOS === "true";
  out.push({
    clave: "env-avisos",
    titulo: "Envío de avisos a socios",
    ok: avisos,
    detalle: avisos ? "Prendido: los avisos del dueño y el \"te extrañamos\" pueden salir." : "Apagado a propósito hasta la revisión legal (Ley 25.326). Con esto apagado ningún aviso a grupos sale.",
    accion: avisos ? undefined : "Cargar LOYALTY_AVISOS_HABILITADOS=true en Vercel (Production) y Redeploy, solo cuando la revisión legal esté hecha.",
  });

  const apple = ["APPLE_PASS_TYPE_ID", "APPLE_TEAM_ID", "APPLE_PASS_CERT", "APPLE_PASS_KEY", "APPLE_WWDR_CERT"];
  const faltanApple = apple.filter((n) => !cargada(n));
  out.push({
    clave: "env-apple",
    titulo: "Apple Wallet (certificados)",
    ok: faltanApple.length === 0,
    detalle: faltanApple.length === 0 ? "Las 5 variables están cargadas." : `Faltan: ${faltanApple.join(", ")}.`,
    accion: faltanApple.length === 0 ? undefined : "Cargarlas en Vercel (Production, Sensitive) y Redeploy.",
  });

  const google = ["GOOGLE_WALLET_ISSUER_ID", "GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL", "GOOGLE_WALLET_SERVICE_ACCOUNT_KEY"];
  const faltanGoogle = google.filter((n) => !cargada(n));
  out.push({
    clave: "env-google",
    titulo: "Google Wallet (credenciales)",
    ok: faltanGoogle.length === 0,
    detalle: faltanGoogle.length === 0
      ? "Cargadas. Mientras Google no apruebe el acceso de publicación, solo guardan la tarjeta las cuentas de prueba de la consola."
      : `Faltan: ${faltanGoogle.join(", ")}.`,
    accion: faltanGoogle.length === 0 ? undefined : "Cargarlas en Vercel (Production, Sensitive) y Redeploy.",
  });

  // Uso real, sin datos de nadie: solo conteos.
  if (await existeTabla("apple_registros")) {
    try {
      const [f] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM apple_registros`;
      out.push({ clave: "uso-apple", titulo: "Pases de Apple registrados", ok: (f?.n ?? 0) > 0, detalle: `${f?.n ?? 0} pase(s) con actualización automática. Si es 0, nadie agregó todavía un pase nuevo (o se agregó antes de la migración 025).` });
    } catch {
      /* si falla el conteo, el resto igual se muestra */
    }
  }
  if (await existeTabla("avisos_club")) {
    try {
      const [f] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM avisos_club WHERE creado_en > now() - interval '30 days'`;
      out.push({ clave: "uso-avisos", titulo: "Avisos enviados (30 días)", ok: true, detalle: `${f?.n ?? 0} aviso(s) a grupos.` });
    } catch {
      /* idem */
    }
  }
  return out;
}
