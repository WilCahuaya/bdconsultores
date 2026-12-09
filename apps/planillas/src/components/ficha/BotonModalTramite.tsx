"use client";

import { useState, type ReactNode } from "react";
import { Button, Dialog } from "@inventario/ui";

export function BotonModalTramite({
  titulo,
  descripcion,
  children,
}: {
  titulo: string;
  descripcion?: string;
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
      <Dialog open={open} onClose={() => setOpen(false)} title={titulo} description={descripcion} className="max-w-5xl">
        {children}
      </Dialog>
    </>
  );
}
