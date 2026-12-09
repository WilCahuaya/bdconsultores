"use client";

import { useState, type ReactNode } from "react";
import { Button, Dialog } from "@inventario/ui";

export function BotonModalTramite({
  titulo,
  descripcion,
  acciones,
  children,
}: {
  titulo: string;
  descripcion?: string;
  /** Ayuda y enlaces, en la misma línea del título. */
  acciones?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="whitespace-nowrap"
        onClick={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
      >
        {titulo}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={titulo}
        description={descripcion}
        extra={acciones}
        className="max-w-7xl"
      >
        {children}
      </Dialog>
    </>
  );
}
