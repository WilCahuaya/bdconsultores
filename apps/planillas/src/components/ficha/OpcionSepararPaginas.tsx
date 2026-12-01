"use client";

import { useEffect, useState } from "react";
import { SelectorPaginasPdf, type EstadoPaginasCertificado } from "@/components/ficha/SelectorPaginasPdf";
import { contarPaginasPdf, recortarPaginasPdf } from "@/lib/recortar-pdf";

function esPdf(file: File): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

export function useSepararPaginas(file: File | null) {
  const [varias, setVarias] = useState<boolean | null>(null);
  const [separar, setSeparar] = useState(false);
  const [estado, setEstado] = useState<EstadoPaginasCertificado>({ tipo: "completo" });
  const [clave, setClave] = useState(0);

  useEffect(() => {
    setSeparar(false);
    setEstado({ tipo: "completo" });
    setClave((actual) => actual + 1);
    if (!file) {
      setVarias(null);
      return;
    }
    if (!esPdf(file)) {
      setVarias(false);
      return;
    }
    let cancelado = false;
    setVarias(null);
    void contarPaginasPdf(file).then((result) => {
      if (cancelado) return;
      setVarias(Boolean(result.total && result.total > 1));
    });
    return () => {
      cancelado = true;
    };
  }, [file]);

  function cambiarSeparar(valor: boolean) {
    setSeparar(valor);
    setEstado(valor ? { tipo: "leyendo" } : { tipo: "completo" });
  }

  const activo = Boolean(file && separar && varias);
  const leyendo = Boolean(file && esPdf(file) && varias === null);
  const bloqueado =
    leyendo || (activo && (estado.tipo !== "elegir" || estado.elegidas.length === 0));

  const vista = !file
    ? null
    : activo && estado.tipo === "elegir" && estado.mostrandoRecorte && estado.recorte
      ? estado.recorte
      : activo && estado.tipo === "elegir" && estado.vistaPagina
        ? estado.vistaPagina
        : file;

  async function archivoParaSubir(): Promise<{ file?: File; error?: string }> {
    if (!file) return { error: "Elija un archivo." };
    if (!activo) return { file };
    if (estado.tipo !== "elegir" || estado.elegidas.length === 0) {
      return { error: "Marque las páginas de este trabajador." };
    }
    return recortarPaginasPdf(file, estado.elegidas);
  }

  return {
    varias,
    separar,
    cambiarSeparar,
    setEstado,
    clave,
    activo,
    bloqueado,
    vista,
    archivoParaSubir,
  };
}

export function OpcionSepararPaginas({
  file,
  varias,
  separar,
  onSeparar,
  clave,
  disabled,
  onEstado,
}: {
  file: File | null;
  varias: boolean | null;
  separar: boolean;
  onSeparar: (valor: boolean) => void;
  clave: number;
  disabled?: boolean;
  onEstado: (estado: EstadoPaginasCertificado) => void;
}) {
  if (!file || !esPdf(file) || varias === false) return null;
  if (varias !== true) {
    return <p className="text-sm text-muted-foreground">Leyendo páginas…</p>;
  }

  return (
    <div className="space-y-3">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={separar}
          disabled={disabled}
          onChange={(event) => onSeparar(event.target.checked)}
        />
        <span>
          <span className="font-medium">Separar páginas de este trabajador</span>
          <span className="mt-0.5 block text-muted-foreground">
            El PDF viene unido con documentos de toda la entidad. Márquela para guardar solo las páginas de esta ficha.
          </span>
        </span>
      </label>
      {separar ? (
        <SelectorPaginasPdf key={clave} file={file} disabled={disabled} onEstado={onEstado} />
      ) : null}
    </div>
  );
}
