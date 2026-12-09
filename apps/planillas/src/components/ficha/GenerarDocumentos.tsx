"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { Button } from "@inventario/ui";
import { AyudaIcono } from "@/components/AyudaIcono";

type Panel = "contrato" | "adenda" | null;

type GenerarDocumentosContexto = {
  panel: Panel;
  setPanel: Dispatch<SetStateAction<Panel>>;
  destinoAcciones: HTMLDivElement | null;
};

const Contexto = createContext<GenerarDocumentosContexto | null>(null);

export function useGenerarDocumentos(): GenerarDocumentosContexto {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useGenerarDocumentos debe usarse dentro de GenerarDocumentosProvider.");
  return valor;
}

/** Botones que se muestran en la misma fila que «Generar». */
export function AccionesGenerar({ children }: { children: ReactNode }) {
  const { destinoAcciones } = useGenerarDocumentos();
  if (!destinoAcciones) return null;
  return createPortal(children, destinoAcciones);
}

const TEXTO_CONTRATO =
  "Generar abre una versión nueva, aunque la anterior no tenga respaldo ni esté recogida. Estos datos van solo a este documento. Al confirmar, cargo, horario y jornada pasan al puesto solo si esta versión es la más reciente firmada. La fecha de inicio pasa a la fecha de ingreso solo si este es el primer contrato o solicitud firmado.";

const TEXTO_ADENDA =
  "La adenda modifica una sola cláusula del contrato vigente: cargo, sueldo u horario. También guarda el representante legal de la empresa en ese momento. El contrato original y la fecha de ingreso no cambian. Al confirmar el PDF firmado, esa condición pasa a ser la vigente.";

export function GenerarDocumentosProvider({
  canWrite,
  puedeAdenda,
  bloqueoAdenda,
  children,
}: {
  canWrite: boolean;
  puedeAdenda: boolean;
  bloqueoAdenda: string | null;
  children: ReactNode;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [destinoAcciones, setDestinoAcciones] = useState<HTMLDivElement | null>(null);
  return (
    <Contexto.Provider value={{ panel, setPanel, destinoAcciones }}>
      <div className="space-y-4">
        {canWrite ? (
          <div className="flex flex-nowrap items-center gap-2">
            <MenuGenerar puedeAdenda={puedeAdenda} bloqueoAdenda={bloqueoAdenda} />
            <div ref={setDestinoAcciones} className="flex shrink-0 items-center gap-2" />
          </div>
        ) : null}
        {children}
      </div>
    </Contexto.Provider>
  );
}

function MenuGenerar({ puedeAdenda, bloqueoAdenda }: { puedeAdenda: boolean; bloqueoAdenda: string | null }) {
  const { panel, setPanel } = useGenerarDocumentos();
  const [menu, setMenu] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!menu) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setMenu(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenu(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  function elegir(siguiente: "contrato" | "adenda") {
    setPanel((actual) => (actual === siguiente ? null : siguiente));
    setMenu(false);
  }

  return (
    <div ref={rootRef} className="relative flex shrink-0 flex-nowrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        className="shrink-0"
        aria-expanded={menu}
        aria-haspopup="menu"
        aria-controls={menuId}
        onClick={() => setMenu((abierto) => !abierto)}
      >
        Generar
        <svg viewBox="0 0 16 16" className="ml-2 h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
          <path d="M4 6.5 8 10.5 12 6.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Button>
      <span onMouseDown={() => setMenu(false)}>
      <AyudaIcono tamano="md" label="Leer explicación de contrato y adenda">
        <div className="space-y-3">
          <div>
            <p className="font-medium text-foreground">Contrato</p>
            <p className="mt-1 text-muted-foreground">{TEXTO_CONTRATO}</p>
          </div>
          <div>
            <p className="font-medium text-foreground">Adenda</p>
            <p className="mt-1 text-muted-foreground">{TEXTO_ADENDA}</p>
          </div>
        </div>
      </AyudaIcono>
      </span>
      {menu ? (
        <div
          id={menuId}
          role="menu"
          className="absolute left-0 top-full z-20 mt-1 w-56 rounded-md border border-border bg-background py-1 shadow-md"
        >
          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-2 text-left text-sm hover:bg-accent"
            onClick={() => elegir("contrato")}
          >
            {panel === "contrato" ? "Ocultar contrato" : "Contrato"}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!puedeAdenda}
            title={bloqueoAdenda ?? undefined}
            className="block w-full px-3 py-2 text-left text-sm hover:bg-accent disabled:cursor-not-allowed disabled:text-muted-foreground disabled:hover:bg-transparent"
            onClick={() => elegir("adenda")}
          >
            {panel === "adenda" ? "Ocultar adenda" : "Adenda"}
            {!puedeAdenda && bloqueoAdenda ? (
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{bloqueoAdenda}</span>
            ) : null}
          </button>
        </div>
      ) : null}
    </div>
  );
}
