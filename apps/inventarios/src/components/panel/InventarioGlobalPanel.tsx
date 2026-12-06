"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Activo, Entidad, EstadoRegistro, InventarioColumnFilters } from "@inventario/types";
import {
  emptyInventarioColumnFilters,
  filtrarActivosPorFechaCorte,
  hasActiveInventarioColumnFilters,
  matchesInventarioBusquedaMultiColumna,
  opcionesFiltroColumnaDesdeActivos,
  parseFechaDDMMYYYY,
  pasoFiltrosColumnaInventario,
  validarFechaDDMMYYYY,
} from "@inventario/types";
import { ActivoEditScopeNav, type ActivoEditScope } from "@inventario/ui/panel";
import {
  Button,
  FechaDdMmYyyyInput,
  Select,
  useToast,
  mensajeEliminacionPreregistros,
  PreregistroGestionToolbar,
  type PreregistroGestionToolbarState,
} from "@inventario/ui";
import { deleteActivosPreregistrados, updateActivoOrigen } from "@/lib/actions/activos";
import { getPendientesRevisionVisitaEntidad } from "@/lib/actions/visitas-campo";
import {
  ORDEN_INVENTARIO_OPCIONES,
  ordenarActivosInventario,
  type OrdenInventario,
} from "@/lib/inventario-orden";
import { ActivoForm } from "./ActivoForm";
import {
  ActivosInventarioExcelView,
  type CopiarToolbarState,
} from "./ActivosInventarioExcelView";
import { useEjemplaresResumen } from "@/hooks/useEjemplaresResumen";
import {
  PanelCountLabel,
  PanelPageHeader,
  PanelSearchInput,
  panelFilterRowClass,
  panelInventarioPageClass,
  panelInventarioToolbarClass,
  panelToolbarActionsClass,
  PanelToolbarExpandTrigger,
  usePanelInventarioUnifiedScroll,
  type PanelBreadcrumbItem,
} from "./panel-ui";

interface InventarioItem extends Activo {
  entidad_nombre?: string;
  sede_nombre?: string;
  ambiente_nombre?: string;
  posible_ambiente_nombre?: string;
  posible_sede_nombre?: string;
  posible_sede_id?: string | null;
}

function dateToDDMMYYYY(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getFullYear()}`;
}

function dateFromISO(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}

/** Misma fecha en SSR y primer render del cliente (día UTC); luego se sincroniza al día local. */
function fechaCorteInicial(): Date {
  const n = new Date();
  return new Date(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 12, 0, 0);
}

function fechaCorteLocalHoy(): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate(), 12, 0, 0);
}

interface InventarioGlobalPanelProps {
  entidades: Entidad[];
  activos: InventarioItem[];
  initialEstado?: EstadoRegistro | "";
  mode?: "contador" | "admin";
  /** Fija la entidad (admin o pestaña inventario en entidad). */
  fixedEntidadId?: string;
  fixedEntidadNombre?: string;
  /** Dentro de la página de entidad: títulos y migas acordes. */
  embeddedInEntityPage?: boolean;
  entityPageHref?: string;
  /** Administrador con permiso para cambiar bienes ya registrados. */
  puedeEditar?: boolean;
}

type FiltroInventario = "" | EstadoRegistro | "PENDIENTE_VISITA";

const FILTROS_ESTADO: { value: FiltroInventario; label: string }[] = [
  { value: "", label: "Todos" },
  { value: "REGISTRADO", label: "Registrados" },
  { value: "PREREGISTRADO", label: "Preregistrados" },
  { value: "DADO_DE_BAJA", label: "Dados de baja" },
];

export function InventarioGlobalPanel({
  entidades,
  activos,
  initialEstado = "",
  mode = "contador",
  fixedEntidadId,
  fixedEntidadNombre,
  embeddedInEntityPage = false,
  entityPageHref,
  puedeEditar = false,
}: InventarioGlobalPanelProps) {
  const isAdmin = mode === "admin";
  const adminSoloPreregistro = isAdmin && !puedeEditar;
  const hasFixedEntidad = Boolean(fixedEntidadId);
  const router = useRouter();
  const { pushToast } = useToast();
  const [activosList, setActivosList] = useState(activos);
  const [busqueda, setBusqueda] = useState("");
  const [entidadId, setEntidadId] = useState(
    hasFixedEntidad ? (fixedEntidadId ?? "") : isAdmin ? (fixedEntidadId ?? "") : "",
  );
  const [estadoRegistro, setEstadoRegistro] = useState<FiltroInventario>(initialEstado);
  const [visitaAbierta, setVisitaAbierta] = useState(false);
  const [pendienteVisitaIds, setPendienteVisitaIds] = useState<Set<string>>(() => new Set());
  const [columnFilters, setColumnFilters] = useState<InventarioColumnFilters>(() =>
    emptyInventarioColumnFilters(),
  );
  const [fechaCorteText, setFechaCorteText] = useState(() => dateToDDMMYYYY(fechaCorteInicial()));
  const [fechaCorte, setFechaCorte] = useState(() => fechaCorteInicial());
  const [fechaCorteError, setFechaCorteError] = useState<string | null>(null);
  const [orden, setOrden] = useState<OrdenInventario>("codigo");
  const [editActivo, setEditActivo] = useState<InventarioItem | null>(null);
  const [editSeleccionIds, setEditSeleccionIds] = useState<string[] | null>(null);
  const [copiarToolbar, setCopiarToolbar] = useState<CopiarToolbarState | null>(null);
  const handleCopiarState = useCallback((state: CopiarToolbarState | null) => {
    setCopiarToolbar(state);
  }, []);
  const cerrarEdicion = useCallback(() => {
    setEditActivo(null);
    setEditSeleccionIds(null);
  }, []);
  const [editScope, setEditScope] = useState<ActivoEditScope>("single");
  const { resumen: ejemplaresResumen } = useEjemplaresResumen(editActivo?.id);
  const ejemplaresTotal = ejemplaresResumen?.total ?? 0;
  const { panelScrollRef, showToolbarTrigger, scrollToToolbar } = usePanelInventarioUnifiedScroll();

  useEffect(() => {
    const local = fechaCorteLocalHoy();
    setFechaCorte(local);
    setFechaCorteText(dateToDDMMYYYY(local));
  }, []);

  useEffect(() => {
    setActivosList(activos);
  }, [activos]);

  const quitarActivos = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    setActivosList((prev) => prev.filter((a) => !idSet.has(a.id)));
  }, []);

  const guardarOrigen = useCallback(
    async (activo: InventarioItem, origen: InventarioItem["origen"]) => {
      const value = origen === "CDSP" || origen === "ASOCIACION" ? origen : null;
      const result = await updateActivoOrigen(activo.id, value);
      if (result.error) {
        pushToast(result.error);
        return result;
      }
      setActivosList((prev) =>
        prev.map((item) => (item.id === activo.id ? { ...item, origen: value } : item)),
      );
    },
    [pushToast],
  );

  const puedeEditarOrigen = useCallback(
    (activo: InventarioItem) =>
      activo.estado_registro !== "DADO_DE_BAJA" &&
      !(adminSoloPreregistro && activo.estado_registro !== "PREREGISTRADO"),
    [adminSoloPreregistro],
  );

  const eliminarPreregistradosActivos = useCallback(
    async (list: InventarioItem[]) => {
      const byEntidad = new Map<string, string[]>();
      for (const activo of list) {
        const ids = byEntidad.get(activo.entidad_id) ?? [];
        ids.push(activo.id);
        byEntidad.set(activo.entidad_id, ids);
      }
      let eliminados = 0;
      for (const [eid, ids] of byEntidad) {
        const result = await deleteActivosPreregistrados(eid, ids);
        if (result.error) {
          pushToast(result.error, "error");
          return { error: result.error };
        }
        eliminados += result.data?.eliminados ?? ids.length;
      }
      quitarActivos(list.map((a) => a.id));
      pushToast(mensajeEliminacionPreregistros(eliminados), "success");
      void router.refresh();
      return {};
    },
    [pushToast, quitarActivos, router],
  );

  useEffect(() => {
    setEditScope("single");
  }, [editActivo?.id]);

  const activeEntidadId = hasFixedEntidad
    ? fixedEntidadId!
    : isAdmin
      ? (fixedEntidadId ?? "")
      : entidadId;

  useEffect(() => {
    let cancel = false;
    if (isAdmin || !activeEntidadId) {
      setVisitaAbierta(false);
      setPendienteVisitaIds(new Set());
      if (estadoRegistro === "PENDIENTE_VISITA") setEstadoRegistro("");
      return;
    }
    void getPendientesRevisionVisitaEntidad(activeEntidadId).then((data) => {
      if (cancel) return;
      setVisitaAbierta(data.visitaAbierta);
      setPendienteVisitaIds(new Set(data.pendienteIds));
      if (!data.visitaAbierta && estadoRegistro === "PENDIENTE_VISITA") {
        setEstadoRegistro("");
      }
    });
    return () => {
      cancel = true;
    };
    // Recargar pendientes al refrescar activos (p. ej. tras marcar Sí/No).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- estadoRegistro solo para reset al cerrar visita
  }, [isAdmin, activeEntidadId, activosList]);

  const filtrosEstado = useMemo(() => {
    if (!visitaAbierta) return FILTROS_ESTADO;
    return [
      ...FILTROS_ESTADO,
      {
        value: "PENDIENTE_VISITA" as const,
        label:
          pendienteVisitaIds.size > 0
            ? `Faltan marcar Sí (${pendienteVisitaIds.size})`
            : "Faltan marcar Sí",
      },
    ];
  }, [visitaAbierta, pendienteVisitaIds]);

  const activosScoped = useMemo(
    () => activosList.filter((a) => !activeEntidadId || a.entidad_id === activeEntidadId),
    [activosList, activeEntidadId],
  );

  const ubicacionMultiplesSedes = useMemo(() => {
    const sedeIds = new Set(
      activosScoped.map((a) => a.sede_id).filter((id): id is string => Boolean(id)),
    );
    return sedeIds.size > 1;
  }, [activosScoped]);

  const gestionPreregistrosAlcance =
    estadoRegistro === "PREREGISTRADO"
      ? "del filtro actual"
      : hasFixedEntidad || activeEntidadId
        ? "de la entidad"
        : "del filtro actual";
  const puedeGestionarPreregistros = estadoRegistro === "PREREGISTRADO";
  const [preregistroHeaderToolbar, setPreregistroHeaderToolbar] =
    useState<PreregistroGestionToolbarState | null>(null);
  const syncPreregistroToolbar = useCallback((state: PreregistroGestionToolbarState | null) => {
    setPreregistroHeaderToolbar((prev) => {
      if (!state && !prev) return prev;
      if (
        state &&
        prev &&
        state.totalPreregistrados === prev.totalPreregistrados &&
        state.selectedCount === prev.selectedCount &&
        state.disabled === prev.disabled &&
        state.disabledReason === prev.disabledReason
      ) {
        return prev;
      }
      return state;
    });
  }, []);

  const aplicarFechaCorte = (raw: string, { fromBlur }: { fromBlur?: boolean } = {}) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (fromBlur) {
        setFechaCorteError("Ingrese la fecha de corte.");
        setFechaCorteText(dateToDDMMYYYY(fechaCorte));
      } else {
        setFechaCorteError(null);
      }
      return;
    }
    const iso = parseFechaDDMMYYYY(trimmed);
    if (iso) {
      setFechaCorteError(null);
      setFechaCorteText(dateToDDMMYYYY(dateFromISO(iso)));
      setFechaCorte(dateFromISO(iso));
      return;
    }
    const completa = /^\d{2}\/\d{2}\/\d{4}$/.test(trimmed);
    if (completa || fromBlur) {
      setFechaCorteError(validarFechaDDMMYYYY(trimmed) ?? "Fecha inválida.");
      if (fromBlur) setFechaCorteText(dateToDDMMYYYY(fechaCorte));
      return;
    }
    setFechaCorteError(null);
  };

  const gestionPreregistrosConfig = useMemo(
    () => ({
      alcanceLabel: gestionPreregistrosAlcance,
      onDeleteActivos: eliminarPreregistradosActivos,
      toolbarPlacement: "header" as const,
      onToolbarStateChange: syncPreregistroToolbar,
    }),
    [gestionPreregistrosAlcance, eliminarPreregistradosActivos, syncPreregistroToolbar],
  );

  const activosBase = useMemo(() => {
    const scoped = activosList.filter((a) => {
      if (activeEntidadId && a.entidad_id !== activeEntidadId) return false;
      if (estadoRegistro === "PENDIENTE_VISITA") {
        if (!pendienteVisitaIds.has(a.id)) return false;
      } else if (estadoRegistro && a.estado_registro !== estadoRegistro) {
        return false;
      }
      return matchesInventarioBusquedaMultiColumna(a, busqueda);
    });
    return filtrarActivosPorFechaCorte(scoped, fechaCorte);
  }, [activosList, busqueda, activeEntidadId, estadoRegistro, pendienteVisitaIds, fechaCorte]);

  const columnFilterOptions = useMemo(
    () =>
      opcionesFiltroColumnaDesdeActivos(activosBase, {
        incluirUbicacion: true,
        incluirCuenta: !isAdmin,
        ubicacionConSede: ubicacionMultiplesSedes,
      }),
    [activosBase, isAdmin, ubicacionMultiplesSedes],
  );

  const filtrados = useMemo(() => {
    const rows = activosBase.filter((a) =>
      pasoFiltrosColumnaInventario(a, columnFilters, {
        aplicarUbicacion: true,
        aplicarCuenta: !isAdmin,
        ubicacionConSede: ubicacionMultiplesSedes,
      }),
    );
    return ordenarActivosInventario(rows, orden);
  }, [activosBase, columnFilters, isAdmin, ubicacionMultiplesSedes, orden]);

  const hasActiveFilters = Boolean(
    (!hasFixedEntidad && !isAdmin && entidadId) ||
      estadoRegistro ||
      busqueda.trim() ||
      hasActiveInventarioColumnFilters(columnFilters),
  );

  function irAlAmbiente(activo: InventarioItem) {
    if (!activo.ambiente_id) return;
    const href = isAdmin
      ? `/admin/ambientes/${activo.ambiente_id}`
      : activo.entidad_id
        ? `/contador/entidades/${activo.entidad_id}/ambientes/${activo.ambiente_id}`
        : null;
    if (href) router.push(href);
  }

  function handleSuccess() {
    cerrarEdicion();
    router.refresh();
  }

  function limpiarFiltros() {
    if (!hasFixedEntidad && !isAdmin) {
      setEntidadId("");
    }
    setEstadoRegistro("");
    setBusqueda("");
    setColumnFilters(emptyInventarioColumnFilters());
  }

  if (editActivo) {
    const editTitle =
      isAdmin && editActivo.estado_registro !== "PREREGISTRADO"
        ? "Editar ubicación"
        : isAdmin && editActivo.estado_registro === "PREREGISTRADO"
          ? "Editar preregistro"
          : "Editar activo";

    const editBreadcrumbs: PanelBreadcrumbItem[] = embeddedInEntityPage
      ? [
          ...(entityPageHref
            ? [{ label: fixedEntidadNombre ?? "Entidad", href: entityPageHref }]
            : [{ label: fixedEntidadNombre ?? "Entidad" }]),
          { label: "Inventario", onClick: () => cerrarEdicion() },
          { label: editActivo.nombre },
          { label: editTitle },
        ]
      : isAdmin
        ? [
            { label: "Inventario global", href: "/admin/inventario" },
            { label: editActivo.nombre, onClick: () => cerrarEdicion() },
            { label: editTitle },
          ]
        : [
            { label: "Inventario global", onClick: () => cerrarEdicion() },
            { label: editActivo.nombre },
            { label: editTitle },
          ];

    return (
      <div className="space-y-5">
        <PanelPageHeader breadcrumbs={editBreadcrumbs} />
        {!editSeleccionIds && (
          <ActivoEditScopeNav
            scope={editScope}
            ejemplaresTotal={ejemplaresTotal}
            onScopeChange={setEditScope}
          />
        )}
        <ActivoForm
          entidades={entidades}
          fixedEntidadId={editActivo.entidad_id}
          fixedSedeId={isAdmin ? undefined : editActivo.sede_id ?? undefined}
          fixedAmbienteId={isAdmin ? undefined : editActivo.ambiente_id ?? undefined}
          activo={editActivo}
          mode="edit"
          editScope={editScope}
          ejemplaresTotal={ejemplaresTotal}
          seleccionIds={editSeleccionIds ?? undefined}
          submitLabel={
            editScope === "bulk" && ejemplaresTotal > 1
              ? `Guardar en ${ejemplaresTotal} ejemplares`
              : isAdmin
                ? editActivo.estado_registro === "PREREGISTRADO"
                  ? "Guardar preregistro"
                  : "Guardar"
                : "Guardar cambios"
          }
          soloUbicacion={isAdmin && editActivo.estado_registro !== "PREREGISTRADO"}
          modoAdmin={isAdmin}
          asignaCodigoInmediato={!isAdmin && editActivo.estado_registro !== "PREREGISTRADO"}
          variant="page"
          onSuccess={handleSuccess}
          onCancel={() => cerrarEdicion()}
        />
      </div>
    );
  }

  return (
    <>
      <div className={`${panelInventarioPageClass} flex min-h-0 flex-col gap-1`}>
        {showToolbarTrigger && (
          <PanelToolbarExpandTrigger onClick={scrollToToolbar} />
        )}
        <ActivosInventarioExcelView
          className="min-h-0 flex-1"
          layout="global-panel"
          bodyScrollRef={panelScrollRef}
          toolbar={(viewToggle) => (
            <div className={panelInventarioToolbarClass}>
              <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-nowrap">
                <div className="panel-toolbar-title min-w-0 lg:flex-1">
                  <h1 className="panel-toolbar-heading text-foreground">
                    {embeddedInEntityPage ? "Inventario de la entidad" : "Inventario global"}
                  </h1>
                  <p className="panel-toolbar-subtitle">
                    {hasFixedEntidad
                      ? `Todos los bienes de ${fixedEntidadNombre ?? "la entidad"} en todos los ambientes`
                      : "Consulta y gestión de activos en todas las entidades"}
                  </p>
                </div>
                <div className={`${panelToolbarActionsClass} shrink-0`}>
                  {preregistroHeaderToolbar && (
                    <PreregistroGestionToolbar {...preregistroHeaderToolbar} />
                  )}
                  {copiarToolbar ? (
                    <>
                      {copiarToolbar.onMarcarSi ? (
                        <button
                          type="button"
                          onClick={copiarToolbar.onMarcarSi}
                          className="inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                        >
                          Marcar Sí ({copiarToolbar.count})
                        </button>
                      ) : null}
                      {copiarToolbar.onEditar ? (
                        <button
                          type="button"
                          onClick={copiarToolbar.onEditar}
                          className="inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                        >
                          Editar ({copiarToolbar.count})
                        </button>
                      ) : null}
                      {copiarToolbar.onMover ? (
                        <button
                          type="button"
                          onClick={copiarToolbar.onMover}
                          className="inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                        >
                          Mover ({copiarToolbar.count})
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={copiarToolbar.onOpen}
                        className="inline-flex h-8 shrink-0 items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:opacity-90"
                      >
                        Copiar ({copiarToolbar.count})
                      </button>
                    </>
                  ) : null}
                  <PanelCountLabel
                    count={filtrados.length}
                    singular="activo"
                    plural="activos"
                    className="hidden lg:block"
                  />
                </div>
              </div>

              <div className={`${panelFilterRowClass} lg:flex-nowrap`} role="tablist" aria-label="Filtros de inventario">
                <div className="inline-flex w-full max-w-full shrink-0 flex-wrap gap-0.5 rounded-md border border-border/60 bg-muted/30 p-0.5 lg:w-auto lg:flex-nowrap">
                  {filtrosEstado.map((f) => (
                    <button
                      key={f.value || "all"}
                      type="button"
                      role="tab"
                      aria-selected={estadoRegistro === f.value}
                      className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                        estadoRegistro === f.value
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                      onClick={() => setEstadoRegistro(f.value)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex w-full min-w-0 basis-full flex-col gap-2 lg:w-auto lg:min-w-0 lg:flex-1 lg:basis-0 lg:flex-row lg:flex-nowrap lg:items-center lg:justify-end">
                  <div className="w-full min-w-0 lg:max-w-md lg:flex-1 [&_input]:h-8 [&_input]:py-1 [&_input]:text-sm">
                    <PanelSearchInput
                      value={busqueda}
                      onChange={setBusqueda}
                      placeholder="Buscar en nombre, código, cuenta, comprobante, ubicación…"
                    />
                  </div>

                  <div className="flex w-full shrink-0 items-center gap-2 lg:w-auto">
                  <div className="min-w-0 flex-1 space-y-0.5 lg:w-[9.5rem] lg:flex-none">
                    <label
                      htmlFor="inventario_fecha_corte"
                      className="sr-only"
                    >
                      Fecha de corte
                    </label>
                    <FechaDdMmYyyyInput
                      id="inventario_fecha_corte"
                      value={fechaCorteText}
                      onChange={(next) => {
                        setFechaCorteText(next);
                        aplicarFechaCorte(next);
                      }}
                      onFocus={(e) => e.currentTarget.select()}
                      onBlur={(e) => aplicarFechaCorte(e.currentTarget.value, { fromBlur: true })}
                      aria-invalid={Boolean(fechaCorteError)}
                      aria-label="Fecha de corte"
                      title="Fecha de corte (depreciación y valor neto)"
                      className="h-8 text-sm"
                    />
                    {fechaCorteError && (
                      <p className="text-[10px] leading-tight text-destructive">{fechaCorteError}</p>
                    )}
                  </div>

                  <Select
                    aria-label="Orden de la lista"
                    size="compact"
                    value={orden}
                    onChange={(value) => setOrden(value as OrdenInventario)}
                    options={ORDEN_INVENTARIO_OPCIONES}
                    className="w-[7.25rem] shrink-0"
                  />

                  {!hasFixedEntidad && !isAdmin && (
                    <div className="min-w-0 flex-1 lg:w-auto lg:flex-none [&>div]:w-full [&>div]:max-w-none">
                    <Select
                      aria-label="Entidad"
                      size="compact"
                      className="w-full max-w-none"
                      value={entidadId}
                      onChange={setEntidadId}
                      options={[
                        { value: "", label: "Entidad: todas" },
                        ...entidades.map((e) => ({ value: e.id, label: e.nombre })),
                      ]}
                    />
                    </div>
                  )}
                  {viewToggle}
                  </div>

                  {hasActiveFilters && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-xs"
                      onClick={limpiarFiltros}
                    >
                      Limpiar
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
          activos={filtrados}
          onEditActivo={(activo) => {
            setEditSeleccionIds(null);
            setEditActivo(activo);
          }}
          onEditarSeleccion={(activos) => {
            setEditSeleccionIds(activos.map((activo) => activo.id));
            setEditActivo(activos[0] ?? null);
          }}
          onIrAmbiente={irAlAmbiente}
          puedeDarDeBaja={!isAdmin}
          puedeValidarPreregistro={!isAdmin}
          puedeEliminarPreregistro={puedeGestionarPreregistros}
          gestionPreregistros={puedeGestionarPreregistros ? gestionPreregistrosConfig : undefined}
          onActivoEliminado={(id) => quitarActivos([id])}
          modoAdmin={isAdmin}
          limitarAdminAPreregistro={adminSoloPreregistro}
          mostrarEstadoRegistro={isAdmin}
          mostrarUbicacion
          ubicacionMultiplesSedes={ubicacionMultiplesSedes}
          columnFilters={columnFilters}
          onColumnFiltersChange={setColumnFilters}
          columnFilterOptions={columnFilterOptions}
          fechaCorte={fechaCorte}
          onCopiarStateChange={handleCopiarState}
          editarLabel={isAdmin ? undefined : "Editar activo"}
          onCommitOrigen={guardarOrigen}
          puedeEditarOrigen={puedeEditarOrigen}
        />
      </div>
    </>
  );
}
