import LinkQrClub from "@/components/portal/LinkQrClub";
import CampaniaClub from "@/components/portal/CampaniaClub";
import { Card } from "@/components/ui";
import ConstructorTarjeta from "@/components/portal/ConstructorTarjeta";

// Pestaña "Tarjeta del club": el dueño arma su tarjeta y la prueba. Arriba el
// constructor con vista previa; abajo "Probar", con lo que falta para que un
// cliente real pueda guardarla en su celular y los carteles para hacerlo.

export type CartelPrueba = { id: string; etiqueta: string; soporte: string; url: string; qr: string | null };

type Estado = "listo" | "falta" | "espera";

function Fila({ estado, titulo, detalle }: { estado: Estado; titulo: string; detalle: string }) {
  const marca =
    estado === "listo"
      ? { texto: "Listo", cls: "bg-[#EAF7F0] text-[#0B5E40]" }
      : estado === "falta"
        ? { texto: "Falta", cls: "bg-[#FFF4E8] text-[#8A3F00]" }
        : { texto: "En espera", cls: "bg-[#EEF0F3] text-slate-700" };
  return (
    <li className="flex items-start gap-3 border-b border-[#EEF0F3] py-3 last:border-b-0">
      <span className={`mt-0.5 inline-block w-[68px] shrink-0 rounded-md px-2 py-0.5 text-center text-[11.5px] font-semibold ${marca.cls}`}>{marca.texto}</span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{titulo}</p>
        <p className="text-xs text-slate-600">{detalle}</p>
      </div>
    </li>
  );
}

export default function PanelTarjeta({
  codigoAcceso,
  comercioId,
  nombreLocal,
  linkClub,
  qrClub,
  inicial,
  puntosPorVisita,
  tieneLogo,
  logoSrc,
  tienePremio,
  googleConectado,
  claseGoogle,
  appleListo,
  tarjetasConError,
  carteles,
  linkCartel,
  campania,
  registrosCampania,
}: {
  codigoAcceso: string;
  comercioId: string;
  nombreLocal: string;
  linkClub: string;
  /** QR del link del club, como imagen PNG en data URL (null si no se pudo generar). */
  qrClub: string | null;
  inicial: { color: string; icono: string; premio: string; sellosMeta: number; sellosBienvenida: number; intermedio: string; sellosIntermedio: number };
  puntosPorVisita: number;
  tieneLogo: boolean;
  logoSrc: string | null;
  tienePremio: boolean;
  googleConectado: boolean;
  claseGoogle: boolean;
  appleListo: boolean;
  tarjetasConError: number;
  carteles: CartelPrueba[];
  /** Cartel del club para imprimir (/portal/<código>/cartel/<local>). */
  linkCartel: string;
  campania: { codigo: string | null; sellos: number };
  registrosCampania: number;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[15px] font-bold text-slate-900">Tarjeta del club</h2>
        <p className="mt-0.5 text-[13px] text-slate-600">Armá cómo se ve y qué regala tu tarjeta. Los cambios llegan a tus clientes cuando guardás.</p>
      </div>

      <LinkQrClub link={linkClub} qr={qrClub} nombreLocal={nombreLocal} linkCartel={linkCartel} />

      <CampaniaClub
        codigo={codigoAcceso}
        comercioId={comercioId}
        linkClub={linkClub}
        linkCartel={linkCartel}
        inicial={campania}
        registros30d={registrosCampania}
      />

      <ConstructorTarjeta
        codigo={codigoAcceso}
        comercioId={comercioId}
        nombreLocal={nombreLocal}
        inicial={inicial}
        tieneLogo={tieneLogo}
        logoSrc={logoSrc}
        puntosPorVisitaActual={puntosPorVisita}
      />

      <div>
        <h2 className="text-[15px] font-bold text-slate-900">Probá tu tarjeta</h2>
        <p className="mt-0.5 text-[13px] text-slate-600">Registrate como si fueras un cliente y guardala en tu celular antes de abrirla al público.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Qué falta</h3>
          <ul className="mt-2">
            <Fila estado={tienePremio ? "listo" : "falta"} titulo="Premio cargado" detalle={tienePremio ? "Tus clientes tienen algo para canjear." : "Sin premio, no hay nada para canjear. Guardá la tarjeta con un premio."} />
            <Fila estado={tieneLogo ? "listo" : "falta"} titulo="Logo del local" detalle={tieneLogo ? "Se ve en la tarjeta y en Wallet." : "Sin logo se muestra la inicial del local. Subilo arriba."} />
            <Fila
              estado={carteles.length > 0 ? "listo" : "falta"}
              titulo="Cartel que lleva al club"
              detalle={carteles.length > 0 ? `${carteles.length} ${carteles.length === 1 ? "pieza lleva" : "piezas llevan"} a tu club.` : "Ninguna pieza lleva al club todavía. Pedile al equipo que cree una."}
            />
            <Fila
              estado={googleConectado ? (claseGoogle ? "listo" : "falta") : "falta"}
              titulo="Google Wallet"
              detalle={googleConectado ? (claseGoogle ? "Tu tarjeta ya está creada en Google." : "Guardá la tarjeta para crearla en Google.") : "Falta conectar Google Wallet. Lo hace el equipo de MetricsField."}
            />
            <Fila estado={appleListo ? "listo" : "espera"} titulo="Apple Wallet" detalle={appleListo ? "Los clientes con iPhone pueden agregarla." : "Se habilita en cuanto Apple apruebe la cuenta. Los clientes con iPhone ven la tarjeta web mientras tanto."} />
            {tarjetasConError > 0 && (
              <Fila estado="falta" titulo="Tarjetas con error" detalle={`${tarjetasConError} ${tarjetasConError === 1 ? "tarjeta no llegó" : "tarjetas no llegaron"} a Wallet. Se reintenta solo cuando el cliente la abre.`} />
            )}
          </ul>
        </Card>

        <Card variant="glass">
          <h3 className="text-sm font-semibold text-slate-900">Probala desde tu celular</h3>
          <p className="mb-3 mt-0.5 text-xs text-slate-600">
            Escaneá el código con la cámara, registrate y guardá la tarjeta. Los sellos no los suma el toque: los carga el local en la Caja al escanear la tarjeta del socio.
          </p>
          {carteles.length === 0 ? (
            <div className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">
              <p>Todavía no hay ningún cartel que lleve a tu club. No hace falta para empezar: usá el link y el QR de arriba.</p>
            </div>
          ) : (
            <ul className="space-y-4">
              {carteles.map((c) => (
                <li key={c.id} className="flex items-center gap-4">
                  {c.qr ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.qr} alt={`Código QR de la pieza ${c.etiqueta || c.id}`} width={112} height={112} className="h-28 w-28 shrink-0 rounded-lg border border-[#E4E6EA] bg-white" />
                  ) : (
                    <div className="h-28 w-28 shrink-0 rounded-lg border border-dashed border-[#D6D9DE]" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{c.etiqueta || "Pieza sin nombre"}</p>
                    <p className="text-xs text-slate-600">{c.soporte}</p>
                    <p className="mt-1 break-all font-mono text-[11px] text-slate-600">{c.url}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
