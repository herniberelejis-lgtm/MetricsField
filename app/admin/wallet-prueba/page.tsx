import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { asegurarAdminPagina } from "@/lib/auth";
import { estadoWalletYAvisos } from "@/lib/db/estado-wallet";
import PaseDemo from "./PaseDemo";

export const metadata: Metadata = { title: "Estado de Wallet y avisos" };
export const dynamic = "force-dynamic";

// Solo dice SI cada variable está cargada, nunca su valor.
const VARIABLES = [
  "GOOGLE_WALLET_ISSUER_ID",
  "GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_WALLET_SERVICE_ACCOUNT_KEY",
] as const;

export default async function WalletPruebaPage() {
  await asegurarAdminPagina();
  const estado = VARIABLES.map((nombre) => ({ nombre, cargada: Boolean(process.env[nombre]) }));
  const todas = estado.every((v) => v.cargada);
  const chequeos = await estadoWalletYAvisos();
  const pendientes = chequeos.filter((c) => !c.ok).length;

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Estado de Wallet y avisos"
        subtitle="Qué está listo y qué falta para que las tarjetas en Wallet y los avisos del club anden en este ambiente. No muestra ningún valor, solo si está cargado."
      />

      <Card className="mb-4">
        <p className="text-sm font-semibold text-slate-900">
          {pendientes === 0 ? "Todo listo en este ambiente" : `Faltan ${pendientes} cosa(s)`}
        </p>
        <ul className="mt-3 space-y-3">
          {chequeos.map((c) => (
            <li key={c.clave} className="flex items-start gap-2 text-sm">
              <span className={c.ok ? "text-emerald-600" : "text-rose-600"} aria-hidden>
                {c.ok ? "✓" : "✕"}
              </span>
              <span className="min-w-0">
                <span className="font-medium text-slate-900">{c.titulo}</span>
                <span className="block text-xs text-slate-600">{c.detalle}</span>
                {c.accion && <span className="block text-xs text-[#8A3F00]">{c.accion}</span>}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mb-4">
        <p className="text-sm font-semibold text-slate-900">Prueba de Google Wallet: configuración</p>
        <ul className="mt-3 space-y-1.5 text-sm">
          {estado.map((v) => (
            <li key={v.nombre} className="flex items-center gap-2">
              <span className={v.cargada ? "text-emerald-600" : "text-rose-600"} aria-hidden>
                {v.cargada ? "✓" : "✕"}
              </span>
              <code className="text-xs text-slate-700">{v.nombre}</code>
              <span className="text-xs text-slate-400">{v.cargada ? "cargada" : "falta"}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        {todas ? (
          <PaseDemo />
        ) : (
          <p className="text-sm text-slate-500">
            Faltan variables en este ambiente. En Vercel están cargadas solo para Preview: abrí esta
            página desde la preview de la rama, no desde producción.
          </p>
        )}
      </Card>
    </div>
  );
}
