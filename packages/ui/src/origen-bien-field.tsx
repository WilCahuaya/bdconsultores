"use client";

import type { OrigenBien } from "@inventario/types";
import { Label } from "./components";
import { Select } from "./select";

export function OrigenBienField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: OrigenBien | null;
  onChange: (value: OrigenBien | null) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Origen</Label>
      <Select
        id={id}
        value={value ?? ""}
        onChange={(next) => onChange(next === "" ? null : (next as OrigenBien))}
        options={[
          { value: "", label: "Sin especificar" },
          { value: "CDSP", label: "CDSP" },
          { value: "ASOCIACION", label: "Asociación" },
        ]}
      />
    </div>
  );
}
