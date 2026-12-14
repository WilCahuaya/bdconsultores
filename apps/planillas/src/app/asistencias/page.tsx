import Link from "next/link";
import { esUsuarioEntidad } from "@inventario/types";
import { panelCardClass } from "@inventario/ui/panel";
import { PlanillasShell } from "@/components/PlanillasShell";
import { EntidadSwitcher } from "@/components/EntidadSwitcher";
import { AsistenciasMesBar, DescargarAsistenciaTrabajador } from "@/components/ficha/AsistenciasMesBar";
import { AsistenciaMesEstado, type EstadoAsistenciaMes } from "@/components/ficha/AsistenciaMesEstado";
import { AsistenciaNotaIcono } from "@/components/ficha/AsistenciaNotaField";
import { AsistenciaDiaEncabezados, AsistenciaHorasCeldas } from "@/components/ficha/AsistenciaSemana";
import { PlanillasVistaBajas } from "@/components/PlanillasVistaBajas";
import { requirePlanillasProfile, puedeCrearEntidad, puedeEditarFichaLaboral } from "@/lib/auth/access";
import { listEntidadesPlanillas } from "@/lib/actions/entidades";
import { listTrabajadores } from "@/lib/actions/trabajadores";
import { listarFeriadosMes, listDocumentosAsistenciaAnio, listInsumosHorasAsistencia } from "@/lib/actions/asistencias";
import {
  esMesAsistencia,
  etiquetaMesAsistencia,
  formatoHorasRedondeadas,
  MES_ABREV,
  mesActualLima,
  horarioAsistenciaDelMes,
  minutosTrabajadosDelMes,
  trabajadorActivoEnMes,
  type ContratoHorarioMes,
  type RangoFecha,
} from "@/lib/horario-asistencia";
import { compareTrabajadoresPorNumero, formatNumeroTrabajador, nombreCompleto } from "@/lib/planillas-labels";

function mesesDelAnio(anio: number): string[] {
  return Array.from({ length: 12 }, (_, index) => `${anio}-${String(index + 1).padStart(2, "0")}`);
}

function estadoAsistenciaMes(
  mes: string,
  mesHoy: string,
  fechaIngreso: string | null,
  fechaCese: string | null,
  subido: boolean,
): EstadoAsistenciaMes {
  if (subido) return "subido";
  if (mes > mesHoy || !trabajadorActivoEnMes(mes, fechaIngreso, fechaCese)) return "no-aplica";
  return "falta";
}

export default async function AsistenciasPage({
  searchParams,
}: {
  searchParams: { entidadId?: string; mes?: string; bajas?: string };
}) {
  const profile = await requirePlanillasProfile();
  const canCreate = puedeCrearEntidad(profile);
  const canWrite = puedeEditarFichaLaboral(profile);
  const entidades = await listEntidadesPlanillas();
  const selectedId =
    searchParams.entidadId && entidades.some((e) => e.id === searchParams.entidadId)
      ? searchParams.entidadId
      : entidades[0]?.id ?? "";
  const mes = searchParams.mes && esMesAsistencia(searchParams.mes) ? searchParams.mes : mesActualLima();
  const mostrarBajas = searchParams.bajas === "1";
  const mesHoy = mesActualLima();
  const anio = Number(mes.slice(0, 4));
  const meses = mesesDelAnio(anio);
  const [trabajadores, documentos, feriados, insumosHoras] = selectedId
    ? await Promise.all([
        listTrabajadores(selectedId),
        listDocumentosAsistenciaAnio(selectedId, anio),
        listarFeriadosMes(selectedId, mes),
        listInsumosHorasAsistencia(selectedId, mes),
      ])
    : [[], [], [], { contratos: [], vacaciones: [] }];
  const contratosPorRelacion = new Map<string, ContratoHorarioMes[]>();
  for (const contrato of insumosHoras.contratos) {
    const lista = contratosPorRelacion.get(contrato.relacionId) ?? [];
    lista.push(contrato);
    contratosPorRelacion.set(contrato.relacionId, lista);
  }
  const vacacionesPorRelacion = new Map<string, RangoFecha[]>();
  for (const vacacion of insumosHoras.vacaciones) {
    const lista = vacacionesPorRelacion.get(vacacion.relacionId) ?? [];
    lista.push({ inicio: vacacion.inicio, fin: vacacion.fin });
    vacacionesPorRelacion.set(vacacion.relacionId, lista);
  }
  const subidoPorRelacion = new Map<string, Set<string>>();
  const notaPorRelacion = new Map<string, string | null>();
  for (const documento of documentos) {
    if (documento.storage_path) {
      const mesesSubidos = subidoPorRelacion.get(documento.relacion_id) ?? new Set<string>();
      mesesSubidos.add(documento.mes);
      subidoPorRelacion.set(documento.relacion_id, mesesSubidos);
    }
    if (documento.mes === mes) notaPorRelacion.set(documento.relacion_id, documento.nota);
  }
  const enAnio = trabajadores.filter((t) =>
    meses.some((item) => trabajadorActivoEnMes(item, t.fecha_ingreso, t.fecha_cese)),
  );
  const hayBajas = enAnio.some((t) => t.estado === "CESADA");
  const activos = enAnio
    .filter((t) => (mostrarBajas ? t.estado === "CESADA" : t.estado !== "CESADA"))
    .sort(compareTrabajadoresPorNumero);
  const queryExtraParts = [`mes=${mes}`, mostrarBajas ? "bajas=1" : null].filter(Boolean);
  const queryExtra = queryExtraParts.join("&");
  let subidos = 0;
  let corresponden = 0;
  for (const trabajador of activos) {
    for (const item of meses) {
      const estado = estadoAsistenciaMes(
        item,
        mesHoy,
        trabajador.fecha_ingreso,
        trabajador.fecha_cese,
        subidoPorRelacion.get(trabajador.id)?.has(item) ?? false,
      );
      if (estado === "no-aplica") continue;
      corresponden += 1;
      if (estado === "subido") subidos += 1;
    }
  }
  const columnas = 24;
  const etiquetaMes = etiquetaMesAsistencia(mes);

  return (
    <PlanillasShell profile={profile} entidadId={selectedId || undefined}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-primary sm:text-2xl">Asistencias</h1>
          {entidades.length > 0 ? (
            <>
              <span className="text-muted-foreground" aria-hidden>
                &gt;
              </span>
              <EntidadSwitcher
                entidades={entidades}
                selectedId={selectedId}
                locked={esUsuarioEntidad(profile.rol)}
                hrefBase="/asistencias"
                queryExtra={queryExtra}
                inline
              />
            </>
          ) : null}
        </div>

        {entidades.length === 0 ? (
          <div className={`${panelCardClass} space-y-2 p-5 text-sm text-muted-foreground`}>
            <p>No hay empresas con Planillas activas.</p>
            {canCreate ? (
              <Link href="/empresas/nueva" className="font-medium text-primary hover:underline">
                Crear empresa
              </Link>
            ) : (
              <p>Pida al contador que cree la empresa o active Planillas en Inventarios.</p>
            )}
          </div>
        ) : (
          <>
            {selectedId ? (
              <AsistenciasMesBar
                key={`${selectedId}-${mes}`}
                entidadId={selectedId}
                mesInicial={mes}
                feriadosIniciales={feriados}
                canWrite={canWrite}
              />
            ) : null}

            <section className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <PlanillasVistaBajas entidadId={selectedId} checked={mostrarBajas} hrefBase="/asistencias" />
                {hayBajas && !mostrarBajas ? (
                  <span>Hay trabajadores de baja ocultos.</span>
                ) : null}
                <span className="inline-flex items-center gap-1.5">
                  <AsistenciaMesEstado estado="subido" etiqueta="" decorativo />
                  Subido
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <AsistenciaMesEstado estado="falta" etiqueta="" decorativo />
                  Falta
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <AsistenciaMesEstado estado="no-aplica" etiqueta="" decorativo />
                  No aplica
                </span>
                <span>La X es un día que no trabaja. Horas es el total del mes elegido, sin feriados ni vacaciones.</span>
                <span className="sm:ml-auto">
                  {corresponden > 0 ? `Subidos: ${subidos} de ${corresponden}` : "Aún no hay meses que correspondan."}
                </span>
              </div>
              <div className={`${panelCardClass} p-0`}>
                <div className="overflow-x-auto">
                <table className="w-max min-w-full whitespace-nowrap border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-muted-foreground">
                      <th className="border border-border px-2 py-1.5 align-middle text-sm font-medium">
                        Nº
                      </th>
                      <th className="border border-border px-2 py-1.5 align-middle text-sm font-medium">
                        DNI
                      </th>
                      <th className="border border-border px-2 py-1.5 align-middle text-sm font-medium">
                        Nombre
                      </th>
                      <AsistenciaDiaEncabezados />
                      <th
                        className="border border-border bg-primary/10 px-2 py-1.5 text-center align-middle text-xs font-medium text-foreground"
                        title="Horas del mes elegido, redondeadas. No incluye feriados ni vacaciones."
                      >
                        Horas
                      </th>
                      {meses.map((item) => (
                        <th
                          key={item}
                          className={`border border-border px-1 py-1.5 text-center text-[11px] font-medium ${item === mes ? "bg-primary/10 text-foreground" : ""}`}
                        >
                          {MES_ABREV[Number(item.slice(5, 7)) - 1]}
                        </th>
                      ))}
                      <th className="border border-border px-2 py-1.5 text-center align-middle text-xs font-medium">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activos.length === 0 ? (
                      <tr>
                        <td className="px-4 py-8 text-muted-foreground" colSpan={columnas}>
                          {mostrarBajas
                            ? `No hay bajas en ${anio}.`
                            : hayBajas
                              ? `No hay trabajadores activos en ${anio}. Marque Mostrar bajas para ver a los cesados.`
                              : `No hay trabajadores activos en ${anio}.`}
                        </td>
                      </tr>
                    ) : (
                      activos.map((trabajador) => {
                        const mesesSubidos = subidoPorRelacion.get(trabajador.id);
                        const nombre = nombreCompleto(trabajador.persona);
                        const activoMes = trabajadorActivoEnMes(mes, trabajador.fecha_ingreso, trabajador.fecha_cese);
                        const contratos = contratosPorRelacion.get(trabajador.id) ?? [];
                        const horarioMes = horarioAsistenciaDelMes(mes, contratos, trabajador.horario);
                        const minutosMes = minutosTrabajadosDelMes({
                          mes,
                          horarioFicha: trabajador.horario,
                          fechaIngreso: trabajador.fecha_ingreso,
                          fechaCese: trabajador.fecha_cese,
                          feriados,
                          vacaciones: vacacionesPorRelacion.get(trabajador.id) ?? [],
                          contratos,
                        });
                        return (
                          <tr key={trabajador.id} className="border-b last:border-0 hover:bg-muted/30">
                            <td className="px-3 py-2 font-mono align-middle">{formatNumeroTrabajador(trabajador.numero) || "—"}</td>
                            <td className="px-3 py-2 font-mono align-middle">{trabajador.persona.dni}</td>
                            <td className="whitespace-nowrap px-3 py-2 align-middle">
                              <Link
                                href={`/trabajadores/${trabajador.id}?tab=asistencia&mes=${mes}`}
                                className="whitespace-nowrap font-medium text-primary hover:underline"
                              >
                                {nombre}
                                {trabajador.estado === "CESADA" ? " · Baja" : ""}
                              </Link>
                            </td>
                            <AsistenciaHorasCeldas horario={horarioMes} activo={activoMes} />
                            <td
                              className="bg-primary/10 px-2 py-2 text-center align-middle font-medium tabular-nums"
                              title={
                                !activoMes
                                  ? "No aplica en el mes elegido"
                                  : minutosMes == null
                                    ? "El horario está en texto libre y no se puede sumar"
                                    : "Horas del mes redondeadas, sin feriados ni vacaciones"
                              }
                            >
                              {minutosMes == null ? "—" : formatoHorasRedondeadas(minutosMes)}
                            </td>
                            {meses.map((item) => {
                              const estado = estadoAsistenciaMes(
                                item,
                                mesHoy,
                                trabajador.fecha_ingreso,
                                trabajador.fecha_cese,
                                mesesSubidos?.has(item) ?? false,
                              );
                              const etiqueta = `${MES_ABREV[Number(item.slice(5, 7)) - 1]} ${anio}`;
                              return (
                                <td
                                  key={item}
                                  className={`px-1 py-2 text-center align-middle ${item === mes ? "bg-primary/10" : ""}`}
                                >
                                  <Link
                                    href={`/trabajadores/${trabajador.id}?tab=asistencia&mes=${item}`}
                                    className="inline-flex rounded-full hover:opacity-80"
                                  >
                                    <AsistenciaMesEstado estado={estado} etiqueta={etiqueta} />
                                  </Link>
                                </td>
                              );
                            })}
                            <td className="whitespace-nowrap px-2 py-2 align-middle">
                              <div className="flex flex-nowrap items-center justify-center gap-0.5">
                                <AsistenciaNotaIcono
                                  relacionId={trabajador.id}
                                  mes={mes}
                                  nota={notaPorRelacion.get(trabajador.id) ?? null}
                                  canWrite={canWrite && trabajador.estado !== "CESADA"}
                                  nombre={nombre}
                                  etiquetaMes={etiquetaMes}
                                />
                                {canWrite ? <DescargarAsistenciaTrabajador relacionId={trabajador.id} mes={mes} /> : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </PlanillasShell>
  );
}
