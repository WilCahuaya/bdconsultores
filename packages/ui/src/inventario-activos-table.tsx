"use client";

import type { CSSProperties, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Activo, InventarioColumnFilterOptions, InventarioColumnFilters, OrigenBien } from "@inventario/types";
import {
  buildValorizacionTotales,
  emptyInventarioColumnFilterOptions,
  formatMonedaPE,
  formatPosibleAmbienteLabel,
} from "@inventario/types";
import { ColumnHeaderFilter } from "./inventario-column-header-filter";
import { OrigenBienInlineEditor } from "./origen-bien-inline";
import {
  INVENTARIO_STICKY_DATA_COL_COUNT,
  INVENTARIO_TABLE_ADMIN_COL_COUNT,
  INVENTARIO_TABLE_ADMIN_ENTITY_UBICACION_COL_COUNT,
  INVENTARIO_TABLE_ADMIN_PREREGISTRO_COL_COUNT,
  INVENTARIO_TABLE_COL_COUNT,
  INVENTARIO_TABLE_ENTITY_UBICACION_COL_COUNT,
  INVENTARIO_TABLE_FULL_PREREGISTRO_COL_COUNT,
  inventarioStickyLeftOffsets,
  inventarioTableFloorValuesPx,
  inventarioTableMinWidthPx,
  inventarioTableWidthValuesPx,
} from "./inventario-table-cols";
import {
  EstadoBienBadge,
  InventarioCategoriaCell,
  InventarioEstadoRegistroFilaHint,
  InventarioCodigoCellContent,
  InventarioFechaCell,
  InventarioTextCell,
  InventarioUbicacionCell,
  InventarioValorPaVmCell,
  ObservacionCell,
  inventarioCuentaContable,
  inventarioDepreciacionFila,
  inventarioTdAccionesClass,
  inventarioTdComprobanteClass,
  inventarioTdFechaClass,
  inventarioThAccent,
  inventarioThStd,
} from "./inventario-table-cells";
import {
  panelDataTableFullClass,
  panelDataTableWrapClass,
  panelDataTableWrapEmbeddedClass,
} from "./responsive-layout";

const tdBase =
  "max-w-0 overflow-hidden border-b border-r border-border/40 px-2.5 py-2 text-xs leading-snug text-foreground last:border-r-0";

const tdTotalBase =
  "border-t border-b border-r border-border/60 px-2.5 py-2 text-xs font-semibold leading-none text-foreground last:border-r-0";

const tdTotalAccent =
  "border-t border-b border-r border-border/60 px-2 py-2 text-right text-[11px] font-semibold tabular-nums leading-none whitespace-nowrap text-primary last:border-r-0";

function Colgroup({
  widthsPx,
  floorsPx,
  nameColIndex,
  codeColIndex,
}: {
  widthsPx: readonly number[];
  floorsPx: readonly number[];
  nameColIndex: number;
  codeColIndex: number;
}) {
  return (
    <colgroup>
      {widthsPx.map((w, i) => {
        const min = floorsPx[i] ?? w;
        const flex = min < w || i === nameColIndex;
        return (
          <col
            key={i}
            className={
              i === nameColIndex
                ? "inventario-name-col"
                : i === codeColIndex
                  ? "inventario-code-col"
                  : undefined
            }
            style={
              flex
                ? { width: w, minWidth: min }
                : { width: w, minWidth: w, maxWidth: w }
            }
          />
        );
      })}
    </colgroup>
  );
}

function stickyCellProps(
  offsets: number[],
  index: number,
  widthsPx?: readonly number[],
  baseZ = 12,
  lockWidth = true,
  marker?: "codigo" | "editar",
): { className: string; style: CSSProperties } | undefined {
  if (index < 0 || index >= offsets.length) return undefined;
  const isLast = index === offsets.length - 1;
  const width = widthsPx?.[index];
  const markerClass =
    marker === "codigo"
      ? " inventario-sticky-col--codigo"
      : marker === "editar"
        ? " inventario-sticky-col--editar"
        : "";
  return {
    className: `inventario-sticky-col${isLast ? " inventario-sticky-col--last" : ""}${markerClass}`,
    style: {
      left: offsets[index],
      zIndex: baseZ + index,
      ...(width != null
        ? lockWidth
          ? { width, minWidth: width, maxWidth: width }
          : { maxWidth: "none" }
        : null),
    },
  };
}

function Th({
  children,
  className,
  rowSpan,
  colSpan,
  style,
  title,
}: {
  children: ReactNode;
  className?: string;
  rowSpan?: number;
  colSpan?: number;
  /** @deprecated Sin efecto: los títulos usan una sola tipografía. */
  multiline?: boolean;
  style?: CSSProperties;
  title?: string;
}) {
  return (
    <th
      rowSpan={rowSpan}
      colSpan={colSpan}
      className={className ?? inventarioThStd}
      style={style}
      title={title}
    >
      <span className="block truncate whitespace-nowrap text-[11px] font-semibold leading-tight tracking-wide">
        {children}
      </span>
    </th>
  );
}

export interface InventarioSelectionProps {
  withSelection: boolean;
  selectedIds: Set<string>;
  /** Filas seleccionables en la página actual. */
  selectableOnPage: Activo[];
  /** @deprecated use selectableOnPage */
  printableOnPage?: Activo[];
  allPageSelected: boolean;
  onToggleSelect: (id: string) => void;
  onToggleSelectAllPage: () => void;
  puedeSeleccionar?: (activo: Activo) => boolean;
  puedeImprimir?: (activo: Activo) => boolean;
}

export interface ActivosInventarioTableProps<T extends Activo> {
  activos: T[];
  paginated: T[];
  rowOffset: number;
  emptyMessage: string;
  selection?: InventarioSelectionProps;
  mostrarEstadoRegistro?: boolean;
  mostrarPosibleAmbiente?: boolean;
  mostrarUbicacion?: boolean;
  ubicacionMultiplesSedes?: boolean;
  modoAdmin?: boolean;
  columnFilters?: InventarioColumnFilters;
  onColumnFiltersChange?: (next: InventarioColumnFilters) => void;
  columnFilterOptions?: InventarioColumnFilterOptions;
  /** Fecha de corte para depreciación / valor neto (por defecto: hoy). */
  fechaCorte?: Date;
  /** Columna Visita, antes de Nombre del bien. */
  renderVisita?: (activo: T) => ReactNode;
  /** Columna «Viene de» en Faltante: ambiente del que salió cada bien. */
  procedenciaPorActivo?: Record<string, string>;
  renderComprobante: (activo: T, meta?: { columnFiltered?: boolean }) => ReactNode;
  renderAcciones: (activo: T) => ReactNode;
  /** Lápiz de editar, fijo a la izquierda. El resto de acciones sigue en la última columna. */
  renderEditar?: (activo: T) => ReactNode;
  /** Guarda la serie del bien desde la celda. Sin esto, la celda sigue en solo lectura. */
  onCommitSerie?: (activo: T, serie: string) => Promise<{ error?: string } | void>;
  /** Por defecto se puede editar todo bien que no esté dado de baja. */
  puedeEditarSerie?: (activo: T) => boolean;
  /** Guarda el origen del bien desde la celda. Sin esto, la celda sigue en solo lectura. */
  onCommitOrigen?: (activo: T, origen: OrigenBien | null) => Promise<{ error?: string } | void>;
  /** Por defecto se puede editar todo bien que no esté dado de baja. */
  puedeEditarOrigen?: (activo: T) => boolean;
  tableScrollRef?: (node: HTMLDivElement | null) => void;
  embeddedInParentScroll?: boolean;
  wrapClassName?: string;
}

type ActivoConPosible = Activo & {
  posible_ambiente_nombre?: string;
  posible_sede_nombre?: string;
};

function posibleAmbienteLabel(activo: Activo): string {
  return formatPosibleAmbienteLabel(activo as ActivoConPosible);
}

const inventarioActivosTableClass = "inventario-activos-table";

function rowClassName(activo: Activo, rowIndex: number): string {
  const inactivo = activo.estado_registro === "DADO_DE_BAJA";
  const preregistrado = activo.estado_registro === "PREREGISTRADO";
  const zebra = rowIndex % 2 === 0 ? "inventario-row-even" : "inventario-row-odd";

  if (inactivo) return `inventario-table-row inventario-row-inactivo ${zebra}`;
  if (preregistrado) return `inventario-table-row inventario-row-prereg ${zebra}`;
  return `inventario-table-row ${zebra}`;
}

function SelectionHeader({
  selection,
  sticky,
}: {
  selection: InventarioSelectionProps;
  sticky?: { className: string; style: CSSProperties };
}) {
  const selectableOnPage =
    selection.selectableOnPage.length > 0
      ? selection.selectableOnPage
      : (selection.printableOnPage ?? []);

  return (
    <th
      className={`${inventarioThStd} normal-case ${sticky?.className ?? ""}`}
      style={sticky?.style}
    >
      <input
        type="checkbox"
        className="h-4 w-4 rounded border-input"
        checked={selection.allPageSelected}
        disabled={selectableOnPage.length === 0}
        onChange={selection.onToggleSelectAllPage}
        aria-label="Seleccionar página"
      />
    </th>
  );
}

function SelectionCell<T extends Activo>({
  activo,
  selection,
  sticky,
}: {
  activo: T;
  selection: InventarioSelectionProps;
  sticky?: { className: string; style: CSSProperties };
}) {
  const puede =
    selection.puedeSeleccionar?.(activo) ??
    selection.puedeImprimir?.(activo) ??
    (activo.estado_registro === "REGISTRADO" && Boolean(activo.codigo_barras));

  return (
    <td className={`${tdBase} text-center ${sticky?.className ?? ""}`} style={sticky?.style}>
      {puede ? (
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-input"
          checked={selection.selectedIds.has(activo.id)}
          onChange={() => selection.onToggleSelect(activo.id)}
          aria-label={`Seleccionar ${activo.nombre}`}
        />
      ) : (
        <span className="text-muted-foreground">—</span>
      )}
    </td>
  );
}

function CuentaContableCell<T extends Activo>({
  activo,
  className,
}: {
  activo: T;
  className?: string;
}) {
  const texto = inventarioCuentaContable(activo);
  return (
    <InventarioTextCell title={texto} lineClamp2 className={className}>
      {texto !== "—" ? texto : ""}
    </InventarioTextCell>
  );
}

function SerieInlineCell<T extends Activo>({
  activo,
  onCommit,
}: {
  activo: T;
  onCommit: (activo: T, serie: string) => Promise<{ error?: string } | void>;
}) {
  const guardada = activo.serie ?? "";
  const [value, setValue] = useState(guardada);
  const [pending, setPending] = useState(false);
  const skipCommit = useRef(false);

  useEffect(() => {
    setValue(guardada);
  }, [activo.id, guardada]);

  async function commit(nextRaw: string) {
    const next = nextRaw.trim().toLocaleUpperCase("es");
    if (next === guardada.trim()) {
      setValue(guardada);
      return;
    }
    setPending(true);
    const result = await onCommit(activo, next);
    setPending(false);
    if (result?.error) setValue(guardada);
  }

  return (
    <td className={tdBase} title={value.trim() || "Serie"}>
      <input
        value={value}
        disabled={pending}
        aria-label={`Serie de ${activo.nombre}`}
        maxLength={120}
        autoComplete="off"
        className="h-6 w-full min-w-0 rounded-sm border border-transparent bg-transparent px-1 text-xs uppercase leading-snug outline-none hover:border-border focus:border-ring focus:bg-background focus:ring-1 focus:ring-ring disabled:opacity-60"
        onChange={(event) => setValue(event.target.value)}
        onClick={(event) => event.stopPropagation()}
        onBlur={() => {
          if (skipCommit.current) {
            skipCommit.current = false;
            return;
          }
          void commit(value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            skipCommit.current = true;
            setValue(guardada);
            event.currentTarget.blur();
          }
        }}
      />
    </td>
  );
}

function filteredColClass(active: boolean, extra?: string): string {
  return [extra, active ? "inventario-col-filtered" : null].filter(Boolean).join(" ");
}

function inventarioStickyLayout(
  withSelection: boolean,
  columnaVisita: boolean,
  columnaEditar: boolean,
) {
  const lead = (columnaEditar ? 1 : 0) + (withSelection ? 1 : 0);
  return {
    editarAt: columnaEditar ? 0 : -1,
    selAt: withSelection ? (columnaEditar ? 1 : 0) : -1,
    nAt: lead,
    catAt: lead + 1,
    codAt: lead + 2,
    visitaAt: columnaVisita ? lead + 3 : -1,
    nombreAt: lead + 3 + (columnaVisita ? 1 : 0),
    stickyCount: lead + INVENTARIO_STICKY_DATA_COL_COUNT + (columnaVisita ? 1 : 0),
  };
}

function TotalsFooter({
  activos,
  fechaCorte,
  modoAdmin,
  modoPreregistro,
  mostrarUbicacion,
  columnaProcedencia = false,
  stickyOffsets,
  stickyWidths,
}: {
  activos: Activo[];
  fechaCorte?: Date;
  modoAdmin?: boolean;
  modoPreregistro?: boolean;
  mostrarUbicacion?: boolean;
  columnaProcedencia?: boolean;
  stickyOffsets: number[];
  stickyWidths: readonly number[];
}) {
  const totales = useMemo(
    () => buildValorizacionTotales(activos, fechaCorte ?? new Date()),
    [activos, fechaCorte],
  );
  if (activos.length === 0) return null;

  const stickyCount = stickyOffsets.length;
  const stickyLabelWidth = stickyWidths.reduce((sum, w) => sum + w, 0);
  const stickyLabelStyle: CSSProperties = {
    left: 0,
    zIndex: 38,
    width: stickyLabelWidth,
    minWidth: stickyLabelWidth,
    maxWidth: stickyLabelWidth,
  };
  const label = `Total (${totales.cantidad})`;
  const importe = `S/ ${formatMonedaPE(totales.valorAdquisicion)}`;
  const depAcum = `S/ ${formatMonedaPE(totales.depreciacionAcumulada)}`;
  const valorNeto = `S/ ${formatMonedaPE(totales.valorNeto)}`;

  return (
    <tfoot>
      <tr className="inventario-totales-row">
        <td
          colSpan={stickyCount}
          className={`${tdTotalBase} inventario-sticky-col inventario-sticky-col--last`}
          style={stickyLabelStyle}
          title={label}
        >
          <span className="block truncate whitespace-nowrap">{label}</span>
        </td>
        {columnaProcedencia && <td className={tdTotalBase} />}
        {modoPreregistro && <td className={tdTotalBase} />}
        <td className={tdTotalBase} />
        <td className={tdTotalBase} />
        <td className={tdTotalBase} />
        <td className={tdTotalBase} />
        <td className={tdTotalBase} />
        <td className={tdTotalBase} />
        {!modoAdmin && <td className={tdTotalBase} />}
        <td className={tdTotalBase} />
        <td className={`${tdTotalAccent} inventario-totales-monto`} title={`Importe: ${importe}`}>
          {importe}
        </td>
        {!modoAdmin && (
          <>
            <td className={tdTotalBase} />
            <td className={tdTotalBase} />
            <td className={`${tdTotalAccent} inventario-totales-monto`} title={`Depreciación acumulada: ${depAcum}`}>
              {depAcum}
            </td>
          </>
        )}
        <td className={`${tdTotalAccent} inventario-totales-monto`} title={`Valor neto: ${valorNeto}`}>
          {valorNeto}
        </td>
        <td className={tdTotalBase} />
        <td className={tdTotalBase} />
        <td className={tdTotalBase} />
        {mostrarUbicacion && <td className={tdTotalBase} />}
        <td className={tdTotalBase} />
      </tr>
    </tfoot>
  );
}

function FullTableBody<T extends Activo>({
  activos,
  paginated,
  rowOffset,
  emptyMessage,
  colSpan,
  selection,
  mostrarEstadoRegistro,
  mostrarPosibleAmbiente,
  mostrarUbicacion,
  ubicacionMultiplesSedes = false,
  modoAdmin,
  columnFilters,
  renderComprobante,
  renderAcciones,
  renderEditar,
  renderVisita,
  procedenciaPorActivo,
  onCommitSerie,
  puedeEditarSerie,
  onCommitOrigen,
  puedeEditarOrigen,
  stickyOffsets,
  stickyWidths,
  fechaCorte,
}: ActivosInventarioTableProps<T> & {
  colSpan: number;
  stickyOffsets: number[];
  stickyWidths: readonly number[];
}) {
  const modoPreregistro = Boolean(mostrarPosibleAmbiente);
  const columnaVisita = Boolean(renderVisita);
  const columnaEditar = Boolean(renderEditar);
  const columnaProcedencia = procedenciaPorActivo != null;
  const withSelection = Boolean(selection?.withSelection);
  const layout = inventarioStickyLayout(withSelection, columnaVisita, columnaEditar);
  const nombreStickyAt = layout.nombreAt;
  const f = columnFilters;
  const catOn = Boolean(f?.categoria);
  const nomOn = Boolean(f?.nombre.trim());
  const anioOn = Boolean(f?.anioAdquisicion);
  const cuentaOn = Boolean(f?.cuentaContable.trim());
  const estadoOn = Boolean(f?.estadoBien);
  const origenOn = Boolean(f?.origen);
  const compOn = Boolean(f?.comprobante.trim());
  const ubiOn = Boolean(f?.ubicacion.trim());
  const corte = fechaCorte ?? new Date();

  return (
    <tbody>
      {activos.length === 0 && (
        <tr>
          <td colSpan={colSpan} className="px-4 py-12 text-center text-sm text-muted-foreground">
            {emptyMessage}
          </td>
        </tr>
      )}
      {paginated.map((activo, index) => {
        const rowIndex = rowOffset + index;
        const inactivo = activo.estado_registro === "DADO_DE_BAJA";
        const { periodo, depAcum, valorNeto } = inventarioDepreciacionFila(activo, inactivo, corte);
        const stickyEditar = stickyCellProps(stickyOffsets, layout.editarAt, stickyWidths, 12, true, "editar");
        const stickySel = stickyCellProps(stickyOffsets, layout.selAt, stickyWidths);
        const stickyN = stickyCellProps(stickyOffsets, layout.nAt, stickyWidths);
        const stickyCat = stickyCellProps(stickyOffsets, layout.catAt, stickyWidths);
        const stickyCod = stickyCellProps(stickyOffsets, layout.codAt, stickyWidths, 12, true, "codigo");
        const stickyVisita = columnaVisita
          ? stickyCellProps(stickyOffsets, layout.visitaAt, stickyWidths)
          : undefined;
        const stickyNom = stickyCellProps(stickyOffsets, nombreStickyAt, stickyWidths, 12, false);

        return (
          <tr key={activo.id} className={rowClassName(activo, rowIndex)}>
            {columnaEditar && (
              <td
                className={`${inventarioTdAccionesClass} ${stickyEditar?.className ?? ""}`}
                style={stickyEditar?.style}
              >
                <div className="flex items-center justify-center">{renderEditar?.(activo)}</div>
              </td>
            )}
            {selection?.withSelection && (
              <SelectionCell activo={activo} selection={selection} sticky={stickySel} />
            )}
            <InventarioTextCell
              center
              className={stickyN?.className}
              style={stickyN?.style}
            >
              {rowIndex + 1}
            </InventarioTextCell>
            <InventarioCategoriaCell
              activo={activo}
              className={filteredColClass(catOn, stickyCat?.className)}
              style={stickyCat?.style}
            />
            <td
              className={`${tdBase} whitespace-nowrap text-center ${stickyCod?.className ?? ""}`}
              style={stickyCod?.style}
            >
              <InventarioCodigoCellContent activo={activo} />
            </td>
            {columnaVisita && renderVisita && (
              <td
                className={`max-w-0 overflow-hidden border-b border-r border-border/40 px-0.5 py-1 text-center text-xs leading-none text-foreground ${stickyVisita?.className ?? ""}`}
                style={stickyVisita?.style}
              >
                {renderVisita(activo)}
              </td>
            )}
            <InventarioTextCell
              title={activo.nombre}
              className={filteredColClass(nomOn, stickyNom?.className)}
              style={stickyNom?.style}
            >
              <span className={inactivo ? "line-through decoration-red-400/60" : undefined}>
                {activo.nombre}
              </span>
              <InventarioEstadoRegistroFilaHint
                activo={activo}
                mostrarPreregistro={mostrarEstadoRegistro && !modoPreregistro}
              />
            </InventarioTextCell>
            {columnaProcedencia && (
              <InventarioTextCell
                title={procedenciaPorActivo?.[activo.id] || "Sin ambiente de origen"}
                lineClamp2
              >
                {procedenciaPorActivo?.[activo.id]?.trim() || "—"}
              </InventarioTextCell>
            )}
            {modoPreregistro && (
              <InventarioTextCell title={posibleAmbienteLabel(activo)} lineClamp2>
                {posibleAmbienteLabel(activo)}
              </InventarioTextCell>
            )}
            <InventarioTextCell title={activo.marca ?? ""}>
              {activo.marca?.trim() || ""}
            </InventarioTextCell>
            <InventarioTextCell title={activo.modelo ?? ""}>
              {activo.modelo?.trim() || ""}
            </InventarioTextCell>
            {onCommitSerie &&
            (puedeEditarSerie?.(activo) ?? activo.estado_registro !== "DADO_DE_BAJA") ? (
              <SerieInlineCell activo={activo} onCommit={onCommitSerie} />
            ) : (
              <InventarioTextCell title={activo.serie ?? ""}>
                {activo.serie?.trim() || ""}
              </InventarioTextCell>
            )}
            <InventarioTextCell title={activo.medidas ?? ""}>
              {activo.medidas?.trim() || ""}
            </InventarioTextCell>
            <InventarioTextCell title={activo.caracteristicas ?? ""} lineClamp2>
              {activo.caracteristicas?.trim() || ""}
            </InventarioTextCell>
            <InventarioFechaCell
              fecha={activo.fecha_adquisicion}
              valorEsMercado={activo.valor_es_mercado}
              className={filteredColClass(anioOn)}
            />
            {!modoAdmin && (
              <CuentaContableCell activo={activo} className={filteredColClass(cuentaOn)} />
            )}
            <td className={`${tdBase} text-center ${filteredColClass(estadoOn)}`}>
              <EstadoBienBadge estado={activo.estado_bien} />
            </td>
            <InventarioValorPaVmCell activo={activo} />
            {!modoAdmin && (
              <>
                <InventarioTextCell center>
                  {activo.depreciacion?.trim() || ""}
                </InventarioTextCell>
                <InventarioTextCell center className="tabular-nums">
                  {periodo > 0 ? String(Math.round(periodo)) : ""}
                </InventarioTextCell>
                <InventarioTextCell className="text-right tabular-nums">
                  {depAcum != null ? `S/ ${formatMonedaPE(depAcum)}` : ""}
                </InventarioTextCell>
              </>
            )}
            <InventarioTextCell className="text-right tabular-nums font-semibold text-primary">
              {valorNeto != null ? `S/ ${formatMonedaPE(valorNeto)}` : ""}
            </InventarioTextCell>
            <td className={`${tdBase} text-center ${filteredColClass(origenOn)}`}>
              <div className="flex justify-center">
                <OrigenBienInlineEditor
                  origen={activo.origen}
                  nombre={activo.nombre}
                  editable={
                    Boolean(onCommitOrigen) &&
                    (puedeEditarOrigen?.(activo) ?? activo.estado_registro !== "DADO_DE_BAJA")
                  }
                  onCommit={
                    onCommitOrigen
                      ? (origen) => onCommitOrigen(activo, origen)
                      : undefined
                  }
                />
              </div>
            </td>
            <ObservacionCell observacion={activo.observacion} lineClamp2 />
            {renderComprobante(activo, { columnFiltered: compOn })}
            {mostrarUbicacion && (
              <InventarioUbicacionCell
                activo={activo}
                mostrarSede={ubicacionMultiplesSedes}
                className={filteredColClass(ubiOn)}
              />
            )}
            <td className={inventarioTdAccionesClass}>
              <div className="flex flex-nowrap items-center justify-center gap-0.5">
                {renderAcciones(activo)}
              </div>
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}

export function ActivosInventarioTable<T extends Activo>(props: ActivosInventarioTableProps<T>) {
  const {
    selection,
    mostrarPosibleAmbiente,
    mostrarUbicacion,
    modoAdmin,
    tableScrollRef,
    embeddedInParentScroll,
    wrapClassName,
    columnFilters,
    onColumnFiltersChange,
    columnFilterOptions = emptyInventarioColumnFilterOptions(),
    renderVisita,
    procedenciaPorActivo,
  } = props;
  const modoPreregistro = Boolean(mostrarPosibleAmbiente);
  const columnaVisita = Boolean(renderVisita);
  const columnaEditar = Boolean(props.renderEditar);
  const columnaProcedencia = procedenciaPorActivo != null;
  const withSelection = selection?.withSelection ?? false;
  const colSpan =
    (modoAdmin
      ? mostrarUbicacion
        ? INVENTARIO_TABLE_ADMIN_ENTITY_UBICACION_COL_COUNT
        : modoPreregistro
          ? INVENTARIO_TABLE_ADMIN_PREREGISTRO_COL_COUNT
          : INVENTARIO_TABLE_ADMIN_COL_COUNT
      : mostrarUbicacion
        ? INVENTARIO_TABLE_ENTITY_UBICACION_COL_COUNT
        : modoPreregistro
          ? INVENTARIO_TABLE_FULL_PREREGISTRO_COL_COUNT
          : INVENTARIO_TABLE_COL_COUNT) +
    (withSelection ? 1 : 0) +
    (columnaVisita ? 1 : 0) +
    (columnaProcedencia ? 1 : 0) +
    (columnaEditar ? 1 : 0);
  const tableClass = `${inventarioActivosTableClass}${modoPreregistro ? " inventario-activos-table--preregistro" : ""}${modoAdmin ? " inventario-activos-table--admin" : ""}${mostrarUbicacion ? " inventario-activos-table--ubicacion" : ""}`;
  const widthOptions = {
    modoPreregistro,
    modoAdmin,
    mostrarUbicacion,
    withSelection,
    columnaVisita,
    columnaProcedencia,
    columnaEditar,
  };
  const widthValues = inventarioTableWidthValuesPx(widthOptions);
  const floorValues = inventarioTableFloorValuesPx(widthOptions);
  const tableMinWidth = inventarioTableMinWidthPx(widthOptions);
  const sticky = inventarioStickyLayout(withSelection, columnaVisita, columnaEditar);
  const stickyOffsets = inventarioStickyLeftOffsets(widthValues, sticky.stickyCount);
  const stickyWidths = widthValues.slice(0, sticky.stickyCount);
  const stickyEditar = stickyCellProps(stickyOffsets, sticky.editarAt, stickyWidths, 40, true, "editar");
  const stickySel = stickyCellProps(stickyOffsets, sticky.selAt, stickyWidths, 40);
  const stickyN = stickyCellProps(stickyOffsets, sticky.nAt, stickyWidths, 40);
  const stickyCat = stickyCellProps(stickyOffsets, sticky.catAt, stickyWidths, 40);
  const stickyCod = stickyCellProps(stickyOffsets, sticky.codAt, stickyWidths, 40, true, "codigo");
  const stickyVisita = columnaVisita
    ? stickyCellProps(stickyOffsets, sticky.visitaAt, stickyWidths, 40)
    : undefined;
  const stickyNom = stickyCellProps(stickyOffsets, sticky.nombreAt, stickyWidths, 40, false);
  const tableWrapClass = [
    embeddedInParentScroll
      ? `${panelDataTableWrapClass} ${panelDataTableWrapEmbeddedClass}`
      : panelDataTableWrapClass,
    wrapClassName,
  ]
    .filter(Boolean)
    .join(" ");
  const showColumnFilters = Boolean(columnFilters && onColumnFiltersChange);

  function patchFilters(partial: Partial<InventarioColumnFilters>) {
    if (!columnFilters || !onColumnFiltersChange) return;
    onColumnFiltersChange({ ...columnFilters, ...partial });
  }

  return (
    <div ref={tableScrollRef} className={tableWrapClass}>
      <div className={panelDataTableFullClass}>
        <table
          className={`${tableClass} w-full table-fixed border-separate border-spacing-0`}
          style={{ minWidth: tableMinWidth }}
        >
          <Colgroup
            widthsPx={widthValues}
            floorsPx={floorValues}
            nameColIndex={sticky.nombreAt}
            codeColIndex={sticky.codAt}
          />
          <thead>
            <tr>
              {columnaEditar && (
                <Th
                  className={`${inventarioThStd} normal-case ${stickyEditar?.className ?? ""}`}
                  style={stickyEditar?.style}
                  title="Editar"
                >
                  <span className="sr-only">Editar</span>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="mx-auto h-3.5 w-3.5"
                    aria-hidden
                  >
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </Th>
              )}
              {withSelection && selection && (
                <SelectionHeader selection={selection} sticky={stickySel} />
              )}
              <Th
                className={`${inventarioThStd} normal-case ${stickyN?.className ?? ""}`}
                style={stickyN?.style}
              >
                N°
              </Th>
              {showColumnFilters && columnFilters ? (
                <ColumnHeaderFilter
                  label="Cat."
                  ariaLabel="Filtrar por categoría"
                  title="Categoría"
                  value={columnFilters.categoria}
                  options={columnFilterOptions.categorias}
                  emptyLabel="Todas"
                  onChange={(value) =>
                    patchFilters({ categoria: value as InventarioColumnFilters["categoria"] })
                  }
                  className={`normal-case ${stickyCat?.className ?? ""}`}
                  style={stickyCat?.style}
                />
              ) : (
                <Th
                  className={`${inventarioThStd} normal-case ${stickyCat?.className ?? ""}`}
                  style={stickyCat?.style}
                  title="Categoría"
                >
                  Cat.
                </Th>
              )}
              <Th
                className={`${inventarioThStd} ${stickyCod?.className ?? ""}`}
                style={stickyCod?.style}
              >
                Código
              </Th>
              {columnaVisita && (
                <Th
                  className={`${inventarioThStd} normal-case ${stickyVisita?.className ?? ""}`}
                  style={stickyVisita?.style}
                  title="Revisión de la visita"
                >
                  Visita
                </Th>
              )}
              {showColumnFilters && columnFilters ? (
                <ColumnHeaderFilter
                  label="Nombre del bien"
                  ariaLabel="Filtrar por nombre del bien"
                  value={columnFilters.nombre}
                  options={columnFilterOptions.nombres}
                  emptyLabel="Todos"
                  multiline
                  onChange={(value) => patchFilters({ nombre: value })}
                  className={`normal-case ${stickyNom?.className ?? ""}`}
                  style={stickyNom?.style}
                />
              ) : (
                <Th
                  className={`${inventarioThStd} normal-case ${stickyNom?.className ?? ""}`}
                  style={stickyNom?.style}
                  multiline
                >
                  Nombre del bien
                </Th>
              )}
              {columnaProcedencia && (
                <Th
                  multiline
                  className={`${inventarioThStd} normal-case`}
                  title="Ambiente del que salió el bien al pasar a Faltante"
                >
                  Viene de
                </Th>
              )}
              {modoPreregistro && (
                <Th multiline className={`${inventarioThStd} normal-case`}>
                  Posible ambiente
                </Th>
              )}
              <Th className={`${inventarioThStd} normal-case`}>Marca</Th>
              <Th className={`${inventarioThStd} normal-case`}>Modelo</Th>
              <Th className={`${inventarioThStd} normal-case`}>Serie</Th>
              <Th className={`${inventarioThStd} normal-case`}>Medida</Th>
              <Th className={`${inventarioThStd} normal-case`}>Característica</Th>
              {showColumnFilters && columnFilters ? (
                <ColumnHeaderFilter
                  label="Fecha adq."
                  ariaLabel="Filtrar por año de adquisición"
                  value={columnFilters.anioAdquisicion}
                  options={columnFilterOptions.anios}
                  emptyLabel="Todos"
                  multiline
                  onChange={(value) => patchFilters({ anioAdquisicion: value })}
                  className="whitespace-nowrap"
                />
              ) : (
                <Th multiline className={`${inventarioThStd} whitespace-nowrap`}>
                  Fecha adq.
                </Th>
              )}
              {!modoAdmin &&
                (showColumnFilters && columnFilters ? (
                  <ColumnHeaderFilter
                    label="Cuenta contable"
                    ariaLabel="Filtrar por cuenta contable"
                    value={columnFilters.cuentaContable}
                    options={columnFilterOptions.cuentas}
                    emptyLabel="Todas"
                    multiline
                    onChange={(value) => patchFilters({ cuentaContable: value })}
                    className="normal-case"
                  />
                ) : (
                  <Th multiline className={`${inventarioThStd} normal-case`}>
                    Cuenta contable
                  </Th>
                ))}
              {showColumnFilters && columnFilters ? (
                <ColumnHeaderFilter
                  label="Estado"
                  ariaLabel="Filtrar por estado del bien"
                  value={columnFilters.estadoBien}
                  options={columnFilterOptions.estados}
                  emptyLabel="Todos"
                  onChange={(value) =>
                    patchFilters({ estadoBien: value as InventarioColumnFilters["estadoBien"] })
                  }
                />
              ) : (
                <Th>Estado</Th>
              )}
              <Th multiline title="Precio de adquisición o valor de mercado">
                Importe
              </Th>
              {!modoAdmin && (
                <>
                  <Th
                    className={inventarioThAccent}
                    multiline
                    title="Porcentaje de depreciación"
                  >
                    % Deprec.
                  </Th>
                  <Th
                    className={inventarioThAccent}
                    multiline
                    title="Periodo en meses"
                  >
                    Periodo
                  </Th>
                  <Th
                    className={inventarioThAccent}
                    multiline
                    title="Depreciación acumulada"
                  >
                    Dep. acum.
                  </Th>
                </>
              )}
              <Th className={inventarioThAccent} multiline title="Valor neto">
                Valor neto
              </Th>
              {showColumnFilters && columnFilters ? (
                <ColumnHeaderFilter
                  label="Origen"
                  ariaLabel="Filtrar por origen del bien"
                  value={columnFilters.origen}
                  options={columnFilterOptions.origenes}
                  emptyLabel="Todos"
                  title="CDSP o Asociación"
                  className="normal-case"
                  onChange={(value) =>
                    patchFilters({ origen: value as InventarioColumnFilters["origen"] })
                  }
                />
              ) : (
                <Th multiline className={`${inventarioThStd} normal-case`} title="CDSP o Asociación">
                  Origen
                </Th>
              )}
              <Th multiline className={`${inventarioThStd} normal-case`}>
                Observación
              </Th>
              {showColumnFilters && columnFilters ? (
                <ColumnHeaderFilter
                  label="Comprobante"
                  ariaLabel="Filtrar por comprobante"
                  value={columnFilters.comprobante}
                  options={columnFilterOptions.comprobantes}
                  emptyLabel="Todos"
                  multiline
                  onChange={(value) => patchFilters({ comprobante: value })}
                  className="normal-case"
                />
              ) : (
                <Th multiline className={`${inventarioThStd} normal-case`}>
                  Comprobante
                </Th>
              )}
              {mostrarUbicacion &&
                (showColumnFilters && columnFilters ? (
                  <ColumnHeaderFilter
                    label="Ubicación"
                    ariaLabel="Filtrar por ubicación"
                    value={columnFilters.ubicacion}
                    options={columnFilterOptions.ubicaciones}
                    emptyLabel="Todas"
                    multiline
                    onChange={(value) => patchFilters({ ubicacion: value })}
                    className="normal-case"
                  />
                ) : (
                  <Th multiline className={`${inventarioThStd} normal-case`}>
                    Ubicación
                  </Th>
                ))}
              <Th className={`${inventarioThStd} whitespace-nowrap`}>Acciones</Th>
            </tr>
          </thead>
          <FullTableBody {...props} colSpan={colSpan} stickyOffsets={stickyOffsets} stickyWidths={stickyWidths} />
          <TotalsFooter
            activos={props.activos}
            fechaCorte={props.fechaCorte}
            modoAdmin={modoAdmin}
            modoPreregistro={modoPreregistro}
            mostrarUbicacion={mostrarUbicacion}
            columnaProcedencia={columnaProcedencia}
            stickyOffsets={stickyOffsets}
            stickyWidths={stickyWidths}
          />
        </table>
      </div>
    </div>
  );
}
