import type { Metadata } from "next";
import ActualizarSola from "@/components/loyalty/ActualizarSola";
import { BotonAppleWallet, BotonGoogleWallet } from "@/components/loyalty/BotonWallet";
import TarjetaSellos from "@/components/loyalty/TarjetaSellos";
import QrSocio from "@/components/loyalty/QrSocio";
import { calcularSellos } from "@/lib/loyalty-sellos";
import { notFound, redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { ipDelRequest, limpiarVencidos, permitir } from "@/lib/ratelimit";
import { COOKIE_CLIENTE_FINAL, crearCodigoSocio, leerCookieClienteFinal } from "@/lib/loyalty-firma";
import {
  comercioConLoyalty,
  emitirTarjetaGoogle,
  loyaltyHabilitado,
  origenLoyalty,
  walletAppleConfigurado,
  walletGoogleConfigurado,
} from "@/lib/loyalty";
import {
  clubDeLocal,
  calcularSaldo,
  getBeneficios,
  getCanjePendiente,
  getHistorialSocio,
  getIntermediosCobrados,
  getClienteFinal,
  getComercioLoyalty,
  getMembresia,
  getMisiones,
  getMisionesCumplidas,
} from "@/lib/db/loyalty";
import { describirMovimiento } from "@/lib/loyalty-historial";
import { botonParaCliente, descripcionParaCliente, valorDeMision } from "@/lib/loyalty-misiones";
import { urlSegura } from "@/lib/url";
import { getAjustesClub } from "@/lib/db/club-ajustes";
import { codigoCampaniaValido, sellosDeCampania } from "@/lib/loyalty-automaticos";
import { accionDarseDeBaja, accionDejarPromociones } from "./actions";
import { aceptaPromociones } from "@/lib/db/avisos";
import {
  BotonCanjear,
  BotonMision,
  CompartirReferido,
  CuentaRegresiva,
  FormularioRegistro,
  FormularioUnirse,
} from "./_componentes";

export const dynamic = "force-dynamic";

// Nada de esto se indexa: es la tarjeta personal de cada cliente.
export const metadata: Metadata = { title: "Tu tarjeta de puntos", robots: { index: false, follow: false } };

// Qué dice cada misión y su botón: lib/loyalty-misiones.ts (descripcionParaCliente / botonParaCliente).
// La de reseña premia el acto de opinar, nunca la calificación: mismo link público de Google para todos,
// sin filtro por estrellas (ver CLAUDE.md, star-gate).

/** "1 sello" / "8 sellos": la tarjeta habla en sellos, los beneficios también. */
function textoSellos(n: number): string {
  return n === 1 ? "1 sello" : `${n} sellos`;
}

function Pantalla({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 px-4 py-8">
      <div className="mx-auto w-full max-w-md space-y-4">{children}</div>
    </main>
  );
}

function Tarjeta({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-3xl border border-white/60 bg-white/80 p-5 shadow-[0_8px_30px_-14px_rgba(17,17,17,0.18)] ${className}`}>
      {children}
    </section>
  );
}

export default async function LoyaltyLandingPage({
  params,
  searchParams,
}: {
  params: Promise<{ codigo: string }>;
  searchParams: Promise<{ v?: string; ref?: string; c?: string; bienvenida?: string; baja?: string; wallet?: string }>;
}) {
  const { codigo } = await params;
  const sp = await searchParams;

  const h = await headers();
  limpiarVencidos();
  const ip = ipDelRequest(h);
  const clienteFinalId = leerCookieClienteFinal((await cookies()).get(COOKIE_CLIENTE_FINAL)?.value);
  // Con sesión de socio (firmada) el límite es por persona; sin sesión, por IP. Antes era siempre por IP, y
  // la tarjeta abierta se refresca sola cada 20 s (~30 pedidos cada 10 min): dos socios en el WiFi del local,
  // o detrás del mismo NAT de la compañía de celular, agotaban el cupo y el tercero veía un 404.
  const claveLimite = clienteFinalId ? `loyalty-landing:socio:${clienteFinalId}` : `loyalty-landing:${ip}`;
  if (!(await permitir(claveLimite, 60, 10 * 60_000))) notFound();

  // El club es de la cuenta: el link de un local (sucursal) lleva al club de su marca, con los mismos parámetros.
  const clubId = await clubDeLocal(codigo);
  if (clubId !== codigo) {
    const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
    redirect(`/l/${encodeURIComponent(clubId)}${qs ? `?${qs}` : ""}`);
  }

  const ctx = await comercioConLoyalty(codigo);
  if (!ctx) {
    // Club apagado, pausado o cuenta en baja: nada de puntos ni canjes, pero
    // quien tenía tarjeta acá igual puede borrar sus datos (derecho de supresión).
    // Sin sesión de socio de ESTE local, la respuesta no depende de si el
    // comercio existe (nada para enumerar ids): confirmación genérica de la
    // baja o 404.
    const local = loyaltyHabilitado() && clienteFinalId ? await getComercioLoyalty(codigo) : null;
    const socio = local && clienteFinalId ? await getMembresia(clienteFinalId, local.id) : null;
    if (!local || !socio) {
      if (!sp.baja) notFound();
      return (
        <Pantalla>
          <Tarjeta>
            <p className="text-sm text-slate-600">Listo: borramos tu tarjeta y tus datos de este local.</p>
          </Tarjeta>
        </Pantalla>
      );
    }
    return (
      <Pantalla>
        <header className="text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Club de beneficios</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{local.nombre}</h1>
        </header>
        <Tarjeta>
          <p className="text-sm text-slate-600">Este club de beneficios no está disponible por ahora.</p>
          <form action={accionDarseDeBaja} className="mt-4">
            <input type="hidden" name="comercioId" value={local.id} />
            <button type="submit" className="text-sm text-slate-500 underline underline-offset-2">
              Borrar mi tarjeta y mis datos de este local
            </button>
          </form>
        </Tarjeta>
      </Pantalla>
    );
  }
  const { comercio, programa } = ctx;

  const persona = clienteFinalId ? await getClienteFinal(clienteFinalId) : null;
  const membresia = persona ? await getMembresia(persona.id, comercio.id) : null;

  const encabezado = (
    <header className="text-center">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Club de beneficios</p>
      <h1 className="mt-1 text-2xl font-bold text-slate-900">{comercio.nombre}</h1>
    </header>
  );

  // ---------- Sin tarjeta en este comercio ----------
  if (!persona || !membresia) {
    // Link de campaña (?c=): el regalo extra se muestra solo si el código es el de la campaña activa; el
    // servidor lo vuelve a calcular al registrar.
    const campania = codigoCampaniaValido(sp.c) ?? "";
    const pvAlta = Math.max(1, programa.puntosPorVisita);
    const costoAlta = campania ? ((await getBeneficios(comercio.id, true))[0]?.costoPuntos ?? 0) : 0;
    const extraCampania = campania
      ? sellosDeCampania({
          codigoPedido: campania,
          ajustes: await getAjustesClub(comercio.id),
          meta: costoAlta > 0 ? Math.ceil(costoAlta / pvAlta) : 0,
          sellosBienvenida: Math.floor(programa.puntosBienvenida / pvAlta),
        })
      : 0;
    const regalo = programa.puntosBienvenida + extraCampania * pvAlta;
    return (
      <Pantalla>
        {encabezado}
        {sp.baja && (
          <Tarjeta>
            <p className="text-sm text-slate-600">Listo: borramos tu tarjeta y tus datos de {comercio.nombre}.</p>
          </Tarjeta>
        )}
        <Tarjeta>
          <p className="text-lg font-semibold text-slate-900">
            Juntá sellos en cada visita
            {regalo > 0 && ` y arrancá con ${regalo} de regalo`}.
          </p>
          {extraCampania > 0 && (
            <p className="mt-2 inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              Por venir de esta promo: {textoSellos(extraCampania)} extra
            </p>
          )}
          <p className="mt-1 text-sm text-slate-500">
            Tu tarjeta queda en Google Wallet: no tenés que bajar ninguna app.
          </p>
          <div className="mt-5">
            {persona ? (
              <FormularioUnirse comercioId={comercio.id} nombreComercio={comercio.nombre} campania={extraCampania > 0 ? campania : ""} />
            ) : (
              <FormularioRegistro
                comercioId={comercio.id}
                nombreComercio={comercio.nombre}
                referido={(sp.ref ?? "").slice(0, 80)}
                campania={extraCampania > 0 ? campania : ""}
              />
            )}
          </div>
        </Tarjeta>
      </Pantalla>
    );
  }

  // ---------- Socio: saldo, beneficios, misiones ----------
  // Los sellos NO se suman acá: los carga el local escaneando esta tarjeta en la
  // Caja, con una cuenta de Google identificada. Abrir el link del cartel no
  // suma nada (cualquiera puede abrir ese link, esté o no en el local).
  const esIphone = /iPhone|iPad|iPod/i.test(h.get("user-agent") ?? "");
  let aviso: { texto: string; tono: "ok" | "info" } | null = null;
  if (sp.bienvenida) {
    const walletDelCelular = esIphone ? (walletAppleConfigurado() ? "Apple Wallet" : null) : walletGoogleConfigurado() ? "Google Wallet" : null;
    aviso = {
      texto: walletDelCelular
        ? `¡Listo! Ya tenés tu tarjeta. Guardala en ${walletDelCelular} para tenerla siempre a mano.`
        : "¡Listo! Ya tenés tu tarjeta.",
      tono: "ok",
    };
  }
  if (sp.wallet === "error") {
    aviso = { texto: "Google Wallet no respondió. Probá de nuevo en un rato: tus puntos están a salvo.", tono: "info" };
  }

  const saldo = await calcularSaldo(membresia.id);
  const recibePromos = await aceptaPromociones(persona.id, comercio.id).catch(() => false);
  // Reintento barato: si Google falló al emitir, cada visita a la página lo
  // vuelve a intentar (la base ya tiene los puntos).
  if (membresia.estadoGoogle === "error" && walletGoogleConfigurado()) {
    await emitirTarjetaGoogle({ comercio, programa, membresia, nombreCliente: persona.nombre, saldo, origen: await origenLoyalty() });
  }

  const [beneficios, misiones, cumplidas, canje, historialCrudo] = await Promise.all([
    getBeneficios(comercio.id, true),
    getMisiones(comercio.id, true),
    getMisionesCumplidas(membresia.id),
    getCanjePendiente(membresia.id),
    // Sin quién lo cargó: el cliente ve a qué se debe cada sello, no los datos del personal.
    getHistorialSocio(comercio.id, membresia.id, { limite: 12, conActor: false }),
  ]);
  // La meta es el premio final más barato (getBeneficios los trae primero); el intermedio es una parada en
  // el camino que no descuenta sellos y se cobra una vez por vuelta de tarjeta.
  const beneficioMeta = beneficios.find((b) => !b.intermedio) ?? null;
  const intermedio = beneficios.find((b) => b.intermedio) ?? null;
  const intermediosCobrados = intermedio ? await getIntermediosCobrados(membresia.id).catch(() => new Set<string>()) : new Set<string>();
  const sellos = calcularSellos({ saldo, puntosPorVisita: programa.puntosPorVisita, costoMasBarato: beneficioMeta?.costoPuntos ?? null });
  const historial = historialCrudo.map((f) => describirMovimiento(f, { puntosPorVisita: programa.puntosPorVisita, enSellos: sellos.modo === "sellos" }));
  const origen = await origenLoyalty();
  const urlResena = urlSegura(comercio.googleReviewUrl);

  return (
    <Pantalla>
      {encabezado}
      {/* Si Google falló al emitir, cada visita lo reintenta: sin refresco periódico para no insistir. */}
      <ActualizarSola intervaloMs={membresia.estadoGoogle === "error" ? 0 : 20_000} />

      {aviso && (
        <p
          role="status"
          className={`rounded-2xl px-4 py-3 text-sm ${aviso.tono === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-slate-200/70 text-slate-700"}`}
        >
          {aviso.texto}
        </p>
      )}

      <TarjetaSellos
        nombreComercio={comercio.nombre}
        nombreCliente={persona.nombre}
        color={programa.colorMarca}
        icono={programa.iconoSello}
        logoSrc={comercio.tieneLogo ? `/api/loyalty/logo/${encodeURIComponent(comercio.id)}` : null}
        sellos={sellos}
        saldo={saldo}
        nombreBeneficio={beneficioMeta?.nombre ?? null}
        hito={
          intermedio && !intermediosCobrados.has(intermedio.id)
            ? { sellos: Math.ceil(intermedio.costoPuntos / Math.max(1, programa.puntosPorVisita)), nombre: intermedio.nombre }
            : null
        }
      />
      {/* Guardar la tarjeta en la billetera es lo primero después de verla: un toque y queda en el celular.
          Solo se muestra el botón del dispositivo (Apple en iPhone, Google en el resto). Los dos son los
          botones oficiales de cada marca (ver components/loyalty/BotonWallet.tsx). */}
      {walletGoogleConfigurado() && !esIphone && (
        <div className="space-y-1 text-center">
          {sp.bienvenida && <p className="text-sm font-medium text-slate-900">Un toque y la tarjeta queda en tu celular</p>}
          <BotonGoogleWallet href={`/l/${encodeURIComponent(comercio.id)}/google`} />
        </div>
      )}
      {esIphone && walletAppleConfigurado() && (
        <div className="space-y-1 text-center">
          {sp.bienvenida && <p className="text-sm font-medium text-slate-900">Un toque y la tarjeta queda en tu celular</p>}
          <BotonAppleWallet href={`/l/${encodeURIComponent(comercio.id)}/apple`} />
        </div>
      )}
      {esIphone && !walletAppleConfigurado() && (
        <p className="rounded-2xl bg-white/80 px-4 py-3 text-center text-sm text-slate-500">
          Apple Wallet llega pronto. Mientras tanto, guardá esta página en favoritos: es tu tarjeta.
        </p>
      )}

      <Tarjeta className="flex flex-col items-center gap-3 text-center">
        <p className="text-sm font-semibold text-slate-900">Tu código para la caja</p>
        <div className="rounded-2xl border border-slate-200 bg-white p-2">
          <QrSocio codigo={crearCodigoSocio(membresia.id)} />
        </div>
        <p className="max-w-[16rem] text-xs text-slate-500">
          Mostralo en cada compra: el local lo escanea y te suma el sello. Cuando completás la tarjeta, mostralo para que te entreguen tu premio.
        </p>
      </Tarjeta>

      {canje && (
        <Tarjeta className="text-center">
          <p className="text-sm text-slate-500">Mostrale este código en caja para canjear</p>
          <p className="mt-1 font-semibold text-slate-900">{canje.beneficio}</p>
          <p className="mt-3 font-mono text-4xl font-bold tracking-[0.3em] text-slate-900">{canje.codigo}</p>
          <p className="mt-2 text-xs text-slate-500">
            <CuentaRegresiva hasta={canje.expiraEn} /> · los puntos se descuentan cuando el local lo valida
          </p>
        </Tarjeta>
      )}

      {beneficios.length > 0 && (
        <Tarjeta>
          <h2 className="text-sm font-semibold text-slate-900">Beneficios</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {beneficios.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{b.nombre}</p>
                  <p className="text-xs text-slate-500">
                    {b.intermedio ? "A los " : ""}
                    {sellos.modo === "sellos" ? textoSellos(Math.ceil(b.costoPuntos / programa.puntosPorVisita)) : `${b.costoPuntos} puntos`}
                    {b.intermedio ? " · no te descuenta sellos" : ""}
                  </p>
                </div>
                {b.intermedio ? (
                  // El intermedio lo entrega el local escaneando el QR: no se pide con código.
                  <span className="shrink-0 text-right text-xs text-slate-500">
                    {intermediosCobrados.has(b.id) ? "Ya lo cobraste en esta tarjeta" : saldo >= b.costoPuntos ? "Mostrá tu QR en la caja" : "Seguí sumando"}
                  </span>
                ) : (
                  <BotonCanjear comercioId={comercio.id} beneficioId={b.id} alcanza={saldo >= b.costoPuntos} />
                )}
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      {misiones.length > 0 && (
        <Tarjeta>
          <h2 className="text-sm font-semibold text-slate-900">Sumá más sellos</h2>
          <ul className="mt-3 space-y-4">
            {misiones.map((m) => {
              if (m.tipo === "referido") {
                return (
                  <li key={m.id} className="space-y-2">
                    <p className="text-sm text-slate-700">{descripcionParaCliente(m)}</p>
                    <CompartirReferido
                      link={`${origen}/l/${encodeURIComponent(comercio.id)}?ref=${encodeURIComponent(membresia.id)}`}
                      nombreComercio={comercio.nombre}
                      valor={valorDeMision(m.puntos, programa.puntosPorVisita, sellos.modo === "sellos")}
                    />
                  </li>
                );
              }
              const url = m.tipo === "resena_google" ? urlResena : urlSegura(m.url);
              if (!url) return null;
              return (
                <li key={m.id} className="flex items-center justify-between gap-3">
                  <p className="text-sm text-slate-700">{descripcionParaCliente(m)}</p>
                  <BotonMision
                    url={url}
                    texto={botonParaCliente(m.tipo)}
                    valor={valorDeMision(m.puntos, programa.puntosPorVisita, sellos.modo === "sellos")}
                    cumplida={cumplidas.has(m.id)}
                  />
                </li>
              );
            })}
          </ul>
        </Tarjeta>
      )}

      {historial.length > 0 && (
        <Tarjeta>
          <h2 className="text-sm font-semibold text-slate-900">Tu historial</h2>
          <p className="mt-0.5 text-xs text-slate-500">A qué se debe cada sello de tu tarjeta.</p>
          <ul className="mt-3 divide-y divide-slate-100">
            {historial.map((f) => (
              <li key={f.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{f.titulo}</p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {new Date(f.fecha).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", timeZone: "America/Argentina/Cordoba" })}
                    {f.detalle ? ` · ${f.detalle}` : ""}
                  </p>
                </div>
                <b className={`shrink-0 text-sm font-semibold tabular-nums ${f.suma ? "text-emerald-700" : "text-slate-700"}`}>{f.cantidad}</b>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      <footer className="space-y-2 pt-4 text-center text-xs text-slate-400">
        <p>
          <a href="/privacy#loyalty" className="underline underline-offset-2">
            Privacidad
          </a>
        </p>
        {recibePromos ? (
          <form action={accionDejarPromociones}>
            <input type="hidden" name="comercioId" value={comercio.id} />
            <button type="submit" className="underline underline-offset-2">
              Dejar de recibir promociones de este local
            </button>
          </form>
        ) : (
          <p>No recibís promociones de este local.</p>
        )}
        <form action={accionDarseDeBaja}>
          <input type="hidden" name="comercioId" value={comercio.id} />
          <button type="submit" className="underline underline-offset-2">
            Borrar mi tarjeta y mis datos de este local
          </button>
        </form>
      </footer>
    </Pantalla>
  );
}
