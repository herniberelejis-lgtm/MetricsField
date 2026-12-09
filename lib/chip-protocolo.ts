// Cómo se blinda un NTAG213/215/216 hablándole al chip, comando por comando.
//
// Este archivo es PURO: no importa nada y solo usa Uint8Array, para poder (1) probarlo contra un chip
// simulado y (2) copiarlo tal cual a la app móvil, que le pasa su función de radio (`transceive`, la de
// react-native-nfc-manager: nfcAManager.transceive). Las contraseñas vienen del servidor
// (POST /api/admin/chip), nunca se calculan acá.
//
// Qué se hace: contraseña de ESCRITURA (PROT=0: leer sigue siendo libre, el celular del cliente tiene que
// poder leer el link sin clave). Se escribe en este orden y AUTH0 va ÚLTIMA, que es la que activa la
// protección: si algo falla antes, el chip queda como estaba, con escritura libre, no a medias.
//
// Seguridades de este ejecutor (lo que un volcado de páginas fijo no hace):
//  - Pregunta el modelo al chip (GET_VERSION) y NO escribe nada si no es el que se pidió: las páginas de
//    configuración de cada modelo están en lugares distintos, y escribir la del 213 en un 215 pisa datos.
//  - Lee las páginas de configuración y cambia SOLO los bits que le corresponden: en el 215 y el 216 el
//    byte MIRROR trae de fábrica el bit de modulación fuerte, y escribir ceros lo apagaría.
//  - Nunca adivina claves: ante un chip ya protegido hace UN solo intento con la clave esperada (cada
//    intento fallido acerca el chip a bloquearse para siempre).
//
// Qué NO se verificó: esto está probado contra un chip SIMULADO armado con lo que dice la hoja de datos de
// NXP, no contra un chip físico. Probar con 2 o 3 chips de descarte antes de tocar uno entregado.

export type TipoChip = "ntag213" | "ntag215" | "ntag216";

/** Primera página de configuración (CFG0, donde vive AUTH0) de cada modelo. Siguen ACCESS, PWD y PACK. */
export const PAGINA_CONFIG: Record<TipoChip, number> = {
  ntag213: 0x29,
  ntag215: 0x83,
  ntag216: 0xe3,
};

/** Byte de tamaño que devuelve GET_VERSION (posición 6) para cada modelo. */
const TIPO_POR_TAMANO: Record<number, TipoChip> = { 0x0f: "ntag213", 0x11: "ntag215", 0x13: "ntag216" };

/** Primera página de datos de usuario: desde acá se protege con AUTH0 = 4. */
export const PAGINA_DATOS = 4;
const AUTH0_PROTEGER_TODO = 0x04;
const AUTH0_SIN_PROTECCION = 0xff;
const AUTHLIM = 7;

/** Manda un comando al chip y devuelve su respuesta. TIENE que lanzar si el chip responde NAK o no responde. */
export type Transceive = (comando: Uint8Array) => Promise<Uint8Array>;

export type ResultadoChip =
  | { ok: true; estado: "protegido" | "ya_protegido" | "verificado" }
  | { ok: false; paso: string; error: string };

const fallo = (paso: string, error: string): ResultadoChip => ({ ok: false, paso, error });

function deHex(hex: string, bytes: number): Uint8Array | null {
  if (!new RegExp(`^[0-9a-fA-F]{${bytes * 2}}$`).test(hex)) return null;
  return Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
}

const leer = (tx: Transceive, pagina: number) => tx(Uint8Array.of(0x30, pagina));
const escribir = (tx: Transceive, pagina: number, datos: Uint8Array) => tx(Uint8Array.of(0xa2, pagina, ...datos));
const autenticar = (tx: Transceive, pwd: Uint8Array) => tx(Uint8Array.of(0x1b, ...pwd));
const igual = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

async function intentar<T>(f: () => Promise<T>): Promise<{ ok: true; valor: T } | { ok: false; error: string }> {
  try {
    return { ok: true, valor: await f() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** El modelo del chip, o null si no es un NTAG213/215/216. */
async function modeloDelChip(tx: Transceive): Promise<TipoChip | null> {
  const r = await intentar(() => tx(Uint8Array.of(0x60)));
  if (!r.ok || r.valor.length < 8) return null;
  const v = r.valor;
  // [0]=0 cabecera, [1]=0x04 NXP, [2]=0x04 familia NTAG
  if (v[1] !== 0x04 || v[2] !== 0x04) return null;
  return TIPO_POR_TAMANO[v[6]] ?? null;
}

/** Deja el chip con la escritura protegida por contraseña. Una sola pasada, sin reintentos. */
export async function protegerChip(tx: Transceive, datos: { tipo: TipoChip; pwd: string; pack: string }): Promise<ResultadoChip> {
  const pwd = deHex(datos.pwd, 4);
  const pack = deHex(datos.pack, 2);
  if (!pwd || !pack) return fallo("datos", "La contraseña o la confirmación no tienen el formato esperado (4 y 2 bytes en hex).");
  if (pwd.every((b) => b === 0xff)) return fallo("datos", "Esa contraseña es la de fábrica (FFFFFFFF): no protege nada.");
  const base = PAGINA_CONFIG[datos.tipo];
  if (base === undefined) return fallo("datos", "Modelo de chip desconocido.");

  // 1. ¿Es el chip que decimos? Si no, no se escribe NADA.
  const modelo = await modeloDelChip(tx);
  if (!modelo) return fallo("modelo", "No se pudo identificar el chip como un NTAG213/215/216. No se escribió nada.");
  if (modelo !== datos.tipo) return fallo("modelo", `El chip es un ${modelo.toUpperCase()}, no un ${datos.tipo.toUpperCase()}. No se escribió nada.`);

  // 2. Estado actual de la configuración.
  const cfg = await intentar(() => leer(tx, base));
  if (!cfg.ok || cfg.valor.length < 16) return fallo("lectura", "No se pudo leer la configuración del chip. No se escribió nada.");
  const cfg0 = cfg.valor.slice(0, 4);
  const acceso = cfg.valor.slice(4, 8);
  if (acceso[0] & 0x40) return fallo("configuracion", "La configuración del chip está bloqueada para siempre (CFGLCK): no se puede proteger.");

  if (cfg0[3] !== AUTH0_SIN_PROTECCION) {
    // Ya tiene protección. UN solo intento con la clave que le corresponde, para saber si es nuestra.
    const a = await intentar(() => autenticar(tx, pwd));
    if (a.ok && a.valor.length >= 2 && igual(a.valor.slice(0, 2), pack)) return { ok: true, estado: "ya_protegido" };
    return fallo("ya_protegido", "El chip ya tiene una contraseña y no es la que le corresponde a este chip. No se intentaron más claves.");
  }

  // 3. Escribir. AUTH0 va última: es la que enciende la protección.
  const nuevoAcceso = Uint8Array.of((acceso[0] & 0x38) | AUTHLIM, acceso[1], acceso[2], acceso[3]);
  const nuevoCfg0 = Uint8Array.of(cfg0[0], cfg0[1], cfg0[2], AUTH0_PROTEGER_TODO);
  const pasos: { paso: string; pagina: number; datos: Uint8Array }[] = [
    { paso: "contraseña", pagina: base + 2, datos: pwd },
    { paso: "confirmación", pagina: base + 3, datos: Uint8Array.of(pack[0], pack[1], 0, 0) },
    { paso: "acceso", pagina: base + 1, datos: nuevoAcceso },
    { paso: "protección", pagina: base, datos: nuevoCfg0 },
  ];
  for (const p of pasos) {
    const w = await intentar(() => escribir(tx, p.pagina, p.datos));
    if (!w.ok) {
      const protegido = p.paso === "protección" ? "" : " La protección todavía no se activó: el chip sigue con escritura libre.";
      return fallo(p.paso, `El chip rechazó la escritura (${w.error}).${protegido}`);
    }
  }
  return { ok: true, estado: "protegido" };
}

/** Se corre con el chip RECIÉN apoyado de nuevo (sin sesión de contraseña previa): comprueba que
 * (a) se lee libre, (b) escribir sin clave lo rechaza, (c) la contraseña lo abre. Las escrituras de prueba
 * reescriben los mismos bytes que ya tenía la página: no cambian nada. Hace UN solo intento de clave. */
export async function verificarProteccion(tx: Transceive, datos: { pwd: string; pack: string }): Promise<ResultadoChip> {
  const pwd = deHex(datos.pwd, 4);
  const pack = deHex(datos.pack, 2);
  if (!pwd || !pack) return fallo("datos", "La contraseña o la confirmación no tienen el formato esperado.");

  const pagina = await intentar(() => leer(tx, PAGINA_DATOS));
  if (!pagina.ok || pagina.valor.length < 16) return fallo("lectura", "El chip no se deja leer sin contraseña: los celulares de los clientes no podrían abrir el cartel.");
  const mismos = pagina.valor.slice(0, 4);

  const sinClave = await intentar(() => escribir(tx, PAGINA_DATOS, mismos));
  if (sinClave.ok) return fallo("escritura_libre", "El chip sigue aceptando escrituras sin contraseña: NO está protegido.");

  const a = await intentar(() => autenticar(tx, pwd));
  if (!a.ok || a.valor.length < 2) return fallo("contraseña", "El chip rechazó la contraseña. No se intentó de nuevo para no acercarlo al bloqueo.");
  if (!igual(a.valor.slice(0, 2), pack)) return fallo("confirmación", "El chip aceptó la contraseña pero la confirmación no coincide.");

  const conClave = await intentar(() => escribir(tx, PAGINA_DATOS, mismos));
  if (!conClave.ok) return fallo("escritura_con_clave", "Con la contraseña correcta el chip igual rechazó escribir.");
  return { ok: true, estado: "verificado" };
}

/** Para reescribir un chip ya protegido (por ejemplo, cambiar el link): se autentica y deja la sesión
 * abierta para las escrituras siguientes. UN solo intento. */
export async function abrirConClave(tx: Transceive, datos: { pwd: string; pack: string }): Promise<ResultadoChip> {
  const pwd = deHex(datos.pwd, 4);
  const pack = deHex(datos.pack, 2);
  if (!pwd || !pack) return fallo("datos", "La contraseña o la confirmación no tienen el formato esperado.");
  const a = await intentar(() => autenticar(tx, pwd));
  if (!a.ok || a.valor.length < 2 || !igual(a.valor.slice(0, 2), pack)) {
    return fallo("contraseña", "El chip rechazó la contraseña. No se intentó de nuevo.");
  }
  return { ok: true, estado: "verificado" };
}
