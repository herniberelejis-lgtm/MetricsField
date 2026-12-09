import "server-only";
import http2 from "node:http2";
import { credencialesApple } from "@/lib/wallet/apple";

// Aviso silencioso a los celulares que tienen un pase: Apple recibe un push
// vacío con el Pass Type ID como tópico y el celular vuelve a pedir el pase a
// nuestro servicio. Se autentica con el mismo certificado del Pass Type ID que
// firma los pases. Los avisos de pases solo funcionan contra el entorno de
// producción de Apple.

export type ResultadoPush = "ok" | "invalido" | "error";

export interface OpcionesApns {
  /** host[:puerto] de APNs; por defecto el de producción. Solo se cambia en pruebas. */
  host?: string;
  /** Autoridad de certificación para servidores de prueba con certificado propio. */
  ca?: string | Buffer;
  timeoutMs?: number;
}

const HOST_PRODUCCION = "api.push.apple.com";
const EN_PARALELO = 20;

/** Manda el aviso a cada token con una sola conexión. Nunca tira: devuelve el
 * resultado de cada uno ("invalido" = el celular ya no existe, hay que olvidarlo). */
export async function enviarPushsPase(tokens: string[], opc: OpcionesApns = {}): Promise<Map<string, ResultadoPush>> {
  const resultados = new Map<string, ResultadoPush>();
  const unicos = [...new Set(tokens)];
  if (unicos.length === 0) return resultados;

  let cred;
  try {
    cred = credencialesApple();
  } catch {
    for (const t of unicos) resultados.set(t, "error");
    return resultados;
  }

  const host = opc.host ?? HOST_PRODUCCION;
  const timeoutMs = opc.timeoutMs ?? 8000;
  let sesion: http2.ClientHttp2Session;
  try {
    sesion = http2.connect(`https://${host}`, { cert: cred.certPem, key: cred.keyPem, ...(opc.ca ? { ca: opc.ca } : {}) });
  } catch {
    for (const t of unicos) resultados.set(t, "error");
    return resultados;
  }
  let sesionCaida = false;
  sesion.on("error", () => {
    sesionCaida = true;
  });

  const uno = (token: string) =>
    new Promise<ResultadoPush>((resolve) => {
      if (sesionCaida || sesion.destroyed) return resolve("error");
      let estado = 0;
      let cuerpo = "";
      let hecho = false;
      const fin = (r: ResultadoPush) => {
        if (hecho) return;
        hecho = true;
        resolve(r);
      };
      try {
        const req = sesion.request({
          ":method": "POST",
          ":path": `/3/device/${token}`,
          "apns-topic": cred.passTypeId,
          "apns-push-type": "alert",
          "apns-priority": "10",
          "content-type": "application/json",
        });
        req.setTimeout(timeoutMs, () => {
          req.close(http2.constants.NGHTTP2_CANCEL);
          fin("error");
        });
        req.on("response", (h) => {
          estado = Number(h[":status"]);
        });
        req.setEncoding("utf8");
        req.on("data", (c) => {
          if (cuerpo.length < 500) cuerpo += c;
        });
        req.on("error", () => fin("error"));
        req.on("end", () => {
          if (estado === 200) return fin("ok");
          let motivo = "";
          try {
            motivo = JSON.parse(cuerpo).reason ?? "";
          } catch {}
          if (estado === 410 || (estado === 400 && motivo === "BadDeviceToken")) return fin("invalido");
          console.error(`apns: respuesta ${estado} ${motivo}`);
          fin("error");
        });
        req.end("{}");
      } catch {
        fin("error");
      }
    });

  try {
    for (let i = 0; i < unicos.length; i += EN_PARALELO) {
      const tanda = unicos.slice(i, i + EN_PARALELO);
      const rs = await Promise.all(tanda.map(uno));
      tanda.forEach((t, k) => resultados.set(t, rs[k]));
    }
  } finally {
    sesion.close();
  }
  return resultados;
}
