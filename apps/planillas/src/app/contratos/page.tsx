import Link from "next/link";
import { esUsuarioEntidad } from "@inventario/types";
import { panelCardClass } from "@inventario/ui/panel";
import { PlanillasShell } from "@/components/PlanillasShell";
import { EntidadSwitcher } from "@/components/EntidadSwitcher";
import { PlanillasVistaBajas } from "@/components/PlanillasVistaBajas";
import { SinEmpresasPlanillas } from "@/components/ProcesoResumenCard";
import { VersionesContratoButton, type VersionContratoLista } from "@/components/ficha/VersionesContratoButton";
import { requirePlanillasProfile, puedeCrearEntidad, puedeEscribirPlanillas } from "@/lib/auth/access";
import { listEntidadesPlanillas } from "@/lib/actions/entidades";
import { listTrabajadores } from "@/lib/actions/trabajadores";
import {
  claseTonoEstadoContrato,
  contratoMasReciente,
  contratoPrimeroFirmado,
  documentoCargado,
  documentosSubidosDeContrato,
  estadoVisibleContrato,
  faltaCuspp,
  ETAPA_CONTRATO_FILTRO_LABEL,
  flujoDesdeTrabajador,
  hrefPasoTrabajador,
  HORIZONTE_VENCIMIENTO_DIAS,
  parseEtapaContratoFiltro,
  pensionAltaLista,
  resolverEtapaContrato,
  tRegistroAltaLista,
} from "@/lib/flujo-ficha";
import { compareTrabajadoresPorNumero, formatFechaPlanilla, formatNumeroTrabajador, nombreCompleto, TIEMPO_LABEL } from "@/lib/planillas-labels";

function IconoEstado({ listo }: { listo: boolean }) {
  if (listo) {
    return (
      <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M3.5 8.5 6.5 11.5 12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M4 4 12 12" strokeLinecap="round" />
      <path d="M12 4 4 12" strokeLinecap="round" />
    </svg>
  );
}

function Marca({ listo }: { listo: boolean }) {
  if (!listo) return <span className="text-amber-800">Falta</span>;
  return (
    <span className="inline-flex text-emerald-700" title="Listo" aria-label="Listo">
      <IconoEstado listo />
    </span>
  );
}

function CeldaSistemaPension({ flujo }: { flujo: ReturnType<typeof flujoDesdeTrabajador> }) {
  const tipo = flujo.pension?.tipo;
  if (tipo === "ONP") return <span>ONP</span>;
  if (tipo !== "AFP") {
    return (
      <span className="text-muted-foreground" title="Sin sistema de pensión">
        —
      </span>
    );
  }
  const validado = pensionAltaLista(flujo) && !faltaCuspp(flujo.pension);
  return (
    <span className="inline-flex items-center gap-1">
      <span>AFP</span>
      <span
        className={validado ? "inline-flex text-emerald-700" : "inline-flex text-red-600"}
        title={validado ? "AFP validada" : "AFP sin validar"}
        aria-label={validado ? "AFP validada" : "AFP sin validar"}
      >
        <IconoEstado listo={validado} />
      </span>
    </span>
  );
}

function CeldaSolicitudMt({ jornada, tieneSolicitud }: { jornada: string | null | undefined; tieneSolicitud: boolean }) {
  if (jornada === "TIEMPO_COMPLETO") {
    return (
      <span className="text-muted-foreground" title="El tiempo completo no lleva solicitud al MT">
        —
      </span>
    );
  }
  return <Marca listo={tieneSolicitud} />;
}

function MarcaAsignacion({ recibe, cargado }: { recibe: boolean | null; cargado: boolean }) {
  if (cargado) return <Marca listo />;
  if (recibe) return <Marca listo={false} />;
  return (
    <span className="text-muted-foreground" title="No recibe asignación familiar">
      —
    </span>
  );
}

function plusDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function hrefContratos(entidadId: string, etapa?: string, bajas?: boolean) {
  const query = new URLSearchParams({ entidadId });
  if (etapa && etapa !== "todos") query.set("etapa", etapa);
  if (bajas) query.set("bajas", "1");
  return `/contratos?${query.toString()}`;
}

function etiquetaTipoContrato(jornada: string | null | undefined): string | null {
  if (jornada === "TIEMPO_COMPLETO" || jornada === "TIEMPO_PARCIAL") return TIEMPO_LABEL[jornada];
  return null;
}

function fechaAltaFila(trabajador: { fecha_ingreso: string | null }, flujo: ReturnType<typeof flujoDesdeTrabajador>) {
  const primero = contratoPrimeroFirmado(flujo.contratos);
  return trabajador.fecha_ingreso ?? primero?.fecha_inicio ?? null;
}

export default async function ContratosPage({
  searchParams,
}: {
  searchParams: { entidadId?: string; etapa?: string; bajas?: string };
}) {
  const profile = await requirePlanillasProfile();
  const canCreate = puedeCrearEntidad(profile);
  const esEstudio = puedeEscribirPlanillas(profile);
  const entidades = await listEntidadesPlanillas();
  const selectedId =
    searchParams.entidadId && entidades.some((e) => e.id === searchParams.entidadId)
      ? searchParams.entidadId
      : entidades[0]?.id ?? "";
  const filtro = parseEtapaContratoFiltro(searchParams.etapa);
  const mostrarBajas = searchParams.bajas === "1";
  const hoy = new Date().toISOString().slice(0, 10);
  const limite = plusDays(hoy, HORIZONTE_VENCIMIENTO_DIAS);
  const trabajadores = selectedId ? await listTrabajadores(selectedId) : [];
  const filas = trabajadores
    .map((trabajador) => {
      const flujo = flujoDesdeTrabajador(trabajador);
      const ultimo = contratoMasReciente(flujo.contratos);
      const alta = tRegistroAltaLista(flujo);
      const versiones: VersionContratoLista[] = flujo.contratos
        .filter((contrato) => contrato.estado !== "BAJA")
        .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))
        .map((contrato, index) => {
          const visible = estadoVisibleContrato(contrato, flujo.documentos, alta && index === 0);
          return {
            version: contrato.version ?? 0,
            fechas: `${formatFechaPlanilla(contrato.fecha_inicio)} – ${formatFechaPlanilla(contrato.fecha_fin)}`,
            estado: visible.etiqueta,
            tono: visible.tono,
            vigente: contrato.es_vigente,
          };
        });
      return {
        trabajador,
        flujo,
        ultimo,
        versiones,
        fechaAlta: fechaAltaFila(trabajador, flujo),
        etapa: resolverEtapaContrato(trabajador, esEstudio, { hoy, limite }),
      };
    })
    .sort((a, b) => compareTrabajadoresPorNumero(a.trabajador, b.trabajador));
  const porEstado = filas.filter((fila) =>
    mostrarBajas ? fila.trabajador.estado === "CESADA" : fila.trabajador.estado !== "CESADA",
  );
  const hayBajas = filas.some((fila) => fila.trabajador.estado === "CESADA");
  const visibles =
    filtro === "todos"
      ? porEstado
      : filtro === "pendientes"
        ? porEstado.filter((fila) => fila.etapa.pendiente)
        : porEstado.filter((fila) => fila.etapa.id === filtro);
  const queryExtraParts = [
    filtro !== "todos" ? `etapa=${filtro}` : null,
    mostrarBajas ? "bajas=1" : null,
  ].filter(Boolean);
  const queryExtra = queryExtraParts.length > 0 ? queryExtraParts.join("&") : undefined;

  return (
    <PlanillasShell profile={profile} entidadId={selectedId || undefined}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-primary sm:text-2xl">Contrato</h1>
          {entidades.length > 0 ? (
            <>
              <span className="text-muted-foreground" aria-hidden>
                &gt;
              </span>
              <EntidadSwitcher
                entidades={entidades}
                selectedId={selectedId}
                locked={esUsuarioEntidad(profile.rol)}
                hrefBase="/contratos"
                queryExtra={queryExtra}
                inline
              />
            </>
          ) : null}
        </div>

        {entidades.length === 0 ? (
          <SinEmpresasPlanillas canCreate={canCreate} />
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-medium text-foreground">
                {mostrarBajas
                  ? "Bajas"
                  : filtro === "todos"
                    ? "Todos los contratos"
                    : ETAPA_CONTRATO_FILTRO_LABEL[filtro]}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <PlanillasVistaBajas entidadId={selectedId} checked={mostrarBajas} hrefBase="/contratos" />
                {hayBajas && !mostrarBajas ? (
                  <span className="text-muted-foreground">Hay trabajadores de baja ocultos.</span>
                ) : null}
                <p className="text-muted-foreground">
                  {visibles.length} de {porEstado.length}
                </p>
                {filtro !== "todos" ? (
                  <Link
                    href={hrefContratos(selectedId, undefined, mostrarBajas)}
                    className="text-primary hover:underline"
                  >
                    Ver todos
                  </Link>
                ) : null}
              </div>
            </div>

            <div className={`${panelCardClass} panel-scroll-table overflow-x-auto p-0`}>
              <table className="w-full min-w-[1480px] text-left text-sm">
                <thead className="border-b bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Nº</th>
                    <th className="px-3 py-2 font-medium">DNI</th>
                    <th className="px-3 py-2 font-medium">Nombre</th>
                    <th className="px-3 py-2 font-medium">Doc. DNI</th>
                    <th className="px-3 py-2 font-medium">Ficha</th>
                    <th className="px-3 py-2 font-medium">Pensiones</th>
                    <th className="px-3 py-2 font-medium" title="Constancia de asignación familiar, si la recibe">
                      Asignación familiar
                    </th>
                    <th className="px-3 py-2 font-medium" title="Jornada del contrato más reciente">
                      Tipo
                    </th>
                    <th className="px-3 py-2 font-medium">Contrato</th>
                    <th className="px-3 py-2 font-medium" title="PDF firmado del contrato más reciente">
                      Contrato firmado
                    </th>
                    <th className="px-3 py-2 font-medium" title="Solicitud de registro al MTPE. No aplica en tiempo completo.">
                      Solicitud al MT
                    </th>
                    <th className="px-3 py-2 font-medium">Fecha de alta</th>
                    <th className="px-3 py-2 font-medium" title="AFP validada, AFP pendiente u ONP">
                      Sistema de Pensiones
                    </th>
                    <th className="px-3 py-2 font-medium">T-Registro</th>
                    <th className="px-3 py-2 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.length === 0 ? (
                    <tr>
                      <td className="px-3 py-8 text-muted-foreground" colSpan={15}>
                        {filas.length === 0
                          ? "No hay trabajadores en esta empresa."
                          : mostrarBajas
                            ? "No hay bajas."
                            : hayBajas
                              ? "No hay contratos activos en este paso. Marque Mostrar bajas para ver a los cesados."
                              : "No hay contratos en este paso."}
                      </td>
                    </tr>
                  ) : (
                    visibles.map(({ trabajador, flujo, ultimo, versiones, fechaAlta, etapa }) => {
                      const respaldos = documentosSubidosDeContrato(ultimo, flujo.documentos);
                      return (
                        <tr key={trabajador.id} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="px-3 py-2 font-mono">{formatNumeroTrabajador(trabajador.numero) || "—"}</td>
                          <td className="px-3 py-2 font-mono">{trabajador.persona.dni}</td>
                          <td className="px-3 py-2">
                            <Link
                              href={hrefPasoTrabajador(trabajador.id, etapa.tab)}
                              className="font-medium text-primary hover:underline"
                            >
                              {nombreCompleto(trabajador.persona)}
                              {trabajador.estado === "CESADA" ? " · Baja" : ""}
                            </Link>
                          </td>
                          <td className="px-3 py-2">
                            <Marca listo={documentoCargado(flujo.documentos, "DNI")} />
                          </td>
                          <td className="px-3 py-2">
                            <Marca listo={documentoCargado(flujo.documentos, "FICHA_DATOS")} />
                          </td>
                          <td className="px-3 py-2">
                            <Marca listo={documentoCargado(flujo.documentos, "PENSIONES_FIRMADO")} />
                          </td>
                          <td className="px-3 py-2">
                            <MarcaAsignacion
                              recibe={trabajador.recibe_asignacion_familiar}
                              cargado={documentoCargado(flujo.documentos, "ASIGNACION_FAMILIAR")}
                            />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            {etiquetaTipoContrato(ultimo?.jornada ?? trabajador.jornada) ?? (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            {ultimo?.fecha_inicio || ultimo?.fecha_fin ? (
                              <span className="inline-flex items-center gap-1.5">
                                <VersionesContratoButton versiones={versiones} />
                                {formatFechaPlanilla(ultimo.fecha_inicio)} – {formatFechaPlanilla(ultimo.fecha_fin)}
                              </span>
                            ) : (
                              <span className="text-amber-800">Falta</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <Marca listo={respaldos.pdf} />
                          </td>
                          <td className="px-3 py-2">
                            <CeldaSolicitudMt
                              jornada={ultimo?.jornada ?? trabajador.jornada}
                              tieneSolicitud={respaldos.solicitud}
                            />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            {fechaAlta ? formatFechaPlanilla(fechaAlta) : <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <CeldaSistemaPension flujo={flujo} />
                          </td>
                          <td className="px-3 py-2">
                            <Marca listo={tRegistroAltaLista(flujo)} />
                          </td>
                          <td className="px-3 py-2">
                            {trabajador.estado === "CESADA" ? (
                              <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                                Baja
                              </span>
                            ) : versiones[0] ? (
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${claseTonoEstadoContrato(versiones[0].tono)}`}
                              >
                                {versiones[0].estado}
                              </span>
                            ) : (
                              "Falta"
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </PlanillasShell>
  );
}
