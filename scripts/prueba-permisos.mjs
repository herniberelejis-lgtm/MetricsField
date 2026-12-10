// Prueba cruzada de permisos contra la app REAL (build de producción
// corriendo con `next start`) y una base Postgres con db/seed.sql. Corre en
// el CI en cada PR; también a mano:
//
//   DATABASE_URL=... ADMIN_PASSWORD=... node scripts/prueba-permisos.mjs
//
// Identidades (datos de db/seed.sql, nunca datos reales):
//   A = barberia-guemes (código e2e-bg7k2m4p) · B = resto-nueva-cordoba (e2e-rn9x3c5v)
//   G = gym-guemes (e2e-gg8u3i6o) con gate de Google · X = vet-cerro (e2e-vc4r7t2y) en baja
//   (los códigos de db/seed.sql están publicados en el repo, así que en
//   producción son de solo lectura — ver lib/portal-demo.ts; acá se rotan
//   con el prefijo e2e- para poder probar escrituras en los dos modos)
//   anónimo = sin código ni cookies
//
// Cada intento ajeno se verifica en la BASE (no solo por el código HTTP), y
// cada denegación tiene su control positivo (A sí puede tocar lo suyo): si
// la prueba se rompiera y todo diera "denegado", los positivos fallan.
//
// MODO=produccion verifica además que en producción NO se entra con la
// contraseña compartida (el server tiene que correr con VERCEL_ENV=production).

import { readFileSync } from "node:fs";
import sharp from "sharp";
import crypto from "node:crypto";
import postgres from "postgres";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const MODO = process.env.MODO ?? "preview";
const PASSWORD = process.env.ADMIN_PASSWORD ?? "";
// Este script reescribe datos en masa (links, códigos, comercios): jamás
// contra la base de producción. Lista blanca: solo una base local (la del
// CI o la de tu PC), salvo que se pida explícitamente otra.
const hostBase = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostBase) && process.env.PERMITIR_BASE_DE_PRUEBA !== "1") {
  console.error(`prueba-permisos: la base (${hostBase || "?"}) no es local. Si es una base de prueba, PERMITIR_BASE_DE_PRUEBA=1.`);
  process.exit(2);
}
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });

const manifiesto = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8"));
const ACCION = {};
for (const [id, v] of Object.entries(manifiesto.node)) ACCION[v.exportedName ?? v.name] ??= id;

const resultados = [];
function registrar(identidad, intento, esperado, real, ok) {
  resultados.push({ ok, identidad, intento, esperado, real });
}

let ipSecuencia = 0;
function ipNueva() {
  ipSecuencia += 1;
  return `10.20.${Math.floor(ipSecuencia / 250)}.${ipSecuencia % 250}`;
}

/** Envío de <form> nativo con server action (FormData como único argumento). */
async function accionForm(nombre, campos, { pagina = "/portal/x", ip = ipNueva(), cookie } = {}) {
  const fd = new FormData();
  fd.append(`$ACTION_ID_${ACCION[nombre]}`, "");
  for (const [k, v] of Object.entries(campos)) {
    if (v instanceof Blob) fd.append(k, v, "foto.png");
    else fd.append(k, v);
  }
  const headers = { "x-real-ip": ip };
  if (cookie) headers.cookie = cookie;
  return fetch(BASE + pagina, { method: "POST", body: fd, headers, redirect: "manual" });
}

/** Server action con argumentos sueltos (como la llama un componente cliente). */
async function accionArgs(nombre, args, { ip = ipNueva(), pagina = "/portal/x", cookie } = {}) {
  const headers = { "Next-Action": ACCION[nombre], Accept: "text/x-component", "x-real-ip": ip };
  if (cookie) headers.cookie = cookie;
  return fetch(`${BASE}${pagina}`, { method: "POST", headers, body: JSON.stringify(args) });
}

/** La cookie del llavero de piezas que devolvió una action (Set-Cookie). */
function llaveroDe(respuesta) {
  const c = (respuesta.headers.getSetCookie?.() ?? []).find((x) => x.startsWith("mf_llavero="));
  return c ? c.split(";")[0] : "";
}

async function uno(query) {
  const filas = await query;
  return filas[0] ?? {};
}
const urlLink = async (id) => (await uno(sql`SELECT coalesce(url_destino,'') AS u FROM links_nfc WHERE id = ${id}`)).u;
const comercio = (id) => uno(sql`SELECT * FROM comercios WHERE id = ${id}`);

// ---------- Preparación ----------
await sql`UPDATE comercios SET codigo_acceso = 'e2e-' || codigo_acceso
          WHERE codigo_acceso IN ('bg7k2m4p', 'rn9x3c5v', 'cg2h8j6l', 'ta5q1w9e', 'vc4r7t2y', 'gg8u3i6o', 'en1a5s9d')`;
await sql`UPDATE links_nfc SET url_destino = NULL`;
await sql`UPDATE comercios SET google_refresh_token = '', google_conectado_en = NULL,
          auto_responder_positivas = false, auto_responder_umbral = 4`;
await sql`UPDATE comercios SET estado = 'activo' WHERE id = 'vet-cerro'`;
await sql`INSERT INTO portal_usuarios (comercio_id, email) VALUES ('gym-guemes', 'duenio@ejemplo.test')
          ON CONFLICT DO NOTHING`;

// ---------- Portal: A contra B y B contra A ----------
await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", linkId: "resto-nueva-cordoba-mostrador",
  etiqueta: "x", urlDestino: "https://malo.example",
});
let u = await urlLink("resto-nueva-cordoba-mostrador");
registrar("A", "editar el cartel de B (comercioId de A)", "denegado", `url de B = '${u}'`, u === "");

await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "e2e-bg7k2m4p", comercioId: "resto-nueva-cordoba", linkId: "resto-nueva-cordoba-mostrador",
  etiqueta: "x", urlDestino: "https://malo.example",
});
u = await urlLink("resto-nueva-cordoba-mostrador");
registrar("A", "editar el cartel de B (comercioId de B)", "denegado", `url de B = '${u}'`, u === "");

await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "e2e-rn9x3c5v", comercioId: "resto-nueva-cordoba", linkId: "barberia-guemes-mostrador",
  etiqueta: "x", urlDestino: "https://malo.example",
});
u = await urlLink("barberia-guemes-mostrador");
registrar("B", "editar el cartel de A", "denegado", `url de A = '${u}'`, u === "");

await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", linkId: "barberia-guemes-mostrador",
  etiqueta: "x", urlDestino: "javascript:alert(document.cookie)",
});
u = await urlLink("barberia-guemes-mostrador");
registrar("A", "guardar un destino javascript:", "rechazado", `url de A = '${u}'`, u === "");

await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", linkId: "barberia-guemes-mostrador",
  etiqueta: "Mostrador", urlDestino: "https://propio.example",
});
u = await urlLink("barberia-guemes-mostrador");
registrar("A", "editar SU propio cartel (control positivo)", "permitido", `url de A = '${u}'`, u === "https://propio.example");

await sql`UPDATE comercios SET google_refresh_token = 'tok-b' WHERE id = 'resto-nueva-cordoba'`;
await accionForm("accionDesconectarGoogleComercioPortal", { codigo: "e2e-bg7k2m4p", comercioId: "resto-nueva-cordoba" });
let c = await comercio("resto-nueva-cordoba");
registrar("A", "desconectar el Google de B", "denegado", `token de B = '${c.google_refresh_token}'`, c.google_refresh_token === "tok-b");

let r = await accionArgs("accionObtenerTapsPorHora", ["e2e-bg7k2m4p", "resto-nueva-cordoba", "2026-09-01"]);
let cuerpo = (await r.text()).trim();
registrar("A", "leer los taps por hora de B", "lista vacía", cuerpo.slice(-20), cuerpo.endsWith("[]"));

r = await accionArgs("accionObtenerTapsPorHora", ["e2e-bg7k2m4p", "barberia-guemes", "2026-09-01"]);
cuerpo = (await r.text()).trim();
registrar("A", "leer SUS taps por hora (control positivo)", "24 horas", cuerpo.slice(-20), cuerpo.includes('"hora":23'));

await accionForm("accionActualizarAutomatizacionResenasPortal", {
  codigo: "codigo-inventado", comercioId: "barberia-guemes", autoResponderPositivas: "on", autoResponderUmbral: "5",
});
c = await comercio("barberia-guemes");
registrar("anónimo", "acción del portal con código inventado", "denegado", `auto = ${c.auto_responder_positivas}`, c.auto_responder_positivas === false);

await accionForm("accionActualizarAutomatizacionResenasPortal", {
  codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", autoResponderPositivas: "on", autoResponderUmbral: "5",
});
c = await comercio("barberia-guemes");
registrar("A", "cambiar SU automatización (control positivo)", "permitido",
  `auto = ${c.auto_responder_positivas}/${c.auto_responder_umbral}`, c.auto_responder_positivas === true && c.auto_responder_umbral === 5);

// ---------- Gate de Google y cuenta en baja ----------
await sql`UPDATE comercios SET google_refresh_token = 'tok-g' WHERE id = 'gym-guemes'`;
await accionForm("accionDesconectarGoogleComercioPortal", { codigo: "e2e-gg8u3i6o", comercioId: "gym-guemes" });
c = await comercio("gym-guemes");
registrar("código sin Google", "desconectar Google en un portal con gate", "denegado", `token = '${c.google_refresh_token}'`, c.google_refresh_token === "tok-g");

await sql`UPDATE comercios SET estado = 'baja' WHERE id = 'vet-cerro'`;
await accionForm("accionActualizarAutomatizacionResenasPortal", {
  codigo: "e2e-vc4r7t2y", comercioId: "vet-cerro", autoResponderPositivas: "on", autoResponderUmbral: "5",
});
c = await comercio("vet-cerro");
registrar("ex cliente (baja)", "acción del portal con su código", "denegado", `auto = ${c.auto_responder_positivas}`, c.auto_responder_positivas === false);
await sql`UPDATE comercios SET estado = 'activo' WHERE id = 'vet-cerro'`;

// ---------- Sucursales: su código propio NO abre el portal ----------
// S = sucursal de A creada acá (no está en db/seed.sql) con su propio
// codigo_acceso en la base, como las crea crearCliente. El portal se abre
// solo con el código de la cuenta raíz (C2 del security audit 2026-10).
await sql`DELETE FROM links_nfc WHERE id = 'barberia-guemes-centro-mostrador'`;
await sql`DELETE FROM comercios WHERE id = 'barberia-guemes-centro'`;
await sql`CREATE TEMP TABLE sucursal_prueba AS SELECT * FROM comercios WHERE id = 'barberia-guemes'`;
await sql`UPDATE sucursal_prueba SET id = 'barberia-guemes-centro', nombre = 'Barbería Güemes Centro',
          codigo_acceso = 'suc7k2m4', comercio_padre_id = 'barberia-guemes'`;
await sql`INSERT INTO comercios SELECT * FROM sucursal_prueba`;
await sql`DROP TABLE sucursal_prueba`;
await sql`INSERT INTO links_nfc (id, comercio_id, etiqueta, destino)
          VALUES ('barberia-guemes-centro-mostrador', 'barberia-guemes-centro', 'Mostrador', 'resena')`;

await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "suc7k2m4", comercioId: "barberia-guemes-centro", linkId: "barberia-guemes-centro-mostrador",
  etiqueta: "x", urlDestino: "https://malo.example",
});
u = await urlLink("barberia-guemes-centro-mostrador");
registrar("código propio de una sucursal", "editar el cartel de la sucursal", "denegado", `url de S = '${u}'`, u === "");

r = await fetch(`${BASE}/portal/suc7k2m4`, { headers: { "x-real-ip": ipNueva() } });
registrar("código propio de una sucursal", "abrir el portal", "404", `HTTP ${r.status}`, r.status === 404);

await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes-centro", linkId: "barberia-guemes-centro-mostrador",
  etiqueta: "Mostrador", urlDestino: "https://centro.example",
});
u = await urlLink("barberia-guemes-centro-mostrador");
registrar("A", "editar el cartel de SU sucursal (control positivo)", "permitido", `url de S = '${u}'`, u === "https://centro.example");

await sql`UPDATE comercios SET estado = 'baja' WHERE id = 'barberia-guemes-centro'`;
await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes-centro", linkId: "barberia-guemes-centro-mostrador",
  etiqueta: "Mostrador", urlDestino: "https://otra.example",
});
u = await urlLink("barberia-guemes-centro-mostrador");
registrar("A", "editar el cartel de una sucursal dada de baja", "denegado", `url de S = '${u}'`, u === "https://centro.example");
await sql`UPDATE comercios SET estado = 'activo' WHERE id = 'barberia-guemes-centro'`;

// ---------- Competidores que arma el propio cliente ----------
await sql`DELETE FROM competidores WHERE comercio_id IN ('resto-nueva-cordoba', 'gym-guemes')`;
const [{ id: compB }] = await sql`INSERT INTO competidores (comercio_id, nombre, google_place_id)
  VALUES ('resto-nueva-cordoba', 'Competidor de B', 'ChIJcompetidorDeBprueba01') RETURNING id`;
await accionArgs("accionQuitarCompetidorPortal", ["e2e-bg7k2m4p", "barberia-guemes", compB]);
await accionArgs("accionQuitarCompetidorPortal", ["e2e-bg7k2m4p", "resto-nueva-cordoba", compB]);
let [{ n: compBQuedan }] = await sql`SELECT count(*)::int AS n FROM competidores WHERE id = ${compB}`;
registrar("A", "quitar un competidor de B", "denegado", `filas = ${compBQuedan}`, compBQuedan === 1);

await accionArgs("accionAgregarCompetidorPortal", ["e2e-gg8u3i6o", "gym-guemes", "ChIJcompetidorIntruso0001", "Intruso"]);
let [{ n: compG }] = await sql`SELECT count(*)::int AS n FROM competidores WHERE comercio_id = 'gym-guemes'`;
registrar("código sin Google", "agregar un competidor en un portal con gate", "denegado", `filas = ${compG}`, compG === 0);

await accionArgs("accionQuitarCompetidorPortal", ["e2e-rn9x3c5v", "resto-nueva-cordoba", compB]);
[{ n: compBQuedan }] = await sql`SELECT count(*)::int AS n FROM competidores WHERE id = ${compB}`;
registrar("B", "quitar SU competidor (control positivo)", "permitido", `filas = ${compBQuedan}`, compBQuedan === 0);

r = await fetch(`${BASE}/portal/e2e-rn9x3c5v`, { headers: { "x-real-ip": ipNueva() } });
cuerpo = await r.text();
registrar("quien tiene el código de B", "abrir el portal de B", "ve solo a B",
  `HTTP ${r.status}, ¿aparece A? ${cuerpo.includes("Barbería")}`, r.status === 200 && !cuerpo.includes("Barbería"));

// ---------- Loyalty: canje en caja, visitas, tarjeta y misiones ----------
// X = cliente final socio de A; Y = socio de B. El server corre con
// LOYALTY_ENABLED=true y LOYALTY_PII_KEY (ver el workflow); las cookies y
// tokens se firman acá con la misma clave, igual que lib/loyalty-firma.ts.
const CLAVE_LOYALTY = process.env.LOYALTY_PII_KEY ?? "";
const firmaL = (texto) => crypto.createHmac("sha256", CLAVE_LOYALTY).update(texto).digest("base64url");
const cookieCliente = (id) => {
  const exp = Date.now() + 60 * 60 * 1000;
  return `loyalty_cliente=${id}.${exp}.${firmaL(`sesion:${id}:${exp}`)}`;
};
const tokenVisita = (comercioId) => {
  const t = Date.now();
  return encodeURIComponent(`${t}.${firmaL(`visita:${comercioId}:${t}`)}`);
};
// Sesión de Google del portal: la cookie se firma con GOOGLE_OAUTH_CLIENT_SECRET,
// igual que lib/sesion.ts (el server del CI corre con el mismo valor).
const SECRETO_GOOGLE = process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "";
const cookiePortal = (email) => {
  const payload = Buffer.from(JSON.stringify({ email, nombre: "", exp: Date.now() + 60 * 60 * 1000, aud: "portal" })).toString("base64url");
  const firma = crypto.createHmac("sha256", SECRETO_GOOGLE).update(`google.portal.${payload}`).digest("base64url");
  return `portal_google_session=${payload}.${firma}`;
};
// A: una dueña y un empleado con Google. B: sin cuentas (solo el código). Se cargan acá y se
// quitan antes de las pruebas que siguen, que entran a A solo con el código.
const DUENA_A = "duena-a@ejemplo.test";
const EMPLEADO_A = "caja-a@ejemplo.test";
const cookieDuenaA = cookiePortal(DUENA_A);
const cookieEmpleadoA = cookiePortal(EMPLEADO_A);
await sql`INSERT INTO portal_usuarios (comercio_id, email, rol) VALUES
          ('barberia-guemes', ${DUENA_A}, 'dueno'), ('barberia-guemes', ${EMPLEADO_A}, 'empleado')
          ON CONFLICT (comercio_id, email) DO UPDATE SET rol = EXCLUDED.rol`;

const saldoDe = async (m) =>
  Number((await uno(sql`SELECT COALESCE(SUM(delta),0)::int AS s FROM movimientos_puntos WHERE membresia_id = ${m}`)).s);

await sql`DELETE FROM clientes_finales WHERE id IN ('cf-prueba-x', 'cf-prueba-y', 'cf-prueba-z', 'cf-prueba-w', 'cf-prueba-m', 'cf-prueba-q')`;
await sql`DELETE FROM beneficios WHERE comercio_id IN ('barberia-guemes', 'resto-nueva-cordoba', 'gym-guemes')`;
await sql`DELETE FROM misiones WHERE comercio_id IN ('barberia-guemes', 'resto-nueva-cordoba')`;
await sql`UPDATE comercios SET tiene_loyalty = true WHERE id IN ('barberia-guemes', 'resto-nueva-cordoba', 'gym-guemes')`;
for (const id of ["barberia-guemes", "resto-nueva-cordoba", "gym-guemes"]) {
  await sql`INSERT INTO programas_loyalty (comercio_id, puntos_bienvenida, puntos_por_visita, activo)
            VALUES (${id}, 100, 10, true)
            ON CONFLICT (comercio_id) DO UPDATE SET puntos_bienvenida = 100, puntos_por_visita = 10, activo = true`;
  await sql`INSERT INTO beneficios (id, comercio_id, nombre, costo_puntos) VALUES (${`ben-${id}`}, ${id}, 'Café', 50)`;
}
await sql`INSERT INTO misiones (id, comercio_id, tipo, puntos, verificacion)
          VALUES ('mis-a', 'barberia-guemes', 'resena_google', 20, 'autodeclarada'),
                 ('mis-b', 'resto-nueva-cordoba', 'resena_google', 20, 'autodeclarada')`;
await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES
          ('cf-prueba-x', '3510000001', 'Equis'), ('cf-prueba-y', '3510000002', 'Ye')`;
await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES
          ('mem-x-a', 'cf-prueba-x', 'barberia-guemes'), ('mem-y-b', 'cf-prueba-y', 'resto-nueva-cordoba')`;
// Bienvenida de hace dos días: así el cooldown de 20 h no tapa la visita.
await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, creado_en) VALUES
          ('mem-x-a', 100, 'bienvenida', 'bienvenida:mem-x-a', now() - interval '2 days'),
          ('mem-y-b', 100, 'bienvenida', 'bienvenida:mem-y-b', now() - interval '2 days')`;
const nuevoCanje = async (codigo, membresia, comercioId, vence = "15 minutes") =>
  sql`INSERT INTO canjes (id, membresia_id, beneficio_id, comercio_id, costo_puntos, expira_en)
      VALUES (${codigo}, ${membresia}, ${`ben-${comercioId}`}, ${comercioId}, 50, now() + ${vence}::interval)`;
const canjeValidado = async (codigo) => (await uno(sql`SELECT validado FROM canjes WHERE id = ${codigo}`)).validado;

await nuevoCanje("PRUEB2", "mem-x-a", "barberia-guemes");
await accionArgs("accionValidarCanjePortal", ["e2e-rn9x3c5v", "resto-nueva-cordoba", "PRUEB2"]);
await accionArgs("accionValidarCanjePortal", ["e2e-rn9x3c5v", "barberia-guemes", "PRUEB2"]);
registrar("B", "validar en su caja un canje de un socio de A", "denegado",
  `validado = ${await canjeValidado("PRUEB2")}, saldo X = ${await saldoDe("mem-x-a")}`,
  (await canjeValidado("PRUEB2")) === false && (await saldoDe("mem-x-a")) === 100);

await accionArgs("accionValidarCanjePortal", ["e2e-gg8u3i6o", "gym-guemes", "PRUEB2"]);
registrar("código sin Google", "validar un canje en un portal con gate", "denegado",
  `validado = ${await canjeValidado("PRUEB2")}`, (await canjeValidado("PRUEB2")) === false);

await accionArgs("accionValidarCanjePortal", ["e2e-bg7k2m4p", "barberia-guemes", "prueb2"], { cookie: cookieDuenaA });
registrar("A", "validar el canje de SU socio (control positivo)", "permitido",
  `validado = ${await canjeValidado("PRUEB2")}, saldo X = ${await saldoDe("mem-x-a")}`,
  (await canjeValidado("PRUEB2")) === true && (await saldoDe("mem-x-a")) === 50);

await accionArgs("accionValidarCanjePortal", ["e2e-bg7k2m4p", "barberia-guemes", "PRUEB2"], { cookie: cookieDuenaA });
registrar("A", "validar dos veces el mismo código", "descuenta una sola vez", `saldo X = ${await saldoDe("mem-x-a")}`,
  (await saldoDe("mem-x-a")) === 50);

await nuevoCanje("VENC34", "mem-x-a", "barberia-guemes", "-1 minutes");
await accionArgs("accionValidarCanjePortal", ["e2e-bg7k2m4p", "barberia-guemes", "VENC34"], { cookie: cookieDuenaA });
registrar("A", "validar un código vencido", "denegado", `validado = ${await canjeValidado("VENC34")}`,
  (await canjeValidado("VENC34")) === false && (await saldoDe("mem-x-a")) === 50);

const verTarjeta = (comercioId, query, cookie) =>
  fetch(`${BASE}/l/${comercioId}${query}`, { headers: { "x-real-ip": ipNueva(), ...(cookie ? { cookie } : {}) } });

await verTarjeta("barberia-guemes", "", cookieCliente("cf-prueba-x"));
registrar("X", "abrir su tarjeta sin tocar el cartel", "no suma", `saldo X = ${await saldoDe("mem-x-a")}`,
  (await saldoDe("mem-x-a")) === 50);

await verTarjeta("barberia-guemes", `?v=${tokenVisita("resto-nueva-cordoba")}`, cookieCliente("cf-prueba-x"));
registrar("X", "sumar en A con el token de visita de B", "no suma", `saldo X = ${await saldoDe("mem-x-a")}`,
  (await saldoDe("mem-x-a")) === 50);

r = await verTarjeta("barberia-guemes", `?v=${tokenVisita("barberia-guemes")}`, cookieCliente("cf-prueba-x"));
registrar("X", "tocar el cartel de A con un token de visita válido", "no suma: el sello lo carga el local",
  `HTTP ${r.status}, saldo X = ${await saldoDe("mem-x-a")}`, (await saldoDe("mem-x-a")) === 50);

await verTarjeta("barberia-guemes", `?v=${tokenVisita("barberia-guemes")}`, cookieCliente("cf-prueba-x"));
registrar("X", "tocar el cartel varias veces", "sigue sin sumar", `saldo X = ${await saldoDe("mem-x-a")}`,
  (await saldoDe("mem-x-a")) === 50);

r = await verTarjeta("barberia-guemes", "", "loyalty_cliente=cf-prueba-y.9999999999999.firmatrucha");
cuerpo = await r.text();
registrar("anónimo", "cookie de cliente falsificada", "ve el alta, no una tarjeta",
  `HTTP ${r.status}, ¿muestra saldo? ${cuerpo.includes("puntos</p>")}`, !cuerpo.includes("Equis") && !cuerpo.includes("Ye<"));

const tokenTarjetaX = encodeURIComponent(`mem-x-a.${firmaL("tarjeta:mem-x-a")}`);
r = await fetch(`${BASE}/l/resto-nueva-cordoba/entrar?tarjeta=${tokenTarjetaX}`, { redirect: "manual", headers: { "x-real-ip": ipNueva() } });
registrar("X", "usar el link de su tarjeta de A en el club de B", "sin sesión", `set-cookie: ${Boolean(r.headers.get("set-cookie"))}`,
  !r.headers.get("set-cookie"));
r = await fetch(`${BASE}/l/barberia-guemes/entrar?tarjeta=${tokenTarjetaX}`, { redirect: "manual", headers: { "x-real-ip": ipNueva() } });
registrar("X", "link de su tarjeta en A (control positivo)", "recupera la sesión", `set-cookie: ${Boolean(r.headers.get("set-cookie"))}`,
  (r.headers.get("set-cookie") ?? "").includes("loyalty_cliente=cf-prueba-x."));

await accionForm("accionDarseDeBaja", { comercioId: "resto-nueva-cordoba" }, {
  pagina: "/l/resto-nueva-cordoba", cookie: cookieCliente("cf-prueba-x"),
});
let [{ n: membresiaY }] = await sql`SELECT count(*)::int AS n FROM membresias WHERE id = 'mem-y-b'`;
registrar("X", "dar de baja la tarjeta de otra persona en B", "denegado", `membresía de Y = ${membresiaY}`, membresiaY === 1);

await accionForm("accionDarseDeBaja", { comercioId: "resto-nueva-cordoba" }, {
  pagina: "/l/resto-nueva-cordoba", cookie: cookieCliente("cf-prueba-y"),
});
[{ n: membresiaY }] = await sql`SELECT count(*)::int AS n FROM clientes_finales WHERE id = 'cf-prueba-y'`;
registrar("Y", "borrar su tarjeta y sus datos (control positivo)", "borrado", `cliente Y = ${membresiaY}`, membresiaY === 0);

// ---------- Roles del portal: dueña/dueño vs empleado, y la Caja exige Google ----------
// Z = socia de A con 100 puntos de bienvenida (así no se toca el saldo de X).
await sql`DELETE FROM clientes_finales WHERE id = 'cf-prueba-z'`;
await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES ('cf-prueba-z', '3510000003', 'Zeta')`;
await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES ('mem-z-a', 'cf-prueba-z', 'barberia-guemes')`;
await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, creado_en)
          VALUES ('mem-z-a', 100, 'bienvenida', 'bienvenida:mem-z-a', now() - interval '2 days')`;

// La Caja no se opera solo con el código: hace falta una cuenta de Google identificada.
await sql`DELETE FROM clientes_finales WHERE id = 'cf-prueba-w'`;
await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES ('cf-prueba-w', '3510000004', 'Doble')`;
await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES ('mem-w-b', 'cf-prueba-w', 'resto-nueva-cordoba')`;
await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, creado_en)
          VALUES ('mem-w-b', 100, 'bienvenida', 'bienvenida:mem-w-b', now() - interval '2 days')`;
const saldoYAntes = await saldoDe("mem-w-b");
await nuevoCanje("BSOLO1", "mem-w-b", "resto-nueva-cordoba");
await accionArgs("accionValidarCanjePortal", ["e2e-rn9x3c5v", "resto-nueva-cordoba", "BSOLO1"]);
registrar("B sin cuentas de Google", "validar un canje con solo el código", "denegado",
  `validado = ${await canjeValidado("BSOLO1")}, saldo = ${await saldoDe("mem-w-b")}`,
  (await canjeValidado("BSOLO1")) === false && (await saldoDe("mem-w-b")) === saldoYAntes);

await nuevoCanje("ASOLO1", "mem-z-a", "barberia-guemes");
await accionArgs("accionValidarCanjePortal", ["e2e-bg7k2m4p", "barberia-guemes", "ASOLO1"]);
registrar("A con cuentas, sin sesión", "validar un canje con solo el código", "denegado",
  `validado = ${await canjeValidado("ASOLO1")}`, (await canjeValidado("ASOLO1")) === false);

const idOperacion = () => crypto.randomUUID();
await accionArgs("accionSumarSellosPortal", ["e2e-bg7k2m4p", "barberia-guemes", "mem-z-a", "1", idOperacion()]);
registrar("A con cuentas, sin sesión", "sumar un sello con solo el código", "denegado",
  `saldo Z = ${await saldoDe("mem-z-a")}`, (await saldoDe("mem-z-a")) === 100);

// Empleado: puede operar la Caja (controles positivos) y queda a su nombre.
await accionArgs("accionValidarCanjePortal", ["e2e-bg7k2m4p", "barberia-guemes", "ASOLO1"], { cookie: cookieEmpleadoA });
registrar("empleado de A", "validar un canje en la Caja (control positivo)", "permitido",
  `validado = ${await canjeValidado("ASOLO1")}, saldo Z = ${await saldoDe("mem-z-a")}`,
  (await canjeValidado("ASOLO1")) === true && (await saldoDe("mem-z-a")) === 50);

await accionArgs("accionSumarSellosPortal", ["e2e-bg7k2m4p", "barberia-guemes", "mem-z-a", "1", idOperacion()], { cookie: cookieEmpleadoA });
const movEmpleado = await uno(sql`SELECT id, actor FROM movimientos_puntos WHERE membresia_id = 'mem-z-a' AND motivo = 'compra' ORDER BY id DESC LIMIT 1`);
registrar("empleado de A", "sumar un sello (control positivo)", "+10 a su nombre",
  `saldo Z = ${await saldoDe("mem-z-a")}, actor = ${movEmpleado.actor}`, (await saldoDe("mem-z-a")) === 60 && movEmpleado.actor === EMPLEADO_A);

await accionArgs("accionSumarSellosPortal", ["e2e-bg7k2m4p", "barberia-guemes", "mem-z-a", "1", idOperacion()], { cookie: cookieDuenaA });
const movDuena = await uno(sql`SELECT id, actor FROM movimientos_puntos WHERE membresia_id = 'mem-z-a' AND motivo = 'compra' ORDER BY id DESC LIMIT 1`);
registrar("dueña de A", "sumar un sello (control positivo)", "+10 a su nombre",
  `saldo Z = ${await saldoDe("mem-z-a")}, actor = ${movDuena.actor}`, (await saldoDe("mem-z-a")) === 70 && movDuena.actor === DUENA_A);

// ---------- Misiones: las arma la dueña y las confirma el cajero ----------
// El cliente ya no se las cobra solo (tocar un botón no suma nada): las confirma quien atiende,
// con su cuenta, una vez por socio y solo del local donde trabaja.
await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES ('cf-prueba-m', '3510000091', 'Eme')`;
await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES ('mem-m-a', 'cf-prueba-m', 'barberia-guemes')`;
const confirmarMision = (mem, mision, cookie) =>
  accionArgs("accionConfirmarMisionPortal", ["e2e-bg7k2m4p", "barberia-guemes", mem, mision], cookie ? { cookie } : {});
const movMision = async (mem, mision) => Number((await sql`SELECT count(*)::int AS n FROM movimientos_puntos WHERE membresia_id = ${mem} AND mision_id = ${mision}`)[0].n);

await confirmarMision("mem-m-a", "mis-a");
registrar("A con cuentas, sin sesión", "confirmar una misión con solo el código", "denegado", `saldo M = ${await saldoDe("mem-m-a")}`, (await saldoDe("mem-m-a")) === 0);

await confirmarMision("mem-m-a", "mis-a", cookiePortal("intruso@ejemplo.test"));
registrar("intruso (Google, no es de A)", "confirmar una misión en A", "denegado", `saldo M = ${await saldoDe("mem-m-a")}`, (await saldoDe("mem-m-a")) === 0);

await confirmarMision("mem-m-a", "mis-a", cookieEmpleadoA);
const movMis = await uno(sql`SELECT actor, delta FROM movimientos_puntos WHERE membresia_id = 'mem-m-a' AND mision_id = 'mis-a'`);
registrar("empleado de A", "confirmar una misión (control positivo)", "+20 a su nombre", `saldo M = ${await saldoDe("mem-m-a")}, actor = ${movMis?.actor}`,
  (await saldoDe("mem-m-a")) === 20 && movMis?.actor === EMPLEADO_A);

await confirmarMision("mem-m-a", "mis-a", cookieDuenaA);
registrar("dueña de A", "confirmar la misma misión otra vez", "suma una sola vez", `saldo M = ${await saldoDe("mem-m-a")}, movimientos = ${await movMision("mem-m-a", "mis-a")}`,
  (await saldoDe("mem-m-a")) === 20 && (await movMision("mem-m-a", "mis-a")) === 1);

await confirmarMision("mem-m-a", "mis-b", cookieEmpleadoA);
registrar("empleado de A", "confirmar una misión de B", "denegado", `movimientos = ${await movMision("mem-m-a", "mis-b")}`, (await movMision("mem-m-a", "mis-b")) === 0);

await accionArgs("accionConfirmarMisionPortal", ["e2e-rn9x3c5v", "resto-nueva-cordoba", "mem-m-a", "mis-b"]);
registrar("anónimo", "confirmar una misión de B a un socio de A", "denegado", `movimientos = ${await movMision("mem-m-a", "mis-b")}`, (await movMision("mem-m-a", "mis-b")) === 0);

// Armar y pausar misiones: solo la dueña.
const cuentaMisiones = async () => Number((await sql`SELECT count(*)::int AS n FROM misiones WHERE comercio_id = 'barberia-guemes'`)[0].n);
const crearMision = (args, cookie) => accionArgs("accionCrearMisionPortal", ["e2e-bg7k2m4p", "barberia-guemes", ...args], cookie ? { cookie } : {});
const antesMisiones = await cuentaMisiones();

await crearMision(["seguir_redes", "10", "https://www.instagram.com/barberia"], cookieEmpleadoA);
registrar("empleado de A", "armar una misión", "denegado", `misiones = ${await cuentaMisiones()}`, (await cuentaMisiones()) === antesMisiones);

await crearMision(["seguir_redes", "10", "https://www.instagram.com/barberia"]);
registrar("A con cuentas, sin sesión", "armar una misión con solo el código", "denegado", `misiones = ${await cuentaMisiones()}`, (await cuentaMisiones()) === antesMisiones);

for (const [intento, args] of [
  ["con un link a otro sitio", ["seguir_redes", "10", "https://sitio-malo.example/instagram.com"]],
  ["con http", ["seguir_redes", "10", "http://instagram.com/barberia"]],
  ["con javascript:", ["seguir_redes", "10", "javascript:alert(1)"]],
  ["con 100000 puntos", ["seguir_redes", "100000", "https://www.instagram.com/barberia"]],
  ["con 0 puntos", ["seguir_redes", "0", "https://www.instagram.com/barberia"]],
  ["con un tipo inventado", ["compra", "10", ""]],
]) {
  await crearMision(args, cookieDuenaA);
  registrar("dueña de A", `armar una misión ${intento}`, "rechazado", `misiones = ${await cuentaMisiones()}`, (await cuentaMisiones()) === antesMisiones);
}

await crearMision(["seguir_redes", "10", "https://www.instagram.com/barberia"], cookieDuenaA);
const nuevaRedes = await uno(sql`SELECT id, url, activa, verificacion FROM misiones WHERE comercio_id = 'barberia-guemes' AND tipo = 'seguir_redes'`);
registrar("dueña de A", "armar una misión de seguir en redes (control positivo)", "creada, activa, la confirma el cajero", `misiones = ${await cuentaMisiones()}, ${nuevaRedes?.verificacion}`,
  (await cuentaMisiones()) === antesMisiones + 1 && nuevaRedes?.activa === true && nuevaRedes?.verificacion === "autodeclarada");

await crearMision(["seguir_redes", "10", "https://www.instagram.com/barberia"], cookieDuenaA);
registrar("dueña de A", "armar dos veces la misma misión de redes", "una sola", `misiones = ${await cuentaMisiones()}`, (await cuentaMisiones()) === antesMisiones + 1);

// La de reseñas exige haber leído el aviso de Google, y solo la activa la dueña.
const estadoMision = async (id) => (await uno(sql`SELECT activa FROM misiones WHERE id = ${id}`))?.activa;
const activarMision = (id, activa, riesgo, cookie) =>
  accionArgs("accionActivarMisionPortal", ["e2e-bg7k2m4p", "barberia-guemes", id, activa, riesgo], cookie ? { cookie } : {});

await activarMision("mis-a", false, false, cookieEmpleadoA);
registrar("empleado de A", "pausar una misión", "denegado", `activa = ${await estadoMision("mis-a")}`, (await estadoMision("mis-a")) === true);

await activarMision("mis-a", false, false, cookieDuenaA);
registrar("dueña de A", "pausar la misión de reseñas (control positivo)", "pausada", `activa = ${await estadoMision("mis-a")}`, (await estadoMision("mis-a")) === false);

await activarMision("mis-a", true, false, cookieDuenaA);
registrar("dueña de A", "activar la misión de reseñas sin leer el aviso", "rechazado", `activa = ${await estadoMision("mis-a")}`, (await estadoMision("mis-a")) === false);

await activarMision("mis-a", true, true, cookieDuenaA);
registrar("dueña de A", "activar la misión de reseñas leyendo el aviso (control positivo)", "activa", `activa = ${await estadoMision("mis-a")}`, (await estadoMision("mis-a")) === true);

await activarMision("mis-b", false, false, cookieDuenaA);
registrar("dueña de A", "pausar una misión de B", "denegado", `activa de B = ${await estadoMision("mis-b")}`, (await estadoMision("mis-b")) === true);

// Editar los puntos y el link de una misión: solo la dueña, solo las de su local, con los mismos controles.
const datosMision = async (id) => await uno(sql`SELECT puntos, url FROM misiones WHERE id = ${id}`);
const editarMision = (id, puntos, url, cookie) =>
  accionArgs("accionEditarMisionPortal", ["e2e-bg7k2m4p", "barberia-guemes", id, puntos, url], cookie ? { cookie } : {});
const URL_IG = "https://www.instagram.com/barberia";

await editarMision(nuevaRedes.id, "30", URL_IG, cookieEmpleadoA);
registrar("empleado de A", "editar los puntos de una misión", "denegado", `puntos = ${(await datosMision(nuevaRedes.id)).puntos}`, Number((await datosMision(nuevaRedes.id)).puntos) === 10);
await editarMision(nuevaRedes.id, "30", URL_IG);
registrar("A con cuentas, sin sesión", "editar una misión con solo el código", "denegado", `puntos = ${(await datosMision(nuevaRedes.id)).puntos}`, Number((await datosMision(nuevaRedes.id)).puntos) === 10);
await editarMision(nuevaRedes.id, "30", URL_IG, cookiePortal("intruso@ejemplo.test"));
registrar("cuenta de Google ajena", "editar una misión de A", "denegado", `puntos = ${(await datosMision(nuevaRedes.id)).puntos}`, Number((await datosMision(nuevaRedes.id)).puntos) === 10);
await editarMision("mis-b", "99", "", cookieDuenaA);
registrar("dueña de A", "editar los puntos de una misión de B", "denegado", `puntos de B = ${(await datosMision("mis-b")).puntos}`, Number((await datosMision("mis-b")).puntos) === 20);

for (const [intento, puntos, url] of [
  ["con 0 puntos", "0", URL_IG],
  ["con 100000 puntos", "100000", URL_IG],
  ["con texto en vez de puntos", "abc", URL_IG],
  ["con un link a otro sitio", "30", "https://sitio-malo.example/instagram.com"],
  ["con javascript:", "30", "javascript:alert(1)"],
]) {
  await editarMision(nuevaRedes.id, puntos, url, cookieDuenaA);
  const d = await datosMision(nuevaRedes.id);
  registrar("dueña de A", `editar una misión ${intento}`, "rechazado", `puntos = ${d.puntos}`, Number(d.puntos) === 10 && d.url === nuevaRedes.url);
}

await editarMision(nuevaRedes.id, "30", URL_IG, cookieDuenaA);
const eventoEditada = await uno(sql`SELECT count(*)::int AS n FROM eventos_loyalty WHERE comercio_id = 'barberia-guemes' AND tipo = 'mision_editada'`);
registrar("dueña de A", "editar los puntos de su misión (control positivo)", "cambia y queda anotado", `puntos = ${(await datosMision(nuevaRedes.id)).puntos}, eventos = ${eventoEditada.n}`,
  Number((await datosMision(nuevaRedes.id)).puntos) === 30 && Number(eventoEditada.n) >= 1);

// Lo que ya se acreditó no cambia: el libro de puntos no se edita.
await editarMision("mis-a", "25", "", cookieDuenaA);
const movAntes = await uno(sql`SELECT delta FROM movimientos_puntos WHERE membresia_id = 'mem-m-a' AND mision_id = 'mis-a'`);
registrar("dueña de A", "cambiar los puntos de una misión que ya se cobró", "lo ya sumado no cambia", `movimiento = ${movAntes?.delta}, saldo M = ${await saldoDe("mem-m-a")}`,
  Number(movAntes?.delta) === 20 && (await saldoDe("mem-m-a")) === 20 && Number((await datosMision("mis-a")).puntos) === 25);
await editarMision("mis-a", "20", "", cookieDuenaA);

// Subir una historia y etiquetar al local.
const cuentaHistorias = async () => Number((await sql`SELECT count(*)::int AS n FROM misiones WHERE comercio_id = 'barberia-guemes' AND tipo = 'historia'`)[0].n);
await crearMision(["historia", "10", "https://www.youtube.com/@barberia"], cookieDuenaA);
registrar("dueña de A", "armar una misión de historia con un link de YouTube (no tiene historias)", "rechazado", `historias = ${await cuentaHistorias()}`, (await cuentaHistorias()) === 0);
await crearMision(["historia", "10", "https://sitio-malo.example/instagram.com"], cookieDuenaA);
registrar("dueña de A", "armar una misión de historia con un link de otro sitio", "rechazado", `historias = ${await cuentaHistorias()}`, (await cuentaHistorias()) === 0);
await crearMision(["historia", "10", URL_IG], cookieEmpleadoA);
registrar("empleado de A", "armar una misión de historia", "denegado", `historias = ${await cuentaHistorias()}`, (await cuentaHistorias()) === 0);
await crearMision(["historia", "10", URL_IG], cookieDuenaA);
const historia = await uno(sql`SELECT id, activa, verificacion FROM misiones WHERE comercio_id = 'barberia-guemes' AND tipo = 'historia'`);
registrar("dueña de A", "armar una misión de historia (control positivo)", "creada, activa, la confirma el cajero", `historias = ${await cuentaHistorias()}, ${historia?.verificacion}`,
  (await cuentaHistorias()) === 1 && historia?.activa === true && historia?.verificacion === "autodeclarada");
await crearMision(["historia", "10", URL_IG], cookieDuenaA);
registrar("dueña de A", "armar dos veces la misma misión de historia", "una sola", `historias = ${await cuentaHistorias()}`, (await cuentaHistorias()) === 1);

// La Caja: como máximo 2 sellos por operación y 5 por socio por día (las misiones no cuentan para el tope).
const sumarW = (n, cookie) => accionArgs("accionSumarSellosPortal", ["e2e-bg7k2m4p", "barberia-guemes", "mem-m-a", n, idOperacion()], { cookie });
await sumarW("3", cookieEmpleadoA);
registrar("empleado de A", "sumar 3 sellos en una sola operación", "rechazado (máximo 2)", `saldo M = ${await saldoDe("mem-m-a")}`, (await saldoDe("mem-m-a")) === 20);
await sumarW("2", cookieEmpleadoA);
registrar("empleado de A", "sumar 2 sellos (control positivo)", "+20", `saldo M = ${await saldoDe("mem-m-a")}`, (await saldoDe("mem-m-a")) === 40);
await sumarW("2", cookieEmpleadoA);
registrar("empleado de A", "sumar otros 2 sellos al mismo socio (4 de 5 del día)", "+20", `saldo M = ${await saldoDe("mem-m-a")}`, (await saldoDe("mem-m-a")) === 60);
await sumarW("2", cookieEmpleadoA);
registrar("empleado de A", "sumar 2 sellos cuando solo queda 1 del día", "rechazado (tope de 5 por día)", `saldo M = ${await saldoDe("mem-m-a")}`, (await saldoDe("mem-m-a")) === 60);
await sumarW("1", cookieEmpleadoA);
registrar("empleado de A", "sumar el quinto sello del día (control positivo)", "+10", `saldo M = ${await saldoDe("mem-m-a")}`, (await saldoDe("mem-m-a")) === 70);
await sumarW("1", cookieEmpleadoA);
registrar("empleado de A", "sumar un sexto sello al mismo socio en el día", "rechazado (tope de 5 por día)", `saldo M = ${await saldoDe("mem-m-a")}`, (await saldoDe("mem-m-a")) === 70);

// Escanear la tarjeta del socio (el QR): solo un empleado o la dueña, con el código firmado de un socio de SU local.
const codigoSocio = (mem) => `MF1:${mem}.${firmaL(`socio:${mem}`)}`;
const escanear = async (texto, cookie) => (await accionArgs("accionEscanearSocioPortal", ["e2e-bg7k2m4p", "barberia-guemes", texto], cookie ? { cookie } : {})).text();
let respEsc = await escanear(codigoSocio("mem-z-a"), cookieEmpleadoA);
registrar("empleado de A", "escanear la tarjeta de una socia de su local (control positivo)", "devuelve a la socia",
  `ok = ${respEsc.includes('"ok":true')}, nombre = ${respEsc.includes("Zeta")}`, respEsc.includes('"ok":true') && respEsc.includes("Zeta"));
registrar("empleado de A", "el celular de la socia llega tapado", "sin el número completo", `completo = ${respEsc.includes("3510000003")}`,
  !respEsc.includes("3510000003"));
respEsc = await escanear(codigoSocio("mem-z-a"));
registrar("A con cuentas, sin sesión", "escanear una tarjeta con solo el código del portal", "denegado", `nombre = ${respEsc.includes("Zeta")}`, !respEsc.includes("Zeta"));
respEsc = await escanear(codigoSocio("mem-z-a").slice(0, -3) + "AAA", cookieEmpleadoA);
registrar("empleado de A", "escanear un código con la firma adulterada", "rechazado", `nombre = ${respEsc.includes("Zeta")}`, !respEsc.includes("Zeta") && respEsc.includes('"ok":false'));
respEsc = await escanear(codigoSocio("mem-w-b"), cookieEmpleadoA);
registrar("empleado de A", "escanear una tarjeta auténtica de una socia del local B", "rechazado, sin revelar quién es", `nombre = ${respEsc.includes("Doble")}`,
  !respEsc.includes("Doble") && respEsc.includes('"ok":false'));
respEsc = await escanear(`mem-z-a.${firmaL("tarjeta:mem-z-a")}`, cookieEmpleadoA);
registrar("empleado de A", "escanear el link de tarjeta (otro token) en vez del código del socio", "rechazado", `nombre = ${respEsc.includes("Zeta")}`, !respEsc.includes("Zeta"));
respEsc = await escanear(codigoSocio("mem-z-a"), cookiePortal("intruso@ejemplo.test"));
registrar("cuenta de Google ajena", "escanear una tarjeta", "denegado", `nombre = ${respEsc.includes("Zeta")}`, !respEsc.includes("Zeta"));
const rechazados = Number((await uno(sql`SELECT count(*)::int AS n FROM eventos_loyalty WHERE comercio_id = 'barberia-guemes' AND tipo = 'escaneo_rechazado'`)).n);
registrar("A", "los escaneos rechazados quedan registrados", "al menos 2", `eventos = ${rechazados}`, rechazados >= 2);

// Entregar un premio con el QR del socio: solo el personal identificado de SU local, una sola vez,
// con el saldo descontado, a nombre de quien lo entregó, y con su propio registro.
await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES ('cf-prueba-q', '3510000095', 'Cu')`;
await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES ('mem-q-a', 'cf-prueba-q', 'barberia-guemes')`;
await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave, creado_en)
          VALUES ('mem-q-a', 100, 'bienvenida', 'bienvenida:mem-q-a', now() - interval '2 days')`;
const premiosDe = async (m) => Number((await uno(sql`SELECT count(*)::int AS n FROM canjes WHERE membresia_id = ${m} AND validado`)).n);
const entregar = (comercio, codigoPortal, beneficio, operacion, cookie) =>
  accionArgs("accionEntregarPremioPortal", [codigoPortal, comercio, "mem-q-a", beneficio, operacion], cookie ? { cookie } : {});

await entregar("barberia-guemes", "e2e-bg7k2m4p", "ben-barberia-guemes", idOperacion());
registrar("A con cuentas, sin sesión", "entregar un premio con solo el código del portal", "denegado", `saldo Q = ${await saldoDe("mem-q-a")}, premios = ${await premiosDe("mem-q-a")}`,
  (await saldoDe("mem-q-a")) === 100 && (await premiosDe("mem-q-a")) === 0);
await entregar("barberia-guemes", "e2e-bg7k2m4p", "ben-barberia-guemes", idOperacion(), cookiePortal("intruso@ejemplo.test"));
registrar("cuenta de Google ajena", "entregar un premio en A", "denegado", `saldo Q = ${await saldoDe("mem-q-a")}`, (await saldoDe("mem-q-a")) === 100 && (await premiosDe("mem-q-a")) === 0);
await entregar("resto-nueva-cordoba", "e2e-rn9x3c5v", "ben-resto-nueva-cordoba", idOperacion());
registrar("B sin cuentas de Google", "entregarle un premio a una socia de A con el código de B", "denegado", `saldo Q = ${await saldoDe("mem-q-a")}`, (await saldoDe("mem-q-a")) === 100 && (await premiosDe("mem-q-a")) === 0);
await entregar("resto-nueva-cordoba", "e2e-rn9x3c5v", "ben-resto-nueva-cordoba", idOperacion(), cookieEmpleadoA);
registrar("empleado de A", "entregar un premio en el local B", "denegado", `saldo Q = ${await saldoDe("mem-q-a")}`, (await saldoDe("mem-q-a")) === 100 && (await premiosDe("mem-q-a")) === 0);
await entregar("barberia-guemes", "e2e-bg7k2m4p", "ben-resto-nueva-cordoba", idOperacion(), cookieEmpleadoA);
registrar("empleado de A", "entregar un premio que es de otro local", "rechazado", `saldo Q = ${await saldoDe("mem-q-a")}`, (await saldoDe("mem-q-a")) === 100 && (await premiosDe("mem-q-a")) === 0);

// Antes de entregar, la Caja avisa que es el primer premio.
respEsc = await escanear(codigoSocio("mem-q-a"), cookieEmpleadoA);
registrar("empleado de A", "al escanear a quien ya puede cobrar, ve el premio y 'es el primer premio'", "premio + aviso",
  `premio = ${respEsc.includes("Café")}, primero = ${respEsc.includes("primer premio")}`, respEsc.includes("Café") && respEsc.includes("primer premio"));

const opPremio = idOperacion();
await entregar("barberia-guemes", "e2e-bg7k2m4p", "ben-barberia-guemes", opPremio, cookieEmpleadoA);
const canjeQ = await uno(sql`SELECT validado, admin_email, costo_puntos FROM canjes WHERE membresia_id = 'mem-q-a' AND validado`);
const movQ = await uno(sql`SELECT delta, actor FROM movimientos_puntos WHERE membresia_id = 'mem-q-a' AND motivo = 'canje'`);
registrar("empleado de A", "entregar un premio con el QR (control positivo)", "-50 a su nombre",
  `saldo Q = ${await saldoDe("mem-q-a")}, actor = ${movQ?.actor}`, (await saldoDe("mem-q-a")) === 50 && movQ?.actor === EMPLEADO_A && canjeQ?.admin_email === EMPLEADO_A && Number(canjeQ?.costo_puntos) === 50);
await entregar("barberia-guemes", "e2e-bg7k2m4p", "ben-barberia-guemes", opPremio, cookieEmpleadoA);
registrar("empleado de A", "repetir la misma operación de entrega (doble toque)", "no descuenta de nuevo", `saldo Q = ${await saldoDe("mem-q-a")}, premios = ${await premiosDe("mem-q-a")}`,
  (await saldoDe("mem-q-a")) === 50 && (await premiosDe("mem-q-a")) === 1);

// Después de entregar, la Caja avisa que ya canjeó otros y pide mirar con cuidado.
respEsc = await escanear(codigoSocio("mem-q-a"), cookieEmpleadoA);
registrar("empleado de A", "al escanear de nuevo, avisa que ya canjeó un premio hoy", "aviso de atención",
  `ya = ${respEsc.includes("Ya canjeó 1 premio")}, hoy = ${respEsc.includes("hoy")}`, respEsc.includes("Ya canjeó 1 premio") && respEsc.includes("hoy"));

// El registro de premios es aparte y el historial explica el motivo de cada sello.
const historial = async (cookie, comercio = "barberia-guemes", codigoPortal = "e2e-bg7k2m4p") =>
  (await accionArgs("accionHistorialSocioPortal", [codigoPortal, comercio, "mem-q-a"], cookie ? { cookie } : {})).text();
let hist = await historial(cookieEmpleadoA);
registrar("empleado de A", "ver el historial de la socia (control positivo)", "explica el premio y quién lo entregó",
  `premio = ${hist.includes("Premio entregado: Café")}, actor = ${hist.includes(EMPLEADO_A)}`, hist.includes("Premio entregado: Café") && hist.includes(EMPLEADO_A));
hist = await historial();
registrar("A con cuentas, sin sesión", "ver el historial de una socia con solo el código", "denegado", `premio = ${hist.includes("Premio entregado")}`, !hist.includes("Premio entregado"));
hist = await historial(cookiePortal("intruso@ejemplo.test"));
registrar("cuenta de Google ajena", "ver el historial de una socia", "denegado", `premio = ${hist.includes("Premio entregado")}`, !hist.includes("Premio entregado"));
hist = await historial(cookieEmpleadoA, "resto-nueva-cordoba", "e2e-rn9x3c5v");
registrar("empleado de A", "pedir el historial de una socia de A desde el local B", "denegado", `premio = ${hist.includes("Premio entregado")}`, !hist.includes("Premio entregado"));

// Deshacer un premio entregado por error: solo la dueña, solo de su local y una sola vez.
const canjeDeshacer = `qr-${opPremio}`;
const deshacerPremio = (comercio, codigoPortal, cookie) =>
  accionArgs("accionDeshacerPremioPortal", [codigoPortal, comercio, canjeDeshacer], cookie ? { cookie } : {});
const deshechoQ = async () => Number((await uno(sql`SELECT count(*)::int AS n FROM movimientos_puntos WHERE idem_clave = ${`deshacer-premio:${canjeDeshacer}`}`)).n);
await deshacerPremio("barberia-guemes", "e2e-bg7k2m4p", cookieEmpleadoA);
registrar("empleado de A", "deshacer un premio entregado", "denegado (solo la dueña)", `saldo Q = ${await saldoDe("mem-q-a")}, deshechos = ${await deshechoQ()}`,
  (await saldoDe("mem-q-a")) === 50 && (await deshechoQ()) === 0);
await deshacerPremio("barberia-guemes", "e2e-bg7k2m4p");
registrar("A con cuentas, sin sesión", "deshacer un premio con solo el código del portal", "denegado", `saldo Q = ${await saldoDe("mem-q-a")}`,
  (await saldoDe("mem-q-a")) === 50 && (await deshechoQ()) === 0);
await deshacerPremio("barberia-guemes", "e2e-bg7k2m4p", cookiePortal("intruso@ejemplo.test"));
registrar("cuenta de Google ajena", "deshacer un premio en A", "denegado", `saldo Q = ${await saldoDe("mem-q-a")}`,
  (await saldoDe("mem-q-a")) === 50 && (await deshechoQ()) === 0);
await deshacerPremio("resto-nueva-cordoba", "e2e-rn9x3c5v");
registrar("B sin cuentas de Google", "deshacer un premio de A con el código de B", "denegado", `saldo Q = ${await saldoDe("mem-q-a")}`,
  (await saldoDe("mem-q-a")) === 50 && (await deshechoQ()) === 0);
await deshacerPremio("barberia-guemes", "e2e-bg7k2m4p", cookieDuenaA);
registrar("dueña de A", "deshacer un premio entregado (control positivo)", "devuelve los sellos a su nombre",
  `saldo Q = ${await saldoDe("mem-q-a")}, deshechos = ${await deshechoQ()}`, (await saldoDe("mem-q-a")) === 100 && (await deshechoQ()) === 1);
await deshacerPremio("barberia-guemes", "e2e-bg7k2m4p", cookieDuenaA);
registrar("dueña de A", "deshacer el mismo premio dos veces", "no devuelve de más", `saldo Q = ${await saldoDe("mem-q-a")}`,
  (await saldoDe("mem-q-a")) === 100 && (await deshechoQ()) === 1);

// Equipo del portal: solo la dueña, identificada con Google, administra las cuentas.
const miembrosA = async () => (await sql`SELECT email, rol FROM portal_usuarios WHERE comercio_id = 'barberia-guemes' ORDER BY email`).map((r) => `${r.email}:${r.rol}`);
const antesEquipo = (await miembrosA()).join(",");
const NUEVO = "nuevo-empleado@ejemplo.test";
await accionArgs("accionAgregarMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", NUEVO, "Nuevo", "empleado"], { cookie: cookieEmpleadoA });
registrar("empleado de A", "sumar una cuenta al equipo", "denegado", `equipo igual = ${(await miembrosA()).join(",") === antesEquipo}`, (await miembrosA()).join(",") === antesEquipo);
await accionArgs("accionAgregarMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", NUEVO, "Nuevo", "empleado"]);
registrar("A con cuentas, sin sesión", "sumar una cuenta con solo el código del portal", "denegado", `equipo igual = ${(await miembrosA()).join(",") === antesEquipo}`, (await miembrosA()).join(",") === antesEquipo);
await accionArgs("accionAgregarMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", NUEVO, "Nuevo", "empleado"], { cookie: cookiePortal("intruso@ejemplo.test") });
registrar("cuenta de Google ajena", "sumar una cuenta al equipo", "denegado", `equipo igual = ${(await miembrosA()).join(",") === antesEquipo}`, (await miembrosA()).join(",") === antesEquipo);

await accionArgs("accionAgregarMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", "<script>@x.com", "X", "empleado"], { cookie: cookieDuenaA });
registrar("dueña de A", "sumar un mail con caracteres raros", "rechazado", `equipo igual = ${(await miembrosA()).join(",") === antesEquipo}`, (await miembrosA()).join(",") === antesEquipo);

const entradasAntes = Number((await uno(sql`SELECT count(*)::int AS n FROM auditoria WHERE accion = 'portal_equipo_agregar' AND admin_email = ${DUENA_A} AND detalle LIKE ${"%" + NUEVO + "%"}`)).n);
await accionArgs("accionAgregarMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", NUEVO.toUpperCase(), "Nuevo\u0000 Nombre", "empleado"], { cookie: cookieDuenaA });
const nuevoFila = await uno(sql`SELECT email, nombre, rol FROM portal_usuarios WHERE comercio_id = 'barberia-guemes' AND email = ${NUEVO}`);
registrar("dueña de A", "sumar un empleado (control positivo)", "queda en minúsculas, sin caracteres de control y como empleado",
  `fila = ${JSON.stringify(nuevoFila)}`, nuevoFila.rol === "empleado" && nuevoFila.nombre === "Nuevo Nombre");
// Quién recibe la lista del equipo: la cuenta recién sumada solo existe en esa lista (no en la Caja).
r = await fetch(`${BASE}/portal/e2e-bg7k2m4p`, { headers: { "x-real-ip": ipNueva(), cookie: cookieDuenaA } });
const paginaDuena = await r.text();
registrar("dueña de A", "abrir el portal (control positivo del equipo)", "recibe la lista del equipo", `la recibe = ${paginaDuena.includes(NUEVO)}`, paginaDuena.includes(NUEVO));
r = await fetch(`${BASE}/portal/e2e-bg7k2m4p`, { headers: { "x-real-ip": ipNueva(), cookie: cookieEmpleadoA } });
const paginaEmpleado = await r.text();
registrar("empleado de A", "abrir el portal", "no recibe la lista del equipo", `la recibe = ${paginaEmpleado.includes(NUEVO)}`, !paginaEmpleado.includes(NUEVO));
const entradasAuditoria = async () => Number((await uno(sql`SELECT count(*)::int AS n FROM auditoria WHERE accion = 'portal_equipo_agregar' AND admin_email = ${DUENA_A} AND detalle LIKE ${"%" + NUEVO + "%"}`)).n);
// El CI corre los dos modos seguidos sobre la misma base: se cuenta lo que suma ESTA corrida, no el total.
registrar("dueña de A", "sumar a alguien queda en la auditoría con su mail", "una entrada más que antes", `entradas = ${await entradasAuditoria()} (antes ${entradasAntes})`,
  (await entradasAuditoria()) === entradasAntes + 1);

await accionArgs("accionAgregarMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", NUEVO, "Otra vez", "dueno"], { cookie: cookieDuenaA });
registrar("dueña de A", "sumar dos veces la misma cuenta (para subirle el rol por la puerta de atrás)", "rechazado; sigue como empleado",
  `rol = ${(await uno(sql`SELECT rol FROM portal_usuarios WHERE comercio_id = 'barberia-guemes' AND email = ${NUEVO}`)).rol}`,
  (await uno(sql`SELECT rol FROM portal_usuarios WHERE comercio_id = 'barberia-guemes' AND email = ${NUEVO}`)).rol === "empleado");

await accionArgs("accionCambiarRolMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", NUEVO, "dueno"], { cookie: cookieEmpleadoA });
registrar("empleado de A", "subirse o subirle el rol a alguien a dueño", "denegado",
  `rol = ${(await uno(sql`SELECT rol FROM portal_usuarios WHERE comercio_id = 'barberia-guemes' AND email = ${NUEVO}`)).rol}`,
  (await uno(sql`SELECT rol FROM portal_usuarios WHERE comercio_id = 'barberia-guemes' AND email = ${NUEVO}`)).rol === "empleado");
await accionArgs("accionCambiarRolMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", NUEVO, "dueno"], { cookie: cookieDuenaA });
registrar("dueña de A", "pasar a un empleado a dueño (control positivo)", "permitido",
  `rol = ${(await uno(sql`SELECT rol FROM portal_usuarios WHERE comercio_id = 'barberia-guemes' AND email = ${NUEVO}`)).rol}`,
  (await uno(sql`SELECT rol FROM portal_usuarios WHERE comercio_id = 'barberia-guemes' AND email = ${NUEVO}`)).rol === "dueno");

await accionArgs("accionQuitarMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", DUENA_A], { cookie: cookieDuenaA });
registrar("dueña de A", "quitarse a sí misma", "rechazado", `sigue = ${(await miembrosA()).some((m) => m.startsWith(DUENA_A))}`, (await miembrosA()).some((m) => m.startsWith(DUENA_A)));
await accionArgs("accionQuitarMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", NUEVO], { cookie: cookieEmpleadoA });
registrar("empleado de A", "quitar a alguien del equipo", "denegado", `sigue = ${(await miembrosA()).some((m) => m.startsWith(NUEVO))}`, (await miembrosA()).some((m) => m.startsWith(NUEVO)));
await accionArgs("accionQuitarMiembroPortal", ["e2e-bg7k2m4p", "resto-nueva-cordoba", NUEVO], { cookie: cookieDuenaA });
registrar("dueña de A", "tocar el equipo del local B con el código de A", "denegado", `equipo de B = ${Number((await uno(sql`SELECT count(*)::int AS n FROM portal_usuarios WHERE comercio_id = 'resto-nueva-cordoba'`)).n)}`,
  Number((await uno(sql`SELECT count(*)::int AS n FROM portal_usuarios WHERE comercio_id = 'resto-nueva-cordoba'`)).n) === 0);
await accionArgs("accionQuitarMiembroPortal", ["e2e-bg7k2m4p", "barberia-guemes", NUEVO], { cookie: cookieDuenaA });
registrar("dueña de A", "quitar a una cuenta del equipo (control positivo)", "permitido", `sigue = ${(await miembrosA()).some((m) => m.startsWith(NUEVO))}`, !(await miembrosA()).some((m) => m.startsWith(NUEVO)));

// Un empleado deshace lo suyo, no lo de otra persona.
await accionArgs("accionDeshacerPortal", ["e2e-bg7k2m4p", "barberia-guemes", Number(movDuena.id)], { cookie: cookieEmpleadoA });
registrar("empleado de A", "deshacer un sello que cargó la dueña", "denegado", `saldo Z = ${await saldoDe("mem-z-a")}`,
  (await saldoDe("mem-z-a")) === 70);
await accionArgs("accionDeshacerPortal", ["e2e-bg7k2m4p", "barberia-guemes", Number(movEmpleado.id)], { cookie: cookieEmpleadoA });
registrar("empleado de A", "deshacer un sello que cargó él (control positivo)", "permitido", `saldo Z = ${await saldoDe("mem-z-a")}`,
  (await saldoDe("mem-z-a")) === 60);

// Un empleado no cambia nada de lo de la dueña: carteles, premios, tarjeta.
await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", linkId: "barberia-guemes-mostrador",
  etiqueta: "Mostrador", urlDestino: "https://empleado.example",
}, { cookie: cookieEmpleadoA });
u = await urlLink("barberia-guemes-mostrador");
registrar("empleado de A", "cambiar el destino del cartel", "denegado", `url de A = '${u}'`, u === "https://propio.example");

const premiosAntes = (await uno(sql`SELECT count(*)::int AS n FROM beneficios WHERE comercio_id = 'barberia-guemes'`)).n;
await accionArgs("accionGuardarBeneficioPortal", ["e2e-bg7k2m4p", "barberia-guemes", null, "Premio del empleado", "10"], { cookie: cookieEmpleadoA });
const premiosDespues = (await uno(sql`SELECT count(*)::int AS n FROM beneficios WHERE comercio_id = 'barberia-guemes'`)).n;
registrar("empleado de A", "crear un premio", "denegado", `premios ${premiosAntes}→${premiosDespues}`, premiosDespues === premiosAntes);

await accionArgs("accionGuardarBeneficioPortal", ["e2e-bg7k2m4p", "barberia-guemes", null, "Premio de la dueña", "500"], { cookie: cookieDuenaA });
const premiosDuena = (await uno(sql`SELECT count(*)::int AS n FROM beneficios WHERE comercio_id = 'barberia-guemes'`)).n;
registrar("dueña de A", "crear un premio (control positivo)", "permitido", `premios ${premiosAntes}→${premiosDuena}`, premiosDuena === premiosAntes + 1);
await sql`DELETE FROM beneficios WHERE comercio_id = 'barberia-guemes' AND nombre = 'Premio de la dueña'`;

await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", linkId: "barberia-guemes-mostrador",
  etiqueta: "Mostrador", urlDestino: "https://duena.example",
}, { cookie: cookieDuenaA });
u = await urlLink("barberia-guemes-mostrador");
registrar("dueña de A", "cambiar el destino del cartel (control positivo)", "permitido", `url de A = '${u}'`, u === "https://duena.example");

// Hora pico: cada sello de la Caja refresca la página dos veces. Con sesión de Google el
// límite es por cuenta y amplio, así que una Caja ocupada (o varios del local detrás de la
// misma IP) no se queda con una página 404. Sin sesión sigue el límite estricto (se prueba abajo).
const ipLocal = ipNueva();
let cortadas = 0;
for (let i = 0; i < 45; i++) {
  const rr = await fetch(`${BASE}/portal/e2e-bg7k2m4p`, { headers: { "x-real-ip": ipLocal, cookie: cookieEmpleadoA } });
  if (rr.status !== 200) cortadas++;
  await rr.text();
}
registrar("empleado de A", "45 visitas seguidas al portal desde la misma IP (hora pico)", "ninguna cortada",
  `cortadas = ${cortadas}`, cortadas === 0);

// Lo que ve cada uno: el empleado no recibe la base de clientes.
r = await fetch(`${BASE}/portal/e2e-bg7k2m4p`, { headers: { "x-real-ip": ipNueva(), cookie: cookieDuenaA } });
const cuerpoDuena = await r.text();
registrar("dueña de A", "abrir el portal (control positivo)", "recibe la base de clientes con teléfonos",
  `HTTP ${r.status}, teléfono de un socio: ${cuerpoDuena.includes("3510000001")}`, r.status === 200 && cuerpoDuena.includes("3510000001"));
r = await fetch(`${BASE}/portal/e2e-bg7k2m4p`, { headers: { "x-real-ip": ipNueva(), cookie: cookieEmpleadoA } });
cuerpo = await r.text();
registrar("empleado de A", "abrir el portal", "ve la Caja; no recibe teléfonos ni la base de clientes",
  `HTTP ${r.status}, Caja: ${cuerpo.includes("Caja")}, teléfonos: ${cuerpo.includes("3510000001") || cuerpo.includes("3510000003")}, tamaño ${cuerpo.length} vs ${cuerpoDuena.length}`,
  r.status === 200 && cuerpo.includes("Caja") && !cuerpo.includes("3510000001") && !cuerpo.includes("3510000003") && cuerpo.length < cuerpoDuena.length / 2);

// ---------- Servicios por comercio: reseñas, club o los dos ----------
// Quien contrató solo el club no recibe los paneles de reseñas (ni el menú ni lo que se manda
// al navegador); con las reseñas, el portal sigue igual que siempre.
const htmlPortalA = async (cookie) => (await fetch(`${BASE}/portal/e2e-bg7k2m4p`, { headers: { cookie } })).text();
await sql`UPDATE comercios SET tiene_resenas = true WHERE id = 'barberia-guemes'`;
const conResenas = await htmlPortalA(cookieDuenaA);
registrar("dueña de A con reseñas y club", "ve los paneles de reseñas (control positivo)", "los recibe",
  `calificación = ${conResenas.includes("Calificación en Google")}`, conResenas.includes("Calificación en Google"));
await sql`UPDATE comercios SET tiene_resenas = false WHERE id = 'barberia-guemes'`;
const soloClub = await htmlPortalA(cookieDuenaA);
registrar("dueña de A con solo el club", "recibir los paneles de reseñas", "no se envían",
  `calificación = ${soloClub.includes("Calificación en Google")}, competidores = ${soloClub.includes("Competidores")}`,
  !soloClub.includes("Calificación en Google") && !soloClub.includes("Competidores"));
registrar("dueña de A con solo el club", "ver el club (control positivo)", "lo recibe",
  `club = ${soloClub.includes("Mi club")}`, soloClub.includes("Mi club"));
const empleadoSoloClub = await htmlPortalA(cookieEmpleadoA);
registrar("empleado de A con solo el club", "recibir algo más que la Caja", "solo la Caja",
  `seguimiento = ${empleadoSoloClub.includes("Seguimiento")}, ofertas = ${empleadoSoloClub.includes("Ofertas")}`,
  !empleadoSoloClub.includes("Seguimiento") && !empleadoSoloClub.includes("Ofertas"));
await sql`UPDATE comercios SET tiene_resenas = true WHERE id = 'barberia-guemes'`;

// ---------- Connect: quién edita la página y qué ve el público ----------
// La página se edita solo con sesión de dueña/o, solo del local propio y solo si está contratada.
// Lo público solo existe para una página publicada, y un botón solo manda a SU destino guardado.
const tituloDe = async (id) => (await uno(sql`SELECT titulo FROM paginas WHERE comercio_id = ${id}`)).titulo ?? null;
const linksDe = async (id) => (await uno(sql`SELECT count(*)::int AS n FROM pagina_links WHERE comercio_id = ${id}`)).n;
const boton = (url) => [{ etiqueta: "Pedí por WhatsApp", categoria: "whatsapp", url, activo: true }];
const datosPag = (titulo) => ({ titulo, subtitulo: "", descripcion: "", tema: "claro", color: "#1F4E80" });
await sql`DELETE FROM eventos_pagina WHERE comercio_id IN ('barberia-guemes', 'resto-nueva-cordoba')`;
await sql`DELETE FROM pagina_links WHERE comercio_id IN ('barberia-guemes', 'resto-nueva-cordoba')`;
await sql`DELETE FROM carta_secciones WHERE comercio_id IN ('barberia-guemes', 'resto-nueva-cordoba')`;
await sql`DELETE FROM paginas WHERE comercio_id IN ('barberia-guemes', 'resto-nueva-cordoba')`;
await sql`UPDATE comercios SET tiene_pagina = false WHERE id IN ('barberia-guemes', 'resto-nueva-cordoba')`;

await accionArgs("accionGuardarPaginaPortal", ["e2e-bg7k2m4p", "barberia-guemes", datosPag("Sin contratar"), boton("https://wa.me/5493510000000")], { cookie: cookieDuenaA });
registrar("dueña de A sin Connect contratado", "guardar su página", "denegado",
  `título = ${await tituloDe("barberia-guemes")}, botones = ${await linksDe("barberia-guemes")}`,
  (await tituloDe("barberia-guemes")) === null && (await linksDe("barberia-guemes")) === 0);

await sql`UPDATE comercios SET tiene_pagina = true WHERE id IN ('barberia-guemes', 'resto-nueva-cordoba')`;
await accionArgs("accionGuardarPaginaPortal", ["e2e-bg7k2m4p", "barberia-guemes", datosPag("Intruso"), boton("https://wa.me/5493510000000")]);
registrar("anónimo (solo el código)", "guardar la página de A", "denegado",
  `título = ${await tituloDe("barberia-guemes")}`, (await tituloDe("barberia-guemes")) === null);
await accionArgs("accionGuardarPaginaPortal", ["e2e-bg7k2m4p", "barberia-guemes", datosPag("Empleado"), boton("https://wa.me/5493510000000")], { cookie: cookieEmpleadoA });
registrar("empleado de A", "guardar la página (es de la dueña)", "denegado",
  `título = ${await tituloDe("barberia-guemes")}`, (await tituloDe("barberia-guemes")) === null);
await accionArgs("accionGuardarPaginaPortal", ["e2e-bg7k2m4p", "resto-nueva-cordoba", datosPag("De A a B"), boton("https://wa.me/5493510000000")], { cookie: cookieDuenaA });
registrar("dueña de A", "guardar la página de B con el código de A", "denegado",
  `título B = ${await tituloDe("resto-nueva-cordoba")}, botones B = ${await linksDe("resto-nueva-cordoba")}`,
  (await tituloDe("resto-nueva-cordoba")) === null && (await linksDe("resto-nueva-cordoba")) === 0);
await accionArgs("accionGuardarCartaPortal", ["e2e-bg7k2m4p", "resto-nueva-cordoba", [{ nombre: "Pizzas", items: [{ nombre: "Muzza", precio: 1000 }] }]], { cookie: cookieDuenaA });
registrar("dueña de A", "guardar la carta de B con el código de A", "denegado",
  `secciones B = ${(await uno(sql`SELECT count(*)::int AS n FROM carta_secciones WHERE comercio_id = 'resto-nueva-cordoba'`)).n}`,
  (await uno(sql`SELECT count(*)::int AS n FROM carta_secciones WHERE comercio_id = 'resto-nueva-cordoba'`)).n === 0);
await accionArgs("accionPublicarPaginaPortal", ["e2e-bg7k2m4p", "barberia-guemes", true]);
registrar("anónimo (solo el código)", "publicar la página de A", "denegado",
  `publicada = ${(await uno(sql`SELECT publicada_en FROM paginas WHERE comercio_id = 'barberia-guemes'`)).publicada_en ?? "no"}`,
  !(await uno(sql`SELECT publicada_en FROM paginas WHERE comercio_id = 'barberia-guemes'`)).publicada_en);

// Controles positivos: la dueña de A sí puede, y solo sobre lo suyo.
await accionArgs("accionGuardarPaginaPortal", ["e2e-bg7k2m4p", "barberia-guemes", datosPag("Barbería Güemes"), boton("https://wa.me/5493510000000")], { cookie: cookieDuenaA });
registrar("dueña de A", "guardar su propia página (control positivo)", "permitido",
  `título = ${await tituloDe("barberia-guemes")}, botones = ${await linksDe("barberia-guemes")}`,
  (await tituloDe("barberia-guemes")) === "Barbería Güemes" && (await linksDe("barberia-guemes")) === 1);
await accionArgs("accionGuardarPaginaPortal", ["e2e-bg7k2m4p", "barberia-guemes", datosPag("Mala"), boton("http://wa.me/5493510000000")], { cookie: cookieDuenaA });
registrar("dueña de A", "guardar un link http:// (sin cifrar)", "rechazado, no cambia nada",
  `título = ${await tituloDe("barberia-guemes")}`, (await tituloDe("barberia-guemes")) === "Barbería Güemes");
await accionArgs("accionGuardarPaginaPortal", ["e2e-bg7k2m4p", "barberia-guemes", datosPag("Mala"), boton("javascript:alert(1)")], { cookie: cookieDuenaA });
registrar("dueña de A", "guardar un link javascript:", "rechazado, no cambia nada",
  `título = ${await tituloDe("barberia-guemes")}, botones = ${await linksDe("barberia-guemes")}`,
  (await tituloDe("barberia-guemes")) === "Barbería Güemes" && (await linksDe("barberia-guemes")) === 1);

// Fotos de platos: solo la dueña, solo de platos de su local, y lo que se guarda es un WebP reprocesado.
await accionArgs("accionGuardarCartaPortal", ["e2e-bg7k2m4p", "barberia-guemes", [{ nombre: "Pizzas", items: [{ nombre: "Muzza", precio: 1000 }] }]], { cookie: cookieDuenaA });
const itemA = (await uno(sql`SELECT id FROM carta_items WHERE comercio_id = 'barberia-guemes' LIMIT 1`)).id;
const seccionB = "00000000-0000-4000-8000-0000000000b1";
const itemB = "00000000-0000-4000-8000-0000000000b2";
await sql`DELETE FROM carta_secciones WHERE id = ${seccionB}`;
await sql`INSERT INTO carta_secciones (id, comercio_id, nombre) VALUES (${seccionB}, 'resto-nueva-cordoba', 'Platos')`;
await sql`INSERT INTO carta_items (id, seccion_id, comercio_id, nombre) VALUES (${itemB}, ${seccionB}, 'resto-nueva-cordoba', 'Milanesa')`;
await sql`DELETE FROM carta_fotos WHERE comercio_id IN ('barberia-guemes', 'resto-nueva-cordoba')`;
const fotosDe = async (id) => (await uno(sql`SELECT count(*)::int AS n FROM carta_fotos WHERE comercio_id = ${id}`)).n;
const pngReal = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 200, g: 90, b: 40 } } }).png().toBuffer();
const archivoPng = new Blob([pngReal], { type: "image/png" });
const subirFoto = (campos, cookie) => accionForm("accionSubirFotoPlatoPortal", campos, { cookie });

await subirFoto({ codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", itemId: itemA, foto: archivoPng });
registrar("anónimo (solo el código)", "subir la foto de un plato de A", "denegado", `fotos A = ${await fotosDe("barberia-guemes")}`, (await fotosDe("barberia-guemes")) === 0);
await subirFoto({ codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", itemId: itemA, foto: archivoPng }, cookieEmpleadoA);
registrar("empleado de A", "subir la foto de un plato (es de la dueña)", "denegado", `fotos A = ${await fotosDe("barberia-guemes")}`, (await fotosDe("barberia-guemes")) === 0);
await subirFoto({ codigo: "e2e-bg7k2m4p", comercioId: "resto-nueva-cordoba", itemId: itemB, foto: archivoPng }, cookieDuenaA);
registrar("dueña de A", "subir la foto de un plato de B con el código de A", "denegado", `fotos B = ${await fotosDe("resto-nueva-cordoba")}`, (await fotosDe("resto-nueva-cordoba")) === 0);
await subirFoto({ codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", itemId: itemB, foto: archivoPng }, cookieDuenaA);
registrar("dueña de A", "colgar la foto de A en el plato de B (id ajeno con local propio)", "rechazado",
  `fotos A = ${await fotosDe("barberia-guemes")}, fotos B = ${await fotosDe("resto-nueva-cordoba")}`,
  (await fotosDe("barberia-guemes")) === 0 && (await fotosDe("resto-nueva-cordoba")) === 0);
await subirFoto({ codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", itemId: itemA, foto: new Blob([Buffer.from("<script>alert(1)</script>".repeat(20))], { type: "image/png" }) }, cookieDuenaA);
registrar("dueña de A", "subir un archivo que no es una imagen con nombre .png", "rechazado", `fotos A = ${await fotosDe("barberia-guemes")}`, (await fotosDe("barberia-guemes")) === 0);
await subirFoto({ codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", itemId: itemA, foto: new Blob([Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("basura ".repeat(60))])], { type: "image/jpeg" }) }, cookieDuenaA);
registrar("dueña de A", "subir un JPG falso (cabecera real, contenido basura)", "rechazado", `fotos A = ${await fotosDe("barberia-guemes")}`, (await fotosDe("barberia-guemes")) === 0);
await subirFoto({ codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", itemId: itemA, foto: new Blob([Buffer.alloc(1_000_000, 1)], { type: "image/jpeg" }) }, cookieDuenaA);
registrar("dueña de A", "subir un archivo de más de 900 KB", "rechazado", `fotos A = ${await fotosDe("barberia-guemes")}`, (await fotosDe("barberia-guemes")) === 0);

await subirFoto({ codigo: "e2e-bg7k2m4p", comercioId: "barberia-guemes", itemId: itemA, foto: archivoPng }, cookieDuenaA);
const fotoGuardada = await uno(sql`SELECT encode(substring(datos from 1 for 4), 'escape') AS riff, encode(substring(datos from 9 for 4), 'escape') AS webp, octet_length(datos) AS bytes FROM carta_fotos WHERE item_id = ${itemA}`);
registrar("dueña de A", "subir la foto de su propio plato (control positivo)", "se guarda como WebP reprocesado",
  `RIFF = ${fotoGuardada.riff}, formato = ${fotoGuardada.webp}, bytes = ${fotoGuardada.bytes}`,
  fotoGuardada.riff === "RIFF" && fotoGuardada.webp === "WEBP" && Number(fotoGuardada.bytes) < pngReal.length * 4);

// El editor ve la foto (aunque la página esté en borrador) solo con las credenciales del portal.
const verEnPortal = (codigo, comercioId, id, cookie) => fetch(`${BASE}/portal/${codigo}/foto/${comercioId}/${id}`, { headers: { "x-real-ip": ipNueva(), ...(cookie ? { cookie } : {}) } });
const fDueña = await verEnPortal("e2e-bg7k2m4p", "barberia-guemes", itemA, cookieDuenaA);
registrar("dueña de A", "ver la foto de su plato en el editor (control positivo)", "200 image/webp", `HTTP ${fDueña.status} ${fDueña.headers.get("content-type")}`, fDueña.status === 200 && fDueña.headers.get("content-type") === "image/webp");
const fEmpleado = await verEnPortal("e2e-bg7k2m4p", "barberia-guemes", itemA, cookieEmpleadoA);
registrar("empleado de A", "ver la foto en la ruta del editor", "404", `HTTP ${fEmpleado.status}`, fEmpleado.status === 404);
const fAnonimo = await verEnPortal("e2e-bg7k2m4p", "barberia-guemes", itemA);
registrar("anónimo (solo el código)", "ver la foto en la ruta del editor", "404", `HTTP ${fAnonimo.status}`, fAnonimo.status === 404);
const fOtraCuenta = await verEnPortal("e2e-rn9x3c5v", "barberia-guemes", itemA);
registrar("código de B", "ver la foto de A con el local de A", "404", `HTTP ${fOtraCuenta.status}`, fOtraCuenta.status === 404);
const fCruzada = await verEnPortal("e2e-rn9x3c5v", "resto-nueva-cordoba", itemA);
registrar("código de B", "ver la foto del plato de A como si fuera de B", "404", `HTTP ${fCruzada.status}`, fCruzada.status === 404);
const fFalsa = await verEnPortal("e2e-bg7k2m4p", "barberia-guemes", "no-es-un-id", cookieDuenaA);
registrar("dueña de A", "pedir una foto con un id inventado", "404", `HTTP ${fFalsa.status}`, fFalsa.status === 404);

// Lo público: borrador no se ve, publicada sí, y un botón solo manda a su destino guardado.
const pagina = async (id) => (await fetch(`${BASE}/p/${id}`, { headers: { "x-real-ip": ipNueva() } })).status;
registrar("público", "ver una página en borrador", "no existe (404)", `HTTP ${await pagina("barberia-guemes")}`, (await pagina("barberia-guemes")) === 404);
const linkA = (await uno(sql`SELECT id FROM pagina_links WHERE comercio_id = 'barberia-guemes'`)).id;
const clicBorrador = await fetch(`${BASE}/p/barberia-guemes/r/${linkA}`, { redirect: "manual", headers: { "x-real-ip": ipNueva() } });
registrar("público", "tocar un botón de una página en borrador", "no registra ningún clic",
  `clics = ${(await uno(sql`SELECT count(*)::int AS n FROM eventos_pagina WHERE comercio_id = 'barberia-guemes'`)).n}`,
  clicBorrador.status < 400 && (await uno(sql`SELECT count(*)::int AS n FROM eventos_pagina WHERE comercio_id = 'barberia-guemes'`)).n === 0);
await accionArgs("accionPublicarPaginaPortal", ["e2e-bg7k2m4p", "barberia-guemes", true], { cookie: cookieDuenaA });
registrar("público", "ver una página publicada (control positivo)", "200", `HTTP ${await pagina("barberia-guemes")}`, (await pagina("barberia-guemes")) === 200);
const fotoPublica = async (comercioId, id) => fetch(`${BASE}/p/${comercioId}/foto/${id}`, { headers: { "x-real-ip": ipNueva() } });
const fp = await fotoPublica("barberia-guemes", itemA);
registrar("público", "ver la foto de un plato de una página publicada (control positivo)", "200 image/webp, sin sniffing",
  `HTTP ${fp.status} ${fp.headers.get("content-type")} nosniff=${fp.headers.get("x-content-type-options")}`,
  fp.status === 200 && fp.headers.get("content-type") === "image/webp" && fp.headers.get("x-content-type-options") === "nosniff");
const fpB = await fotoPublica("barberia-guemes", itemB);
registrar("público", "pedir la foto del plato de B con la ruta de A", "404", `HTTP ${fpB.status}`, fpB.status === 404);
const fpSinPublicar = await fotoPublica("resto-nueva-cordoba", itemB);
registrar("público", "pedir una foto de una página sin publicar (B)", "404", `HTTP ${fpSinPublicar.status}`, fpSinPublicar.status === 404);
await accionArgs("accionQuitarFotoPlatoPortal", ["e2e-bg7k2m4p", "barberia-guemes", itemA], { cookie: cookieEmpleadoA });
registrar("empleado de A", "quitar la foto de un plato (es de la dueña)", "denegado", `fotos A = ${await fotosDe("barberia-guemes")}`, (await fotosDe("barberia-guemes")) === 1);
await accionArgs("accionQuitarFotoPlatoPortal", ["e2e-bg7k2m4p", "barberia-guemes", itemA], { cookie: cookieDuenaA });
registrar("dueña de A", "quitar la foto de su plato (control positivo)", "permitido", `fotos A = ${await fotosDe("barberia-guemes")}`, (await fotosDe("barberia-guemes")) === 0);
const visita = (id) => fetch(`${BASE}/api/pagina/visita`, { method: "POST", headers: { "content-type": "application/json", "x-real-ip": ipNueva() }, body: JSON.stringify({ c: id, s: "qr" }) });
await visita("resto-nueva-cordoba");
registrar("público", "registrar una visita a una página sin publicar (B)", "no cuenta",
  `visitas B = ${(await uno(sql`SELECT count(*)::int AS n FROM eventos_pagina WHERE comercio_id = 'resto-nueva-cordoba'`)).n}`,
  (await uno(sql`SELECT count(*)::int AS n FROM eventos_pagina WHERE comercio_id = 'resto-nueva-cordoba'`)).n === 0);
const destinoClic = await fetch(`${BASE}/p/barberia-guemes/r/${linkA}?u=https://malo.example&url=https://malo.example`, { redirect: "manual", headers: { "x-real-ip": ipNueva() } });
registrar("público", "pasar un destino ajeno por parámetro en el clic", "va solo al destino guardado",
  `location = ${destinoClic.headers.get("location")}`, destinoClic.headers.get("location") === "https://wa.me/5493510000000");
const clicCruzado = await fetch(`${BASE}/p/resto-nueva-cordoba/r/${linkA}`, { redirect: "manual", headers: { "x-real-ip": ipNueva() } });
registrar("público", "usar el botón de A con la ruta de B", "no redirige al destino de A",
  `location = ${clicCruzado.headers.get("location")}`, !(clicCruzado.headers.get("location") ?? "").includes("wa.me"));
await sql`UPDATE comercios SET tiene_pagina = false WHERE id = 'barberia-guemes'`;
registrar("público", "ver una página cuyo servicio se dio de baja", "no existe (404)", `HTTP ${await pagina("barberia-guemes")}`, (await pagina("barberia-guemes")) === 404);
await sql`UPDATE comercios SET tiene_pagina = true WHERE id = 'barberia-guemes'`;
// Los servicios solo los cambia el equipo con sesión.
await sql`UPDATE comercios SET tiene_pagina = false WHERE id = 'taller-alberdi'`;
await accionForm("accionGuardarServicios", { id: "taller-alberdi", plan: "resenas_club", pagina: "on" });
const pagTaller = (await uno(sql`SELECT tiene_pagina FROM comercios WHERE id = 'taller-alberdi'`)).tiene_pagina;
registrar("anónimo", "activar el Connect a un cliente", "denegado", `tiene_pagina = ${pagTaller}`, pagTaller === false);

// ---------- Lote de regresiones del audit run-2 ----------
// Código publicado en el repo (el propio de db/seed.sql, sin el prefijo
// e2e-): en producción, solo lectura.
await sql`UPDATE comercios SET codigo_acceso = 'ta5q1w9e' WHERE id = 'taller-alberdi'`;
await accionForm("accionActualizarUrlLinkPortal", {
  codigo: "ta5q1w9e", comercioId: "taller-alberdi", linkId: "taller-alberdi-mostrador",
  etiqueta: "Mostrador", urlDestino: "https://malo.example/demo",
});
const urlDemo = await urlLink("taller-alberdi-mostrador");
if (MODO === "produccion") {
  registrar("anónimo con un código publicado", "cambiar el destino de un cartel de la demo", "denegado", `url = '${urlDemo}'`, urlDemo === "");
} else {
  registrar("código publicado en preview", "cambiar el destino (control positivo)", "permitido", `url = '${urlDemo}'`, urlDemo === "https://malo.example/demo");
}
await sql`UPDATE comercios SET codigo_acceso = 'e2e-ta5q1w9e' WHERE id = 'taller-alberdi'`;

// Piezas: solo es reclamable inventario nunca usado.
await sql`DELETE FROM links_nfc WHERE id IN ('p-9999-e2e001', 'huerfano-mostrador')`;
await sql`INSERT INTO links_nfc (id, comercio_id, etiqueta, tipo, lote, destino) VALUES
          ('p-9999-e2e001', NULL, '', 'nfc', 'e2e', 'resena'),
          ('huerfano-mostrador', NULL, 'Mostrador', 'nfc', '', 'resena')`;
await accionArgs("activarCartel", ["huerfano-mostrador", { nombre: "Intruso", url: "https://g.page/r/intruso-huerfano/review", pin: "4829" }]);
registrar("anónimo", "reclamar un link huérfano (de un cliente borrado)", "denegado",
  `url = '${await urlLink("huerfano-mostrador")}'`, (await urlLink("huerfano-mostrador")) === "");
r = await fetch(`${BASE}/t/huerfano-mostrador`, { headers: { "x-real-ip": ipNueva() } });
registrar("anónimo", "abrir el cartel de un cliente borrado", "404 (no ofrece activarlo)", `HTTP ${r.status}`, r.status === 404);
await accionArgs("activarCartel", ["p-9999-e2e001", { nombre: "Mi negocio", url: "https://g.page/r/bueno-e2e/review", pin: "5182" }]);
registrar("comprador", "activar una pieza de inventario (control positivo)", "permitido",
  `url = '${await urlLink("p-9999-e2e001")}'`, (await urlLink("p-9999-e2e001")) === "https://g.page/r/bueno-e2e/review");

// Un comprador anónimo no puede convertir su pieza en un redireccionador a
// cualquier sitio: el destino tiene que ser de Google.
await sql`DELETE FROM links_nfc WHERE id = 'p-9999-e2e004'`;
await sql`INSERT INTO links_nfc (id, comercio_id, etiqueta, tipo, lote, destino) VALUES ('p-9999-e2e004', NULL, '', 'nfc', 'e2e', 'resena')`;
await accionArgs("activarCartel", ["p-9999-e2e004", { nombre: "Phishing", url: "https://phishing.example/login", pin: "5182" }]);
registrar("comprador", "activar su pieza con un destino que no es de Google", "denegado",
  `url = '${await urlLink("p-9999-e2e004")}'`, (await urlLink("p-9999-e2e004")) === "");
await accionArgs("editarCartel", ["p-9999-e2e001", "5182", { nombre: "Phishing", url: "https://phishing.example/login" }]);
registrar("comprador", "cambiar el destino de su pieza a otro sitio (con PIN correcto)", "denegado",
  `url = '${await urlLink("p-9999-e2e001")}'`, (await urlLink("p-9999-e2e001")) === "https://g.page/r/bueno-e2e/review");

// ---------- Llavero de piezas: cambiar sin PIN solo desde el celular que la maneja ----------
await accionArgs("editarCartel", ["p-9999-e2e001", "", { nombre: "Sin PIN", url: "https://g.page/r/intruso-sin-pin/review" }]);
registrar("anónimo", "cambiar una pieza sin PIN ni llavero", "denegado",
  `url = '${await urlLink("p-9999-e2e001")}'`, (await urlLink("p-9999-e2e001")) === "https://g.page/r/bueno-e2e/review");
await accionArgs("editarCartel", ["p-9999-e2e001", "", { nombre: "Falsa", url: "https://g.page/r/intruso-falso/review" }], {
  pagina: "/t/p-9999-e2e001", cookie: "mf_llavero=p-9999-e2e001.AAAAAAAAAAAAAAAA",
});
registrar("llavero falsificado", "cambiar una pieza ajena sin PIN", "denegado",
  `url = '${await urlLink("p-9999-e2e001")}'`, (await urlLink("p-9999-e2e001")) === "https://g.page/r/bueno-e2e/review");

await sql`DELETE FROM links_nfc WHERE id = 'p-9999-e2e005'`;
await sql`INSERT INTO links_nfc (id, comercio_id, etiqueta, tipo, lote, destino) VALUES ('p-9999-e2e005', NULL, '', 'nfc', 'e2e', 'resena')`;
r = await accionArgs("activarCartel", ["p-9999-e2e005", { nombre: "Revendedor", url: "https://g.page/r/revendedor-1/review", pin: "2468" }], {
  pagina: "/t/p-9999-e2e005",
});
// La activación devuelve un ticket que el navegador canjea en /t/llavero.
const ticket = ((await r.text()).match(/"ticket":"([^"]+)"/) ?? [])[1] ?? "";
const canjear = (t) =>
  fetch(`${BASE}/t/llavero`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": ipNueva() },
    body: JSON.stringify({ op: "sumar-ticket", ticket: t }),
  });
const [, hastaT, firmaT] = ticket.split(".");
r = await canjear(`p-9999-e2e001.${hastaT}.${firmaT}`);
registrar("comprador", "pasar el ticket de SU pieza recién activada a otra pieza", "denegado", `HTTP ${r.status}, cookie ${llaveroDe(r) ? "sí" : "no"}`, r.status === 400 && !llaveroDe(r));
r = await canjear(ticket);
const llaveroPropio = llaveroDe(r);
registrar("comprador", "activar una pieza le da el llavero de esa pieza", "cookie mf_llavero", llaveroPropio ? "sí" : "no", llaveroPropio.includes("p-9999-e2e005."));
await accionArgs("editarCartel", ["p-9999-e2e005", "", { nombre: "Local 2", url: "https://g.page/r/revendedor-2/review" }], {
  pagina: "/t/p-9999-e2e005", cookie: llaveroPropio,
});
registrar("comprador", "cambiar su pieza sin PIN desde su celular (control positivo)", "permitido",
  `url = '${await urlLink("p-9999-e2e005")}'`, (await urlLink("p-9999-e2e005")) === "https://g.page/r/revendedor-2/review");
const conOtraPieza = llaveroPropio.replace("p-9999-e2e005.", "p-9999-e2e001.");
await accionArgs("editarCartel", ["p-9999-e2e001", "", { nombre: "Ajena", url: "https://g.page/r/intruso-ajena/review" }], {
  pagina: "/t/p-9999-e2e001", cookie: `${llaveroPropio}; ${conOtraPieza}`,
});
registrar("comprador", "usar el llavero de SU pieza contra otra pieza", "denegado",
  `url = '${await urlLink("p-9999-e2e001")}'`, (await urlLink("p-9999-e2e001")) === "https://g.page/r/bueno-e2e/review");
const pinAntes = (await uno(sql`SELECT pin_salt AS s FROM links_nfc WHERE id = 'p-9999-e2e001'`)).s;
await accionArgs("entregarPieza", ["p-9999-e2e001", "7364"], { pagina: "/t/p-9999-e2e001", cookie: conOtraPieza });
const pinDespues = (await uno(sql`SELECT pin_salt AS s FROM links_nfc WHERE id = 'p-9999-e2e001'`)).s;
registrar("comprador", "entregar (cambiar el PIN de) una pieza ajena", "denegado", pinAntes === pinDespues ? "PIN igual" : "PIN cambiado", pinAntes === pinDespues);
r = await accionArgs("entregarPieza", ["p-9999-e2e005"], { pagina: "/t/p-9999-e2e005", cookie: llaveroPropio });
const pinEntregado = ((await r.text()).match(/"pin":"(\d+)"/) ?? [])[1] ?? "";
await accionArgs("editarCartel", ["p-9999-e2e005", "", { nombre: "Ya no es mía", url: "https://g.page/r/revendedor-3/review" }], {
  pagina: "/t/p-9999-e2e005", cookie: llaveroPropio,
});
registrar("revendedor", "cambiar una pieza que ya entregó (llavero viejo)", "denegado",
  `url = '${await urlLink("p-9999-e2e005")}'`, (await urlLink("p-9999-e2e005")) === "https://g.page/r/revendedor-2/review");

// Dejar en blanco: solo quien maneja la pieza, y la deja reclamable de nuevo.
await accionArgs("dejarEnBlanco", ["p-9999-e2e001"], { pagina: "/t/mis-piezas", cookie: conOtraPieza });
registrar("comprador", "dejar en blanco una pieza ajena", "denegado",
  `url = '${await urlLink("p-9999-e2e001")}'`, (await urlLink("p-9999-e2e001")) === "https://g.page/r/bueno-e2e/review");
await accionArgs("dejarEnBlanco", ["p-9999-e2e005"], { pagina: "/t/mis-piezas", cookie: llaveroPropio });
registrar("revendedor", "dejar en blanco una pieza que ya entregó (llavero viejo)", "denegado",
  `url = '${await urlLink("p-9999-e2e005")}'`, (await urlLink("p-9999-e2e005")) === "https://g.page/r/revendedor-2/review");
r = await accionArgs("sumarPieza", ["p-9999-e2e005", pinEntregado], { pagina: "/t/p-9999-e2e005/editar" });
const llaveroDuenio = llaveroDe(r);
await accionArgs("dejarEnBlanco", ["p-9999-e2e005"], { pagina: "/t/mis-piezas", cookie: llaveroDuenio });
const enBlanco = await uno(sql`SELECT url_destino, autogestionado, pin_hash FROM links_nfc WHERE id = 'p-9999-e2e005'`);
registrar("dueño", "dejar en blanco su pieza (control positivo)", "sin destino ni PIN",
  `url = '${enBlanco.url_destino}', PIN ${enBlanco.pin_hash ? "sí" : "no"}`,
  Boolean(llaveroDuenio) && enBlanco.url_destino === null && !enBlanco.autogestionado && !enBlanco.pin_hash);
await accionArgs("activarCartel", ["p-9999-e2e005", { nombre: "Otro local", url: "https://g.page/r/otro-local/review", pin: "8053" }], {
  pagina: "/t/p-9999-e2e005",
});
registrar("comprador", "activar una pieza que se dejó en blanco", "permitido",
  `url = '${await urlLink("p-9999-e2e005")}'`, (await urlLink("p-9999-e2e005")) === "https://g.page/r/otro-local/review");

// El contacto del comprador solo se guarda si marcó la casilla de aceptación.
await sql`DELETE FROM links_nfc WHERE id IN ('p-9999-e2e002', 'p-9999-e2e003')`;
await sql`INSERT INTO links_nfc (id, comercio_id, etiqueta, tipo, lote, destino) VALUES
          ('p-9999-e2e002', NULL, '', 'nfc', 'e2e', 'resena'),
          ('p-9999-e2e003', NULL, '', 'nfc', 'e2e', 'resena')`;
await accionArgs("activarCartel", ["p-9999-e2e003", { nombre: "Fácil", url: "https://g.page/r/pin-facil/review", pin: "1234" }], {
  pagina: "/t/p-9999-e2e003",
});
registrar("comprador", "activar con un PIN trivial (1234)", "denegado",
  `url = '${await urlLink("p-9999-e2e003")}'`, (await urlLink("p-9999-e2e003")) === "");
await accionArgs("activarCartel", ["p-9999-e2e002", {
  nombre: "Sin permiso", url: "https://g.page/r/bueno-e2e-2/review", pin: "5182", email: "sinpermiso@ejemplo.test", aceptaNovedades: false,
}]);
let contacto = (await uno(sql`SELECT contacto_email AS e FROM links_nfc WHERE id = 'p-9999-e2e002'`)).e;
registrar("comprador", "dejar su mail SIN marcar la casilla", "no se guarda",
  `mail = '${contacto}', url = '${await urlLink("p-9999-e2e002")}'`, contacto === "" && (await urlLink("p-9999-e2e002")) === "https://g.page/r/bueno-e2e-2/review");
await accionArgs("activarCartel", ["p-9999-e2e003", {
  nombre: "Con permiso", url: "https://g.page/r/bueno-e2e-3/review", pin: "5182", email: "conpermiso@ejemplo.test", aceptaNovedades: true,
}]);
contacto = (await uno(sql`SELECT contacto_email AS e FROM links_nfc WHERE id = 'p-9999-e2e003'`)).e;
registrar("comprador", "dejar su mail marcando la casilla (control positivo)", "se guarda", `mail = '${contacto}'`, contacto === "conpermiso@ejemplo.test");


// PIN: tope por pieza que no depende de la IP.
for (let i = 0; i < 11; i++) {
  await accionArgs("editarCartel", ["p-9999-e2e001", String(1000 + i), { nombre: "X", url: "https://g.page/r/intruso-pin/review" }]);
}
await accionArgs("editarCartel", ["p-9999-e2e001", "4321", { nombre: "X", url: "https://g.page/r/intruso-pin/review" }]);
registrar("anónimo rotando IPs", "11 PIN incorrectos y después el correcto", "bloqueado por pieza",
  `url = '${await urlLink("p-9999-e2e001")}'`, (await urlLink("p-9999-e2e001")) === "https://g.page/r/bueno-e2e/review");

// Canje: dos códigos de la misma persona validados a la vez no gastan dos veces.
const saldoAntesConc = await saldoDe("mem-x-a");
await nuevoCanje("CONC01", "mem-x-a", "barberia-guemes");
await nuevoCanje("CONC02", "mem-x-a", "barberia-guemes");
await Promise.all([
  accionArgs("accionValidarCanjePortal", ["e2e-bg7k2m4p", "barberia-guemes", "CONC01"], { cookie: cookieDuenaA }),
  accionArgs("accionValidarCanjePortal", ["e2e-bg7k2m4p", "barberia-guemes", "CONC02"], { cookie: cookieDuenaA }),
]);
const validadosConc = Number((await canjeValidado("CONC01")) === true) + Number((await canjeValidado("CONC02")) === true);
registrar("X con dos códigos", `validar los dos a la vez con saldo ${saldoAntesConc} (costo 50 c/u)`, "uno solo",
  `validados = ${validadosConc}, saldo = ${await saldoDe("mem-x-a")}`,
  validadosConc === 1 && (await saldoDe("mem-x-a")) === saldoAntesConc - 50);

// Cuenta pausada: el club deja de sumar, pero el socio puede borrarse.
await sql`UPDATE comercios SET estado = 'pausado' WHERE id = 'barberia-guemes'`;
const saldoPausa = await saldoDe("mem-x-a");
await sql`DELETE FROM movimientos_puntos WHERE membresia_id = 'mem-x-a' AND motivo = 'visita'`;
const saldoSinVisitas = await saldoDe("mem-x-a");
r = await verTarjeta("barberia-guemes", `?v=${tokenVisita("barberia-guemes")}`, cookieCliente("cf-prueba-x"));
cuerpo = await r.text();
registrar("X", "tocar el cartel de una cuenta pausada", "no suma; ofrece borrarse",
  `HTTP ${r.status}, saldo ${saldoPausa}→${await saldoDe("mem-x-a")}`,
  (await saldoDe("mem-x-a")) === saldoSinVisitas && cuerpo.includes("Borrar mi tarjeta"));
r = await verTarjeta("barberia-guemes", "");
registrar("anónimo", "abrir el club de una cuenta pausada", "404", `HTTP ${r.status}`, r.status === 404);
await sql`UPDATE comercios SET estado = 'activo' WHERE id = 'barberia-guemes'`;

// La confirmación de baja no revela si un comercio existe.
const conBaja = async (id) => {
  const resp = await verTarjeta(id, "?baja=1");
  return `${resp.status}:${(await resp.text()).includes("borramos tu tarjeta")}`;
};
const [bajaExiste, bajaNoExiste] = [await conBaja("taller-alberdi"), await conBaja("no-existe-e2e")];
registrar("anónimo", "/l/<id>?baja=1 de un comercio real vs uno inventado", "misma respuesta",
  `${bajaExiste} vs ${bajaNoExiste}`, bajaExiste === bajaNoExiste);

// Teléfono tomado por otro: el equipo lo libera (necesita sesión de admin).
await sql`DELETE FROM clientes_finales WHERE id = 'cf-prueba-z'`;
await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES ('cf-prueba-z', '3510000003', 'Okupa')`;
await accionForm("accionLiberarTelefonoLoyalty", { id: "barberia-guemes", telefono: "351 000 0003" });
let [{ n: okupa }] = await sql`SELECT count(*)::int AS n FROM clientes_finales WHERE id = 'cf-prueba-z'`;
registrar("anónimo", "liberar un teléfono sin sesión de admin", "denegado", `filas = ${okupa}`, okupa === 1);
if (MODO !== "produccion") {
  const comoEquipo = { pagina: "/admin/clientes/barberia-guemes/loyalty", cookie: await cookiePasswordValida() };
  await accionForm("accionLiberarTelefonoLoyalty", { id: "barberia-guemes", telefono: "351 000 0003" }, comoEquipo);
  [{ n: okupa }] = await sql`SELECT count(*)::int AS n FROM clientes_finales WHERE id = 'cf-prueba-z'`;
  registrar("equipo", "liberar un teléfono sin confirmar (solo muestra de quién es)", "no borra", `filas = ${okupa}`, okupa === 1);
  await accionForm("accionLiberarTelefonoLoyalty", {
    id: "barberia-guemes", telefono: "351 000 0003", confirmar: "on", persona: "cf-otra-persona",
  }, comoEquipo);
  [{ n: okupa }] = await sql`SELECT count(*)::int AS n FROM clientes_finales WHERE id = 'cf-prueba-z'`;
  registrar("equipo", "confirmar la liberación de OTRA persona que la mostrada", "no borra", `filas = ${okupa}`, okupa === 1);
  await accionForm("accionLiberarTelefonoLoyalty", {
    id: "barberia-guemes", telefono: "351 000 0003", confirmar: "on", persona: "cf-prueba-z",
  }, comoEquipo);
  [{ n: okupa }] = await sql`SELECT count(*)::int AS n FROM clientes_finales WHERE id = 'cf-prueba-z'`;
  registrar("equipo", "liberar un teléfono confirmando (control positivo)", "liberado", `filas = ${okupa}`, okupa === 0);

  // Borrar un cliente borra sus carteles: no quedan huérfanos reclamables.
  await sql`DELETE FROM comercios WHERE id = 'e2e-borrable'`;
  await sql`DELETE FROM links_nfc WHERE id = 'e2e-borrable-mesa'`;
  await sql`INSERT INTO comercios (id, codigo_acceso, nombre, rubro, zona, plan, estado)
            VALUES ('e2e-borrable', 'e2e-borrable-cod', 'Borrable E2E', 'Otro', 'Centro', 'Base', 'activo')`;
  await sql`INSERT INTO links_nfc (id, comercio_id, etiqueta, destino) VALUES ('e2e-borrable-mesa', 'e2e-borrable', 'Mesa', 'resena')`;
  await accionForm("accionEliminarCliente", { id: "e2e-borrable", confirmarNombre: "Borrable E2E" }, {
    pagina: "/admin/clientes", cookie: await cookiePasswordValida(),
  });
  await accionArgs("activarCartel", ["e2e-borrable-mesa", { nombre: "Intruso", url: "https://g.page/r/intruso-borrado/review", pin: "4829" }]);
  const [{ n: linkBorrado }] = await sql`SELECT count(*)::int AS n FROM links_nfc WHERE id = 'e2e-borrable-mesa'`;
  const [{ n: comercioBorrado }] = await sql`SELECT count(*)::int AS n FROM comercios WHERE id = 'e2e-borrable'`;
  registrar("anónimo", "reclamar el cartel de un cliente recién borrado", "no existe",
    `comercio = ${comercioBorrado}, link = ${linkBorrado}`, comercioBorrado === 0 && linkBorrado === 0);
}

// Las pruebas que siguen entran a A solo con el código: se quitan las cuentas de Google de prueba.
await sql`DELETE FROM portal_usuarios WHERE comercio_id = 'barberia-guemes'`;

// ---------- Acciones de admin sin sesión ----------
const [{ n: comerciosAntes }] = await sql`SELECT count(*)::int AS n FROM comercios`;
for (const pagina of ["/portal/x", "/login", "/admin/clientes"]) {
  await accionForm("accionEliminarCliente", { id: "taller-alberdi" }, { pagina });
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM comercios`;
  registrar("anónimo", `borrar un cliente vía POST a ${pagina}`, "denegado", `comercios ${comerciosAntes} → ${n}`, n === comerciosAntes);
}
await accionForm("accionAgregarAdmin", { email: "atacante@ejemplo.test" });
let [{ n: adminsAtacante }] = await sql`SELECT count(*)::int AS n FROM admins WHERE email = 'atacante@ejemplo.test'`;
registrar("anónimo", "agregarse como admin", "denegado", `filas = ${adminsAtacante}`, adminsAtacante === 0);

// Los servicios que ve un cliente solo los cambia el equipo con sesión.
await accionForm("accionGuardarServicios", { id: "taller-alberdi", plan: "club" });
const servTaller = await uno(sql`SELECT tiene_resenas, tiene_loyalty FROM comercios WHERE id = 'taller-alberdi'`);
registrar("anónimo", "cambiar los servicios de un cliente", "denegado",
  `reseñas = ${servTaller.tiene_resenas}, club = ${servTaller.tiene_loyalty}`, servTaller.tiene_resenas === true && servTaller.tiene_loyalty === false);

await accionForm("accionEliminarCliente", { id: "taller-alberdi" }, {
  pagina: "/admin/clientes", cookie: "admin_session=123.falsa; admin_google_session=x.y",
});
const [{ n: comerciosDespues }] = await sql`SELECT count(*)::int AS n FROM comercios`;
registrar("cookies falsificadas", "borrar un cliente", "denegado", `comercios = ${comerciosDespues}`, comerciosDespues === comerciosAntes);

for (const [ruta, esperado] of [
  ["/admin", [307, 308]], ["/admin/clientes", [307, 308]], ["/api/admin/qr?slug=x", [401]],
  ["/api/places-search?q=pizza", [401]], ["/api/admin/hardware/qr-lote?lote=x", [401]],
]) {
  r = await fetch(BASE + ruta, { redirect: "manual" });
  registrar("anónimo", `GET ${ruta}`, esperado.join("/"), `HTTP ${r.status}`, esperado.includes(r.status));
}
for (const [headers, desc] of [[{}, "sin Authorization"], [{ Authorization: "Bearer adivinado" }, "Bearer incorrecto"]]) {
  r = await fetch(`${BASE}/api/cron/sync-google`, { headers });
  registrar("anónimo", `cron ${desc}`, "401", `HTTP ${r.status}`, r.status === 401);
}

// ---------- Límites de intentos ----------
const ipPortal = ipNueva();
let ultimo;
for (let i = 0; i < 21; i++) ultimo = (await fetch(`${BASE}/portal/e2e-bg7k2m4p`, { headers: { "x-real-ip": ipPortal } })).status;
registrar("anónimo", "21 visitas al portal desde la misma IP", "404 al pasar el límite", `último HTTP ${ultimo}`, ultimo === 404);

// ---------- Login del panel ----------
async function cookiePasswordValida() {
  const exp = String(Date.now() + 60 * 60 * 1000);
  const firma = crypto.createHmac("sha256", PASSWORD).update(`pw.${exp}`).digest("base64url");
  return `admin_session=${exp}.${firma}`;
}

if (MODO === "produccion") {
  r = await accionForm("accionLogin", { password: PASSWORD }, { pagina: "/login" });
  const destino = r.headers.get("location") ?? "";
  registrar("equipo", "entrar con la contraseña correcta en producción", "rechazado (solo Google)", destino, destino.includes("solo-google"));

  r = await fetch(`${BASE}/admin`, { redirect: "manual", headers: { cookie: await cookiePasswordValida() } });
  registrar("equipo", "abrir /admin con una cookie de contraseña VÁLIDA", "redirige a /login",
    `HTTP ${r.status} ${r.headers.get("location") ?? ""}`, [307, 308].includes(r.status));

  cuerpo = await (await fetch(`${BASE}/login`)).text();
  registrar("anónimo", "/login muestra campo de contraseña", "no", `¿aparece? ${cuerpo.includes('type="password"')}`, !cuerpo.includes('type="password"'));
} else {
  const ipLogin = ipNueva();
  const destinos = [];
  for (let i = 0; i < 11; i++) {
    r = await accionForm("accionLogin", { password: `mal-${i}` }, { pagina: "/login", ip: ipLogin });
    destinos.push(r.headers.get("location") ?? "");
  }
  registrar("anónimo", "11 contraseñas incorrectas desde la misma IP", "bloqueado", destinos.at(-1), destinos.at(-1).includes("limite"));

  r = await fetch(`${BASE}/admin`, { redirect: "manual", headers: { cookie: await cookiePasswordValida() } });
  registrar("equipo", "abrir /admin con cookie de contraseña válida (control positivo)", "200", `HTTP ${r.status}`, r.status === 200);
}

// ---------- Servicio web del pase de Apple ----------
// Apple llama a estos endpoints sin sesión de MetricsField: lo único que los
// protege es el token del pase. Un anónimo (o alguien con un token inventado)
// nunca tiene que poder anotar un celular, bajar un pase ni hacer escribir a
// la base. Valen con Apple configurado o sin configurar.
{
  const PT = "pass.com.metricsfield.loyalty";
  const SERIE = "00000000-0000-4000-8000-0000000000aa";
  const DISP = "dispositivoDePrueba0000000000000";
  const ipA = () => ({ "x-real-ip": ipNueva() });
  const cuerpoReg = JSON.stringify({ pushToken: "a".repeat(64) });
  const filasApple = async () => Number((await sql`SELECT count(*)::int AS n FROM apple_dispositivos WHERE dispositivo_id = ${DISP}`)[0].n);
  const sinExito = (st) => st >= 400 && st < 500;

  r = await fetch(`${BASE}/api/apple/v1/devices/${DISP}/registrations/${PT}/${SERIE}`, { method: "POST", headers: { ...ipA(), "content-type": "application/json" }, body: cuerpoReg });
  registrar("anónimo", "Apple: registrar un celular sin token", "rechazado, sin escribir", `HTTP ${r.status}, filas ${await filasApple()}`, sinExito(r.status) && (await filasApple()) === 0);

  r = await fetch(`${BASE}/api/apple/v1/devices/${DISP}/registrations/${PT}/${SERIE}`, {
    method: "POST", headers: { ...ipA(), "content-type": "application/json", authorization: `ApplePass ${crypto.randomBytes(32).toString("base64url")}` }, body: cuerpoReg,
  });
  registrar("anónimo", "Apple: registrar un celular con un token inventado", "rechazado, sin escribir", `HTTP ${r.status}, filas ${await filasApple()}`, sinExito(r.status) && (await filasApple()) === 0);

  r = await fetch(`${BASE}/api/apple/v1/devices/${DISP}/registrations/${PT}/${SERIE}`, { method: "DELETE", headers: ipA() });
  registrar("anónimo", "Apple: sacar un celular sin token", "rechazado", `HTTP ${r.status}`, sinExito(r.status));

  r = await fetch(`${BASE}/api/apple/v1/passes/${PT}/${SERIE}`, { headers: ipA() });
  registrar("anónimo", "Apple: pedir un pase sin token", "rechazado", `HTTP ${r.status}`, sinExito(r.status));

  r = await fetch(`${BASE}/api/apple/v1/passes/${PT}/${SERIE}`, { headers: { ...ipA(), authorization: `ApplePass ${crypto.randomBytes(32).toString("base64url")}` } });
  registrar("anónimo", "Apple: pedir un pase con un token inventado", "rechazado", `HTTP ${r.status}`, sinExito(r.status));

  r = await fetch(`${BASE}/api/apple/v1/devices/${DISP}/registrations/${PT}?passesUpdatedSince=1%27%20OR%201=1`, { headers: ipA() });
  registrar("anónimo", "Apple: listar pases de un celular desconocido, con basura en la marca", "sin datos ni error del servidor", `HTTP ${r.status}`, [204, 404].includes(r.status));

  r = await fetch(`${BASE}/api/apple/v1/log`, { method: "POST", headers: ipA(), body: "no es json" });
  registrar("anónimo", "Apple: el log acepta basura sin romperse", "200", `HTTP ${r.status}`, r.status === 200);
}

// ---------- Ajustes del club: avisos automáticos, campaña y cartel (migración 027) ----------
// Solo la dueña de A cambia los ajustes de A; ni su empleado ni otro código. El cartel para imprimir
// se ve solo con las credenciales de dueña del local. Va al final porque deja el programa de A en
// 1 sello por visita y sin bienvenida (para que entre una campaña).
{
  // Más arriba se borran las cuentas del portal de A (servicios por comercio): se vuelven a cargar, y queda
  // un solo premio activo de 8 sellos, así la meta es conocida.
  await sql`INSERT INTO portal_usuarios (comercio_id, email, rol) VALUES ('barberia-guemes', ${DUENA_A}, 'dueno'), ('barberia-guemes', ${EMPLEADO_A}, 'empleado')
            ON CONFLICT DO NOTHING`;
  await sql`UPDATE programas_loyalty SET puntos_bienvenida = 0, puntos_por_visita = 1, activo = true WHERE comercio_id = 'barberia-guemes'`;
  await sql`UPDATE beneficios SET activo = (id = 'ben-barberia-guemes') WHERE comercio_id = 'barberia-guemes'`;
  await sql`UPDATE beneficios SET costo_puntos = 8 WHERE id = 'ben-barberia-guemes'`;
  await sql`DELETE FROM club_ajustes WHERE comercio_id IN ('barberia-guemes', 'resto-nueva-cordoba')`;
  const ajustesA = async () => (await sql`SELECT aviso_sello, campania_codigo, campania_sellos FROM club_ajustes WHERE comercio_id = 'barberia-guemes'`)[0] ?? null;

  await accionArgs("accionGuardarAvisosAutoPortal", ["e2e-bg7k2m4p", "barberia-guemes", { avisoSello: true, avisoExtranamos: false }], { cookie: cookieEmpleadoA });
  registrar("empleado de A", "prender los avisos automáticos (es de la dueña)", "denegado", `fila = ${JSON.stringify(await ajustesA())}`, (await ajustesA()) === null);

  await accionArgs("accionGuardarCampaniaPortal", ["e2e-rn9x3c5v", "barberia-guemes", { codigo: "intrusa", sellos: "2", activa: true }]);
  registrar("código de B", "crear una campaña en el local de A", "denegado", `fila = ${JSON.stringify(await ajustesA())}`, (await ajustesA()) === null);

  await accionArgs("accionGuardarCampaniaPortal", ["e2e-bg7k2m4p", "barberia-guemes", { codigo: "instagram", sellos: "8", activa: true }], { cookie: cookieDuenaA });
  registrar("dueña de A", "una campaña que haría nacer la tarjeta completa", "rechazada", `fila = ${JSON.stringify(await ajustesA())}`, (await ajustesA()) === null);

  await accionArgs("accionGuardarCampaniaPortal", ["e2e-bg7k2m4p", "barberia-guemes", { codigo: "instagram", sellos: "2", activa: true }], { cookie: cookieDuenaA });
  const conCampania = await ajustesA();
  registrar("dueña de A", "crear la campaña de su local (control positivo)", "guardada", `fila = ${JSON.stringify(conCampania)}`, conCampania?.campania_codigo === "instagram" && Number(conCampania?.campania_sellos) === 2);

  const verCartel = (codigo, comercioId, cookie) => fetch(`${BASE}/portal/${codigo}/cartel/${comercioId}`, { headers: { "x-real-ip": ipNueva(), ...(cookie ? { cookie } : {}) } });
  r = await verCartel("e2e-bg7k2m4p", "barberia-guemes", cookieDuenaA);
  registrar("dueña de A", "abrir el cartel para imprimir de su local (control positivo)", "200", `HTTP ${r.status}`, r.status === 200);
  r = await verCartel("e2e-bg7k2m4p", "barberia-guemes", cookieEmpleadoA);
  registrar("empleado de A", "abrir el cartel para imprimir (es de la dueña)", "404", `HTTP ${r.status}`, r.status === 404);
  r = await verCartel("e2e-rn9x3c5v", "barberia-guemes");
  registrar("código de B", "abrir el cartel del local de A", "404", `HTTP ${r.status}`, r.status === 404);

  // ---------- Premio intermedio (migración 028) ----------
  // La dueña lo arma en el constructor; la Caja lo entrega SIN descontar sellos y una sola vez por vuelta
  // de tarjeta: vuelve a estar disponible recién después de canjear el premio final.
  await sql`DELETE FROM membresias WHERE id = 'mem-int-a'`;
  await sql`DELETE FROM clientes_finales WHERE id = 'cf-int'`;
  await accionArgs("accionGuardarTarjetaPortal", ["e2e-bg7k2m4p", "barberia-guemes", {
    color: "#10131a", icono: "estrella", premio: "Café", sellosMeta: "8", sellosBienvenida: "0", intermedio: "20 off", sellosIntermedio: "9",
  }], { cookie: cookieDuenaA });
  const intermedioDe = async () => (await sql`SELECT id, costo_puntos FROM beneficios WHERE comercio_id = 'barberia-guemes' AND intermedio AND activo`)[0] ?? null;
  registrar("dueña de A", "premio intermedio a más sellos que el premio final", "rechazado", `intermedio = ${JSON.stringify(await intermedioDe())}`, (await intermedioDe()) === null);
  await accionArgs("accionGuardarTarjetaPortal", ["e2e-bg7k2m4p", "barberia-guemes", {
    color: "#10131a", icono: "estrella", premio: "Café", sellosMeta: "8", sellosBienvenida: "0", intermedio: "20 off", sellosIntermedio: "3",
  }], { cookie: cookieDuenaA });
  const inter = await intermedioDe();
  registrar("dueña de A", "armar un premio intermedio a los 3 sellos (control positivo)", "guardado", `intermedio = ${JSON.stringify(inter)}`, Number(inter?.costo_puntos) === 3);

  if (inter) {
    const finalA = (await sql`SELECT id FROM beneficios WHERE comercio_id = 'barberia-guemes' AND NOT intermedio AND activo ORDER BY costo_puntos LIMIT 1`)[0].id;
    await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES ('cf-int', '3510000099', 'Inter')`;
    await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES ('mem-int-a', 'cf-int', 'barberia-guemes')`;
    await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave) VALUES ('mem-int-a', 5, 'ajuste_manual', 'prueba-int-1')`;
    const entregar = (beneficioId) => accionArgs("accionEntregarPremioPortal", ["e2e-bg7k2m4p", "barberia-guemes", "mem-int-a", beneficioId, crypto.randomUUID()], { cookie: cookieEmpleadoA });
    const canjesInter = async () => Number((await uno(sql`SELECT count(*)::int AS n FROM canjes WHERE membresia_id = 'mem-int-a' AND beneficio_id = ${inter.id} AND validado`)).n);

    await entregar(inter.id);
    registrar("empleado de A", "entregar el premio intermedio con 5 sellos", "se entrega sin descontar", `canjes = ${await canjesInter()}, saldo = ${await saldoDe("mem-int-a")}`,
      (await canjesInter()) === 1 && (await saldoDe("mem-int-a")) === 5);
    await entregar(inter.id);
    registrar("empleado de A", "entregar el mismo intermedio otra vez en la misma vuelta", "rechazado", `canjes = ${await canjesInter()}`, (await canjesInter()) === 1);

    await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave) VALUES ('mem-int-a', 3, 'ajuste_manual', 'prueba-int-2')`;
    await entregar(finalA);
    registrar("empleado de A", "entregar el premio final con 8 sellos", "descuenta los 8", `saldo = ${await saldoDe("mem-int-a")}`, (await saldoDe("mem-int-a")) === 0);

    // Lo de recién pasa a ayer (el orden entre canjes se mantiene) para no chocar con el tope de 2 premios por día.
    await sql`UPDATE canjes SET validado_en = validado_en - interval '1 day' WHERE membresia_id = 'mem-int-a'`;
    await entregar(inter.id);
    registrar("empleado de A", "entregar el intermedio sin llegar a sus sellos (vuelta nueva, saldo 0)", "rechazado", `canjes = ${await canjesInter()}`, (await canjesInter()) === 1);
    await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave) VALUES ('mem-int-a', 3, 'ajuste_manual', 'prueba-int-3')`;
    await entregar(inter.id);
    registrar("empleado de A", "entregar el intermedio en la vuelta nueva", "se entrega otra vez, sin descontar", `canjes = ${await canjesInter()}, saldo = ${await saldoDe("mem-int-a")}`,
      (await canjesInter()) === 2 && (await saldoDe("mem-int-a")) === 3);

    await sql`DELETE FROM membresias WHERE id = 'mem-int-a'`;
    await sql`DELETE FROM clientes_finales WHERE id = 'cf-int'`;
  }
  await sql`DELETE FROM beneficios WHERE comercio_id = 'barberia-guemes' AND intermedio`;

  // ---------- Canje con código: mismos topes que con QR y nada de premios pausados ----------
  {
    const finalId = (await sql`SELECT id FROM beneficios WHERE comercio_id = 'barberia-guemes' AND activo ORDER BY costo_puntos LIMIT 1`)[0].id;
    await sql`DELETE FROM membresias WHERE id = 'mem-tope-a'`;
    await sql`DELETE FROM clientes_finales WHERE id = 'cf-tope'`;
    await sql`DELETE FROM canjes WHERE id IN ('OK0001', 'TOPE01', 'PAUS01')`;
    // Los rechazos de pruebas anteriores frenarían el canje por "demasiados códigos inválidos" y estos casos
    // pasarían por el motivo equivocado.
    await sql`DELETE FROM eventos_loyalty WHERE comercio_id = 'barberia-guemes' AND tipo = 'canje_rechazado'`;
    await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES ('cf-tope', '3510000098', 'Tope')`;
    await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES ('mem-tope-a', 'cf-tope', 'barberia-guemes')`;
    await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave) VALUES ('mem-tope-a', 100, 'ajuste_manual', 'prueba-tope-1')`;
    const codigoCanje = (id) => sql`INSERT INTO canjes (id, membresia_id, beneficio_id, comercio_id, costo_puntos, expira_en)
      VALUES (${id}, 'mem-tope-a', ${finalId}, 'barberia-guemes', 8, now() + interval '10 minutes')`;
    const validar = (id) => accionArgs("accionValidarCanjePortal", ["e2e-bg7k2m4p", "barberia-guemes", id], { cookie: cookieEmpleadoA });
    const validado = async (id) => Boolean((await uno(sql`SELECT validado FROM canjes WHERE id = ${id}`)).validado);

    await codigoCanje("OK0001");
    await validar("OK0001");
    registrar("empleado de A", "validar un código de canje (control positivo)", "validado", `validado = ${await validado("OK0001")}, saldo = ${await saldoDe("mem-tope-a")}`,
      (await validado("OK0001")) && (await saldoDe("mem-tope-a")) === 92);
    await accionArgs("accionEntregarPremioPortal", ["e2e-bg7k2m4p", "barberia-guemes", "mem-tope-a", finalId, crypto.randomUUID()], { cookie: cookieEmpleadoA });
    await codigoCanje("TOPE01");
    await validar("TOPE01");
    registrar("empleado de A", "tercer premio del día con código (el tope es 2, como con QR)", "rechazado", `validado = ${await validado("TOPE01")}, saldo = ${await saldoDe("mem-tope-a")}`,
      !(await validado("TOPE01")) && (await saldoDe("mem-tope-a")) === 84);

    await sql`UPDATE canjes SET validado_en = validado_en - interval '1 day' WHERE membresia_id = 'mem-tope-a' AND validado`;
    await sql`UPDATE beneficios SET activo = FALSE WHERE id = ${finalId}`;
    await codigoCanje("PAUS01");
    await validar("PAUS01");
    registrar("empleado de A", "validar el código de un premio que el dueño pausó", "rechazado", `validado = ${await validado("PAUS01")}, saldo = ${await saldoDe("mem-tope-a")}`,
      !(await validado("PAUS01")) && (await saldoDe("mem-tope-a")) === 84);
    await sql`UPDATE beneficios SET activo = TRUE WHERE id = ${finalId}`;

    await sql`DELETE FROM membresias WHERE id = 'mem-tope-a'`;
    await sql`DELETE FROM clientes_finales WHERE id = 'cf-tope'`;
  }

  // El script corre dos veces sobre la misma base (preview y producción): se deja A como estaba antes de
  // este bloque, sin cuentas de Google, o las pruebas "solo con el código" de la segunda vuelta fallan.
  await sql`DELETE FROM portal_usuarios WHERE comercio_id = 'barberia-guemes'`;
  await sql`DELETE FROM club_ajustes WHERE comercio_id IN ('barberia-guemes', 'resto-nueva-cordoba')`;
}

// ---------- Reporte ----------
await sql.end();
const fallas = resultados.filter((x) => !x.ok);
for (const x of resultados) {
  console.log(`${x.ok ? "✔" : "✘"} [${x.identidad}] ${x.intento} — esperado: ${x.esperado} · real: ${x.real}`);
}
console.log(`\n${resultados.length - fallas.length}/${resultados.length} OK (modo ${MODO})`);
process.exit(fallas.length > 0 ? 1 : 0);
