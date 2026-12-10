import "server-only";
import crypto from "node:crypto";
import { COLOR_PREMIO_LISTO } from "@/lib/loyalty-sellos";

// Integración con Google Wallet Issuer API. Sin dependencia nueva: la
// Issuer API es HTTP + JWT firmado con RS256, y node:crypto firma RS256
// nativo — no hace falta jsonwebtoken ni google-auth-library para esto,
// mismo criterio minimalista que ya usa lib/crypto.ts.
//
// Variables de entorno (ver .env.example):
//   GOOGLE_WALLET_ISSUER_ID            — Issuer ID numérico de la consola de Google Wallet
//   GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL — email de la cuenta de servicio
//   GOOGLE_WALLET_SERVICE_ACCOUNT_KEY   — clave privada PEM de esa cuenta de servicio
//
// Sin las tres cargadas, toda función acá tira — no hay modo degradado
// silencioso posible (a diferencia de SMTP o Places): sin esto no hay
// Wallet, y fallar ruidoso es mejor que un botón "Guardar" que no hace nada.

const WALLET_API = "https://walletobjects.googleapis.com/walletobjects/v1";
const SCOPE = "https://www.googleapis.com/auth/wallet_object.issuer";

function credenciales() {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID;
  const email = process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL;
  const clavePrivada = process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY;
  if (!issuerId || !email || !clavePrivada) {
    throw new Error(
      "Faltan GOOGLE_WALLET_ISSUER_ID / GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL / GOOGLE_WALLET_SERVICE_ACCOUNT_KEY"
    );
  }
  // En Vercel las variables de entorno no soportan saltos de línea reales
  // cómodamente — es común cargar la clave con "\n" literal y despiralizarla acá.
  return { issuerId, email, clavePrivada: clavePrivada.replace(/\\n/g, "\n") };
}

function base64Url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input) : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function firmarJwtRS256(payload: Record<string, unknown>, clavePrivada: string): string {
  const header = { alg: "RS256", typ: "JWT" };
  const encabezado = base64Url(JSON.stringify(header));
  const cuerpo = base64Url(JSON.stringify(payload));
  const firmante = crypto.createSign("RSA-SHA256");
  firmante.update(`${encabezado}.${cuerpo}`);
  const firma = base64Url(firmante.sign(clavePrivada));
  return `${encabezado}.${cuerpo}.${firma}`;
}

let tokenCache: { valor: string; expiraEn: number } | null = null;

/** Intercambia un JWT firmado por un access token OAuth2 (flujo JWT Bearer
 * de cuenta de servicio, RFC 7523) — sin SDK, dos llamadas HTTP. Cachea el
 * token en memoria del proceso hasta 1 minuto antes de su expiración real. */
async function obtenerAccessToken(): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.expiraEn) return tokenCache.valor;

  const { email, clavePrivada } = credenciales();
  const ahora = Math.floor(Date.now() / 1000);
  const assertion = firmarJwtRS256(
    {
      iss: email,
      scope: SCOPE,
      aud: "https://oauth2.googleapis.com/token",
      iat: ahora,
      exp: ahora + 3600,
    },
    clavePrivada
  );

  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!resp.ok) {
    throw new Error(`Google OAuth2 token exchange falló (${resp.status}): ${await resp.text()}`);
  }
  const datos = (await resp.json()) as { access_token: string; expires_in: number };
  tokenCache = { valor: datos.access_token, expiraEn: Date.now() + (datos.expires_in - 60) * 1000 };
  return datos.access_token;
}

/** POST-o-PUT idempotente contra la Issuer API: intenta crear (POST); si ya
 * existe (409), actualiza (PUT). La Issuer API no tiene un verbo "upsert"
 * real, este es el patrón que la propia documentación de Google recomienda. */
async function crearOActualizar(recurso: string, id: string, cuerpo: Record<string, unknown>): Promise<void> {
  const token = await obtenerAccessToken();
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const creacion = await fetch(`${WALLET_API}/${recurso}`, {
    method: "POST",
    headers,
    body: JSON.stringify(cuerpo),
  });
  if (creacion.ok) return;
  if (creacion.status !== 409) {
    throw new Error(`Google Wallet ${recurso} POST falló (${creacion.status}): ${await creacion.text()}`);
  }
  const actualizacion = await fetch(`${WALLET_API}/${recurso}/${id}`, {
    method: "PUT",
    headers,
    body: JSON.stringify(cuerpo),
  });
  if (!actualizacion.ok) {
    throw new Error(`Google Wallet ${recurso} PUT falló (${actualizacion.status}): ${await actualizacion.text()}`);
  }
}

/** PATCH parcial: cambia solo los campos que se mandan (saldo, estado) sin
 * reescribir el objeto entero — así una actualización de puntos no pisa el
 * link "Ver mi tarjeta" ni nada que se haya cargado al emitirlo. */
async function modificar(recurso: string, id: string, cambios: Record<string, unknown>): Promise<void> {
  const token = await obtenerAccessToken();
  const resp = await fetch(`${WALLET_API}/${recurso}/${id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cambios),
  });
  if (!resp.ok) {
    throw new Error(`Google Wallet ${recurso} PATCH falló (${resp.status}): ${await resp.text()}`);
  }
}

// La Issuer API rechaza una LoyaltyClass sin programLogo (400). Google baja
// la imagen desde sus servidores, así que tiene que ser una URL pública de
// PRODUCCIÓN: una preview de Vercel pide login y Google no la puede leer.
// Por eso fuera de producción va siempre el favicon que ya está publicado
// en app.metricsfield.com, aunque el comercio tenga logo propio.
const BASE_PRODUCCION = "https://app.metricsfield.com";
const LOGO_RESPALDO = `${BASE_PRODUCCION}/landing/assets/img/favicon.png`;

function esProduccion(): boolean {
  return process.env.VERCEL_ENV === "production";
}

/** Logo de la tarjeta: lo sirve /api/loyalty/logo/<id> en 660×660. Con logo propio es el del
 * comercio; sin logo es la inicial del local en un círculo, como en Apple Wallet (antes caía al
 * logo de MetricsField y la tarjeta parecía de otro local).
 *
 * `version` cambia la URL: Google guarda la imagen y no la vuelve a bajar mientras la URL sea la misma, así
 * que sin esto un logo o un color nuevo no llegaban nunca a las tarjetas ya guardadas. */
export function urlLogoTarjeta(comercioId: string, version?: string | number): string {
  if (!esProduccion()) return LOGO_RESPALDO;
  const url = `${BASE_PRODUCCION}/api/loyalty/logo/${encodeURIComponent(comercioId)}`;
  return version === undefined ? url : `${url}?v=${encodeURIComponent(String(version))}`;
}

const COLOR_CLASE_POR_DEFECTO = "#10131a";

/** La tarjeta de Google con el premio listo: Google pinta el fondo desde la CLASE (una por local) y no deja
 * cambiarlo en cada tarjeta, así que cada local tiene una segunda clase, igual pero verde, y la tarjeta del
 * socio se pasa a esa cuando completa y vuelve cuando le entregan el premio. Su id es el de la clase normal
 * más ".premio": los ids de los comercios no llevan puntos, así que no puede chocar con otro local. */
export function idClasePremio(classId: string): string {
  return `${classId}.premio`;
}

type DatosClase = { id: string; nombre: string; logoUrl?: string; colorHex?: string; premioListo?: boolean };

/** El cuerpo de la LoyaltyClass. El color de fondo es el que el dueño eligió para su tarjeta
 * (#rrggbb); si no viene, o no es un color válido, el azul oscuro de siempre. Con `premioListo`, la
 * clase verde del local (`COLOR_PREMIO_LISTO`, el mismo verde de Apple y de la web). Se exporta para
 * poder probarlo sin pegarle a Google. */
export function cuerpoClase(issuerId: string, comercio: DatosClase): Record<string, unknown> {
  const base = `${issuerId}.${comercio.id}`;
  const classId = comercio.premioListo ? idClasePremio(base) : base;
  const color = comercio.premioListo
    ? COLOR_PREMIO_LISTO
    : comercio.colorHex && /^#[0-9a-fA-F]{6}$/.test(comercio.colorHex)
      ? comercio.colorHex.toLowerCase()
      : COLOR_CLASE_POR_DEFECTO;
  return {
    id: classId,
    issuerName: comercio.nombre,
    programName: `${comercio.nombre} — Club de beneficios`,
    programLogo: {
      sourceUri: { uri: comercio.logoUrl ?? LOGO_RESPALDO },
      contentDescription: { defaultValue: { language: "es-AR", value: comercio.nombre } },
    },
    hexBackgroundColor: color,
    reviewStatus: "UNDER_REVIEW",
  };
}

/** Da de alta (o actualiza) la LoyaltyClass de un comercio — una por
 * comercio, reusada por todas sus membresías (y su gemela verde, con
 * `premioListo`). Idempotente: se puede llamar en cada alta de comercio sin
 * duplicar nada. */
export async function crearClase(comercio: DatosClase): Promise<string> {
  const { issuerId } = credenciales();
  const cuerpo = cuerpoClase(issuerId, comercio);
  await crearOActualizar("loyaltyClass", String(cuerpo.id), cuerpo);
  return String(cuerpo.id);
}

interface DatosObjeto {
  classId: string;
  objectId: string;
  nombreCliente: string;
  saldo: number;
  /** "Ver mi tarjeta": abre /l/<comercio> con la sesión del cliente. */
  linkTarjeta?: string;
  /** Lo que dice el QR de la tarjeta: lo escanea el local para sumar el sello. */
  codigoSocio?: string;
}

function cuerpoObjeto(d: DatosObjeto): Record<string, unknown> {
  return {
    id: d.objectId,
    classId: d.classId,
    state: "ACTIVE",
    accountName: d.nombreCliente,
    loyaltyPoints: { balance: { int: d.saldo }, label: "Puntos" },
    ...(d.codigoSocio
      ? { barcode: { type: "QR_CODE", value: d.codigoSocio, alternateText: "Mostralo en la caja" } }
      : {}),
    ...(d.linkTarjeta
      ? {
          linksModuleData: {
            uris: [{ uri: d.linkTarjeta, description: "Ver mis puntos y beneficios", id: "tarjeta" }],
          },
        }
      : {}),
  };
}

/** Da de alta (o actualiza) el LoyaltyObject de una membresía puntual, con
 * el saldo actual. El id del objeto es `<issuerId>.<membresiaId>`. */
export async function crearOActualizarObjeto(datos: {
  classId: string;
  membresiaId: string;
  nombreCliente: string;
  saldo: number;
  linkTarjeta?: string;
  codigoSocio?: string;
}): Promise<string> {
  const { issuerId } = credenciales();
  const objectId = `${issuerId}.${datos.membresiaId}`;
  await crearOActualizar("loyaltyObject", objectId, cuerpoObjeto({ ...datos, objectId }));
  return objectId;
}

/** Saldo nuevo en la tarjeta que el cliente ya tiene guardada: Google la
 * actualiza sola en el celular, sin que el cliente haga nada. */
export async function actualizarPuntos(objectId: string, saldo: number): Promise<void> {
  await modificar("loyaltyObject", objectId, {
    loyaltyPoints: { balance: { int: saldo }, label: "Puntos" },
  });
}

/** ¿Está prendida la tarjeta de Google con sellos, premio, ubicación y aviso de premio listo? Apagada por
 * defecto: esos campos no se pueden probar contra Google desde el desarrollo, así que se prenden a mano
 * (GOOGLE_WALLET_TARJETA_SELLOS=1) y se miran primero en una cuenta de prueba. Con la variable sin cargar
 * la tarjeta de Google se comporta exactamente como antes. */
export function tarjetaGoogleRicaActiva(): boolean {
  return process.env.GOOGLE_WALLET_TARJETA_SELLOS === "1";
}

/** Suma campos a la tarjeta que el cliente ya tiene guardada (sellos, premio, ubicación). PATCH parcial: lo
 * que no se manda no se toca. Si Google lo rechaza, el que llama vuelve a la actualización de siempre. */
export async function actualizarTarjeta(objectId: string, campos: Record<string, unknown>): Promise<void> {
  await modificar("loyaltyObject", objectId, campos);
}

/** Un aviso con notificación en la tarjeta del cliente (Google deja 3 por tarjeta cada 24 horas). */
export async function enviarAvisoConNotificacion(objectId: string, aviso: { header: string; body: string }): Promise<void> {
  const token = await obtenerAccessToken();
  const resp = await fetch(`${WALLET_API}/loyaltyObject/${objectId}/addMessage`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { header: aviso.header, body: aviso.body, id: `aviso-${Date.now()}`, messageType: "TEXT_AND_NOTIFY" } }),
  });
  if (!resp.ok) {
    throw new Error(`Google Wallet addMessage falló (${resp.status}): ${await resp.text()}`);
  }
}

/** Pasa la tarjeta guardada a otra clase del mismo local (la normal o la verde): así cambia de color. */
export async function cambiarClaseObjeto(objectId: string, classId: string): Promise<void> {
  await modificar("loyaltyObject", objectId, { classId });
}

/** El cliente pidió la baja: la tarjeta queda inactiva en su Wallet. */
export async function desactivarObjeto(objectId: string): Promise<void> {
  await modificar("loyaltyObject", objectId, { state: "INACTIVE" });
}

/** Link firmado "Agregar a Google Wallet" — el botón que ve el cliente en
 * la landing. Lleva el objeto completo dentro del JWT (Google lo usa si
 * todavía no existe del lado de ellos; si ya existe, guarda ese). */
export function generarLinkGuardar(datos: DatosObjeto): string {
  const { email, clavePrivada } = credenciales();
  const ahora = Math.floor(Date.now() / 1000);
  const jwt = firmarJwtRS256(
    {
      iss: email,
      aud: "google",
      typ: "savetowallet",
      iat: ahora,
      payload: { loyaltyObjects: [cuerpoObjeto(datos)] },
    },
    clavePrivada
  );
  return `https://pay.google.com/gp/v/save/${jwt}`;
}
