"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { claseTonoEstadoContrato, type TonoEstadoContrato } from "@/lib/flujo-ficha";

export type VersionContratoLista = {
  version: number;
  fechas: string;
  estado: string;
  tono: TonoEstadoContrato;
  vigente: boolean;
};

export function MarcasDocumentoContrato({ pdf, solicitud }: { pdf: boolean; solicitud: boolean }) {
  if (!pdf && !solicitud) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {pdf ? (
        <span className="inline-flex rounded-md bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-950">Contrato firmado</span>
      ) : null}
      {solicitud ? (
        <span className="inline-flex rounded-md bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950">Solicitud</span>
      ) : null}
    </div>
  );
}

export function VersionesContratoButton({ versiones }: { versiones: VersionContratoLista[] }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, maxHeight: 320 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  function colocar() {
    const boton = buttonRef.current;
    const panel = panelRef.current;
    if (!boton || !panel) return;
    const rect = boton.getBoundingClientRect();
    const margen = 8;
    const gap = 4;
    const ancho = panel.offsetWidth || 288;
    const natural = panel.scrollHeight;
    const espacioAbajo = window.innerHeight - rect.bottom - margen - gap;
    const espacioArriba = rect.top - margen - gap;
    const usarAbajo = espacioAbajo >= natural || espacioAbajo >= espacioArriba;
    const espacio = Math.max(120, usarAbajo ? espacioAbajo : espacioArriba);
    const alto = Math.min(natural, espacio);
    const left = Math.min(Math.max(margen, rect.left), window.innerWidth - ancho - margen);
    const top = usarAbajo ? rect.bottom + gap : Math.max(margen, rect.top - alto - gap);
    setPos({ top, left, maxHeight: espacio });
  }

  useLayoutEffect(() => {
    if (!open) return;
    colocar();
  }, [open, versiones.length]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onScroll(event: Event) {
      const target = event.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", colocar);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", colocar);
    };
  }, [open]);

  if (versiones.length < 2) return null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${versiones.length} versiones de contrato`}
        title="Versiones"
        className="inline-flex text-muted-foreground hover:text-foreground"
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <path d="M5 2.5h6.5V12H5z" />
          <path d="M3.5 4.5H4V13.5h7" />
        </svg>
      </button>
      {open
        ? createPortal(
            <div
              ref={panelRef}
              id={panelId}
              style={{ top: pos.top, left: pos.left, maxHeight: pos.maxHeight }}
              className="fixed z-50 w-72 overflow-y-auto rounded-md border border-border bg-background p-2 shadow-md"
            >
              <p className="px-2 py-1 text-xs font-medium text-muted-foreground">Versiones</p>
              <ul>
                {versiones.map((item) => (
                  <li key={item.version} className="rounded-md px-2 py-1.5 text-sm">
                    <p className="font-medium text-foreground">
                      Versión {item.version}
                      {item.vigente ? " · vigente" : ""}
                    </p>
                    <p className="text-muted-foreground">{item.fechas}</p>
                    <p className="mt-1">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${claseTonoEstadoContrato(item.tono)}`}
                      >
                        {item.estado}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
