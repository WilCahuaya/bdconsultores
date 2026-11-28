import { compareAmbientesPorEspacio } from "@inventario/types";
import type { Range, WorkSheet } from "xlsx-js-style";
import {
  STYLE_BODY,
  STYLE_HEADER_BOLD,
  STYLE_HEADER_MUTED,
  STYLE_HEADER_NORMAL,
  STYLE_HEADER_TITLE,
  STYLE_TABLE_HEAD,
  addMerge,
  setCell,
} from "./excel-styles";
import { buildInstitutionalHeader } from "./header-meta";
import type { ReporteContexto, ReporteFormato } from "./types";

export interface AmbienteRelacionFuente {
  nombre: string;
  descripcion?: string | null;
  responsable?: string | null;
  sede_nombre?: string | null;
  sede_es_principal?: boolean;
  edificio_nombre?: string | null;
  espacio_nombre?: string | null;
  es_preregistro?: boolean;
  es_faltante?: boolean;
  activo_count?: number | null;
}

export interface RelacionAmbientesColumna {
  widthPct: number;
  align: "left" | "center";
}

export interface RelacionAmbientesTabla {
  headers: string[];
  rows: string[][];
  columnas: RelacionAmbientesColumna[];
  total: number;
}

const PESOS_CON_SEDE = [5, 14, 14, 18, 16, 25, 8] as const;
const PESOS_SIN_SEDE = [5, 16, 22, 18, 31, 8] as const;

function texto(value: string | null | undefined): string {
  const limpio = value?.trim();
  return limpio || "—";
}

function columnasDesdePesos(
  pesos: readonly number[],
  alineacion: ReadonlyArray<"left" | "center">,
): RelacionAmbientesColumna[] {
  const total = pesos.reduce((sum, peso) => sum + peso, 0);
  return pesos.map((peso, index) => ({
    widthPct: (peso / total) * 100,
    align: alineacion[index] ?? "left",
  }));
}

/** Ambientes físicos de la entidad. Omite preregistro y Faltantes. */
export function buildRelacionAmbientes(
  ambientes: readonly AmbienteRelacionFuente[],
): RelacionAmbientesTabla {
  const fisicos = ambientes
    .filter((ambiente) => !ambiente.es_preregistro && !ambiente.es_faltante)
    .slice()
    .sort((a, b) =>
      compareAmbientesPorEspacio(
        { ...a, sede_nombre: a.sede_nombre ?? undefined },
        { ...b, sede_nombre: b.sede_nombre ?? undefined },
      ),
    );

  const incluyeSede = new Set(fisicos.map((ambiente) => ambiente.sede_nombre?.trim() || "")).size > 1;
  const headers = incluyeSede
    ? ["N°", "Sucursal", "Pabellón", "Ambiente", "Responsable", "Descripción", "Bienes"]
    : ["N°", "Pabellón", "Ambiente", "Responsable", "Descripción", "Bienes"];
  const pesos = incluyeSede ? PESOS_CON_SEDE : PESOS_SIN_SEDE;
  const alineacion: Array<"left" | "center"> = incluyeSede
    ? ["center", "left", "left", "left", "left", "left", "center"]
    : ["center", "left", "left", "left", "left", "center"];

  const rows = fisicos.map((ambiente, index) => {
    const comunes = [
      texto(ambiente.edificio_nombre) === "—" ? "Sin pabellón" : texto(ambiente.edificio_nombre),
      texto(ambiente.nombre),
      texto(ambiente.responsable),
      texto(ambiente.descripcion),
      String(ambiente.activo_count ?? 0),
    ];
    const fila = [String(index + 1)];
    if (incluyeSede) fila.push(texto(ambiente.sede_nombre));
    fila.push(...comunes);
    return fila;
  });

  return {
    headers,
    rows,
    columnas: columnasDesdePesos(pesos, alineacion),
    total: rows.length,
  };
}

function slugFilename(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 48);
}

function nombreArchivo(ctx: ReporteContexto): string {
  const sede = ctx.sedeNombre?.trim();
  const alcance = sede ? `${ctx.entidadNombre}-${sede}` : ctx.entidadNombre;
  return `relacion-ambientes-${slugFilename(alcance)}-${ctx.fechaGeneracion.toISOString().slice(0, 10)}`;
}

async function exportPdf(
  tabla: RelacionAmbientesTabla,
  ctx: ReporteContexto,
): Promise<void> {
  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const header = buildInstitutionalHeader(ctx, tabla.total);
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 10;
  let y = 10;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(header.razonSocial, margin, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.text(header.fechaEmision, pageW - margin, y, { align: "right" });
  y += 4;
  doc.text(header.productoRuc, margin, y);
  y += 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(header.titulo, margin, y);
  y += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(header.metaLine, margin, y, { maxWidth: pageW - margin * 2 });
  y += 4;
  doc.setFontSize(7);
  doc.setTextColor(90, 90, 90);
  doc.text(header.usuarioLine, margin, y);
  doc.setTextColor(0, 0, 0);

  const tableWidth = pageW - margin * 2;
  const columnStyles: Record<number, { cellWidth: number; halign: "left" | "center" }> = {};
  tabla.columnas.forEach((columna, index) => {
    columnStyles[index] = {
      cellWidth: (tableWidth * columna.widthPct) / 100,
      halign: columna.align,
    };
  });

  autoTable(doc, {
    head: [tabla.headers],
    body: tabla.rows,
    startY: y + 4,
    showHead: "everyPage",
    tableWidth,
    columnStyles,
    styles: { fontSize: 8, cellPadding: 1.4, valign: "middle" },
    headStyles: {
      fillColor: [30, 64, 120],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
      fontSize: 8,
    },
    margin: { left: margin, right: margin, top: 10, bottom: 14 },
  });

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(`Página ${i} de ${total}`, pageW - margin, doc.internal.pageSize.getHeight() - 8, {
      align: "right",
    });
  }

  doc.save(`${nombreArchivo(ctx)}.pdf`);
}

function writeExcelHeader(
  ws: WorkSheet,
  merges: Range[],
  colCount: number,
  ctx: ReporteContexto,
  total: number,
): number {
  const header = buildInstitutionalHeader(ctx, total);
  const lastCol = Math.max(colCount - 1, 0);
  let r = 0;
  setCell(ws, r, 0, header.razonSocial, STYLE_HEADER_BOLD);
  setCell(ws, r, lastCol, header.fechaEmision, {
    ...STYLE_HEADER_NORMAL,
    alignment: { horizontal: "right", vertical: "center", wrapText: true },
  });
  addMerge(merges, r, 0, Math.max(lastCol - 1, 0));
  r++;
  setCell(ws, r, 0, header.productoRuc, STYLE_HEADER_NORMAL);
  addMerge(merges, r, 0, lastCol);
  r++;
  setCell(ws, r, 0, header.titulo, STYLE_HEADER_TITLE);
  addMerge(merges, r, 0, lastCol);
  r++;
  setCell(ws, r, 0, header.metaLine, STYLE_HEADER_NORMAL);
  addMerge(merges, r, 0, lastCol);
  r++;
  setCell(ws, r, 0, header.usuarioLine, STYLE_HEADER_MUTED);
  addMerge(merges, r, 0, lastCol);
  return r + 1;
}

async function exportExcel(
  tabla: RelacionAmbientesTabla,
  ctx: ReporteContexto,
): Promise<void> {
  const XLSX = await import("xlsx-js-style");
  const ws: WorkSheet = {};
  const merges: Range[] = [];
  const colCount = tabla.headers.length;
  let r = writeExcelHeader(ws, merges, colCount, ctx, tabla.total);

  tabla.headers.forEach((header, c) => setCell(ws, r, c, header, STYLE_TABLE_HEAD));
  r++;
  for (const fila of tabla.rows) {
    fila.forEach((valor, c) => {
      const centrada = tabla.columnas[c]?.align === "center";
      const bienes = c === fila.length - 1;
      setCell(
        ws,
        r,
        c,
        bienes ? Number(valor) || 0 : valor,
        centrada
          ? { ...STYLE_BODY, alignment: { horizontal: "center", vertical: "center", wrapText: true } }
          : STYLE_BODY,
      );
    });
    r++;
  }

  ws["!merges"] = merges;
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(r - 1, 0), c: colCount - 1 } });
  ws["!cols"] = tabla.columnas.map((columna) => ({
    wch: Math.max(8, Math.round(columna.widthPct * 1.15)),
  }));
  ws["!pageSetup"] = {
    orientation: "landscape",
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Ambientes");
  XLSX.writeFile(wb, `${nombreArchivo(ctx)}.xlsx`);
}

export async function exportRelacionAmbientes(
  formato: ReporteFormato,
  tabla: RelacionAmbientesTabla,
  ctx: ReporteContexto,
): Promise<void> {
  if (tabla.total === 0) {
    throw new Error("No hay ambientes para el reporte seleccionado.");
  }
  if (formato === "pdf") {
    await exportPdf(tabla, ctx);
  } else {
    await exportExcel(tabla, ctx);
  }
}
