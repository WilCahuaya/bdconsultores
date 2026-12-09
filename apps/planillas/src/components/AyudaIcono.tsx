"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function AyudaIcono({
  texto,
  children,
  label = "Leer explicación",
  tamano = "sm",
}: {
  texto?: string;
  children?: ReactNode;
  label?: string;
  tamano?: "sm" | "md";
}) {
  const [abierto, setAbierto] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const tieneContenido = Boolean(texto?.trim() || children);

  useEffect(() => {
    if (!abierto) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setAbierto(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setAbierto(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [abierto]);

  if (!tieneContenido) return null;

  const caja = tamano === "md" ? "h-10 w-10" : "h-7 w-7";
  const icono = tamano === "md" ? "h-5 w-5" : "h-4 w-4";

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={panelId}
        aria-label={label}
        title="Explicación"
        className={`inline-flex ${caja} items-center justify-center rounded-md border border-input bg-background text-muted-foreground hover:bg-accent hover:text-foreground`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setAbierto((valor) => !valor);
        }}
      >
        <svg viewBox="0 0 24 24" className={icono} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5" strokeLinecap="round" />
          <path d="M12 8h.01" strokeLinecap="round" />
        </svg>
      </button>
      {abierto ? (
        <div
          id={panelId}
          className="absolute left-0 top-full z-30 mt-1 w-[min(28rem,calc(100vw-2rem))] rounded-md border border-border bg-background p-3 text-sm shadow-md"
        >
          {children ?? <p className="text-muted-foreground">{texto}</p>}
        </div>
      ) : null}
    </div>
  );
}
