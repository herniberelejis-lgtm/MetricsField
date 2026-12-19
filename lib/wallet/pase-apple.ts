import "server-only";
import sharp from "sharp";
import { comercioConLoyalty, linkTarjeta, origenLoyalty } from "@/lib/loyalty";
import { crearCodigoSocio } from "@/lib/loyalty-firma";
import { calcularSellos, colorDeTarjeta, type EstadoSellos } from "@/lib/loyalty-sellos";
import { calcularSaldo, getBeneficios, getClienteFinal, getMembresiaPorId, getMisiones } from "@/lib/db/loyalty";
import { lineasDeMisionesParaPase } from "@/lib/loyalty-misiones";
import { getAvisoVigenteDeMembresia } from "@/lib/db/avisos";
import { marcaPaseApple } from "@/lib/db/apple";
import { getLogoComercio } from "@/lib/db";
import { generarPkpass } from "@/lib/wallet/apple";
import { tokenPaseApple, urlServicioApple } from "@/lib/wallet/apple-servicio";
import { barraPng, tiraPng, ZONA_BAJO_TEXTO } from "@/lib/wallet/tira";
import { avatarPng, componerTira, textoTiraPng } from "@/lib/wallet/texto-tira";
import { fraseDelPase, textoDeCercania, ubicacionValida } from "@/lib/wallet/vista-tarjeta";

export { fraseDelPase };

// Arma el pase de Apple de una tarjeta con el estado de HOY. Lo usan dos
// caminos: el botón "Agregar a Apple Wallet" y el servicio que le devuelve al
// celular el pase actualizado. Mismo código para los dos, así lo que el
// cliente descarga y lo que se actualiza solo nunca difieren.

async function assets(comercioId: string, nombre: string, color: string): Promise<{ archivos: Record<string, Buffer>; conLogo: boolean }> {
  const logoComercio = await getLogoComercio(comercioId).catch(() => null);
  const logo = logoComercio ? Buffer.from(logoComercio.datos) : null;
  // El logo del pase es un cuadrado con las esquinas apenas redondeadas: el logo del local a pleno o, sin
  // logo, su inicial. El ícono (el que sale en las notificaciones y la pantalla bloqueada) es el mismo
  // avatar sobre blanco.
  const avatar = (px: number) => avatarPng({ logo, nombre, color, px, forma: "cuadrado" });
  const icono = async (px: number) => sharp(await avatar(px)).flatten({ background: "#ffffff" }).png().toBuffer();
  return {
    conLogo: Boolean(logoComercio),
    archivos: {
      "icon.png": await icono(29),
      "icon@2x.png": await icono(58),
      "icon@3x.png": await icono(87),
      "logo.png": await avatar(50),
      "logo@2x.png": await avatar(100),
      "logo@3x.png": await avatar(150),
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
    assets(membresia.comercioId, ctx.comercio.nombre, ctx.programa.colorMarca),
  ]);
  const premio = beneficios[0] ?? null;
  const estado = calcularSellos({ saldo, puntosPorVisita: ctx.programa.puntosPorVisita, costoMasBarato: premio?.costoPuntos ?? null });
  // Al completar la tarjeta el pase se pone verde, sea cual sea el color del local. Al entregar el premio
  // el saldo baja y vuelve solo al color de la marca (cada cambio de saldo actualiza el pase).
  const colorPase = colorDeTarjeta(ctx.programa.colorMarca, estado.completa);
  const ubicacion = ubicacionValida(ctx.comercio.lat, ctx.comercio.lng);

  // Con casilleros (premio de hasta 12 sellos) o con una barra hacia el premio. Sin
  // premio no hay meta que dibujar. Si no se puede dibujar, el pase sale igual,
  // con el formato de siempre.
  const archivos = { ...imagenes.archivos };
  let conTira = false;
  if (estado.modo === "sellos" || premio) {
    try {
      // El texto (premio y cuánto falta) va dibujado dentro de la imagen, con Montserrat: Apple no
      // deja elegir la tipografía de los campos del pase. Arriba el texto, abajo los casilleros.
      const texto = await textoTiraPng({
        premio: premio?.nombre,
        frase: fraseDelPase(estado, saldo, premio?.costoPuntos ?? null),
        color: colorPase,
      });
      const color = colorPase;
      let figura: (k: number) => Promise<Buffer>;
      if (estado.modo === "sellos") {
        const datos = { conseguidos: estado.conseguidos, meta: estado.meta, color, icono: ctx.programa.iconoSello };
        figura = (k) => tiraPng(datos, k, ZONA_BAJO_TEXTO);
      } else {
        // Premio muy caro para casilleros (más de 12 sellos): una barra hacia el premio.
        const avance = saldo / (premio?.costoPuntos || 1);
        figura = (k) => barraPng(avance, color, k, ZONA_BAJO_TEXTO);
      }
      for (const [nombre, k] of [["strip.png", 1], ["strip@2x.png", 2], ["strip@3x.png", 3]] as const) {
        archivos[nombre] = await componerTira(await figura(k), texto, k);
      }
      conTira = true;
    } catch (e) {
      console.error("apple wallet: no se pudo dibujar la tira de sellos:", e instanceof Error ? e.message : e);
    }
  }

  const urlServicio = urlServicioApple(origen);
  // El aviso del local que todavía no venció; si falla la consulta, el pase sale igual, sin aviso.
  const aviso = await getAvisoVigenteDeMembresia(membresia.id).catch(() => null);
  // Las misiones del local van al dorso: el cliente no entra a la página web, así que si no están en el pase no
  // se enteran. Si falla la consulta, el pase sale igual, sin ese campo.
  const misiones = lineasDeMisionesParaPase(
    await getMisiones(membresia.comercioId, true).catch(() => []),
    ctx.programa.puntosPorVisita,
    estado.modo === "sellos",
  );
  const pkpass = await generarPkpass(
    {
      serialNumber: membresia.id,
      nombreComercio: ctx.comercio.nombre,
      nombreCliente: persona.nombre,
      saldo,
      colorMarca: colorPase,
      linkTarjeta: linkTarjeta(origen, membresia.comercioId, membresia.id),
      codigoSocio: crearCodigoSocio(membresia.id),
      ...(urlServicio ? { urlServicio, tokenAutenticacion: tokenPaseApple(membresia.id) } : {}),
      sellos: { modo: estado.modo, conseguidos: estado.conseguidos, meta: estado.meta, progreso: progresoDelPase(estado, saldo, premio?.costoPuntos ?? null), premio: premio?.nombre },
      tira: conTira,
      ...(aviso ? { aviso: { texto: aviso.texto } } : {}),
      ...(misiones.length > 0 ? { misiones } : {}),
      // Con la tira no hay campos en el encabezado: el nombre entra al lado del avatar. Sin tira, si el local
      // subió su logo ya trae el nombre y repetirlo al lado se corta ("La…").
      sinTextoLogo: imagenes.conLogo && !conTira,
      // El iPhone muestra el pase en la pantalla bloqueada al pasar cerca del local (lo detecta el propio celular).
      ...(ubicacion ? { ubicacion: { ...ubicacion, texto: textoDeCercania(ctx.comercio.nombre, estado, fraseDelPase(estado, saldo, premio?.costoPuntos ?? null)) } } : {}),
    },
    archivos,
  );
  const marca = await marcaPaseApple(membresia.id).catch(() => null);
  return { pkpass, marca };
}
