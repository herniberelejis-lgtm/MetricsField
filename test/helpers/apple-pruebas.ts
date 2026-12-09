import http2 from "node:http2";
import type { AddressInfo } from "node:net";
import forge from "node-forge";

// Piezas de prueba para el pase de Apple: la cadena de certificados (nunca los
// reales de Apple) y un APNs falso por HTTP/2 que anota lo que le llega.

const UN_ANIO = 365 * 24 * 60 * 60 * 1000;

function certificado(par: forge.pki.rsa.KeyPair, serie: string, cn: string, emisor: forge.pki.CertificateField[], firma: forge.pki.rsa.PrivateKey, extras: object[] = []) {
  const cert = forge.pki.createCertificate();
  cert.publicKey = par.publicKey;
  cert.serialNumber = serie;
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + UN_ANIO);
  cert.setSubject([{ name: "commonName", value: cn }]);
  cert.setIssuer(emisor);
  if (extras.length) cert.setExtensions(extras);
  cert.sign(firma, forge.md.sha256.create());
  return cert;
}

/** Una CA haciendo de "WWDR" y un certificado de Pass Type ID firmado por ella. */
export function cadenaDePrueba() {
  const parCA = forge.pki.rsa.generateKeyPair(2048);
  const attrsCA = [{ name: "commonName", value: "Test WWDR" }];
  const ca = certificado(parCA, "01", "Test WWDR", attrsCA, parCA.privateKey, [{ name: "basicConstraints", cA: true }]);
  const parPass = forge.pki.rsa.generateKeyPair(2048);
  const cert = certificado(parPass, "02", "pass.com.metricsfield.loyalty.test", attrsCA, parCA.privateKey);
  return {
    wwdrPem: forge.pki.certificateToPem(ca),
    certPem: forge.pki.certificateToPem(cert),
    keyPem: forge.pki.privateKeyToPem(parPass.privateKey),
  };
}

export const PASS_TYPE_PRUEBA = "pass.com.metricsfield.loyalty.test";

/** Carga las variables de Apple con la cadena de prueba; devuelve cómo restaurarlas. */
export function usarAppleDePrueba(cadena = cadenaDePrueba()) {
  const claves = ["APPLE_TEAM_ID", "APPLE_PASS_TYPE_ID", "APPLE_PASS_CERT", "APPLE_PASS_KEY", "APPLE_WWDR_CERT"] as const;
  const antes = Object.fromEntries(claves.map((k) => [k, process.env[k]]));
  process.env.APPLE_TEAM_ID = "TEAM123456";
  process.env.APPLE_PASS_TYPE_ID = PASS_TYPE_PRUEBA;
  process.env.APPLE_PASS_CERT = cadena.certPem;
  process.env.APPLE_PASS_KEY = cadena.keyPem;
  process.env.APPLE_WWDR_CERT = cadena.wwdrPem;
  return () => {
    for (const k of claves) {
      if (antes[k] === undefined) delete process.env[k];
      else process.env[k] = antes[k];
    }
  };
}

export interface PushRecibido {
  token: string;
  topic?: string;
  pushType?: string;
  prioridad?: string;
  cuerpo: string;
}

/** Un APNs de mentira con TLS propio. El primer carácter del token decide qué
 * contesta: "b" → 410 (ya no existe), "c" → 400 BadDeviceToken, "d" → 500, el resto → 200. */
export async function iniciarApnsFalso() {
  const par = forge.pki.rsa.generateKeyPair(2048);
  const atributos = [{ name: "commonName", value: "localhost" }];
  const cert = certificado(par, "03", "localhost", atributos, par.privateKey, [
    { name: "subjectAltName", altNames: [{ type: 2, value: "localhost" }, { type: 7, ip: "127.0.0.1" }] },
  ]);
  const certPem = forge.pki.certificateToPem(cert);
  const recibidos: PushRecibido[] = [];
  const sesiones = new Set<http2.ServerHttp2Session>();
  const servidor = http2.createSecureServer({ key: forge.pki.privateKeyToPem(par.privateKey), cert: certPem });
  servidor.on("session", (s) => {
    sesiones.add(s);
    s.on("close", () => sesiones.delete(s));
  });
  servidor.on("stream", (stream, headers) => {
    const token = String(headers[":path"]).replace("/3/device/", "");
    let cuerpo = "";
    stream.setEncoding("utf8");
    stream.on("data", (c) => (cuerpo += c));
    stream.on("end", () => {
      recibidos.push({
        token,
        topic: headers["apns-topic"] as string | undefined,
        pushType: headers["apns-push-type"] as string | undefined,
        prioridad: headers["apns-priority"] as string | undefined,
        cuerpo,
      });
      const letra = token[0];
      const status = letra === "b" ? 410 : letra === "c" ? 400 : letra === "d" ? 500 : 200;
      stream.respond({ ":status": status, "content-type": "application/json" });
      stream.end(status === 410 ? '{"reason":"Unregistered"}' : status === 400 ? '{"reason":"BadDeviceToken"}' : status === 500 ? '{"reason":"InternalServerError"}' : "");
    });
  });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  const puerto = (servidor.address() as AddressInfo).port;
  return {
    host: `127.0.0.1:${puerto}`,
    ca: certPem,
    recibidos,
    cerrar: () =>
      new Promise<void>((r) => {
        for (const s of sesiones) s.destroy();
        servidor.close(() => r());
      }),
  };
}
