import type { Metadata } from "next";
import Link from "next/link";
import { getCuentas, contarSucursalesPorCuenta } from "@/lib/db";
import { metricaActual, citasIA, ingresoNFC } from "@/lib/types";
import { fmtARS } from "@/lib/format";
import ClienteCardMenu from "@/components/ClienteCardMenu";
import {
  Card,
  PageHeader,
  PlanBadge,
  EstadoBadge,
  Stars,
} from "@/components/ui";
import { asegurarAdminPagina } from "@/lib/auth";

export const metadata: Metadata = { title: "Clientes" };
export const dynamic = "force-dynamic";

export default async function ClientesPage({ searchParams }: { searchParams: Promise<{ bajas?: string }> }) {
  await asegurarAdminPagina();
  const { bajas } = await searchParams;
  const verBajas = bajas === "1";
  const [todos, sucursalesPorCuenta] = await Promise.all([
    getCuentas(),
    contarSucursalesPorCuenta(),
  ]);
  // Los dados de baja no se borran (borrar un cliente borra también sus piezas): se ocultan del listado y se
  // pueden ver con un botón. Sus carteles y tarjetas siguen funcionando igual.
  const enBaja = todos.filter((c) => c.estado === "baja").length;
  const clientes = verBajas ? todos : todos.filter((c) => c.estado !== "baja");
  const ordenados = [...clientes].sort((a, b) => a.nombre.localeCompare(b.nombre));

  return (
    <div>
      <PageHeader
        title="Clientes"
        subtitle={`${clientes.length} cuentas en cartera${enBaja > 0 && !verBajas ? ` · ${enBaja} en baja ocultas` : ""}`}
        actions={
          <Link
            href="/admin/clientes/nuevo"
            className="inline-flex min-h-[36px] items-center rounded-full bg-[#1F4E80] px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-[#183F68]"
          >
            + Nuevo cliente
          </Link>
        }
      />

      {enBaja > 0 && (
        <p className="mb-3 text-sm">
          <Link href={verBajas ? "/admin/clientes" : "/admin/clientes?bajas=1"} className="font-medium text-[#1F4E80] underline underline-offset-2">
            {verBajas ? "Ocultar los clientes dados de baja" : `Ver los ${enBaja} clientes dados de baja`}
          </Link>
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ordenados.map((c) => {
          const m = metricaActual(c);
          const nSucursales = sucursalesPorCuenta.get(c.id) ?? 0;
          return (
            <Card key={c.id} className="h-full transition-shadow hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/admin/clientes/${c.id}`} className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <div className="max-w-full truncate font-semibold text-slate-900">{c.nombre}</div>
                    {nSucursales > 0 && (
                      <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {nSucursales} sucursal{nSucursales === 1 ? "" : "es"}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-600">
                    {nSucursales > 0 ? c.rubro : `${c.rubro} · ${c.zona}`}
                  </div>
                </Link>
                <div className="flex items-center gap-1">
                  <PlanBadge plan={c.plan} />
                  <ClienteCardMenu id={c.id} nombre={c.nombre} />
                </div>
              </div>

              <Link href={`/admin/clientes/${c.id}`}>
                <div className="mt-4 flex items-center justify-between">
                  {m ? <Stars rating={m.ratingPromedio} /> : <span className="text-xs text-slate-600">sin datos</span>}
                  <EstadoBadge estado={c.estado} />
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-[#EEF0F3] pt-3 text-center">
                  <div>
                    <dt className="text-[11px] text-slate-600">Reseñas</dt>
                    <dd className="text-sm font-semibold text-slate-800">
                      {m?.resenasTotal ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-600">Visitas</dt>
                    <dd className="text-sm font-semibold text-slate-800">
                      {m?.visitasPerfil ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-600">IA</dt>
                    <dd className="text-sm font-semibold text-slate-800">
                      {c.plan === "Premium" ? citasIA(m) : "—"}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                  <span>Abono {fmtARS(c.fee)}</span>
                  <span>NFC {fmtARS(ingresoNFC(c))}</span>
                </div>
              </Link>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
