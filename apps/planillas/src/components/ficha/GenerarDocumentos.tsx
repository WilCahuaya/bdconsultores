"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Button } from "@inventario/ui";

type Panel = "contrato" | "adenda" | null;

type GenerarDocumentosContexto = {
  panel: Panel;
  setPanel: Dispatch<SetStateAction<Panel>>;
};

const Contexto = createContext<GenerarDocumentosContexto | null>(null);

export function useGenerarDocumentos(): GenerarDocumentosContexto {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useGenerarDocumentos debe usarse dentro de GenerarDocumentosProvider.");
  return valor;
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
  return (
    <Contexto.Provider value={{ panel, setPanel }}>
      <div className="space-y-4">
        {canWrite ? <MenuGenerar puedeAdenda={puedeAdenda} bloqueoAdenda={bloqueoAdenda} /> : null}
        {children}
      </div>
    </Contexto.Provider>
  );
}

function MenuGenerar({ puedeAdenda, bloqueoAdenda }: { puedeAdenda: boolean; bloqueoAdenda: string | null }) {
  const { panel, setPanel } = useGenerarDocumentos();
  const [menu, setMenu] = useState(false);
  const [ayuda, setAyuda] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const ayudaId = useId();

  useEffect(() => {
    if (!menu && !ayuda) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMenu(false);
        setAyuda(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenu(false);
        setAyuda(false);
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu, ayuda]);

  function elegir(siguiente: "contrato" | "adenda") {
    setPanel((actual) => (actual === siguiente ? null : siguiente));
    setMenu(false);
    setAyuda(false);
  }

  return (
    <div ref={rootRef} className="relative flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        aria-expanded={menu}
        aria-haspopup="menu"
        aria-controls={menuId}
        onClick={() => {
          setMenu((abierto) => !abierto);
          setAyuda(false);
        }}
      >
        Generar
        <svg viewBox="0 0 16 16" className="ml-2 h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
          <path d="M4 6.5 8 10.5 12 6.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Button>
      <button
        type="button"
        aria-expanded={ayuda}
        aria-controls={ayudaId}
        aria-label="Leer explicación de contrato y adenda"
        title="Explicación"
        className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-input bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
        onClick={() => {
          setAyuda((abierta) => !abierta);
          setMenu(false);
        }}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5" strokeLinecap="round" />
          <path d="M12 8h.01" strokeLinecap="round" />
        </svg>
      </button>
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
      {ayuda ? (
        <div
          id={ayudaId}
          className="absolute left-0 top-full z-20 mt-1 w-[min(28rem,calc(100vw-2rem))] space-y-3 rounded-md border border-border bg-background p-3 text-sm shadow-md"
        >
          <div>
            <p className="font-medium text-foreground">Contrato</p>
            <p className="mt-1 text-muted-foreground">{TEXTO_CONTRATO}</p>
          </div>
          <div>
            <p className="font-medium text-foreground">Adenda</p>
            <p className="mt-1 text-muted-foreground">{TEXTO_ADENDA}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
