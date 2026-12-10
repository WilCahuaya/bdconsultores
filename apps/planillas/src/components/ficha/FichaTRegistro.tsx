"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, useToast } from "@inventario/ui";
import { DocumentoFileInput } from "@/components/ficha/DocumentoFileInput";
import { AyudaIcono } from "@/components/AyudaIcono";
import { panelCardClass } from "@inventario/ui/panel";
import {
  addTRegistro,
  setDocumentoArchivo,
  updateObservacionesTRegistroAlta,
  type DocumentoRow,
  type PensionRow,
  type TRegistroRow,
} from "@/lib/actions/ficha";
import type { TrabajadorListItem } from "@/lib/actions/trabajadores";
import {
  TIPO_DOCUMENTO_LABEL,
  TIPO_T_REGISTRO_LABEL,
  TREGISTRO_URL,
  codigoOcupacionTRegistro,
  etiquetaCodigoOcupacion,
  formatFechaPlanilla,
  LEYENDA_CODIGO_OCUPACION,
  ASIGNACION_FAMILIAR_SOLES,
  montoAsignacionFamiliar,
  remuneracionBruta,
} from "@/lib/planillas-labels";
import { Field } from "@/components/fields";
import { ApartadoDesplegable } from "@/components/ficha/ApartadoDesplegable";
import { BotonModalTramite } from "@/components/ficha/BotonModalTramite";
import { DatoAlta } from "@/components/ficha/DatoAlta";
import { DarDeBajaControl } from "@/components/ficha/DarDeBajaControl";
import { DocumentoPrevisualizacion } from "@/components/ficha/DocumentoPrevisualizacion";
import { EliminarDocumentoGuardado } from "@/components/ficha/ConfirmarEliminarArchivo";
import { DOCUMENTO_ACCEPT } from "@/lib/documento-storage";
import { uploadDocumentoFile } from "@/lib/upload-documento";

function tipoAfpCopia(pension: PensionRow | null): string {
  if (!pension?.tipo) return "";
  if (pension.tipo === "ONP") return "ONP";
  return pension.afp_nombre?.trim() ?? "";
}

function remuneracionCopia(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "";
  return value.toFixed(2);
}

export function FichaTRegistro({
  relacionId,
  items,
  pension,
  trabajador,
  documentoDni,
  documentoFicha,
  documentoTrAlta,
  documentoTrBaja,
  documentoCartaRenuncia,
  documentoActaFallecimiento,
  canWrite,
  canWriteTrBaja = canWrite,
  abrirAltaPorDefecto = false,
}: {
  relacionId: string;
  items: TRegistroRow[];
  pension: PensionRow | null;
  trabajador: TrabajadorListItem;
  documentoDni: DocumentoRow | null;
  documentoFicha: DocumentoRow | null;
  documentoTrAlta: DocumentoRow | null;
  documentoTrBaja: DocumentoRow | null;
  documentoCartaRenuncia?: DocumentoRow | null;
  documentoActaFallecimiento?: DocumentoRow | null;
  canWrite: boolean;
  canWriteTrBaja?: boolean;
  /** Si AFP ya está lista, abrir Alta T-Registro al entrar al paso. */
  abrirAltaPorDefecto?: boolean;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [pendingAlta, setPendingAlta] = useState(false);
  const guardandoAlta = useRef(false);
  const [fileAlta, setFileAlta] = useState<File | null>(null);
  const persona = trabajador.persona;
  const codigoOcupacion = codigoOcupacionTRegistro(trabajador.cargo);
  const registroAlta = items.find((item) => item.tipo === "ALTA");
  const yaAlta = Boolean(registroAlta?.realizado);
  const altaLista = yaAlta && Boolean(documentoTrAlta?.storage_path);
  const fechaIngreso = trabajador.fecha_ingreso;
  const yaBaja = items.some((item) => item.tipo === "BAJA" && item.realizado);

  async function guardarAlta(formData: FormData) {
    if (guardandoAlta.current) return;
    if (!fechaIngreso) {
      pushToast(
        "Falta la fecha de ingreso (igual al inicio del primer contrato validado). Complétela en Puesto.",
        "error",
      );
      return;
    }
    if (!yaAlta && !fileAlta && !documentoTrAlta?.storage_path) {
      pushToast("Suba el alta de T-Registro.", "error");
      return;
    }
    guardandoAlta.current = true;
    setPendingAlta(true);
    try {
      if (fileAlta) {
        if (!documentoTrAlta) {
          pushToast("No se pudo registrar el alta. Recargue la página.", "error");
          return;
        }
        const upload = await uploadDocumentoFile(
          trabajador.entidad_id,
          relacionId,
          documentoTrAlta.id,
          fileAlta,
          documentoTrAlta.storage_path,
        );
        if (upload.error || !upload.path) {
          pushToast(upload.error ?? "No se pudo subir el alta de T-Registro.", "error");
          return;
        }
        const savedFile = await setDocumentoArchivo(relacionId, documentoTrAlta.id, upload.path);
        if (savedFile.error) {
          pushToast(savedFile.error, "error");
          return;
        }
      }
      if (!yaAlta) {
        formData.set("tipo", "ALTA");
        formData.set("realizado", "on");
        const result = await addTRegistro(relacionId, formData);
        if (result.error) {
          pushToast(result.error, "error");
          return;
        }
      } else {
        const result = await updateObservacionesTRegistroAlta(relacionId, formData);
        if (result.error) {
          pushToast(result.error, "error");
          return;
        }
      }
      setFileAlta(null);
      pushToast("Alta de T-Registro guardada.");
      router.refresh();
    } finally {
      guardandoAlta.current = false;
      setPendingAlta(false);
    }
  }

  return (
    <div id="t-registro" className="space-y-4">
      <ApartadoDesplegable
        titulo="Alta T-Registro"
        pendiente={!altaLista}
        defaultOpen={!altaLista && abrirAltaPorDefecto}
        resumen={
          altaLista
            ? `Listo${fechaIngreso ? ` · ${formatFechaPlanilla(fechaIngreso)}` : ""}.`
            : "Pendiente: registre el alta en SUNAT y súbala aquí."
        }
        accion={
          <BotonModalTramite
            titulo="Datos para tramitar T-Registro"
            descripcion="Abrir al copiar en SUNAT. Enlace, datos, DNI y ficha."
            acciones={
              <>
                <AyudaIcono
                  texto={`Planillas no entra sola. Abra SUNAT, copie estos datos y péguelos en el alta. La remuneración bruta es la remuneración más S/ ${ASIGNACION_FAMILIAR_SOLES} si tiene asignación familiar.`}
                />
                <a
                  href={TREGISTRO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center whitespace-nowrap rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  Abrir T-Registro
                </a>
              </>
            }
          >
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <section className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <DatoAlta label="DNI" value={persona.dni} />
                  <DatoAlta
                    label="Fecha de nacimiento"
                    value={persona.fecha_nacimiento ? formatFechaPlanilla(persona.fecha_nacimiento) : ""}
                  />
                  <DatoAlta label="Número de teléfono" value={persona.celular ?? ""} />
                  <DatoAlta label="Correo" value={persona.correo ?? ""} />
                  <DatoAlta
                    label="Fecha de inicio / ingreso / alta T-Registro"
                    value={fechaIngreso ? formatFechaPlanilla(fechaIngreso) : ""}
                  />
                  <DatoAlta label={etiquetaCodigoOcupacion(trabajador.cargo)} value={codigoOcupacion} />
                  <DatoAlta label="Remuneración" value={remuneracionCopia(trabajador.remuneracion)} />
                  <DatoAlta
                    label="Asignación familiar"
                    value={
                      trabajador.recibe_asignacion_familiar === true
                        ? remuneracionCopia(montoAsignacionFamiliar(true))
                        : ""
                    }
                  />
                  <DatoAlta
                    label="Remuneración bruta"
                    value={remuneracionCopia(
                      remuneracionBruta(trabajador.remuneracion, trabajador.recibe_asignacion_familiar),
                    )}
                  />
                  {pension?.tipo === "ONP" ? (
                    <DatoAlta label="ONP" value="ONP" />
                  ) : (
                    <>
                      <DatoAlta label="Tipo de AFP" value={tipoAfpCopia(pension)} />
                      <DatoAlta label="CUSPP" value={pension?.cuspp?.trim() ?? ""} />
                    </>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {LEYENDA_CODIGO_OCUPACION.map((item) => `${item.corto} ${item.codigo}`).join(" · ")}
                </p>
              </section>
              <div className="space-y-4">
                <DocumentoPrevisualizacion
                  titulo={TIPO_DOCUMENTO_LABEL.DNI}
                  storagePath={documentoDni?.storage_path}
                  vacio="Suba el DNI en Documentos para verlo aquí."
                />
                <DocumentoPrevisualizacion
                  titulo={TIPO_DOCUMENTO_LABEL.FICHA_DATOS}
                  storagePath={documentoFicha?.storage_path}
                  vacio="Suba la ficha en Documentos para verla aquí."
                />
              </div>
            </div>
          </BotonModalTramite>
        }
      >
        <form action={guardarAlta} className="space-y-4">
          <DocumentoPrevisualizacion
            titulo={TIPO_DOCUMENTO_LABEL.TR_ALTA}
            storagePath={fileAlta ? null : documentoTrAlta?.storage_path}
            file={fileAlta}
            vacio="Suba el alta de T-Registro cuando lo tenga en SUNAT."
            extra={
              canWrite ? (
                <div className="space-y-4">
                  <DocumentoFileInput
                    accept={DOCUMENTO_ACCEPT}
                    disabled={pendingAlta}
                    file={fileAlta}
                    buttonLabel={
                      fileAlta || documentoTrAlta?.storage_path
                        ? "Cambiar alta de T-Registro"
                        : "Subir alta de T-Registro"
                    }
                    emptyLabel="PDF, Word, Excel o imagen. Se guarda como PDF. Máximo 100 MB."
                    onFileChange={setFileAlta}
                  />
                  {documentoTrAlta?.storage_path ? (
                    <EliminarDocumentoGuardado
                      relacionId={relacionId}
                      documentoId={documentoTrAlta.id}
                      descripcion="¿Eliminar el alta de T-Registro? Dejará de verse en esta ficha."
                      disabled={pendingAlta}
                    />
                  ) : null}
                  <p className="text-sm text-muted-foreground">
                    La fecha de alta es la de ingreso a la empresa (inicio del primer contrato validado)
                    {fechaIngreso ? `: ${formatFechaPlanilla(fechaIngreso)}` : ". Complétela en Puesto."}.
                  </p>
                  <Field
                    label="Observaciones (opcional)"
                    name="observaciones"
                    defaultValue={registroAlta?.observaciones ?? ""}
                    readOnly={pendingAlta}
                    placeholder="Nota interna sobre el alta"
                  />
                  <Button type="submit" disabled={pendingAlta || !fechaIngreso}>
                    {pendingAlta
                      ? "Guardando…"
                      : yaAlta
                        ? "Guardar cambios del alta"
                        : "Guardar alta de T-Registro"}
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Solo consulta.</p>
              )
            }
          />
        </form>

        <ul className={`${panelCardClass} divide-y p-0`}>
          {items.length === 0 ? (
            <li className="px-4 py-6 text-sm text-muted-foreground">Sin altas ni bajas registradas.</li>
          ) : (
            items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span>
                  {TIPO_T_REGISTRO_LABEL[item.tipo]}
                  {item.fecha ? ` · ${formatFechaPlanilla(item.fecha)}` : ""}
                  {item.observaciones?.trim() ? ` · ${item.observaciones.trim()}` : ""}
                </span>
                <span className="text-muted-foreground">{item.realizado ? "Realizado" : "Pendiente"}</span>
              </li>
            ))
          )}
        </ul>
        {yaAlta ? (
          <Link
            href={`/trabajadores/${relacionId}`}
            className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Ver ficha
          </Link>
        ) : null}
      </ApartadoDesplegable>

      {canWriteTrBaja || canWrite ? (
        <ApartadoDesplegable
          titulo="Baja"
          pendiente={!yaBaja}
          defaultOpen={false}
          resumen={
            yaBaja
              ? "Baja registrada en T-Registro."
              : pension?.tipo === "ONP"
                ? "Cese del trabajador: sustento del motivo y baja T-Registro. Sistema de pensión: ONP."
                : "Cese del trabajador: sustento del motivo, baja T-Registro y AFP."
          }
        >
          <DarDeBajaControl
            trabajador={trabajador}
            documentoCarta={documentoCartaRenuncia ?? null}
            documentoActa={documentoActaFallecimiento ?? null}
            documentoTrBaja={documentoTrBaja}
          />
        </ApartadoDesplegable>
      ) : null}
    </div>
  );
}
