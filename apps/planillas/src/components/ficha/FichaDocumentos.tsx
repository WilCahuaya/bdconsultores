"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, useToast } from "@inventario/ui";
import { DocumentoFileInput } from "@/components/ficha/DocumentoFileInput";
import { DocumentoPrevisualizacion, MarcoPrevisualizacion } from "@/components/ficha/DocumentoPrevisualizacion";
import { OpcionSepararPaginas, useSepararPaginas } from "@/components/ficha/OpcionSepararPaginas";
import { panelCardClass } from "@inventario/ui/panel";
import { addDocumento, setDocumentoArchivo, type DocumentoRow } from "@/lib/actions/ficha";
import { DOCUMENTO_ACCEPT, nombreDescargaDocumento } from "@/lib/documento-storage";
import { ESTADO_DOCUMENTO_LABEL, TIPO_DOCUMENTO_LABEL } from "@/lib/planillas-labels";
import type { TipoDocumentoPlanilla } from "@inventario/types";
import { getSignedDocumentoUrl } from "@/lib/storage-url";
import { uploadDocumentoFile } from "@/lib/upload-documento";
import { EliminarDocumentoGuardado } from "@/components/ficha/ConfirmarEliminarArchivo";
import { Field, SelectField } from "@/components/fields";
import { AyudaIcono } from "@/components/AyudaIcono";

export function FichaDocumentos({
  relacionId,
  entidadId,
  documentos,
  canWrite,
  tiposFiltro,
  permitirAgregar = true,
  hint,
  descarga,
}: {
  relacionId: string;
  entidadId: string;
  documentos: DocumentoRow[];
  canWrite: boolean;
  tiposFiltro?: TipoDocumentoPlanilla[];
  permitirAgregar?: boolean;
  hint?: string;
  descarga?: {
    numero: number | null;
    nombres: string;
    apellidoPaterno: string | null;
    nombreBase?: (documento: DocumentoRow) => string | null;
  };
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [pending, setPending] = useState(false);
  const [nuevoArchivo, setNuevoArchivo] = useState<File | null>(null);
  const paginasNuevo = useSepararPaginas(nuevoArchivo);
  const visibles = tiposFiltro ? documentos.filter((d) => tiposFiltro.includes(d.tipo)) : documentos;
  const [mostrarNuevo, setMostrarNuevo] = useState(visibles.length === 0);

  async function onSubmit(formData: FormData) {
    if (paginasNuevo.bloqueado) return;
    setPending(true);
    const created = await addDocumento(relacionId, formData);
    if (created.error || !created.documentoId) {
      setPending(false);
      pushToast(created.error ?? "No se pudo registrar el documento.", "error");
      return;
    }

    if (nuevoArchivo) {
      const preparado = await paginasNuevo.archivoParaSubir();
      if (preparado.error || !preparado.file) {
        setPending(false);
        pushToast(preparado.error ?? "No se pudieron separar las páginas.", "error");
        return;
      }
      const uploadError = await adjuntarArchivo(created.documentoId, preparado.file, null);
      if (uploadError) {
        setPending(false);
        pushToast(uploadError, "error");
        router.refresh();
        return;
      }
    }

    setNuevoArchivo(null);
    setMostrarNuevo(false);
    setPending(false);
    pushToast("Documento guardado.");
    router.refresh();
  }

  async function adjuntarArchivo(documentoId: string, file: File, previousPath: string | null) {
    const upload = await uploadDocumentoFile(entidadId, relacionId, documentoId, file, previousPath);
    if (upload.error || !upload.path) return upload.error ?? "No se pudo subir el archivo.";
    const saved = await setDocumentoArchivo(relacionId, documentoId, upload.path);
    return saved.error ?? null;
  }

  const tipoOptions = (tiposFiltro ?? (Object.keys(TIPO_DOCUMENTO_LABEL) as TipoDocumentoPlanilla[])).map(
    (value) => ({
      value,
      label: TIPO_DOCUMENTO_LABEL[value],
    }),
  );
  const textoAyuda =
    hint ?? "Un archivo por documento (se puede reemplazar). PDF, Word, Excel o imagen. Se guarda como PDF. Máximo 100 MB.";

  return (
    <div className="space-y-4">
      <ul className={`${panelCardClass} divide-y p-0`}>
        {visibles.length === 0 ? (
          <li className="flex items-center gap-1.5 px-4 py-6 text-sm text-muted-foreground">
            <span>Aún no hay documentos en este paso.</span>
            <AyudaIcono label="Cómo subir documentos" texto={textoAyuda} />
          </li>
        ) : (
          visibles.map((d, index) => (
            <DocumentoItem
              key={d.id}
              relacionId={relacionId}
              documento={d}
              canWrite={canWrite}
              disabled={pending}
              ayuda={index === 0 ? textoAyuda : undefined}
              descarga={descarga}
              onUpload={async (file) => {
                setPending(true);
                const uploadError = await adjuntarArchivo(d.id, file, d.storage_path);
                setPending(false);
                if (uploadError) {
                  pushToast(uploadError, "error");
                  return false;
                }
                pushToast("Archivo guardado.");
                router.refresh();
                return true;
              }}
            />
          ))
        )}
      </ul>
      {canWrite && permitirAgregar && !mostrarNuevo ? (
        <Button type="button" variant="outline" onClick={() => setMostrarNuevo(true)}>
          Registrar documento
        </Button>
      ) : null}
      {canWrite && permitirAgregar && mostrarNuevo ? (
        <form action={onSubmit} key={visibles.length}>
          <DocumentoPrevisualizacion
            titulo="Registrar documento"
            storagePath={null}
            file={paginasNuevo.vista}
            vacio="Elija el archivo para verlo aquí."
            extra={
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField label="Tipo" name="tipo" options={tipoOptions} />
                  <SelectField
                    label="Estado"
                    name="estado"
                    defaultValue="PENDIENTE"
                    options={Object.entries(ESTADO_DOCUMENTO_LABEL).map(([value, label]) => ({ value, label }))}
                  />
                  <Field label="Observaciones" name="observaciones" />
                </div>
                <div className="space-y-1">
                  <span className="text-sm font-medium">Archivo</span>
                  <DocumentoFileInput
                    accept={DOCUMENTO_ACCEPT}
                    disabled={pending}
                    file={nuevoArchivo}
                    buttonLabel={nuevoArchivo ? "Cambiar archivo" : "Seleccionar archivo"}
                    emptyLabel="Opcional. PDF, Word, Excel o imagen. Se guarda como PDF. Máximo 100 MB. Si viene unido, puede separar las páginas."
                    onFileChange={setNuevoArchivo}
                  />
                  <OpcionSepararPaginas
                    file={nuevoArchivo}
                    varias={paginasNuevo.varias}
                    separar={paginasNuevo.separar}
                    onSeparar={paginasNuevo.cambiarSeparar}
                    clave={paginasNuevo.clave}
                    disabled={pending}
                    onEstado={paginasNuevo.setEstado}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={pending || paginasNuevo.bloqueado}>
                    {pending ? "Guardando…" : "Agregar"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      setNuevoArchivo(null);
                      setMostrarNuevo(visibles.length === 0);
                    }}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            }
          />
        </form>
      ) : null}
    </div>
  );
}

function DocumentoItem({
  relacionId,
  documento,
  canWrite,
  disabled,
  ayuda,
  descarga,
  onUpload,
}: {
  relacionId: string;
  documento: DocumentoRow;
  canWrite: boolean;
  disabled: boolean;
  ayuda?: string;
  descarga?: {
    numero: number | null;
    nombres: string;
    apellidoPaterno: string | null;
    nombreBase?: (documento: DocumentoRow) => string | null;
  };
  onUpload: (file: File) => Promise<boolean>;
}) {
  const { pushToast } = useToast();
  const [opening, setOpening] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [archivoPendiente, setArchivoPendiente] = useState<File | null>(null);
  const paginas = useSepararPaginas(archivoPendiente);
  const tieneArchivo = Boolean(documento.storage_path);

  async function descargar() {
    if (!documento.storage_path) return;
    setOpening(true);
    setLinkError(null);
    const base = descarga?.nombreBase?.(documento)?.trim();
    const ext = documento.storage_path.split(".").pop()?.toLowerCase() || "pdf";
    const downloadName = base
      ? `${base}.${ext}`
      : nombreDescargaDocumento(TIPO_DOCUMENTO_LABEL[documento.tipo], documento.storage_path, descarga);
    const result = await getSignedDocumentoUrl(documento.storage_path, {
      download: downloadName,
    });
    setOpening(false);
    if (result.error || !result.url) {
      setLinkError(result.error ?? "No se pudo abrir el archivo.");
      return;
    }
    window.open(result.url, "_blank", "noopener,noreferrer");
  }

  async function guardarPendiente() {
    if (!archivoPendiente) return;
    const preparado = await paginas.archivoParaSubir();
    if (preparado.error || !preparado.file) {
      pushToast(preparado.error ?? "No se pudieron separar las páginas.", "error");
      return;
    }
    const ok = await onUpload(preparado.file);
    if (ok) setArchivoPendiente(null);
  }

  return (
    <li className="space-y-2 px-4 py-3 text-sm">
      <MarcoPrevisualizacion
        titulo={TIPO_DOCUMENTO_LABEL[documento.tipo]}
        storagePath={archivoPendiente ? null : documento.storage_path}
        file={paginas.vista}
        sinBotonDescarga
        barra={(acciones) => (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="inline-flex min-w-0 items-center gap-x-2">
              <span className="font-medium">{TIPO_DOCUMENTO_LABEL[documento.tipo]}</span>
              {ayuda ? <AyudaIcono label="Cómo subir documentos" texto={ayuda} /> : null}
              {documento.observaciones ? (
                <span className="text-muted-foreground">{documento.observaciones}</span>
              ) : null}
            </span>
            <span className="inline-flex flex-wrap items-center justify-end gap-2">
              {acciones}
              <span className="text-muted-foreground">{ESTADO_DOCUMENTO_LABEL[documento.estado]}</span>
            </span>
          </div>
        )}
      >
      <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {tieneArchivo ? (
          <Button type="button" size="sm" variant="outline" disabled={opening} onClick={() => void descargar()}>
            {opening ? "Preparando…" : "Descargar"}
          </Button>
        ) : archivoPendiente ? null : (
          <span className="text-muted-foreground">Sin archivo</span>
        )}
        {canWrite && archivoPendiente ? (
          <>
            <span className="text-muted-foreground">{archivoPendiente.name}</span>
            <Button type="button" size="sm" disabled={disabled || paginas.bloqueado} onClick={() => void guardarPendiente()}>
              {disabled ? "Guardando…" : paginas.activo ? "Guardar páginas" : "Guardar"}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setArchivoPendiente(null)}>
              Cancelar
            </Button>
          </>
        ) : canWrite ? (
          <DocumentoFileInput
            accept={DOCUMENTO_ACCEPT}
            disabled={disabled}
            file={archivoPendiente}
            buttonLabel={tieneArchivo || archivoPendiente ? "Reemplazar" : "Subir archivo"}
            emptyLabel="PDF, Word, Excel o imagen. Se guarda como PDF. Si viene unido, puede separar las páginas."
            onFileChange={setArchivoPendiente}
          />
        ) : null}
        {canWrite && tieneArchivo ? (
          <EliminarDocumentoGuardado
            relacionId={relacionId}
            documentoId={documento.id}
            descripcion={`¿Eliminar ${TIPO_DOCUMENTO_LABEL[documento.tipo]}? Dejará de verse en esta ficha.`}
            disabled={disabled}
          />
        ) : null}
      </div>
      {canWrite && archivoPendiente ? (
        <OpcionSepararPaginas
          file={archivoPendiente}
          varias={paginas.varias}
          separar={paginas.separar}
          onSeparar={paginas.cambiarSeparar}
          clave={paginas.clave}
          disabled={disabled}
          onEstado={paginas.setEstado}
        />
      ) : null}
      </div>
      {linkError ? <p className="text-destructive">{linkError}</p> : null}
      </MarcoPrevisualizacion>
    </li>
  );
}
