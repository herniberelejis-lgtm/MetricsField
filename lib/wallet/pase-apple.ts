import "server-only";
import path from "node:path";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { comercioConLoyalty, linkTarjeta, origenLoyalty } from "@/lib/loyalty";
import { crearCodigoSocio } from "@/lib/loyalty-firma";
import { calcularSellos, type EstadoSellos } from "@/lib/loyalty-sellos";
import { calcularSaldo, getBeneficios, getClienteFinal, getMembresiaPorId } from "@/lib/db/loyalty";
import { marcaPaseApple } from "@/lib/db/apple";
import { getLogoComercio } from "@/lib/db";
import { generarPkpass } from "@/lib/wallet/apple";
import { tokenPaseApple, urlServicioApple } from "@/lib/wallet/apple-servicio";
import { barraPng, tiraPng } from "@/lib/wallet/tira";

// Arma el pase de Apple de una tarjeta con el estado de HOY. Lo usan dos
// caminos: el botón "Agregar a Apple Wallet" y el servicio que le devuelve al
// celular el pase actualizado. Mismo código para los dos, así lo que el
// cliente descarga y lo que se actualiza solo nunca difieren.

async function assets(comercioId: string): Promise<{ archivos: Record<string, Buffer>; conLogo: boolean }> {
  const base = await readFile(path.join(process.cwd(), "public", "wallet", "logo-metricsfield.png"));
  const logoComercio = await getLogoComercio(comercioId).catch(() => null);
  const fuenteLogo = logoComercio ? Buffer.from(logoComercio.datos) : base;
  const cuadrado = (px: number) => sharp(base).resize(px, px, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer();
  const logo = (w: number, h: number) =>
    sharp(fuenteLogo, { limitInputPixels: 4096 * 4096 }).resize(w, h, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return {
    conLogo: Boolean(logoComercio),
    archivos: {
      "icon.png": await cuadrado(29),
      "icon@2x.png": await cuadrado(58),
      "icon@3x.png": await cuadrado(87),
      "logo.png": await logo(160, 50),
      "logo@2x.png": await logo(320, 100),
    },
  };
}

/** El progreso en dos partes cortas para el pase ("TE FALTAN" + "5 sellos"): entran en una sola fila. */
export function progresoDelPase(estado: EstadoSellos, saldo: number, costoPremio: number | null): { etiqueta: string; valor: string } {
  if (estado.modo === "sellos") {
    if (estado.completa) return { etiqueta: "¡LISTO!", valor: "Canjeá en caja" };
    return { etiqueta: "TE FALTAN", valor: `${estado.faltan} ${estado.faltan === 1 ? "sello" : "sellos"}` };
  }
  if (costoPremio && saldo >= costoPremio) return { etiqueta: "¡LISTO!", valor: "Canjeá en caja" };
  if (costoPremio) return { etiqueta: "TE FALTAN", valor: `${costoPremio - saldo} puntos` };
  return { etiqueta: "PUNTOS", valor: "Sumás en cada visita" };
}

export interface PaseApple {
  pkpass: Buffer;
  /** Última modificación del pase en milisegundos, o null si la base todavía no tiene la migración 025. */
  marca: number | null;
}

/** El pase de esa tarjeta, o null si la tarjeta, el comercio o el club ya no existen. */
export async function armarPaseApple(membresiaId: string): Promise<PaseApple | null> {
  const membresia = await getMembresiaPorId(membresiaId);
  if (!membresia) return null;
  const ctx = await comercioConLoyalty(membresia.comercioId);
  const persona = await getClienteFinal(membresia.clienteFinalId);
  if (!ctx || !persona) return null;

  const [saldo, beneficios, origen, imagenes] = await Promise.all([
    calcularSaldo(membresia.id),
    getBeneficios(membresia.comercioId, true),
    origenLoyalty(),
    assets(membresia.comercioId),
  ]);
  const premio = beneficios[0] ?? null;
  const estado = calcularSellos({ saldo, puntosPorVisita: ctx.programa.puntosPorVisita, costoMasBarato: premio?.costoPuntos ?? null });

  // Con casilleros (premio de hasta 12 sellos) o con una barra hacia el premio. Sin
  // premio no hay meta que dibujar. Si no se puede dibujar, el pase sale igual,
  // con el formato de siempre.
  const archivos = { ...imagenes.archivos };
  let conTira = false;
  if (estado.modo === "sellos" || premio) {
    try {
      if (estado.modo === "sellos") {
        const datos = { conseguidos: estado.conseguidos, meta: estado.meta, color: ctx.programa.colorMarca, icono: ctx.programa.iconoSello };
        archivos["strip.png"] = await tiraPng(datos, 1);
        archivos["strip@2x.png"] = await tiraPng(datos, 2);
        archivos["strip@3x.png"] = await tiraPng(datos, 3);
      } else {
        // Premio muy caro para casilleros (más de 12 sellos): una barra hacia el premio.
        const avance = saldo / (premio?.costoPuntos || 1);
        archivos["strip.png"] = await barraPng(avance, ctx.programa.colorMarca, 1);
        archivos["strip@2x.png"] = await barraPng(avance, ctx.programa.colorMarca, 2);
        archivos["strip@3x.png"] = await barraPng(avance, ctx.programa.colorMarca, 3);
      }
      conTira = true;
    } catch (e) {
      console.error("apple wallet: no se pudo dibujar la tira de sellos:", e instanceof Error ? e.message : e);
    }
  }

  const urlServicio = urlServicioApple(origen);
  const pkpass = await generarPkpass(
    {
      serialNumber: membresia.id,
      nombreComercio: ctx.comercio.nombre,
      nombreCliente: persona.nombre,
      saldo,
      colorMarca: ctx.programa.colorMarca,
      linkTarjeta: linkTarjeta(origen, membresia.comercioId, membresia.id),
      codigoSocio: crearCodigoSocio(membresia.id),
      ...(urlServicio ? { urlServicio, tokenAutenticacion: tokenPaseApple(membresia.id) } : {}),
      sellos: { modo: estado.modo, conseguidos: estado.conseguidos, meta: estado.meta, progreso: progresoDelPase(estado, saldo, premio?.costoPuntos ?? null), premio: premio?.nombre },
      tira: conTira,
      // Si el local subió su logo, ya trae el nombre: repetirlo al lado se corta ("La…").
      sinTextoLogo: imagenes.conLogo,
    },
    archivos,
  );
  const marca = await marcaPaseApple(membresia.id).catch(() => null);
  return { pkpass, marca };
}
