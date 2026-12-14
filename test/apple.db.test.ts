import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contraste } from "@/lib/loyalty-color";
import { COLOR_PREMIO_LISTO } from "@/lib/loyalty-sellos";
import { NextRequest } from "next/server";
import JSZip from "jszip";
import sharp from "sharp";
import { PASS_TYPE_PRUEBA, iniciarApnsFalso, usarAppleDePrueba } from "./helpers/apple-pruebas";

// El circuito completo del pase de Apple contra un Postgres REAL: el celular se
// registra, la Caja suma un sello, Apple recibe el aviso y el pase que vuelve a
// pedir ya trae el sello. No corre en la verificación común porque necesita una
// base: se activa con TEST_DATABASE_URL apuntando a una base de prueba con
// db/schema.sql y db/seed.sql cargados. NUNCA la apuntes a producción.

const URL = process.env.TEST_DATABASE_URL;
const BASE = "https://app.test.local";

describe.skipIf(!URL)("Pase de Apple que se actualiza solo (base real)", () => {
  // Comercios PROPIOS de este archivo (con sufijo único), no los del seed: otros archivos de prueba que corren en
  // paralelo usan barberia-guemes / resto-nueva-cordoba y les cambian programa, premios y saldos, lo que hacía
  // fallar acá tres pruebas distintas en cada corrida.
  const sufijo = Math.random().toString(36).slice(2, 8);
  const A = `zz-ap-${sufijo}-a`;
  const B = `zz-ap-${sufijo}-b`;
  const dispositivo = `dev${sufijo}`.padEnd(32, "0");
  const dispositivoB = `devb${sufijo}`.padEnd(32, "0");
  const tokenPush = "a".repeat(64);
  const tokenPushB = "a1".repeat(32);
  const tokenMuerto = "b".repeat(64);

  let sql: typeof import("@/lib/sql").sql;
  let L: typeof import("@/lib/db/loyalty");
  let D: typeof import("@/lib/db/apple");
  let S: typeof import("@/lib/wallet/apple-servicio");
  let AV: typeof import("@/lib/wallet/apple-aviso");
  let PA: typeof import("@/lib/wallet/pase-apple");
  let rutaRegistro: typeof import("@/app/api/apple/v1/devices/[dispositivo]/registrations/[passType]/[serial]/route");
  let rutaLista: typeof import("@/app/api/apple/v1/devices/[dispositivo]/registrations/[passType]/route");
  let rutaPase: typeof import("@/app/api/apple/v1/passes/[passType]/[serial]/route");
  let rutaLog: typeof import("@/app/api/apple/v1/log/route");
  let apns: Awaited<ReturnType<typeof iniciarApnsFalso>>;
  let restaurarApple: () => void;
  let mem: string;
  let memB: string;
  const cf: string[] = [];
  const benef: string[] = [];
  const entorno: Record<string, string | undefined> = {};

  async function crearComercio(id: string, loyalty: boolean) {
    await sql`
      INSERT INTO comercios (id, codigo_acceso, nombre, rubro, zona, plan, estado, contacto, google_review_url, busqueda_clave, fee, tono_marca, fecha_alta, tiene_loyalty)
      VALUES (${id}, ${`cod-${id}`}, ${`Local ${id}`}, 'Restaurante / Bar', 'Nueva Córdoba', 'Premium', 'activo', '', '', ${id}, 0, 'cercano', '2026-01-01', ${loyalty})
    `;
  }

  async function crearSocio(comercio: string, etiqueta: string, tel: string) {
    const c = `cf-ap-${sufijo}-${etiqueta}`;
    const m = `mb-ap-${sufijo}-${etiqueta}`;
    await sql`INSERT INTO clientes_finales (id, telefono, nombre) VALUES (${c}, ${tel}, ${`Socio ${etiqueta}`})`;
    await sql`INSERT INTO membresias (id, cliente_final_id, comercio_id) VALUES (${m}, ${c}, ${comercio})`;
    cf.push(c);
    return m;
  }

  const auth = (serial: string) => ({ authorization: `ApplePass ${S.tokenPaseApple(serial)}` });
  const url = (ruta: string) => `${BASE}/api/apple/v1${ruta}`;
  const ctxRegistro = (d: string, pt: string, serial: string) => ({ params: Promise.resolve({ dispositivo: d, passType: pt, serial }) });

  const registrar = (d: string, serial: string, pushToken: unknown, headers: Record<string, string> = auth(serial), pt = PASS_TYPE_PRUEBA) =>
    rutaRegistro.POST(
      new NextRequest(url(`/devices/${d}/registrations/${pt}/${serial}`), { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ pushToken }) }),
      ctxRegistro(d, pt, serial),
    );
  const listar = (d: string, desde?: string, pt = PASS_TYPE_PRUEBA) =>
    rutaLista.GET(new NextRequest(url(`/devices/${d}/registrations/${pt}${desde ? `?passesUpdatedSince=${desde}` : ""}`)), {
      params: Promise.resolve({ dispositivo: d, passType: pt }),
    });
  const pedirPase = (serial: string, headers: Record<string, string> = auth(serial), pt = PASS_TYPE_PRUEBA) =>
    rutaPase.GET(new NextRequest(url(`/passes/${pt}/${serial}`), { headers }), { params: Promise.resolve({ passType: pt, serial }) });
  const passJson = async (r: Response) => {
    const zip = await JSZip.loadAsync(Buffer.from(await r.arrayBuffer()));
    return { zip, pass: JSON.parse(await zip.file("pass.json")!.async("string")) as Record<string, any> };
  };
  const esperarMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const aqui = () => ({ host: apns.host, ca: apns.ca });

  beforeAll(async () => {
    for (const k of ["DATABASE_URL", "LOYALTY_ENABLED", "LOYALTY_PII_KEY", "NEXT_PUBLIC_BASE_URL"]) entorno[k] = process.env[k];
    process.env.DATABASE_URL = URL;
    process.env.LOYALTY_ENABLED = "true";
    process.env.LOYALTY_PII_KEY = "clave-de-prueba-del-pase-de-apple";
    process.env.NEXT_PUBLIC_BASE_URL = BASE;
    restaurarApple = usarAppleDePrueba();
    apns = await iniciarApnsFalso();
    ({ sql } = await import("@/lib/sql"));
    L = await import("@/lib/db/loyalty");
    D = await import("@/lib/db/apple");
    S = await import("@/lib/wallet/apple-servicio");
    AV = await import("@/lib/wallet/apple-aviso");
    PA = await import("@/lib/wallet/pase-apple");
    rutaRegistro = await import("@/app/api/apple/v1/devices/[dispositivo]/registrations/[passType]/[serial]/route");
    rutaLista = await import("@/app/api/apple/v1/devices/[dispositivo]/registrations/[passType]/route");
    rutaPase = await import("@/app/api/apple/v1/passes/[passType]/[serial]/route");
    rutaLog = await import("@/app/api/apple/v1/log/route");

    // El comercio A con el club prendido, color y un premio de 8 sellos.
    await crearComercio(A, true);
    await crearComercio(B, true);
    await L.guardarProgramaLoyalty(A, { puntosBienvenida: 0, puntosPorVisita: 1, activo: true, colorMarca: "#0f766e", iconoSello: "taza" });
    await L.crearBeneficio(A, "Café gratis", 8);
    benef.push(...(await L.getBeneficios(A)).map((b) => b.id));
    mem = await crearSocio(A, "a1", `35160${Math.floor(10000 + Math.random() * 89999)}`);
    memB = await crearSocio(B, "b1", `35161${Math.floor(10000 + Math.random() * 89999)}`);
  });

  afterAll(async () => {
    if (!sql) return;
    for (const c of cf) await sql`DELETE FROM clientes_finales WHERE id = ${c}`;
    await sql`DELETE FROM apple_dispositivos WHERE dispositivo_id IN (${dispositivo}, ${dispositivoB})`;
    // Borrar los comercios propios arrastra programa, premios y membresías (ON DELETE CASCADE).
    for (const c of [A, B]) await sql`DELETE FROM comercios WHERE id = ${c}`;
    await sql.end({ timeout: 2 });
    restaurarApple?.();
    for (const [k, v] of Object.entries(entorno)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await apns?.cerrar();
  });

  describe("registro del celular", () => {
    it("rechaza sin token, con token de otra tarjeta y con token alterado", async () => {
      expect((await registrar(dispositivo, mem, tokenPush, {})).status).toBe(401);
      expect((await registrar(dispositivo, mem, tokenPush, auth(memB))).status).toBe(401);
      expect((await registrar(dispositivo, mem, tokenPush, { authorization: `ApplePass ${S.tokenPaseApple(mem)}x` })).status).toBe(401);
      expect(await D.estaRegistradoEnApple(dispositivo, mem)).toBe(false);
    });

    it("rechaza otro Pass Type ID, un push token que no es hexadecimal y un serial que no existe", async () => {
      expect((await registrar(dispositivo, mem, tokenPush, auth(mem), "pass.com.ajeno")).status).toBe(404);
      expect((await registrar(dispositivo, mem, "no-es-hex", auth(mem))).status).toBe(400);
      const fantasma = "00000000-0000-0000-0000-000000000000";
      expect((await registrar(dispositivo, fantasma, tokenPush, auth(fantasma))).status).toBe(404);
    });

    it("registra: 201 la primera vez y 200 si ya estaba", async () => {
      expect((await registrar(dispositivo, mem, tokenPush)).status).toBe(201);
      expect((await registrar(dispositivo, mem, tokenPush)).status).toBe(200);
      expect(await D.estaRegistradoEnApple(dispositivo, mem)).toBe(true);
    });

    it("el celular registrado en una tarjeta no aparece en la de otro comercio", async () => {
      expect(await D.estaRegistradoEnApple(dispositivo, memB)).toBe(false);
    });
  });

  describe("qué pases cambiaron", () => {
    it("lista la tarjeta registrada y devuelve la marca; con esa marca ya no hay novedades", async () => {
      const r = await listar(dispositivo);
      expect(r.status).toBe(200);
      const cuerpo = await r.json();
      expect(cuerpo.serialNumbers).toEqual([mem]);
      expect((await listar(dispositivo, cuerpo.lastUpdated)).status).toBe(204);
    });

    it("vuelve a listarla cuando cambia", async () => {
      const antes = (await (await listar(dispositivo)).json()).lastUpdated as string;
      await esperarMs(15);
      await D.marcarPaseAppleActualizado(mem);
      const r = await listar(dispositivo, antes);
      expect(r.status).toBe(200);
      expect(Number((await r.json()).lastUpdated)).toBeGreaterThan(Number(antes));
    });

    it("un celular desconocido no recibe nada, y un Pass Type ID ajeno es 404", async () => {
      expect((await listar(`otro${sufijo}`.padEnd(32, "0"))).status).toBe(204);
      expect((await listar(dispositivo, undefined, "pass.com.ajeno")).status).toBe(404);
    });

    it("ignora una marca con basura en vez de tirar un error", async () => {
      expect((await listar(dispositivo, "1%20OR%201=1")).status).toBe(200);
    });
  });

  describe("el pase actualizado", () => {
    it("lo entrega con el token de ESA tarjeta y lleva los datos de hoy", async () => {
      const r = await pedirPase(mem);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toBe("application/vnd.apple.pkpass");
      expect(r.headers.get("last-modified")).toBeTruthy();
      const { zip, pass } = await passJson(r);
      expect(pass.serialNumber).toBe(mem);
      expect(pass.webServiceURL).toBe(`${BASE}/api/apple`);
      expect(pass.authenticationToken).toBe(S.tokenPaseApple(mem));
      expect(pass.backgroundColor).toBe("rgb(15, 118, 110)");
      // El premio y cuánto falta van dibujados en la imagen (con Montserrat): no hay campos a la vista.
      expect(pass.storeCard.headerFields).toBeUndefined();
      expect(pass.storeCard.secondaryFields).toBeUndefined();
      expect(pass.storeCard.auxiliaryFields).toBeUndefined();
      expect(pass.storeCard.backFields[0]).toMatchObject({ key: "progreso", label: "SELLOS", value: "0 / 8" });
      expect(Object.keys(zip.files)).toContain("strip.png");
      // La imagen sale en las tres densidades, con la proporción que Apple muestra sin recortar.
      for (const [archivo, ancho, alto] of [["strip.png", 375, 144], ["strip@2x.png", 750, 288], ["strip@3x.png", 1125, 432]] as const) {
        const meta = await sharp(await zip.file(archivo)!.async("nodebuffer")).metadata();
        expect([archivo, meta.width, meta.height]).toEqual([archivo, ancho, alto]);
      }
    });

    it("no entrega el pase de otra tarjeta ni sin token", async () => {
      expect((await pedirPase(mem, auth(memB))).status).toBe(401);
      expect((await pedirPase(mem, {})).status).toBe(401);
      expect((await pedirPase(mem, auth(mem), "pass.com.ajeno")).status).toBe(404);
    });

    it("responde 304 si no cambió desde lo último que bajó el celular", async () => {
      const futuro = new Date(Date.now() + 60_000).toUTCString();
      expect((await pedirPase(mem, { ...auth(mem), "if-modified-since": futuro })).status).toBe(304);
      expect((await pedirPase(mem, { ...auth(mem), "if-modified-since": "ayer" })).status).toBe(200);
    });

    it("cuando la Caja suma un sello, el pase que se vuelve a pedir ya lo trae", async () => {
      const r = await L.acreditarSellosCaja({ comercioId: A, membresiaId: mem, sellos: 2, puntosPorVisita: 1, clave: `ap-${sufijo}-1`, actor: "cajero@local.com" });
      expect(r.ok).toBe(true);
      const { pass } = await passJson(await pedirPase(mem));
      expect(pass.storeCard.backFields[0]).toMatchObject({ key: "progreso", value: "2 / 8" });
      expect(pass.storeCard.backFields[0].changeMessage).toContain("%@");
    });

    it("tarjeta completa: lo dice y deja de contar sellos faltantes", async () => {
      // La Caja tiene tope diario por socio: para llegar a la meta se carga el resto como ajuste.
      await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave) VALUES (${mem}, 6, 'ajuste_manual', ${`ap-${sufijo}-resto`})`;
      const { pass } = await passJson(await pedirPase(mem));
      expect(pass.storeCard.backFields[0]).toMatchObject({ key: "progreso", value: "8 / 8" });
      // Al completar, el pase se pone verde sea cual sea el color del local (antes era rgb(15, 118, 110)).
      expect(pass.backgroundColor).toBe("rgb(21, 128, 61)");
      // El texto es la tinta tonal del verde (casi blanco teñido), no blanco puro: lo que importa es que se lea.
      const [r, g, b] = (/rgb\((\d+), (\d+), (\d+)\)/.exec(pass.foregroundColor) ?? []).slice(1).map(Number);
      const hex = "#" + [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("");
      expect(contraste(hex, COLOR_PREMIO_LISTO)).toBeGreaterThanOrEqual(4.5);
      expect(pass.foregroundColor).not.toBe("rgb(15, 118, 110)");
    });

    it("al gastar el premio el saldo baja y el pase vuelve al color del local", async () => {
      await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave) VALUES (${mem}, -8, 'canje', ${`ap-${sufijo}-gasto-verde`})`;
      expect((await passJson(await pedirPase(mem))).pass.backgroundColor).toBe("rgb(15, 118, 110)");
      // se devuelve el saldo para no alterar las pruebas que siguen
      await sql`INSERT INTO movimientos_puntos (membresia_id, delta, motivo, idem_clave) VALUES (${mem}, 8, 'ajuste_manual', ${`ap-${sufijo}-devuelve-verde`})`;
    });

    it("con un premio de más de 12 sellos, el pase muestra una barra hacia el premio en vez de casilleros", async () => {
      await sql`UPDATE beneficios SET activo = false WHERE id = ${benef[0]}`;
      await L.crearBeneficio(A, "Premio caro", 500);
      const caro = (await L.getBeneficios(A)).find((b) => b.nombre === "Premio caro")!;
      benef.push(caro.id);
      try {
        const { zip, pass } = await passJson(await pedirPase(mem));
        expect(Object.keys(zip.files)).toContain("strip.png");
        expect(pass.storeCard.backFields[0]).toMatchObject({ key: "progreso", label: "PUNTOS", value: "8" });
        expect(pass.storeCard.secondaryFields).toBeUndefined();
        expect(pass.storeCard.auxiliaryFields).toBeUndefined();
        const meta = await sharp(await zip.file("strip@3x.png")!.async("nodebuffer")).metadata();
        expect([meta.width, meta.height]).toEqual([1125, 432]);
      } finally {
        await sql`DELETE FROM beneficios WHERE id = ${caro.id}`;
        await sql`UPDATE beneficios SET activo = true WHERE id = ${benef[0]}`;
      }
    });

    it("con las coordenadas del local el pase avisa al pasar cerca; con una geocodificación fallida (0,0), no", async () => {
      const antes = (await sql`SELECT lat, lng FROM comercios WHERE id = ${A}`)[0];
      try {
        await sql`UPDATE comercios SET lat = -31.4201, lng = -64.1888 WHERE id = ${A}`;
        const { pass } = await passJson(await pedirPase(mem));
        expect(pass.locations).toHaveLength(1);
        expect(pass.locations[0]).toMatchObject({ latitude: -31.4201, longitude: -64.1888 });
        expect(pass.locations[0].relevantText).toMatch(/Estás cerca de|Tu premio te espera/);
        expect(String(pass.locations[0].relevantText).length).toBeLessThanOrEqual(100);
        await sql`UPDATE comercios SET lat = 0, lng = 0 WHERE id = ${A}`;
        expect((await passJson(await pedirPase(mem))).pass.locations).toBeUndefined();
        await sql`UPDATE comercios SET lat = NULL, lng = NULL WHERE id = ${A}`;
        expect((await passJson(await pedirPase(mem))).pass.locations).toBeUndefined();
      } finally {
        await sql`UPDATE comercios SET lat = ${antes.lat}, lng = ${antes.lng} WHERE id = ${A}`;
      }
    });

    it("sin ningún premio cargado, el pase sale con el formato simple (sin tira)", async () => {
      await sql`UPDATE beneficios SET activo = false WHERE id = ${benef[0]}`;
      try {
        const { zip, pass } = await passJson(await pedirPase(mem));
        expect(Object.keys(zip.files)).not.toContain("strip.png");
        expect(pass.storeCard.primaryFields[0]).toMatchObject({ key: "cliente" });
      } finally {
        await sql`UPDATE beneficios SET activo = true WHERE id = ${benef[0]}`;
      }
    });

    it("si el club se apaga, el servicio deja de entregar pases", async () => {
      process.env.LOYALTY_ENABLED = "false";
      try {
        expect((await pedirPase(mem)).status).toBe(404);
      } finally {
        process.env.LOYALTY_ENABLED = "true";
      }
    });
  });

  describe("el aviso a Apple", () => {
    it("un cambio de saldo marca el pase y avisa al celular registrado", async () => {
      apns.recibidos.length = 0;
      const antes = (await D.marcaPaseApple(mem))!;
      await esperarMs(15);
      await AV.avisarSaldoAApple(mem, aqui());
      expect((await D.marcaPaseApple(mem))!).toBeGreaterThan(antes);
      expect(apns.recibidos.map((p) => p.token)).toEqual([tokenPush]);
      expect(apns.recibidos[0]).toMatchObject({ topic: PASS_TYPE_PRUEBA, cuerpo: "{}" });
    });

    it("un cambio de diseño avisa a los celulares de ese comercio y a nadie más", async () => {
      expect((await registrar(dispositivoB, memB, tokenPushB)).status).toBe(201);
      apns.recibidos.length = 0;
      await AV.avisarDisenoAApple(A, aqui());
      expect(apns.recibidos.map((p) => p.token)).toEqual([tokenPush]);
      expect(await D.marcaPaseApple(memB)).not.toBeNull();
    });

    it("olvida el celular que Apple dice que ya no existe", async () => {
      const muerto = `muerto${sufijo}`.padEnd(32, "0");
      await sql`INSERT INTO apple_dispositivos (dispositivo_id, push_token) VALUES (${muerto}, ${tokenMuerto})`;
      await sql`INSERT INTO apple_registros (dispositivo_id, membresia_id) VALUES (${muerto}, ${mem})`;
      await AV.avisarSaldoAApple(mem, aqui());
      expect((await sql`SELECT 1 FROM apple_dispositivos WHERE dispositivo_id = ${muerto}`).length).toBe(0);
      expect(await D.estaRegistradoEnApple(muerto, mem)).toBe(false);
      expect(await D.estaRegistradoEnApple(dispositivo, mem)).toBe(true);
    });

    it("si APNs no responde, el aviso no tira ni frena la operación", async () => {
      await expect(AV.avisarSaldoAApple(mem, { host: "127.0.0.1:1", ca: apns.ca, timeoutMs: 1000 })).resolves.toBeUndefined();
    });

    it("sin credenciales de Apple no hace nada", async () => {
      const cert = process.env.APPLE_PASS_CERT;
      delete process.env.APPLE_PASS_CERT;
      apns.recibidos.length = 0;
      try {
        await AV.avisarSaldoAApple(mem, aqui());
      } finally {
        process.env.APPLE_PASS_CERT = cert;
      }
      expect(apns.recibidos).toHaveLength(0);
    });
  });

  describe("baja y borrado", () => {
    it("el celular puede sacar su tarjeta, pero solo con el token", async () => {
      const sin = await rutaRegistro.DELETE(new NextRequest(url(`/devices/${dispositivo}/registrations/${PASS_TYPE_PRUEBA}/${mem}`), { method: "DELETE" }), ctxRegistro(dispositivo, PASS_TYPE_PRUEBA, mem));
      expect(sin.status).toBe(401);
      expect(await D.estaRegistradoEnApple(dispositivo, mem)).toBe(true);
      const con = await rutaRegistro.DELETE(new NextRequest(url(`/devices/${dispositivo}/registrations/${PASS_TYPE_PRUEBA}/${mem}`), { method: "DELETE", headers: auth(mem) }), ctxRegistro(dispositivo, PASS_TYPE_PRUEBA, mem));
      expect(con.status).toBe(200);
      expect(await D.estaRegistradoEnApple(dispositivo, mem)).toBe(false);
      expect((await sql`SELECT 1 FROM apple_dispositivos WHERE dispositivo_id = ${dispositivo}`).length).toBe(0);
    });

    it("si el socio borra su tarjeta, se van también sus registros", async () => {
      expect(await D.estaRegistradoEnApple(dispositivoB, memB)).toBe(true);
      await sql`DELETE FROM clientes_finales WHERE id = ${`cf-ap-${sufijo}-b1`}`;
      expect(await D.estaRegistradoEnApple(dispositivoB, memB)).toBe(false);
    });
  });

  it("el log de Apple acepta basura sin romperse", async () => {
    const ok = await rutaLog.POST(new NextRequest(url("/log"), { method: "POST", body: JSON.stringify({ logs: ["error de prueba"] }) }));
    expect(ok.status).toBe(200);
    const raro = await rutaLog.POST(new NextRequest(url("/log"), { method: "POST", body: "esto no es json" }));
    expect(raro.status).toBe(200);
  });
});
