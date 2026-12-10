import { describe, it, expect, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";
import { cuerpoClase, generarLinkGuardar, idClasePremio, urlLogoTarjeta } from "@/lib/wallet/google";
import { COLOR_PREMIO_LISTO } from "@/lib/loyalty-sellos";

// generarLinkGuardar es la única función de este módulo que no pega a la
// red (crearClase/crearOActualizarObjeto sí, contra la Issuer API real) —
// así que es la única testeable sin credenciales de Google de verdad. Lo
// que se prueba es la firma del JWT en sí: con un par de claves de prueba
// generado acá, no con nada de Google.

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const originales = {
  issuerId: process.env.GOOGLE_WALLET_ISSUER_ID,
  email: process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL,
  clave: process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY,
};

function restaurar(nombre: "GOOGLE_WALLET_ISSUER_ID" | "GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL" | "GOOGLE_WALLET_SERVICE_ACCOUNT_KEY", valor: string | undefined) {
  if (valor === undefined) delete process.env[nombre];
  else process.env[nombre] = valor;
}

afterEach(() => {
  restaurar("GOOGLE_WALLET_ISSUER_ID", originales.issuerId);
  restaurar("GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL", originales.email);
  restaurar("GOOGLE_WALLET_SERVICE_ACCOUNT_KEY", originales.clave);
});

describe("sin credenciales configuradas", () => {
  beforeEach(() => {
    delete process.env.GOOGLE_WALLET_ISSUER_ID;
    delete process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL;
    delete process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY;
  });

  it("falla fuerte en vez de generar un link roto", () => {
    expect(() =>
      generarLinkGuardar({ classId: "x.y", objectId: "x.z", nombreCliente: "Julieta", saldo: 100 })
    ).toThrow(/GOOGLE_WALLET_ISSUER_ID/);
  });
});

describe("con credenciales de prueba", () => {
  beforeEach(() => {
    process.env.GOOGLE_WALLET_ISSUER_ID = "3388000000012345";
    process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL = "loyalty-test@proyecto-test.iam.gserviceaccount.com";
    process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY = privateKey;
  });

  it("arma un JWT de 3 partes apuntando a pay.google.com", () => {
    const link = generarLinkGuardar({
      classId: "3388000000012345.nemo-cafe",
      objectId: "3388000000012345.membresia-1",
      nombreCliente: "Julieta Reyes",
      saldo: 100,
    });
    expect(link.startsWith("https://pay.google.com/gp/v/save/")).toBe(true);
    const jwt = link.split("/save/")[1];
    expect(jwt.split(".")).toHaveLength(3);
  });

  it("el header y el payload son JSON válido con los datos correctos", () => {
    const link = generarLinkGuardar({
      classId: "3388000000012345.nemo-cafe",
      objectId: "3388000000012345.membresia-1",
      nombreCliente: "Julieta Reyes",
      saldo: 250,
    });
    const [encabezado, cuerpo] = link.split("/save/")[1].split(".");
    const header = JSON.parse(Buffer.from(encabezado, "base64url").toString("utf-8"));
    const payload = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf-8"));
    expect(header).toEqual({ alg: "RS256", typ: "JWT" });
    expect(payload.typ).toBe("savetowallet");
    expect(payload.payload.loyaltyObjects[0].loyaltyPoints.balance.int).toBe(250);
  });

  it("la firma verifica contra la clave pública del par de prueba", () => {
    const link = generarLinkGuardar({
      classId: "3388000000012345.nemo-cafe",
      objectId: "3388000000012345.membresia-1",
      nombreCliente: "Julieta Reyes",
      saldo: 100,
    });
    const [encabezado, cuerpo, firma] = link.split("/save/")[1].split(".");
    const verificador = crypto.createVerify("RSA-SHA256");
    verificador.update(`${encabezado}.${cuerpo}`);
    const firmaBuf = Buffer.from(firma, "base64url");
    expect(verificador.verify(publicKey, firmaBuf)).toBe(true);
  });

  it("el pase lleva el QR del socio (lo que escanea el local) y sin código no lleva ninguno", () => {
    const base = { classId: "3388000000012345.nemo-cafe", objectId: "3388000000012345.membresia-1", nombreCliente: "Julieta", saldo: 1 };
    const leer = (link: string) => JSON.parse(Buffer.from(link.split("/save/")[1].split(".")[1], "base64url").toString("utf-8")).payload.loyaltyObjects[0];
    const con = leer(generarLinkGuardar({ ...base, codigoSocio: "MF1:membresia-1.firma" }));
    expect(con.barcode).toEqual({ type: "QR_CODE", value: "MF1:membresia-1.firma", alternateText: "Mostralo en la caja" });
    expect(leer(generarLinkGuardar(base)).barcode).toBeUndefined();
  });
});

describe("cuerpoClase (la clase que Google revisa)", () => {
  const base = { id: "nemo-cafe", nombre: "Nemo Café", logoUrl: "https://app.metricsfield.com/api/loyalty/logo/nemo-cafe" };

  it("lleva el color de la marca del comercio, en minúsculas", () => {
    expect(cuerpoClase("3388000000012345", { ...base, colorHex: "#A1B2C3" }).hexBackgroundColor).toBe("#a1b2c3");
  });

  it("sin color, o con uno que no es #rrggbb, usa el azul oscuro de siempre", () => {
    for (const malo of [undefined, "", "rojo", "#fff", "#12345", "#12345g", "red; drop", "10131a"]) {
      expect(cuerpoClase("3388000000012345", { ...base, colorHex: malo }).hexBackgroundColor).toBe("#10131a");
    }
  });

  it("trae lo que Google pide de una clase de fidelidad: id con el emisor, nombres, logo y estado en revisión", () => {
    const c = cuerpoClase("3388000000012345", base) as Record<string, unknown> & { programLogo: { sourceUri: { uri: string } } };
    expect(c.id).toBe("3388000000012345.nemo-cafe");
    expect(c.issuerName).toBe("Nemo Café");
    expect(c.programName).toBe("Nemo Café — Club de beneficios");
    expect(c.programLogo.sourceUri.uri).toBe(base.logoUrl);
    expect(c.reviewStatus).toBe("UNDER_REVIEW");
  });
});

describe("urlLogoTarjeta (el logo que Google baja)", () => {
  const vercelEnv = process.env.VERCEL_ENV;
  afterEach(() => {
    if (vercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = vercelEnv;
  });

  it("fuera de producción usa siempre el logo de respaldo publicado", () => {
    delete process.env.VERCEL_ENV;
    expect(urlLogoTarjeta("nemo-cafe", 123)).toBe("https://app.metricsfield.com/landing/assets/img/favicon.png");
  });

  it("en producción cambia la URL con la versión, para que Google vuelva a bajar un logo nuevo", () => {
    process.env.VERCEL_ENV = "production";
    expect(urlLogoTarjeta("nemo-cafe")).toBe("https://app.metricsfield.com/api/loyalty/logo/nemo-cafe");
    expect(urlLogoTarjeta("nemo-cafe", 1)).toBe("https://app.metricsfield.com/api/loyalty/logo/nemo-cafe?v=1");
    expect(urlLogoTarjeta("nemo-cafe", 1)).not.toBe(urlLogoTarjeta("nemo-cafe", 2));
  });
});

describe("clase verde de premio listo", () => {
  const base = { id: "nemo-cafe", nombre: "Nemo Café", logoUrl: "https://app.metricsfield.com/api/loyalty/logo/nemo-cafe", colorHex: "#a1b2c3" };

  it("es la gemela de la clase del local: mismo nombre y logo, id con .premio y el verde de Apple y la web", () => {
    const normal = cuerpoClase("3388000000012345", base);
    const verde = cuerpoClase("3388000000012345", { ...base, premioListo: true });
    expect(verde.id).toBe(idClasePremio(String(normal.id)));
    expect(verde.id).toBe("3388000000012345.nemo-cafe.premio");
    expect(verde.hexBackgroundColor).toBe(COLOR_PREMIO_LISTO);
    expect(verde.issuerName).toBe(normal.issuerName);
    expect(verde.programName).toBe(normal.programName);
    expect(verde.programLogo).toEqual(normal.programLogo);
    expect(verde.reviewStatus).toBe("UNDER_REVIEW");
  });

  it("el color del local no cambia la clase verde, y la normal sigue con el color del local", () => {
    expect(cuerpoClase("3388000000012345", { ...base, colorHex: "#000000", premioListo: true }).hexBackgroundColor).toBe(COLOR_PREMIO_LISTO);
    expect(cuerpoClase("3388000000012345", base).hexBackgroundColor).toBe("#a1b2c3");
  });
});
