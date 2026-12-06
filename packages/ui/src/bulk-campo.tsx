"use client";

import type { ReactNode } from "react";
import type { UpdateActivosSimilaresInput } from "@inventario/types";
import { Button } from "./components";

/** Campos que se pueden activar por separado al editar varios bienes. */
export type CampoBulkId =
  | "categoria"
  | "cuenta"
  | "marca"
  | "modelo"
  | "color"
  | "medidas"
  | "caracteristicas"
  | "valor"
  | "fecha_adquisicion"
  | "fecha_inicio"
  | "comprobante"
  | "foto"
  | "depreciacion"
  | "estado"
  | "origen"
  | "observacion"
  | "posible_ambiente"
  | "ubicacion";

const CLAVES_CAMPO_BULK: Record<CampoBulkId, (keyof UpdateActivosSimilaresInput)[]> = {
  categoria: ["categoria"],
  cuenta: ["cuenta_contable_codigo", "cuenta_contable_nombre"],
  marca: ["marca"],
  modelo: ["modelo"],
  color: ["color"],
  medidas: ["medidas"],
  caracteristicas: ["caracteristicas"],
  valor: ["valor_adquisicion", "valor_es_mercado", "incremento_detalle", "valor_incremento"],
  fecha_adquisicion: ["fecha_adquisicion"],
  fecha_inicio: ["fecha_inicio_depreciacion"],
  comprobante: ["comprobante_serie", "comprobante_path"],
  foto: ["foto_path"],
  depreciacion: ["depreciacion", "vida_util_meses"],
  estado: ["estado_bien"],
  origen: ["origen"],
  observacion: ["observacion", "observacion_admin"],
  posible_ambiente: ["posible_ambiente_id"],
  ubicacion: ["sede_id", "ambiente_id"],
};

export const MENSAJE_BULK_SIN_CAMPOS =
  "Active al menos un campo. Solo los campos activos se copian a los bienes seleccionados.";

/** Quita del parche las claves de los campos que siguen bloqueados. */
export function filtrarPatchCamposBulk(
  patch: UpdateActivosSimilaresInput,
  activos: ReadonlySet<CampoBulkId>,
): UpdateActivosSimilaresInput {
  const permitido = new Set<keyof UpdateActivosSimilaresInput>();
  for (const id of activos) {
    for (const key of CLAVES_CAMPO_BULK[id]) permitido.add(key);
  }
  const out: UpdateActivosSimilaresInput = {};
  for (const [key, value] of Object.entries(patch) as [
    keyof UpdateActivosSimilaresInput,
    unknown,
  ][]) {
    if (permitido.has(key) && value !== undefined) {
      (out as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}

export function BulkCamposBar({
  activos,
  onDesactivarTodos,
}: {
  activos: number;
  onDesactivarTodos: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground">
        {activos === 0
          ? "Todos los campos están bloqueados. Active solo el que quiere copiar."
          : activos === 1
            ? "1 campo se copiará. El resto de cada bien no cambia."
            : `${activos} campos se copiarán. El resto de cada bien no cambia.`}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onDesactivarTodos}
        disabled={activos === 0}
      >
        Desactivar todos
      </Button>
    </div>
  );
}

export function BulkCampo({
  activo,
  onToggle,
  etiqueta,
  enabled = true,
  children,
}: {
  activo: boolean;
  onToggle: (next: boolean) => void;
  etiqueta: string;
  /** En edición de un solo bien no se muestra el interruptor. */
  enabled?: boolean;
  children: ReactNode;
}) {
  if (!enabled) return <>{children}</>;
  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
        <input
          type="checkbox"
          checked={activo}
          onChange={(event) => onToggle(event.target.checked)}
        />
        Editar {etiqueta}
      </label>
      <div className={activo ? undefined : "pointer-events-none opacity-45"}>{children}</div>
    </div>
  );
}
