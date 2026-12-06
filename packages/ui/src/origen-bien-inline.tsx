"use client";

import { createPortal } from "react-dom";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { OrigenBien } from "@inventario/types";
import { origenBienLabel } from "@inventario/types";
import { computeFloatingMenuLayout, type FloatingMenuLayout } from "./dropdown-position";

const OPCIONES: { value: OrigenBien | null; label: string }[] = [
  { value: null, label: "Sin origen" },
  { value: "CDSP", label: "CDSP" },
  { value: "ASOCIACION", label: "Asociación" },
];

function origenNormalizado(origen: OrigenBien | null | undefined): OrigenBien | null {
  return origen === "CDSP" || origen === "ASOCIACION" ? origen : null;
}

function claseOrigen(origen: OrigenBien | null, touch: boolean): string {
  const tamano = touch
    ? "min-h-11 px-3 text-sm"
    : "min-h-8 px-2 text-[10px] sm:text-xs";
  const base = `origen-bien-trigger inline-flex max-w-full items-center gap-0.5 rounded-full font-semibold leading-none ${tamano}`;
  if (origen === "CDSP") return `${base} bg-sky-500/15 text-sky-800 uppercase dark:text-sky-300`;
  if (origen === "ASOCIACION") return `${base} bg-violet-500/15 text-violet-800 uppercase dark:text-violet-300`;
  return `${base} text-muted-foreground ring-1 ring-inset ring-border/80`;
}

function etiqueta(origen: OrigenBien | null): string {
  return origen ? origenBienLabel(origen) : "Sin origen";
}

function Chevron({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function OrigenBienInlineEditor({
  origen,
  nombre,
  editable,
  touch = false,
  onCommit,
}: {
  origen?: OrigenBien | null;
  nombre: string;
  editable: boolean;
  /** Zona de toque más grande en las tarjetas del celular. */
  touch?: boolean;
  onCommit?: (origen: OrigenBien | null) => Promise<{ error?: string } | void>;
}) {
  const guardado = origenNormalizado(origen);
  const [valor, setValor] = useState<OrigenBien | null>(guardado);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [menuLayout, setMenuLayout] = useState<FloatingMenuLayout | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const listId = useId();
  const puedeEditar = editable && Boolean(onCommit);

  useEffect(() => {
    setValor(guardado);
  }, [guardado]);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) {
      setMenuLayout(null);
      return;
    }

    function updatePosition() {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      const menuHeight = listRef.current?.getBoundingClientRect().height ?? 0;
      setMenuLayout(
        computeFloatingMenuLayout(rect, menuHeight, {
          preferredMaxHeight: 180,
        }),
      );
    }

    updatePosition();
    const frameId = requestAnimationFrame(() => updatePosition());
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (listRef.current?.contains(target)) return;
      setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const texto = etiqueta(valor);

  if (!puedeEditar) {
    if (!valor) {
      return (
        <span className="inline-block max-w-full truncate text-[10px] font-semibold text-muted-foreground sm:text-xs">
          Sin origen
        </span>
      );
    }
    return (
      <span className={`${claseOrigen(valor, false)} pointer-events-none`} title={texto}>
        <span className="truncate">{texto}</span>
      </span>
    );
  }

  async function elegir(next: OrigenBien | null) {
    setOpen(false);
    if (next === valor || !onCommit) return;
    const previo = valor;
    setValor(next);
    setPending(true);
    const result = await onCommit(next);
    setPending(false);
    if (result?.error) setValor(previo);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={pending}
        aria-label={`Origen de ${nombre}: ${texto}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        title={texto}
        className={`${claseOrigen(valor, touch)} transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60`}
        onPointerDown={(event) => {
          pointerStart.current = { x: event.clientX, y: event.clientY };
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.stopPropagation();
          const start = pointerStart.current;
          if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
          setOpen((prev) => !prev);
        }}
      >
        <span className="truncate">{texto}</span>
        <Chevron className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>
      {open &&
        menuLayout &&
        typeof document !== "undefined" &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={`Origen de ${nombre}`}
            className="z-[80] overflow-auto rounded-md border border-border bg-card py-1 text-card-foreground shadow-xl ring-1 ring-border/60"
            style={{
              position: "fixed",
              top: menuLayout.top,
              left: menuLayout.left,
              minWidth: Math.max(menuLayout.minWidth, 148),
              maxWidth: Math.min(menuLayout.maxWidth, 220),
              maxHeight: menuLayout.maxHeight,
            }}
          >
            {OPCIONES.map((opcion) => {
              const selected = opcion.value === valor;
              return (
                <li key={opcion.value ?? "sin-origen"}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`flex min-h-11 w-full items-center px-2.5 text-left text-sm transition-colors ${
                      selected
                        ? "bg-primary/15 font-medium text-primary"
                        : "text-foreground hover:bg-muted/70"
                    }`}
                    onClick={(event) => {
                      event.stopPropagation();
                      void elegir(opcion.value);
                    }}
                  >
                    {opcion.label}
                  </button>
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}
