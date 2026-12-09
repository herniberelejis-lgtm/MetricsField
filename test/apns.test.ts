import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { enviarPushsPase } from "@/lib/wallet/apns";
import { PASS_TYPE_PRUEBA, iniciarApnsFalso, usarAppleDePrueba } from "./helpers/apple-pruebas";

// El aviso a los celulares, contra un APNs de mentira por HTTP/2 con TLS.

const bueno = "a".repeat(64);
const yaNoExiste = "b".repeat(64);
const tokenMalo = "c".repeat(64);
const caido = "d".repeat(64);

let apns: Awaited<ReturnType<typeof iniciarApnsFalso>>;
let restaurar: () => void;
beforeAll(async () => {
  restaurar = usarAppleDePrueba();
  apns = await iniciarApnsFalso();
});
afterAll(async () => {
  restaurar();
  await apns.cerrar();
});

describe("enviarPushsPase", () => {
  it("manda un aviso vacío con el Pass Type ID como tópico", async () => {
    apns.recibidos.length = 0;
    const r = await enviarPushsPase([bueno], { host: apns.host, ca: apns.ca });
    expect(r.get(bueno)).toBe("ok");
    expect(apns.recibidos).toEqual([{ token: bueno, topic: PASS_TYPE_PRUEBA, pushType: "alert", prioridad: "10", cuerpo: "{}" }]);
  });

  it("distingue el celular que ya no existe (410 / BadDeviceToken) de un error pasajero", async () => {
    const r = await enviarPushsPase([bueno, yaNoExiste, tokenMalo, caido], { host: apns.host, ca: apns.ca });
    expect(r.get(bueno)).toBe("ok");
    expect(r.get(yaNoExiste)).toBe("invalido");
    expect(r.get(tokenMalo)).toBe("invalido");
    expect(r.get(caido)).toBe("error");
  });

  it("no manda dos veces al mismo token", async () => {
    apns.recibidos.length = 0;
    await enviarPushsPase([bueno, bueno, bueno], { host: apns.host, ca: apns.ca });
    expect(apns.recibidos).toHaveLength(1);
  });

  it("sin tokens no abre ninguna conexión", async () => {
    apns.recibidos.length = 0;
    const r = await enviarPushsPase([], { host: apns.host, ca: apns.ca });
    expect(r.size).toBe(0);
    expect(apns.recibidos).toHaveLength(0);
  });

  it("si APNs no responde, devuelve error sin tirar", async () => {
    const r = await enviarPushsPase([bueno], { host: "127.0.0.1:1", ca: apns.ca, timeoutMs: 1500 });
    expect(r.get(bueno)).toBe("error");
  });

  it("un servidor con certificado que no conocemos no se acepta", async () => {
    const r = await enviarPushsPase([bueno], { host: apns.host, timeoutMs: 1500 });
    expect(r.get(bueno)).toBe("error");
  });

  it("sin credenciales de Apple cargadas no intenta nada", async () => {
    const cert = process.env.APPLE_PASS_CERT;
    delete process.env.APPLE_PASS_CERT;
    apns.recibidos.length = 0;
    const r = await enviarPushsPase([bueno], { host: apns.host, ca: apns.ca });
    process.env.APPLE_PASS_CERT = cert;
    expect(r.get(bueno)).toBe("error");
    expect(apns.recibidos).toHaveLength(0);
  });
});
