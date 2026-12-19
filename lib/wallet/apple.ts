import "server-only";
import crypto from "node:crypto";
import forge from "node-forge";
import JSZip from "jszip";
import { ubicacionValida } from "@/lib/wallet/vista-tarjeta";
import { paletaTarjeta } from "@/lib/loyalty-color";

// Generación de pases de Apple Wallet (.pkpass). Con `urlServicio` y
// `tokenAutenticacion` el pase se actualiza solo (servicio web + aviso por
// APNs, ver docs/APPLE-ACTUALIZACION.md); sin ellos queda estático, con el
// saldo del momento en que se guardó. Un .pkpass es un zip con reglas puntuales: pass.json +
// assets + manifest.json (hash SHA-1 de cada archivo) + una firma PKCS#7
// detached sobre ese manifest. node:crypto no firma PKCS#7/CMS — por eso
// la única dependencia nueva de este módulo es node-forge, que sí lo hace
// sin necesitar invocar `openssl` como proceso aparte.
//
// Variables de entorno (ver .env.example):
//   APPLE_TEAM_ID       — Team ID de la cuenta Apple Developer
//   APPLE_PASS_TYPE_ID  — identificador del Pass Type (pass.com.metricsfield.loyalty)
//   APPLE_PASS_CERT     — certificado del Pass Type ID, PEM
//   APPLE_PASS_KEY      — clave privada de ese certificado, PEM
//   APPLE_WWDR_CERT     — certificado intermedio Apple WWDR, PEM

export interface DatosPaseApple {
  serialNumber: string; // membresia.id
  nombreComercio: string;
  nombreCliente: string;
  saldo: number;
  /** Link firmado "Ver mis puntos" (página web de la tarjeta). Va en el
   * dorso del pase; opcional para no romper pases ya emitidos. */
  linkTarjeta?: string;
  /** Lo que dice el QR del pase: lo escanea el local para sumar el sello. */
  codigoSocio?: string;
  /** Color de la marca del comercio (#rrggbb); sin él, el azul oscuro de siempre. */
  colorMarca?: string;
  /** Dirección del servicio web de Apple (https://…/api/apple). Sin ella (o sin
   * el token) el pase queda estático y no intenta actualizarse. */
  urlServicio?: string;
  /** Prueba de que el pase es legítimo cuando el celular llama al servicio. */
  tokenAutenticacion?: string;
  /** Misiones activas del local, ya redactadas (lib/loyalty-misiones.ts): van al dorso del pase. Sin
   * `changeMessage`: que aparezcan o cambien no manda ninguna notificación (los avisos son otra cosa). */
  misiones?: string[];
  /** Estado de la tarjeta de sellos. Con `tira: true` el pase lleva la imagen
   * de casilleros (assets strip.png) y los textos se acomodan debajo de ella. */
  sellos?: {
    modo: "sellos" | "puntos";
    conseguidos: number;
    meta: number;
    /** Cómo viene el progreso, ya redactado en dos partes cortas: "TE FALTAN" / "5 sellos". */
    progreso: { etiqueta: string; valor: string };
    /** Nombre del premio que se está juntando, si hay uno. */
    premio?: string;
  };
  tira?: boolean;
  /** Aviso vigente que el local le mandó a este socio (migración 026). Aparece al dorso del pase y,
   * como el campo tiene changeMessage, el iPhone lo muestra en la pantalla bloqueada al actualizarse. */
  aviso?: { texto: string };
  /** Con logo propio del local no se escribe el nombre al lado: el logo ya lo dice. */
  sinTextoLogo?: boolean;
  /** Dónde está el local, para que el iPhone muestre el pase en la pantalla bloqueada al pasar cerca. La
   * detección es del propio celular: nosotros nunca recibimos la ubicación de nadie. */
  ubicacion?: { lat: number; lng: number; texto: string };
}

/** icon.png (mínimo obligatorio por la spec de Apple) y opcionalmente
 * logo.png / icon@2x.png / logo@2x.png — buffers reales de imagen, no se
 * generan acá. Vienen de los assets de marca del comercio (A4/A7, todavía
 * sin definir de dónde salen — esta función no asume una fuente). */
export type AssetsPaseApple = Record<string, Buffer>;

function credenciales() {
  const teamId = process.env.APPLE_TEAM_ID;
  const passTypeId = process.env.APPLE_PASS_TYPE_ID;
  const certPem = process.env.APPLE_PASS_CERT;
  const keyPem = process.env.APPLE_PASS_KEY;
  const wwdrPem = process.env.APPLE_WWDR_CERT;
  if (!teamId || !passTypeId || !certPem || !keyPem || !wwdrPem) {
    throw new Error(
      "Faltan APPLE_TEAM_ID / APPLE_PASS_TYPE_ID / APPLE_PASS_CERT / APPLE_PASS_KEY / APPLE_WWDR_CERT"
    );
  }
  return { teamId, passTypeId, certPem, keyPem, wwdrPem };
}

/** Las credenciales de Apple cargadas en el entorno (tira si falta alguna). */
export function credencialesApple() {
  return credenciales();
}

function rgbDe(hex?: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return "rgb(15, 23, 42)";
  const n = parseInt(m[1], 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

function rgbDeHex(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

export function construirPassJson(datos: DatosPaseApple): Record<string, unknown> {
  const { teamId, passTypeId } = credenciales();
  const actualiza = Boolean(datos.urlServicio && datos.tokenAutenticacion);
  // Un valor inválido rompe el pase entero: solo se manda la ubicación si las coordenadas sirven.
  const punto = datos.ubicacion ? ubicacionValida(datos.ubicacion.lat, datos.ubicacion.lng) : null;
  const ubicacion = punto && datos.ubicacion?.texto ? { ...punto, texto: datos.ubicacion.texto } : null;
  const e = datos.sellos;
  const valorPrincipal = e && e.modo === "sellos" ? `${e.conseguidos} / ${e.meta}` : String(datos.saldo);
  const etiquetaPrincipal = e && e.modo === "sellos" ? "SELLOS" : "PUNTOS";
  // Cambia solo cuando cambia el valor: Apple muestra este texto en la pantalla
  // del celular ("Tu tarjeta ahora tiene 3 / 8") al actualizarse el pase.
  const campoPrincipal = { key: "puntos", label: etiquetaPrincipal, value: valorPrincipal, changeMessage: "Tu tarjeta ahora tiene %@" };
  // Novedades del local. Con un aviso vigente el campo lleva changeMessage: al cambiar su valor Apple
  // muestra el texto en la pantalla bloqueada. Sin aviso NO lleva changeMessage, así que cuando el aviso
  // vence y el campo vuelve a su texto de siempre, el celular no avisa nada.
  const campoAviso = datos.aviso
    ? { key: "novedades", label: "NOVEDADES", value: datos.aviso.texto, changeMessage: "%@" }
    : { key: "novedades", label: "NOVEDADES", value: "Sin novedades por ahora." };
  const dorso = [
    ...(datos.linkTarjeta
      ? [{ key: "tarjeta", label: "Ver mis puntos y canjear", value: datos.linkTarjeta, attributedValue: `<a href='${datos.linkTarjeta}'>Abrir mi tarjeta</a>` }]
      : []),
    ...(datos.misiones && datos.misiones.length > 0
      ? [{ key: "misiones", label: "Sumá más sellos", value: datos.misiones.map((l) => `• ${l}`).join("\n") }]
      : []),
    {
      key: "info",
      label: "Sobre esta tarjeta",
      value: actualiza
        ? "Mostrá el código de esta tarjeta en la caja para sumar tus sellos. Tus sellos se actualizan solos en este pase."
        : "Mostrá el código de esta tarjeta en la caja para sumar tus sellos. El saldo que ves es el del momento en que la guardaste: para ver el actual, abrí tu tarjeta.",
    },
    // Va al final para no mover lo que ya estaba. Tiene que existir SIEMPRE: Apple solo avisa cuando cambia
    // un campo que el pase ya tenía.
    campoAviso,
  ];
  // Con la tira, el premio y cuánto falta van dibujados dentro de la imagen (con la tipografía de
  // la marca: los campos de Apple usan la del sistema y no se pueden cambiar). El pase queda sin
  // campos a la vista. El contador sigue existiendo al dorso, porque Apple solo avisa en la pantalla
  // del celular ("Tu tarjeta ahora tiene 3 / 8") cuando cambia un campo que tiene changeMessage.
  const tarjeta =
    datos.tira && e
      ? {
          backFields: [{ ...campoPrincipal, key: "progreso" }, ...dorso],
        }
      : {
          headerFields: [campoPrincipal],
          primaryFields: [{ key: "cliente", label: "MIEMBRO", value: datos.nombreCliente }],
          backFields: dorso,
        };
  return {
    formatVersion: 1,
    teamIdentifier: teamId,
    passTypeIdentifier: passTypeId,
    serialNumber: datos.serialNumber,
    organizationName: datos.nombreComercio,
    ...(datos.sinTextoLogo ? {} : { logoText: datos.nombreComercio }),
    // Los colores del texto salen de la misma paleta que la tira y la tarjeta web (tinta del tono del fondo):
    // antes el encabezado usaba otra fórmula y en colores intermedios no coincidía con el resto del pase.
    backgroundColor: rgbDe(datos.colorMarca),
    foregroundColor: rgbDeHex(paletaTarjeta(datos.colorMarca).tinta),
    labelColor: rgbDeHex(paletaTarjeta(datos.colorMarca).suave),
    description: `Tarjeta de fidelidad — ${datos.nombreComercio}`,
    ...(datos.codigoSocio
      ? {
          barcodes: [
            { format: "PKBarcodeFormatQR", message: datos.codigoSocio, messageEncoding: "iso-8859-1", altText: "Mostralo en la caja" },
          ],
        }
      : {}),
    ...(actualiza ? { webServiceURL: datos.urlServicio, authenticationToken: datos.tokenAutenticacion } : {}),
    ...(ubicacion ? { locations: [{ latitude: ubicacion.lat, longitude: ubicacion.lng, relevantText: ubicacion.texto }] } : {}),
    storeCard: tarjeta,
  };
}

/** SHA-1 por archivo — es lo que exige el formato de manifest.json de
 * Apple (no es una elección de seguridad nuestra, es la spec del pase). */
function sha1(buf: Buffer): string {
  return crypto.createHash("sha1").update(buf).digest("hex");
}

/** Firma PKCS#7 detached sobre manifest.json, con el certificado del Pass
 * Type ID + su clave privada, encadenado con el certificado intermedio
 * Apple WWDR — exactamente la cadena de confianza que Wallet valida al
 * abrir el pase. */
function firmarManifest(manifest: Buffer, cert: string, key: string, wwdr: string): Buffer {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest.toString("binary"));
  p7.addCertificate(forge.pki.certificateFromPem(cert));
  p7.addCertificate(forge.pki.certificateFromPem(wwdr));
  p7.addSigner({
    key: forge.pki.privateKeyFromPem(key),
    certificate: forge.pki.certificateFromPem(cert),
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date().toISOString() },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), "binary");
}

/** Arma el .pkpass completo: pass.json + assets + manifest.json + firma,
 * todo dentro de un zip (jszip, ya es dependencia del repo). Devuelve el
 * buffer listo para servir con Content-Type application/vnd.apple.pkpass. */
export async function generarPkpass(
  datos: DatosPaseApple,
  assets: AssetsPaseApple
): Promise<Buffer> {
  if (!assets["icon.png"]) {
    throw new Error("Falta icon.png — Apple Wallet exige al menos ese asset para aceptar el pase.");
  }
  const { certPem, keyPem, wwdrPem } = credenciales();

  const passJson = Buffer.from(JSON.stringify(construirPassJson(datos)), "utf-8");
  const archivos: Record<string, Buffer> = { "pass.json": passJson, ...assets };

  const manifest: Record<string, string> = {};
  for (const [nombre, contenido] of Object.entries(archivos)) {
    manifest[nombre] = sha1(contenido);
  }
  const manifestBuf = Buffer.from(JSON.stringify(manifest), "utf-8");
  const firma = firmarManifest(manifestBuf, certPem, keyPem, wwdrPem);

  const zip = new JSZip();
  for (const [nombre, contenido] of Object.entries(archivos)) zip.file(nombre, contenido);
  zip.file("manifest.json", manifestBuf);
  zip.file("signature", firma);

  return zip.generateAsync({ type: "nodebuffer" });
}
