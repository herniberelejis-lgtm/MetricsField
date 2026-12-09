import { beforeEach, describe, expect, it } from "vitest";
import { PAGINA_CONFIG, abrirConClave, protegerChip, verificarProteccion, type TipoChip } from "@/lib/chip-protocolo";
import { credencialesDeChip, planProteccion } from "@/lib/chip";
import { NtagSimulado } from "./helpers/ntag-simulado";

// El blindaje de los chips contra un NTAG simulado con lo que dice la hoja de datos de NXP. Si esto se pone
// en rojo, un chip podría quedar a medias, con datos pisados o sin protección real. NO reemplaza probar con
// chips físicos de descarte: es nuestra lectura de la hoja de datos.

const UID = "04a1b2c3d4e5f6";
const TIPOS: TipoChip[] = ["ntag213", "ntag215", "ntag216"];
let cred: { pwd: string; pack: string };

beforeEach(() => {
  process.env.CHIP_SECRET = "22".repeat(32);
  cred = credencialesDeChip(UID);
});

describe.each(TIPOS)("protegerChip en %s virgen", (tipo) => {
  it("lo deja con escritura protegida y lectura libre", async () => {
    const chip = new NtagSimulado(tipo);
    expect(await protegerChip(chip.transceive, { tipo, ...cred })).toEqual({ ok: true, estado: "protegido" });
    expect(chip.auth0).toBe(0x04);
    expect(chip.pwd).toBe(cred.pwd);
    expect(chip.pack).toBe(cred.pack);
    expect(chip.authlim).toBe(7);
    expect(chip.prot).toBe(false); // PROT=0: la contraseña se pide solo para ESCRIBIR
    expect(chip.cfglck).toBe(false); // se puede volver a configurar con la clave (por ejemplo, para cambiar el dominio)
  });

  it("escribir sin clave se rechaza y con la clave anda; leer es siempre libre", async () => {
    const chip = new NtagSimulado(tipo);
    await protegerChip(chip.transceive, { tipo, ...cred });
    chip.reiniciar();
    await expect(chip.transceive(Uint8Array.of(0xa2, 4, 1, 2, 3, 4))).rejects.toThrow("NAK");
    await expect(chip.transceive(Uint8Array.of(0x30, 4))).resolves.toHaveLength(16);
    expect(await abrirConClave(chip.transceive, cred)).toEqual({ ok: true, estado: "verificado" });
    await expect(chip.transceive(Uint8Array.of(0xa2, 4, 1, 2, 3, 4))).resolves.toBeDefined();
    expect(chip.hex(4)).toBe("01020304");
  });

  it("no pisa los datos del chip ni los bits de configuración que no le tocan", async () => {
    const chip = new NtagSimulado(tipo);
    const mirrorAntes = chip.paginas[PAGINA_CONFIG[tipo]][0];
    const datosAntes = Array.from({ length: PAGINA_CONFIG[tipo] - 4 }, (_, i) => chip.hex(4 + i));
    await protegerChip(chip.transceive, { tipo, ...cred });
    expect(chip.paginas[PAGINA_CONFIG[tipo]][0]).toBe(mirrorAntes); // en 215/216: 0x04, modulación fuerte
    expect(chip.paginas[PAGINA_CONFIG[tipo] + 1][1]).toBe(0x05); // VCTID de fábrica
    expect(Array.from({ length: PAGINA_CONFIG[tipo] - 4 }, (_, i) => chip.hex(4 + i))).toEqual(datosAntes);
  });

  it("escribe en el orden contraseña, confirmación, acceso y recién al final AUTH0", async () => {
    const chip = new NtagSimulado(tipo);
    await protegerChip(chip.transceive, { tipo, ...cred });
    const base = PAGINA_CONFIG[tipo];
    expect(chip.escrituras.map((e) => e.pagina)).toEqual([base + 2, base + 3, base + 1, base]);
  });

  it("verificarProteccion lo da por bueno, con el chip recién apoyado de nuevo", async () => {
    const chip = new NtagSimulado(tipo);
    await protegerChip(chip.transceive, { tipo, ...cred });
    chip.reiniciar();
    expect(await verificarProteccion(chip.transceive, cred)).toEqual({ ok: true, estado: "verificado" });
  });
});

describe("las páginas que se escriben coinciden con el plan que entrega el servidor", () => {
  it.each(TIPOS)("%s", async (tipo) => {
    const chip = new NtagSimulado(tipo);
    await protegerChip(chip.transceive, { tipo, ...cred });
    expect(chip.escrituras.map((e) => e.pagina)).toEqual(planProteccion(tipo, UID).map((p) => p.pagina));
  });
});

describe("seguridades del ejecutor", () => {
  it("si el chip no es el modelo pedido, no escribe NADA", async () => {
    const chip = new NtagSimulado("ntag215");
    const r = await protegerChip(chip.transceive, { tipo: "ntag213", ...cred });
    expect(r).toMatchObject({ ok: false, paso: "modelo" });
    expect(r.ok === false && r.error).toMatch(/NTAG215/);
    expect(chip.escrituras).toHaveLength(0);
    expect(chip.auth0).toBe(0xff);
  });

  it("si algo falla antes de AUTH0, el chip sigue con escritura libre (no queda a medias)", async () => {
    for (const falla of [PAGINA_CONFIG.ntag213 + 2, PAGINA_CONFIG.ntag213 + 3, PAGINA_CONFIG.ntag213 + 1]) {
      const chip = new NtagSimulado("ntag213");
      chip.fallaEn = falla;
      const r = await protegerChip(chip.transceive, { tipo: "ntag213", ...cred });
      expect(r.ok).toBe(false);
      expect(r.ok === false && r.error).toMatch(/sigue con escritura libre/);
      expect(chip.auth0).toBe(0xff); // la protección nunca se encendió
      await expect(chip.transceive(Uint8Array.of(0xa2, 4, 9, 9, 9, 9))).resolves.toBeDefined(); // se puede volver a intentar
    }
  });

  it("con la configuración bloqueada para siempre (CFGLCK) no escribe nada", async () => {
    const chip = new NtagSimulado("ntag213", { acceso: [0x40, 0x05, 0x00, 0x00] });
    const r = await protegerChip(chip.transceive, { tipo: "ntag213", ...cred });
    expect(r).toMatchObject({ ok: false, paso: "configuracion" });
    expect(chip.escrituras).toHaveLength(0);
  });

  it("un chip ya protegido con nuestra clave se reconoce, con UN solo intento y sin escribir", async () => {
    const chip = new NtagSimulado("ntag213");
    await protegerChip(chip.transceive, { tipo: "ntag213", ...cred });
    chip.reiniciar();
    const antes = chip.escrituras.length;
    expect(await protegerChip(chip.transceive, { tipo: "ntag213", ...cred })).toEqual({ ok: true, estado: "ya_protegido" });
    expect(chip.escrituras).toHaveLength(antes);
    expect(chip.autenticaciones).toBe(1);
  });

  it("un chip protegido con OTRA clave se rechaza tras UN solo intento (no se acerca al bloqueo)", async () => {
    const chip = new NtagSimulado("ntag213", { auth0: 0x04, pwd: "a1b2c3d4", acceso: [0x07, 0x05, 0x00, 0x00] });
    const r = await protegerChip(chip.transceive, { tipo: "ntag213", ...cred });
    expect(r).toMatchObject({ ok: false, paso: "ya_protegido" });
    expect(chip.autenticaciones).toBe(1);
    expect(chip.fallidos).toBe(1);
    expect(chip.escrituras).toHaveLength(0);
  });

  it("rechaza la contraseña de fábrica y los datos mal formados sin tocar el chip", async () => {
    const chip = new NtagSimulado("ntag213");
    expect(await protegerChip(chip.transceive, { tipo: "ntag213", pwd: "ffffffff", pack: "0000" })).toMatchObject({ ok: false, paso: "datos" });
    expect(await protegerChip(chip.transceive, { tipo: "ntag213", pwd: "zz", pack: "0000" })).toMatchObject({ ok: false, paso: "datos" });
    expect(await protegerChip(chip.transceive, { tipo: "ntag213", pwd: "11223344", pack: "00" })).toMatchObject({ ok: false, paso: "datos" });
    expect(chip.escrituras).toHaveLength(0);
  });

  it("verificarProteccion detecta un chip SIN proteger", async () => {
    const chip = new NtagSimulado("ntag213");
    const r = await verificarProteccion(chip.transceive, cred);
    expect(r).toMatchObject({ ok: false, paso: "escritura_libre" });
  });

  it("verificarProteccion con una clave equivocada hace UN solo intento", async () => {
    const chip = new NtagSimulado("ntag213");
    await protegerChip(chip.transceive, { tipo: "ntag213", ...cred });
    chip.reiniciar();
    const r = await verificarProteccion(chip.transceive, { pwd: "00112233", pack: cred.pack });
    expect(r).toMatchObject({ ok: false, paso: "contraseña" });
    expect(chip.fallidos).toBe(1);
  });
});

describe("el bloqueo por intentos (AUTHLIM = 7)", () => {
  it("a los 7 fallos el chip deja de aceptar claves para siempre, pero se sigue leyendo y apunta a nuestro link", async () => {
    const chip = new NtagSimulado("ntag213");
    await protegerChip(chip.transceive, { tipo: "ntag213", ...cred });
    chip.reiniciar();
    for (let i = 0; i < 7; i++) await expect(chip.transceive(Uint8Array.of(0x1b, 0, 0, 0, i))).rejects.toThrow("NAK");
    // Ni la clave correcta lo abre ya: es el costo de frenar la fuerza bruta.
    await expect(abrirConClave(chip.transceive, cred)).resolves.toMatchObject({ ok: false });
    await expect(chip.transceive(Uint8Array.of(0xa2, 4, 1, 2, 3, 4))).rejects.toThrow("NAK");
    await expect(chip.transceive(Uint8Array.of(0x30, 4))).resolves.toHaveLength(16);
  });

  it("una clave correcta antes del límite reinicia el contador", async () => {
    const chip = new NtagSimulado("ntag213");
    await protegerChip(chip.transceive, { tipo: "ntag213", ...cred });
    chip.reiniciar();
    for (let i = 0; i < 6; i++) await expect(chip.transceive(Uint8Array.of(0x1b, 0, 0, 0, i))).rejects.toThrow();
    expect(await abrirConClave(chip.transceive, cred)).toMatchObject({ ok: true });
    expect(chip.fallidos).toBe(0);
  });
});
