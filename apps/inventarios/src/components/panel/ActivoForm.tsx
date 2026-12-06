"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Activo, Ambiente, CatalogoNacional, CategoriaBien, Entidad, OrigenBien, Sede } from "@inventario/types";
import { rutaUbicacionFisica } from "@inventario/types";
import {
  ACTIVO_COMPROBANTE_ACCEPT,
  ACTIVO_FOTO_ACCEPT,
  CATEGORIA_BIEN_AYUDA,
  CATEGORIA_BIEN_LABELS,
  CATEGORIAS_FORMULARIO_BIEN,
  MAX_CANTIDAD_MENAJE,
  parseCantidadMenaje,
  CATALOGO_CUENTA_ORDEN_CONTABILIDAD,
  activoTieneCuentaContablePropia,
  applyCuentaContableToPayloadIfProvided,
  assessLabelPrintWarnings,
  buildActivoCuentaContablePayload,
  buildNombreConsolidado,
  buildNombreConsolidadoMenaje,
  calcPeriodoMeses,
  calcValorizacionActivo,
  formatComprobanteSerieInput,
  formatFechaISOToDDMMYYYY,
  formatLabelPrintWarnings,
  resolveFechaInicioDepreciacion,
  syncFechaInicioDepreciacionInput,
  valorActivoEfectivo,
  formatPorcentajeDepreciacion,
  depreciacionEsCoeficiente,
  normalizarDepreciacionEntrada,
  nombreRequiereEtiquetaOverride,
  parseFechaDDMMYYYY,
  parsePorcentajeDepreciacion,
  porcentajeFromVidaUtilMeses,
  resolveNombreEtiqueta,
  suggestNombreEtiqueta,
  validarFechaDDMMYYYY,
  validarFechaInicioDepreciacion,
  validarCuentaContableParaCatalogo,
  vidaUtilMesesFromPorcentaje,
  debePersistirCuentaContableEnActivo,
  entidadMuestraSelectorSede,
  isCatalogoMenaje,
  isCatalogoPropio,
  MAX_ACTIVOS_SIMILARES_CANTIDAD,
  sedeIdSinSelector,
  splitObservacionActivo,
  type ActivoAtributoCampo,
  type UpdateActivosSimilaresInput,
} from "@inventario/types";
import {
  ActivoAtributoAutocomplete,
  Button,
  CatalogoAltaPanel,
  CatalogoMenajeAlta,
  CatalogoPicker,
  CategoriaBienSelector,
  ConfirmDialog,
  CuentaContableFields,
  datosBienMayusculaClass,
  Dialog,
  FechaDdMmYyyyInput,
  FileInput,
  IncrementoMejoraField,
  Input,
  Label,
  LabelPrintTextPreview,
  parseCatalogoNacionalAltaPrefill,
  PorcentajeInput,
  Select,
  OrigenBienField,
  Textarea,
  BulkCampo,
  BulkCamposBar,
  filtrarPatchCamposBulk,
  MENSAJE_BULK_SIN_CAMPOS,
  type CampoBulkId,
} from "@inventario/ui";
import { fechaAdquisicionToneClass } from "@inventario/ui/panel";
import {
  createActivo,
  createActivosSimilares,
  previewCodigoBarras,
  updateActivo,
  updateActivoPaths,
  updateActivosSeleccion,
  updateActivosSimilares,
  type UpdateActivoInput,
} from "@/lib/actions/activos";
import { suggestActivoAtributo } from "@/lib/actions/atributo-vocab";
import { useVisitaMarcaEnEdicion, VisitaMarcaFormulario } from "./VisitaRevisionPanel";
import { buscarCatalogoLocal, ensureCatalogoBusqueda } from "@/lib/catalogo-local";
import {
  createCatalogoMenaje,
  createCatalogoNacional,
  createCatalogoNacionalExtension,
  deleteCatalogoOpcionPersonalizada,
  getCatalogoByCodigo,
  getNextCodigoCatalogoPropio,
  listCatalogoClases,
  listCatalogoGrupos,
  registerCatalogoOpcionPersonalizada,
  searchCuentasContables,
  suggestCatalogoClase,
  suggestCatalogoGrupo,
  upsertCuentaContable,
} from "@/lib/actions/catalogo";
import { createAmbiente, createSede, listAmbientesPorEntidad, listSedes, type AmbienteConSede } from "@/lib/actions/ubicacion";
import { uploadActivoFile } from "@/lib/upload-activo-file";
import { getSignedStorageUrl } from "@/lib/storage-url";
import { FotoPreviewDialog } from "./ActivoMediaDialogs";
import { ComprobanteSerieDialog } from "./ComprobanteSerieDialog";
import type { ActivoEditScope } from "@inventario/ui/panel";
import { panelFieldsetClass, panelLegendClass, panelModalClass } from "./panel-ui";

type CatalogoAltaInline = {
  variant: "nacional" | "propio" | "menaje";
  query: string;
};

interface ActivoFormProps {
  entidades: Entidad[];
  fixedEntidadId?: string;
  fixedSedeId?: string;
  fixedAmbienteId?: string;
  activo?: Activo;
  mode?: "create" | "edit";
  submitLabel?: string;
  /** Contador asigna correlativo al crear; admin preregistra sin código */
  asignaCodigoInmediato?: boolean;
  /** Admin: posible ambiente sugerido al preregistrar desde un ambiente real */
  posibleAmbientePreset?: { sedeId: string; ambienteId: string };
  /** Admin entidad: en edición solo puede cambiar sede/ambiente */
  soloUbicacion?: boolean;
  /** Rol del usuario actual: admin de entidad. Afecta los campos disponibles en edición masiva. */
  modoAdmin?: boolean;
  /** Alcance de edición cuando hay ejemplares similares */
  editScope?: ActivoEditScope;
  ejemplaresTotal?: number;
  /** Ids marcados con el mismo nombre. El guardado no mueve ubicación ni toca el resto del lote. */
  seleccionIds?: string[];
  variant?: "page" | "modal";
  onSuccess?: () => void;
  onCancel?: () => void;
  /** Código de catálogo nacional a precargar al crear (8 dígitos). */
  initialCatalogoCodigo?: string;
}

function formatSoles(value: number | null) {
  if (value == null) return "—";
  return `S/ ${value.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function opcionesAmbienteBien(ambientes: AmbienteConSede[], variasSedes: boolean) {
  const placeholder = { value: "", label: "Seleccione…" };
  if (!variasSedes) {
    return [placeholder, ...ambientes.map((a) => ({ value: a.id, label: a.nombre }))];
  }
  const grupos = new Map<string, AmbienteConSede[]>();
  for (const amb of ambientes) {
    const key = amb.sede_nombre?.trim() || "Sucursal";
    const lista = grupos.get(key) ?? [];
    lista.push(amb);
    grupos.set(key, lista);
  }
  const options = [placeholder as { value: string; label: string; disabled?: boolean; kind?: "section-header" }];
  for (const [sede, lista] of grupos) {
    options.push({ value: `grupo:${sede}`, label: sede, kind: "section-header", disabled: true });
    for (const amb of lista) options.push({ value: amb.id, label: amb.nombre });
  }
  return options;
}

export function ActivoForm({
  entidades,
  fixedEntidadId,
  fixedSedeId,
  fixedAmbienteId,
  activo,
  mode = activo ? "edit" : "create",
  submitLabel = "Registrar activo",
  asignaCodigoInmediato = true,
  posibleAmbientePreset,
  soloUbicacion = false,
  modoAdmin = false,
  editScope = "single",
  ejemplaresTotal = 0,
  seleccionIds = [],
  variant = "page",
  onSuccess,
  onCancel,
  initialCatalogoCodigo,
}: ActivoFormProps) {
  const isEdit = mode === "edit" && Boolean(activo);
  const esEdicionSeleccion = Boolean(isEdit && seleccionIds.length > 1);
  const esEdicionMasiva = Boolean(
    esEdicionSeleccion || (isEdit && ejemplaresTotal > 1 && editScope === "bulk"),
  );
  const formRef = useRef<HTMLFormElement>(null);
  const soloUbicacionEdit = isEdit && soloUbicacion;
  /** Alta preregistro admin */
  const esPreregistro = !asignaCodigoInmediato && !isEdit;
  /** Preregistro admin (crear o editar PREREGISTRADO): sin depreciación ni vida útil */
  const esPreregistroAdmin =
    !asignaCodigoInmediato && (!isEdit || activo?.estado_registro === "PREREGISTRADO");
  /** Admin en edición masiva de un lote REGISTRADO: mueve ubicación + estado/observación admin. */
  const esBulkAdminRegistrado = esEdicionMasiva && soloUbicacionEdit;
  /** Admin en edición masiva de un lote PREREGISTRADO: datos físicos + posible ambiente. */
  const esBulkAdminPreregistro = esEdicionMasiva && modoAdmin && !soloUbicacionEdit;
  /** Contador en edición masiva (registrado o preregistrado): incluye cuenta y depreciación. */
  const esBulkContador = esEdicionMasiva && !modoAdmin && !soloUbicacionEdit;
  const mostrarPosibleAmbiente =
    (!isEdit && !asignaCodigoInmediato) ||
    (isEdit && activo?.estado_registro === "PREREGISTRADO");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [agregarSimilares, setAgregarSimilares] = useState(false);
  const [cantidadSimilares, setCantidadSimilares] = useState("1");
  const [catalogo, setCatalogo] = useState<CatalogoNacional | null>(null);
  const [nombre, setNombre] = useState("");
  const [nombreEtiqueta, setNombreEtiqueta] = useState("");
  const [categoria, setCategoria] = useState<CategoriaBien>("ACTIVO");
  const [cantidad, setCantidad] = useState(
    activo?.cantidad != null ? String(activo.cantidad) : "1",
  );
  const esMenajeCategoria = categoria === "MENAJE";
  const mostrarDepreciacion =
    categoria !== "CUENTA_ORDEN" && !esMenajeCategoria && !esPreregistroAdmin;
  const mostrarCuentaContable =
    !esMenajeCategoria && asignaCodigoInmediato && !soloUbicacionEdit && !esEdicionMasiva;
  /** Bulk: contador siempre ve cuenta/depreciación/vida útil (incluso en preregistro). */
  const mostrarCuentaContableBulk = esBulkContador;
  const mostrarDepreciacionBulk =
    esBulkContador && categoria !== "CUENTA_ORDEN" && !esMenajeCategoria;

  const [catalogoEpoch, setCatalogoEpoch] = useState(0);
  const [catalogoCargando, setCatalogoCargando] = useState(false);
  const [catalogoError, setCatalogoError] = useState<string | null>(null);
  const catalogoSelectSeq = useRef(0);

  const cargarCatalogoLocal = useCallback(async (force = false) => {
    setCatalogoCargando(true);
    setCatalogoError(null);
    try {
      await ensureCatalogoBusqueda(force);
      setCatalogoEpoch((value) => value + 1);
    } catch (error) {
      setCatalogoError(
        error instanceof Error ? error.message : "No se pudo actualizar el catálogo.",
      );
    } finally {
      setCatalogoCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargarCatalogoLocal(false);
  }, [cargarCatalogoLocal]);

  const searchCatalogoByCategoria = useCallback(
    (query: string, limit?: number) => {
      const hits = buscarCatalogoLocal(
        query,
        limit,
        categoria === "MENAJE" ? "MENAJE" : undefined,
      );
      return Promise.resolve(
        categoria === "MENAJE" ? hits.filter(isCatalogoMenaje) : hits.filter((item) => !isCatalogoMenaje(item)),
      );
    },
    [catalogoEpoch, categoria],
  );

  async function handleCatalogoSelect(item: CatalogoNacional) {
    const seq = ++catalogoSelectSeq.current;
    setCatalogoAlta(null);
    const full = item.created_at ? item : await getCatalogoByCodigo(item.codigo);
    if (seq !== catalogoSelectSeq.current) return;
    const chosen = full ?? item;
    if (categoria !== "MENAJE") {
      if (isCatalogoPropio(chosen)) {
        setCategoria("CUENTA_ORDEN");
      } else if (categoria !== "CUENTA_ORDEN") {
        setCategoria("ACTIVO");
      }
    }
    setCatalogo(chosen);
  }

  function handleCategoriaChange(next: CategoriaBien) {
    setCategoria(next);
    if (!catalogo) return;
    const incompatible =
      (next === "MENAJE" && !isCatalogoMenaje(catalogo)) ||
      (next !== "MENAJE" && isCatalogoMenaje(catalogo)) ||
      (next === "ACTIVO" && isCatalogoPropio(catalogo));
    if (incompatible) {
      setCatalogo(null);
      setNombre("");
      setNombreEtiqueta("");
      setDepreciacion("");
      setVidaUtilMeses("");
      setCuentaCodigo("");
      setCuentaNombre("");
    }
  }
  const [estadoBien, setEstadoBien] = useState<"BUENO" | "REGULAR" | "MALO" | null>(null);
  const [origen, setOrigen] = useState<OrigenBien | null>(null);
  const [marca, setMarca] = useState("");
  const [modelo, setModelo] = useState("");
  const [serie, setSerie] = useState("");
  const [color, setColor] = useState("");
  const [material, setMaterial] = useState("");
  const [medidas, setMedidas] = useState("");
  const [detalle, setDetalle] = useState("");
  const [depreciacion, setDepreciacion] = useState("");
  const [vidaUtilMeses, setVidaUtilMeses] = useState("");
  const [valor, setValor] = useState("");
  const [incrementoDetalle, setIncrementoDetalle] = useState("");
  const [valorIncremento, setValorIncremento] = useState("");
  const [valorEsMercado, setValorEsMercado] = useState(false);
  const [fechaAdquisicion, setFechaAdquisicion] = useState("");
  const [fechaAdquisicionError, setFechaAdquisicionError] = useState<string | null>(null);
  const [fechaInicioDepreciacion, setFechaInicioDepreciacion] = useState("");
  const [fechaInicioDepreciacionError, setFechaInicioDepreciacionError] = useState<string | null>(
    null,
  );
  const [observacion, setObservacion] = useState("");
  const [observacionAdmin, setObservacionAdmin] = useState("");
  /** En edición conjunta los campos nacen bloqueados: solo se copian los activos. */
  const [camposBulk, setCamposBulk] = useState<ReadonlySet<CampoBulkId>>(() => new Set());
  const toggleCampoBulk = useCallback((id: CampoBulkId, on: boolean) => {
    setCamposBulk((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const desactivarCamposBulk = useCallback(() => setCamposBulk(new Set()), []);
  const [entidadId, setEntidadId] = useState(fixedEntidadId ?? "");
  const [codigoBarrasPreview, setCodigoBarrasPreview] = useState<string | null>(null);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [ambientes, setAmbientes] = useState<AmbienteConSede[]>([]);
  const [sedeId, setSedeId] = useState("");
  const [ambienteId, setAmbienteId] = useState("");
  const [posibleSedeId, setPosibleSedeId] = useState(() => {
    const a = activo as (Activo & { posible_sede_id?: string | null }) | undefined;
    return a?.posible_sede_id ?? "";
  });
  const [posibleAmbienteId, setPosibleAmbienteId] = useState(
    () => activo?.posible_ambiente_id ?? "",
  );
  const [posibleAmbientes, setPosibleAmbientes] = useState<
    Array<Ambiente & { sede_nombre?: string }>
  >([]);
  const [nuevaSede, setNuevaSede] = useState("");
  const [nuevoAmbiente, setNuevoAmbiente] = useState("");
  const [comprobanteFile, setComprobanteFile] = useState<File | null>(null);
  const [comprobanteSerie, setComprobanteSerie] = useState("");
  const [cuentaCodigo, setCuentaCodigo] = useState("");
  const [cuentaNombre, setCuentaNombre] = useState("");
  const cuentaReferenciaRef = useRef({ codigo: "", nombre: "" });
  const [serieDialogOpen, setSerieDialogOpen] = useState(false);
  const [catalogoAlta, setCatalogoAlta] = useState<CatalogoAltaInline | null>(null);

  const searchAtributo = useCallback(
    (campo: ActivoAtributoCampo, query: string) => suggestActivoAtributo(campo, query),
    [],
  );
  const [pendingComprobanteFile, setPendingComprobanteFile] = useState<File | null>(null);
  const [fotoFile, setFotoFile] = useState<File | null>(null);
  const [fotoPreviewOpen, setFotoPreviewOpen] = useState(false);
  const [labelWarnOpen, setLabelWarnOpen] = useState(false);
  const [labelWarnText, setLabelWarnText] = useState("");

  const entidadEfectiva = fixedEntidadId || entidadId || activo?.entidad_id || "";
  const ambienteVisitaId = (fixedAmbienteId ?? ambienteId) || activo?.ambiente_id || "";
  const visitaMarca = useVisitaMarcaEnEdicion({
    entidadId: entidadEfectiva,
    ambienteId: ambienteVisitaId,
    activoId: isEdit ? activo?.id : null,
    estadoRegistro: activo?.estado_registro,
    categoria: activo?.categoria ?? categoria,
    enabled: isEdit && !modoAdmin && !soloUbicacion,
  });
  const entidadSeleccionada = useMemo(
    () => entidades.find((e) => e.id === entidadEfectiva),
    [entidades, entidadEfectiva],
  );
  const entidadNombre = entidadSeleccionada?.nombre ?? "";
  const entidadEnEtiqueta = useMemo(
    () => resolveNombreEtiqueta(entidadNombre, entidadSeleccionada?.nombre_etiqueta),
    [entidadNombre, entidadSeleccionada?.nombre_etiqueta],
  );
  const observacionPartes = useMemo(
    () => splitObservacionActivo(activo?.observacion),
    [activo?.observacion],
  );

  useEffect(() => {
    if (!initialCatalogoCodigo || isEdit) return;
    void getCatalogoByCodigo(initialCatalogoCodigo).then((item) => {
      if (item) setCatalogo(item);
    });
  }, [initialCatalogoCodigo, isEdit]);

  useEffect(() => {
    if (!activo || !isEdit) return;

    void getCatalogoByCodigo(activo.codigo_catalogo).then((item) => {
      if (item) setCatalogo(item);
    });

    setNombre(activo.nombre);
    setNombreEtiqueta(activo.nombre_etiqueta ?? "");
    setCategoria(activo.categoria);
    setCantidad(activo.cantidad != null ? String(activo.cantidad) : "1");
    setEstadoBien(activo.estado_bien);
    setOrigen(activo.origen ?? null);
    setMarca(activo.marca ?? "");
    setModelo(activo.modelo ?? "");
    setSerie(activo.serie ?? "");
    setColor(activo.color ?? "");
    setMaterial(activo.material ?? "");
    setMedidas(activo.medidas ?? "");
    setDetalle(activo.caracteristicas ?? "");
    setDepreciacion(normalizarDepreciacionEntrada(activo.depreciacion));
    if (depreciacionEsCoeficiente(activo.depreciacion)) {
      const pct = parsePorcentajeDepreciacion(normalizarDepreciacionEntrada(activo.depreciacion));
      setVidaUtilMeses(pct ? String(vidaUtilMesesFromPorcentaje(pct)) : "");
    } else {
      setVidaUtilMeses(activo.vida_util_meses != null ? String(activo.vida_util_meses) : "");
    }
    setValor(activo.valor_adquisicion != null ? String(activo.valor_adquisicion) : "");
    setIncrementoDetalle(activo.incremento_detalle ?? "");
    setValorIncremento(
      activo.valor_incremento != null ? String(activo.valor_incremento) : "",
    );
    setValorEsMercado(activo.valor_es_mercado);
    setFechaAdquisicion(formatFechaISOToDDMMYYYY(activo.fecha_adquisicion));
    {
      const inicioIso = resolveFechaInicioDepreciacion(
        activo.fecha_inicio_depreciacion,
        activo.fecha_adquisicion,
      );
      setFechaInicioDepreciacion(inicioIso ? formatFechaISOToDDMMYYYY(inicioIso) : "");
    }
    setFechaInicioDepreciacionError(null);
    setObservacion(activo.observacion ?? "");
    setObservacionAdmin(splitObservacionActivo(activo.observacion).admin);
    setComprobanteSerie(
      activo.comprobante_serie ? formatComprobanteSerieInput(activo.comprobante_serie) : "",
    );
    if (activoTieneCuentaContablePropia(activo)) {
      const codigo = activo.cuenta_contable_codigo ?? "";
      const nombre = activo.cuenta_contable_nombre ?? "";
      setCuentaCodigo(codigo);
      setCuentaNombre(nombre);
      cuentaReferenciaRef.current = { codigo, nombre };
    }
    setCodigoBarrasPreview(activo.codigo_barras);
    if (activo.sede_id) setSedeId(activo.sede_id);
    if (activo.ambiente_id) setAmbienteId(activo.ambiente_id);
    setPosibleAmbienteId(activo.posible_ambiente_id ?? "");
    const posibleSede =
      (activo as Activo & { posible_sede_id?: string | null }).posible_sede_id ?? "";
    setPosibleSedeId(posibleSede);
  }, [activo, isEdit]);

  useEffect(() => {
    if (!mostrarPosibleAmbiente || !posibleAmbienteId || posibleSedeId) return;
    const match = posibleAmbientes.find((a) => a.id === posibleAmbienteId);
    if (match?.sede_id) setPosibleSedeId(match.sede_id);
  }, [mostrarPosibleAmbiente, posibleAmbienteId, posibleAmbientes, posibleSedeId]);

  useEffect(() => {
    if (isEdit || !posibleAmbientePreset) return;
    setPosibleSedeId(posibleAmbientePreset.sedeId);
    setPosibleAmbienteId(posibleAmbientePreset.ambienteId);
  }, [isEdit, posibleAmbientePreset]);

  const omitirCatalogoInicialRef = useRef(isEdit);
  useEffect(() => {
    if (!catalogo) return;
    // Al abrir la edición el catálogo llega después y no debe pisar la tasa ni el nombre del activo.
    if (omitirCatalogoInicialRef.current) {
      omitirCatalogoInicialRef.current = false;
      return;
    }
    setNombre(catalogo.denominacion);
    if (mostrarDepreciacion && catalogo.depreciacion) {
      const texto = normalizarDepreciacionEntrada(catalogo.depreciacion);
      setDepreciacion(texto);
      const pct = parsePorcentajeDepreciacion(texto);
      if (pct) setVidaUtilMeses(String(vidaUtilMesesFromPorcentaje(pct)));
    }
  }, [catalogo?.codigo, mostrarDepreciacion]);

  useEffect(() => {
    if (!catalogo || isEdit) return;
    if (categoria === "MENAJE") return;
    if (categoria === "CUENTA_ORDEN") {
      const codigo = catalogo.cuenta_codigo?.trim() || CATALOGO_CUENTA_ORDEN_CONTABILIDAD;
      const nombre = catalogo.contabilidad?.trim() || "";
      setCuentaCodigo(codigo);
      setCuentaNombre(nombre);
      cuentaReferenciaRef.current = { codigo, nombre };
      return;
    }
    const codigo = catalogo.cuenta_codigo ?? "";
    const nombre = catalogo.contabilidad ?? "";
    setCuentaCodigo(codigo);
    setCuentaNombre(nombre);
    cuentaReferenciaRef.current = { codigo, nombre };
  }, [catalogo?.codigo, isEdit, categoria]);

  useEffect(() => {
    if (!isEdit || !activo || !catalogo || activoTieneCuentaContablePropia(activo)) return;
    if (categoria === "MENAJE") return;
    if (categoria === "CUENTA_ORDEN") {
      const codigo = catalogo.cuenta_codigo?.trim() || CATALOGO_CUENTA_ORDEN_CONTABILIDAD;
      const nombre = catalogo.contabilidad?.trim() || "";
      setCuentaCodigo(codigo);
      setCuentaNombre(nombre);
      cuentaReferenciaRef.current = { codigo, nombre };
      return;
    }
    const codigo = catalogo.cuenta_codigo ?? "";
    const nombre = catalogo.contabilidad ?? "";
    setCuentaCodigo(codigo);
    setCuentaNombre(nombre);
    cuentaReferenciaRef.current = { codigo, nombre };
  }, [isEdit, activo, catalogo?.codigo, categoria]);

  useEffect(() => {
    if (categoria === "MENAJE") {
      setDepreciacion("");
      setVidaUtilMeses("");
      return;
    }
    if (categoria === "CUENTA_ORDEN") {
      setDepreciacion("");
      setVidaUtilMeses("");
      if (mostrarCuentaContable) {
        setCuentaCodigo(catalogo?.cuenta_codigo?.trim() || CATALOGO_CUENTA_ORDEN_CONTABILIDAD);
        setCuentaNombre(catalogo?.contabilidad?.trim() || "");
      }
    }
  }, [categoria, mostrarCuentaContable]);

  function handleDepreciacionChange(value: string) {
    setDepreciacion(value);
    const pct = parsePorcentajeDepreciacion(value);
    if (pct) setVidaUtilMeses(String(vidaUtilMesesFromPorcentaje(pct)));
  }

  function handleVidaUtilChange(value: string) {
    setVidaUtilMeses(value);
    const meses = Number(value);
    if (value && !Number.isNaN(meses) && meses > 0) {
      setDepreciacion(formatPorcentajeDepreciacion(porcentajeFromVidaUtilMeses(meses)));
    }
  }

  function handleFechaAdquisicionChange(value: string) {
    setFechaInicioDepreciacion((current) =>
      syncFechaInicioDepreciacionInput(current, fechaAdquisicion, value),
    );
    setFechaAdquisicion(value);
    if (fechaAdquisicionError) setFechaAdquisicionError(null);
  }

  function handleFechaAdquisicionBlur() {
    setFechaAdquisicionError(validarFechaDDMMYYYY(fechaAdquisicion));
    setFechaInicioDepreciacionError(
      validarFechaInicioDepreciacion(fechaInicioDepreciacion, fechaAdquisicion),
    );
  }

  function handleFechaInicioDepreciacionChange(value: string) {
    setFechaInicioDepreciacion(value);
    if (fechaInicioDepreciacionError) setFechaInicioDepreciacionError(null);
  }

  function handleFechaInicioDepreciacionBlur() {
    setFechaInicioDepreciacionError(
      validarFechaInicioDepreciacion(fechaInicioDepreciacion, fechaAdquisicion),
    );
  }

  useEffect(() => {
    if (isEdit && activo?.codigo_barras) {
      setCodigoBarrasPreview(activo.codigo_barras);
      return;
    }
    if (!entidadEfectiva || !catalogo?.codigo || !asignaCodigoInmediato || categoria === "MENAJE") {
      setCodigoBarrasPreview(null);
      return;
    }
    void previewCodigoBarras(entidadEfectiva, catalogo.codigo).then(setCodigoBarrasPreview);
  }, [
    entidadEfectiva,
    catalogo?.codigo,
    asignaCodigoInmediato,
    categoria,
    isEdit,
    activo?.codigo_barras,
  ]);

  const mostrarSelectorSede = entidadMuestraSelectorSede(sedes);
  const ambienteElegido = ambientes.find((a) => a.id === ambienteId) ?? null;

  useEffect(() => {
    if (fixedSedeId && !soloUbicacionEdit) {
      setSedeId(fixedSedeId);
    }
    if (!entidadEfectiva) {
      setSedes([]);
      if (!soloUbicacionEdit && !fixedSedeId) setSedeId("");
      return;
    }
    let cancelled = false;
    void listSedes(entidadEfectiva)
      .then((data) => {
        if (cancelled) return;
        setSedes(data);
        if (!soloUbicacionEdit && !fixedSedeId) {
          setSedeId(sedeIdSinSelector(data) ?? "");
        }
        // Solo en alta: precargar la única sede. En edición respetar posible_sede_id.
        if (!isEdit) {
          const implicitId = sedeIdSinSelector(data);
          if (implicitId) setPosibleSedeId((prev) => prev || implicitId);
        }
      })
      .catch(() => {
        if (!cancelled) setSedes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [entidadEfectiva, fixedSedeId, soloUbicacionEdit, isEdit]);

  useEffect(() => {
    if (fixedAmbienteId && !soloUbicacionEdit) setAmbienteId(fixedAmbienteId);
  }, [fixedAmbienteId, soloUbicacionEdit]);

  useEffect(() => {
    if (!entidadEfectiva) {
      setAmbientes([]);
      return;
    }
    let cancelled = false;
    void listAmbientesPorEntidad(entidadEfectiva).then((data) => {
      if (cancelled) return;
      setAmbientes(data.filter((a) => !a.es_preregistro && !a.es_faltante));
    });
    return () => {
      cancelled = true;
    };
  }, [entidadEfectiva]);

  useEffect(() => {
    const amb = ambientes.find((a) => a.id === ambienteId);
    if (amb?.sede_id) setSedeId(amb.sede_id);
  }, [ambienteId, ambientes]);

  useEffect(() => {
    const entidadPosible = entidadEfectiva || activo?.entidad_id || "";
    if (!mostrarPosibleAmbiente || !entidadPosible) {
      setPosibleAmbientes([]);
      return;
    }
    void listAmbientesPorEntidad(entidadPosible).then((data) => {
      const reales = data.filter((a) => !a.es_preregistro && !a.es_faltante);
      setPosibleAmbientes(reales);
    });
  }, [mostrarPosibleAmbiente, entidadEfectiva, activo?.entidad_id]);

  const posibleAmbientesOpciones = useMemo(() => {
    const sedeFiltroValida =
      Boolean(posibleSedeId) && sedes.some((s) => s.id === posibleSedeId);
    const filtrados = sedeFiltroValida
      ? posibleAmbientes.filter((a) => a.sede_id === posibleSedeId)
      : posibleAmbientes;
    // Si el valor actual quedó fuera del filtro (p. ej. al editar), inclúyelo igual.
    const seleccion = posibleAmbienteId
      ? posibleAmbientes.find((a) => a.id === posibleAmbienteId)
      : undefined;
    let lista =
      seleccion && !filtrados.some((a) => a.id === seleccion.id)
        ? [seleccion, ...filtrados]
        : filtrados;
    if (
      posibleAmbienteId &&
      !lista.some((a) => a.id === posibleAmbienteId) &&
      (activo as Activo & { posible_ambiente_nombre?: string })?.posible_ambiente_nombre
    ) {
      lista = [
        {
          id: posibleAmbienteId,
          nombre: (activo as Activo & { posible_ambiente_nombre?: string })
            .posible_ambiente_nombre!,
          sede_id: posibleSedeId,
          sede_nombre: (activo as Activo & { posible_sede_nombre?: string })
            ?.posible_sede_nombre,
        } as Ambiente & { sede_nombre?: string },
        ...lista,
      ];
    }
    const conSedeEnLabel = sedes.length > 1 && !sedeFiltroValida;
    return [
      { value: "", label: "Sin sugerencia…" },
      ...lista.map((a) => ({
        value: a.id,
        label:
          conSedeEnLabel && a.sede_nombre
            ? `${a.nombre} (${a.sede_nombre})`
            : a.nombre,
      })),
    ];
  }, [posibleAmbientes, posibleSedeId, sedes, posibleAmbienteId, activo]);

  const fechaAdquisicionIso = useMemo(
    () => (fechaAdquisicion.trim() ? parseFechaDDMMYYYY(fechaAdquisicion) : null),
    [fechaAdquisicion],
  );
  const fechaInicioDepreciacionIso = useMemo(
    () =>
      resolveFechaInicioDepreciacion(
        fechaInicioDepreciacion.trim() ? parseFechaDDMMYYYY(fechaInicioDepreciacion) : null,
        fechaAdquisicionIso,
      ),
    [fechaInicioDepreciacion, fechaAdquisicionIso],
  );
  const periodoMeses = useMemo(
    () => calcPeriodoMeses(fechaInicioDepreciacionIso),
    [fechaInicioDepreciacionIso],
  );
  const tieneIncremento =
    Boolean(incrementoDetalle.trim()) ||
    (valorIncremento.trim() !== "" && Number(valorIncremento) > 0);
  const valorIncrementoNum = useMemo(() => {
    if (!tieneIncremento || !valorIncremento.trim()) return null;
    const n = Number(valorIncremento);
    return Number.isNaN(n) ? null : n;
  }, [tieneIncremento, valorIncremento]);
  const valorNum = useMemo(
    () =>
      valorActivoEfectivo(
        valor.trim() ? Number(valor) : null,
        valorIncrementoNum,
      ),
    [valor, valorIncrementoNum],
  );
  const vidaUtilNum = vidaUtilMeses ? Number(vidaUtilMeses) : null;
  const { depreciacionAcumulada, valorNeto } = useMemo(
    () =>
      calcValorizacionActivo({
        valor: valorNum,
        vidaUtilMeses: vidaUtilNum,
        periodoMeses,
        categoria,
        estadoBien,
      }),
    [valorNum, vidaUtilNum, periodoMeses, categoria, estadoBien],
  );
  const nombreConsolidado = useMemo(
    () =>
      esMenajeCategoria
        ? buildNombreConsolidadoMenaje(nombre, material, color, medidas, detalle)
        : buildNombreConsolidado(nombre, marca, modelo, serie, color, medidas, detalle),
    [esMenajeCategoria, nombre, material, marca, modelo, serie, color, medidas, detalle],
  );
  const nombreOficial = nombre.trim() || catalogo?.denominacion || "";
  const nombreEtiquetaSugerido = useMemo(
    () => (nombreOficial ? suggestNombreEtiqueta(nombreOficial) : ""),
    [nombreOficial],
  );
  const mostrarNombreEtiqueta = useMemo(
    () => nombreRequiereEtiquetaOverride(nombreOficial),
    [nombreOficial],
  );
  const nombreEnEtiqueta = useMemo(
    () => resolveNombreEtiqueta(nombreOficial, nombreEtiqueta),
    [nombreOficial, nombreEtiqueta],
  );

  function resetFormulario() {
    setCatalogo(null);
    setNombre("");
    setNombreEtiqueta("");
    setCategoria("ACTIVO");
    setCantidad("1");
    setEstadoBien(null);
    setOrigen(null);
    setMarca("");
    setModelo("");
    setSerie("");
    setColor("");
    setMaterial("");
    setMedidas("");
    setDepreciacion("");
    setVidaUtilMeses("");
    setValor("");
    setValorEsMercado(false);
    setFechaAdquisicion("");
    setFechaAdquisicionError(null);
    setObservacion("");
    setAmbienteId("");
    setComprobanteFile(null);
    setComprobanteSerie("");
    setFotoFile(null);
    setCodigoBarrasPreview(null);
    setAgregarSimilares(false);
    setCantidadSimilares("1");
  }

  function handleComprobanteFileSelect(file: File | null) {
    if (!file) {
      setComprobanteFile(null);
      return;
    }
    setPendingComprobanteFile(file);
    setSerieDialogOpen(true);
  }

  function openComprobanteDatosDialog() {
    setSerieDialogOpen(true);
  }

  function confirmComprobanteSerie(datos: {
    serie: string;
    fecha: string;
    monto: string;
  }) {
    setComprobanteSerie(formatComprobanteSerieInput(datos.serie));
    if (datos.fecha.trim()) {
      handleFechaAdquisicionChange(datos.fecha);
      setFechaAdquisicionError(validarFechaDDMMYYYY(datos.fecha));
    }
    if (datos.monto.trim()) {
      setValor(datos.monto.trim());
    }
    if (pendingComprobanteFile) {
      setComprobanteFile(pendingComprobanteFile);
    }
    setPendingComprobanteFile(null);
    setSerieDialogOpen(false);
  }

  function cancelComprobanteSerie() {
    setPendingComprobanteFile(null);
    setSerieDialogOpen(false);
  }

  function handleValorEsMercadoChange(checked: boolean) {
    setValorEsMercado(checked);
    if (checked) {
      setComprobanteSerie("");
      setComprobanteFile(null);
      setPendingComprobanteFile(null);
      setSerieDialogOpen(false);
    }
  }

  async function handleCrearSede() {
    if (!entidadEfectiva || !nuevaSede.trim()) return;
    const result = await createSede(entidadEfectiva, nuevaSede);
    if (result.error) {
      setMessage(result.error);
      return;
    }
    setSedes((prev) => [...prev, result.data!]);
    setSedeId(result.data!.id);
    setNuevaSede("");
  }

  async function handleCrearAmbiente() {
    const sedeCrear = sedeId || sedes[0]?.id;
    if (!sedeCrear || !nuevoAmbiente.trim()) return;
    const result = await createAmbiente({
      sedeId: sedeCrear,
      nombre: nuevoAmbiente,
    });
    if (result.error) {
      setMessage(result.error);
      return;
    }
    setAmbientes((prev) => [
      ...prev,
      {
        ...result.data!,
        sede_nombre: sedes.find((s) => s.id === result.data!.sede_id)?.nombre ?? "",
        sede_es_principal: false,
        espacio_nombre: null,
        espacio_local: null,
        piso: null,
        edificio_nombre: null,
        activo_count: 0,
      },
    ]);
    setAmbienteId(result.data!.id);
    setNuevoAmbiente("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setMessage(null);

    if (esEdicionMasiva && camposBulk.size === 0) {
      setMessage(MENSAJE_BULK_SIN_CAMPOS);
      return;
    }

    if (soloUbicacionEdit && activo) {
      setPending(true);
      if (esEdicionMasiva) {
        if (camposBulk.has("ubicacion") && !esEdicionSeleccion && (!sedeId || !ambienteId)) {
          setPending(false);
          setMessage("Seleccione sede y ambiente.");
          return;
        }
        const patch = filtrarPatchCamposBulk(
          {
            ...(!esEdicionSeleccion ? { sede_id: sedeId, ambiente_id: ambienteId } : {}),
            estado_bien: estadoBien,
            origen,
            observacion_admin: observacionAdmin.trim() || null,
          },
          camposBulk,
        );
        if (Object.keys(patch).length === 0) {
          setPending(false);
          setMessage(MENSAJE_BULK_SIN_CAMPOS);
          return;
        }
        const result = esEdicionSeleccion
          ? await updateActivosSeleccion(seleccionIds, patch)
          : await updateActivosSimilares(activo.id, patch);
        setPending(false);
        if (result.error) {
          setMessage(result.error);
          return;
        }
        const actualizados =
          "data" in result && result.data
            ? (result.data as { actualizados?: number }).actualizados
            : esEdicionSeleccion
              ? seleccionIds.length
              : ejemplaresTotal;
        setMessage(
          `${actualizados ?? (esEdicionSeleccion ? seleccionIds.length : ejemplaresTotal)} ${esEdicionSeleccion ? "bienes" : "ejemplares"} actualizados.`,
        );
        const visitaError = await visitaMarca.aplicarTrasGuardar(estadoBien ?? activo.estado_bien);
        if (visitaError) {
          setMessage(visitaError);
          return;
        }
        onSuccess?.();
        return;
      }
      if (!sedeId || !ambienteId) {
        setPending(false);
        setMessage("Seleccione sede y ambiente.");
        return;
      }

      if (esMenajeCategoria) {
        const cantidadMenaje = parseCantidadMenaje(cantidad);
        if (cantidadMenaje.error) {
          setPending(false);
          setMessage(cantidadMenaje.error);
          return;
        }
      }

      const result = await updateActivo(activo.id, {
            codigo_catalogo: activo.codigo_catalogo,
            nombre: activo.nombre,
            categoria: activo.categoria,
            cantidad: esMenajeCategoria ? Number(cantidad) : undefined,
            sede_id: sedeId,
            ambiente_id: ambienteId,
            estado_bien: estadoBien,
            origen,
            observacion_admin: observacionAdmin,
          });

      setPending(false);
      if (result.error) {
        setMessage(result.error);
        return;
      }
      if (esEdicionMasiva) {
        setMessage(
          `${"data" in result && result.data ? (result.data as { actualizados?: number }).actualizados : ejemplaresTotal} ejemplares actualizados.`,
        );
      } else {
        setMessage("Bien actualizado correctamente.");
      }
      const visitaError = await visitaMarca.aplicarTrasGuardar(estadoBien ?? activo.estado_bien);
      if (visitaError) {
        setMessage(visitaError);
        return;
      }
      onSuccess?.();
      return;
    }

    if (!catalogo) {
      setMessage(
        categoria === "ACTIVO"
          ? "Seleccione un ítem del catálogo nacional."
          : "Seleccione un ítem del catálogo nacional o propio.",
      );
      return;
    }

    if (esMenajeCategoria && !esEdicionMasiva) {
      const cantidadMenaje = parseCantidadMenaje(cantidad);
      if (cantidadMenaje.error) {
        setMessage(cantidadMenaje.error);
        return;
      }
      const ambienteMenaje = mostrarPosibleAmbiente
        ? posibleAmbienteId
        : (fixedAmbienteId ?? ambienteId);
      if (!ambienteMenaje) {
        setMessage("Indique el ambiente del menaje.");
        return;
      }
    }

    if (!entidadEfectiva) {
      setMessage("Seleccione la entidad.");
      return;
    }

    if (!isEdit && agregarSimilares) {
      const qty = Math.floor(Number(cantidadSimilares) || 0);
      if (qty < 1 || qty > MAX_ACTIVOS_SIMILARES_CANTIDAD) {
        setMessage(
          `Indique una cantidad de similares entre 1 y ${MAX_ACTIVOS_SIMILARES_CANTIDAD}.`,
        );
        return;
      }
    }

    if (!esEdicionMasiva || camposBulk.has("fecha_adquisicion")) {
      const fechaError = validarFechaDDMMYYYY(fechaAdquisicion);
      if (fechaError) {
        setFechaAdquisicionError(fechaError);
        setMessage(fechaError);
        return;
      }
    }
    if (!esEdicionMasiva || camposBulk.has("fecha_inicio")) {
      const fechaInicioError = validarFechaInicioDepreciacion(
        fechaInicioDepreciacion,
        fechaAdquisicion,
      );
      if (fechaInicioError) {
        setFechaInicioDepreciacionError(fechaInicioError);
        setMessage(fechaInicioError);
        return;
      }
    }

    if (!esEdicionMasiva && !esMenajeCategoria) {
      const labelWarnings = assessLabelPrintWarnings({
        nombreBien: nombreEnEtiqueta,
        entidadNombre: entidadEnEtiqueta,
      });
      if (labelWarnings.length > 0) {
        setLabelWarnText(formatLabelPrintWarnings(labelWarnings));
        setLabelWarnOpen(true);
        return;
      }
    }

    await performSave(form);
  }

  async function performSave(form: HTMLFormElement) {
    if (!catalogo || !entidadEfectiva) return;

    setPending(true);
    setMessage(null);

    if (!esEdicionMasiva || camposBulk.has("fecha_adquisicion")) {
      const fechaError = validarFechaDDMMYYYY(fechaAdquisicion);
      if (fechaError) {
        setFechaAdquisicionError(fechaError);
        setPending(false);
        setMessage(fechaError);
        return;
      }
    }
    if (!esEdicionMasiva || camposBulk.has("fecha_inicio")) {
      const fechaInicioError = validarFechaInicioDepreciacion(
        fechaInicioDepreciacion,
        fechaAdquisicion,
      );
      if (fechaInicioError) {
        setFechaInicioDepreciacionError(fechaInicioError);
        setPending(false);
        setMessage(fechaInicioError);
        return;
      }
    }

    if (
      (mostrarCuentaContable || (esEdicionMasiva && camposBulk.has("cuenta"))) &&
      (cuentaCodigo.trim() || cuentaNombre.trim())
    ) {
      const cuentaError = validarCuentaContableParaCatalogo(cuentaCodigo, cuentaNombre);
      if (cuentaError) {
        setPending(false);
        setMessage(cuentaError);
        return;
      }
    }

    if (catalogo) {
      if (categoria === "ACTIVO" && isCatalogoPropio(catalogo)) {
        setPending(false);
        setMessage("Para categoría Activo use un código del catálogo nacional.");
        return;
      }
      if (categoria === "MENAJE" && !isCatalogoMenaje(catalogo)) {
        setPending(false);
        setMessage("Para menaje use un ítem del catálogo de menajes.");
        return;
      }
      if (categoria !== "MENAJE" && isCatalogoMenaje(catalogo)) {
        setPending(false);
        setMessage("El catálogo de menajes solo se usa en bienes de menaje.");
        return;
      }
    }

    const payload: UpdateActivoInput = {
      codigo_catalogo: catalogo.codigo,
      nombre: nombre.trim() || catalogo.denominacion,
      nombre_etiqueta: mostrarNombreEtiqueta && !esMenajeCategoria ? nombreEtiqueta.trim() || null : null,
      categoria,
      cantidad: esMenajeCategoria ? Number(cantidad) : undefined,
      estado_bien: estadoBien,
      origen,
      marca: marca.trim(),
      modelo: modelo.trim(),
      serie: serie.trim(),
      color: color.trim(),
      ...(esMenajeCategoria ? { material } : {}),
      medidas: medidas.trim(),
      caracteristicas: detalle.trim(),
      observacion: observacion.trim(),
      valor_adquisicion: valor.trim() ? Number(valor) : null,
      valor_es_mercado: valorEsMercado,
      fecha_adquisicion: fechaAdquisicionIso || null,
      fecha_inicio_depreciacion: fechaInicioDepreciacionIso || null,
      incremento_detalle: tieneIncremento ? incrementoDetalle.trim() || null : null,
      valor_incremento: tieneIncremento
        ? valorIncremento.trim()
          ? Number(valorIncremento)
          : null
        : null,
    };

    if (mostrarPosibleAmbiente) {
      payload.posible_ambiente_id = posibleAmbienteId || null;
    } else {
      payload.sede_id = (fixedSedeId ?? sedeId) || undefined;
      payload.ambiente_id = (fixedAmbienteId ?? ambienteId) || undefined;
    }

    Object.assign(payload, {
      comprobante_serie: valorEsMercado ? null : comprobanteSerie.trim(),
      depreciacion: mostrarDepreciacion ? depreciacion.trim() || null : null,
      vida_util_meses:
        mostrarDepreciacion && vidaUtilMeses.trim() ? Number(vidaUtilMeses) : null,
    });
    if (
      mostrarCuentaContable &&
      debePersistirCuentaContableEnActivo({
        esEdicion: Boolean(isEdit && activo),
        activoTienePropia: activo ? activoTieneCuentaContablePropia(activo) : false,
        cuentaCodigo,
        cuentaNombre,
        referenciaCodigo: cuentaReferenciaRef.current.codigo,
        referenciaNombre: cuentaReferenciaRef.current.nombre,
      })
    ) {
      const cuentaPayload = buildActivoCuentaContablePayload(cuentaCodigo, cuentaNombre, categoria);
      payload.cuenta_contable_codigo = cuentaPayload.cuenta_contable_codigo;
      payload.cuenta_contable_nombre = cuentaPayload.cuenta_contable_nombre;
    }

    let bulkPatch: UpdateActivosSimilaresInput | null = null;
    if (isEdit && activo && esEdicionMasiva) {
      bulkPatch = {
        categoria: payload.categoria,
        marca: marca.trim() || null,
        modelo: modelo.trim() || null,
        color: color.trim() || null,
        medidas: medidas.trim() || null,
        caracteristicas: detalle.trim() || null,
        estado_bien: estadoBien,
        origen,
        valor_adquisicion: payload.valor_adquisicion ?? null,
        valor_es_mercado: payload.valor_es_mercado,
        fecha_adquisicion: payload.fecha_adquisicion ?? null,
        fecha_inicio_depreciacion: payload.fecha_inicio_depreciacion ?? null,
        incremento_detalle: payload.incremento_detalle ?? null,
        valor_incremento: payload.valor_incremento ?? null,
      };
      bulkPatch.observacion = observacion.trim() || null;
      if (mostrarPosibleAmbiente) {
        bulkPatch.posible_ambiente_id = posibleAmbienteId || null;
      }
      if (esBulkContador) {
        if (mostrarDepreciacionBulk) {
          bulkPatch.depreciacion = depreciacion.trim() || null;
          bulkPatch.vida_util_meses = vidaUtilMeses ? Number(vidaUtilMeses) : null;
        } else if (categoria === "CUENTA_ORDEN") {
          bulkPatch.depreciacion = null;
          bulkPatch.vida_util_meses = null;
        }
        if (
          camposBulk.has("cuenta") &&
          debePersistirCuentaContableEnActivo({
            esEdicion: true,
            activoTienePropia: activoTieneCuentaContablePropia(activo),
            cuentaCodigo,
            cuentaNombre,
            referenciaCodigo: cuentaReferenciaRef.current.codigo,
            referenciaNombre: cuentaReferenciaRef.current.nombre,
          })
        ) {
          const cuentaPayload = buildActivoCuentaContablePayload(cuentaCodigo, cuentaNombre, categoria);
          bulkPatch.cuenta_contable_codigo = cuentaPayload.cuenta_contable_codigo;
          bulkPatch.cuenta_contable_nombre = cuentaPayload.cuenta_contable_nombre;
        }
      }
      if (camposBulk.has("comprobante")) {
        if (valorEsMercado) {
          bulkPatch.comprobante_path = null;
          bulkPatch.comprobante_serie = null;
        } else {
          bulkPatch.comprobante_serie = comprobanteSerie.trim() || null;
          if (comprobanteFile) {
            const upload = await uploadActivoFile(
              entidadEfectiva,
              activo.id,
              comprobanteFile,
              "comprobante",
              activo.comprobante_path,
            );
            if (upload.path) bulkPatch.comprobante_path = upload.path;
          }
        }
      }
      if (camposBulk.has("foto") && fotoFile) {
        const uploadFoto = await uploadActivoFile(
          entidadEfectiva,
          activo.id,
          fotoFile,
          "foto",
          activo.foto_path,
        );
        if (uploadFoto.path) bulkPatch.foto_path = uploadFoto.path;
      }
      bulkPatch = filtrarPatchCamposBulk(bulkPatch, camposBulk);
      if (Object.keys(bulkPatch).length === 0) {
        setPending(false);
        setMessage(MENSAJE_BULK_SIN_CAMPOS);
        return;
      }
    }

    const result =
      isEdit && activo
        ? esEdicionMasiva && bulkPatch
          ? esEdicionSeleccion
            ? await updateActivosSeleccion(seleccionIds, bulkPatch)
            : await updateActivosSimilares(activo.id, bulkPatch)
          : await updateActivo(activo.id, payload)
        : await createActivo({
          entidad_id: entidadEfectiva,
          ...payload,
          estado_registro: mostrarPosibleAmbiente ? "PREREGISTRADO" : "REGISTRADO",
        });

    if (result.error) {
      setPending(false);
      setMessage(result.error);
      return;
    }

    const activoId = isEdit && activo ? activo.id : result.data?.id;
    if (activoId && entidadEfectiva && !esEdicionMasiva) {
      if (valorEsMercado) {
        if (activo?.comprobante_path || activo?.comprobante_serie) {
          await updateActivoPaths(activoId, {
            comprobante_path: null,
            comprobante_serie: null,
          });
        }
      } else if (comprobanteFile) {
        const upload = await uploadActivoFile(
          entidadEfectiva,
          activoId,
          comprobanteFile,
          "comprobante",
          activo?.comprobante_path,
        );
        if (upload.path) {
          await updateActivoPaths(activoId, {
            comprobante_path: upload.path,
            comprobante_serie: comprobanteSerie.trim() || null,
          });
        }
      } else if (comprobanteSerie.trim()) {
        await updateActivoPaths(activoId, { comprobante_serie: comprobanteSerie.trim() });
      }

      if (fotoFile) {
        const uploadFoto = await uploadActivoFile(
          entidadEfectiva,
          activoId,
          fotoFile,
          "foto",
          activo?.foto_path,
        );
        if (uploadFoto.path) {
          await updateActivoPaths(activoId, { foto_path: uploadFoto.path });
        }
      }
    }

    let similaresNota = "";
    if (!isEdit && !esMenajeCategoria && agregarSimilares && activoId) {
      const qty = Math.floor(Number(cantidadSimilares) || 0);
      const similares = await createActivosSimilares(activoId, qty);
      if (similares.error) {
        setPending(false);
        setMessage(
          `El bien se registró, pero no se pudieron agregar los similares: ${similares.error}`,
        );
        resetFormulario();
        form.reset();
        return;
      }
      const creados = similares.data?.creados ?? qty;
      const primero = similares.data?.primer_codigo_barras;
      const ultimo = similares.data?.ultimo_codigo_barras;
      const rango =
        primero && ultimo && primero !== ultimo
          ? ` (${primero} a ${ultimo})`
          : primero
            ? ` (${primero})`
            : "";
      similaresNota = ` Se agregaron ${creados} similar${creados === 1 ? "" : "es"}${rango}.`;
    }

    setPending(false);
    if (isEdit) {
      const actualizados =
        esEdicionMasiva && "data" in result && result.data
          ? (result.data as { actualizados?: number }).actualizados
          : undefined;
      setMessage(
        esEdicionMasiva
          ? `${actualizados ?? (esEdicionSeleccion ? seleccionIds.length : ejemplaresTotal)} ${esEdicionSeleccion ? "bienes" : "ejemplares"} actualizados correctamente.`
          : "Activo actualizado correctamente.",
      );
      if (activo) {
        const visitaError = await visitaMarca.aplicarTrasGuardar(estadoBien ?? activo.estado_bien);
        if (visitaError) {
          setMessage(visitaError);
          return;
        }
      }
    } else {
      const aviso = "aviso" in result && typeof result.aviso === "string" ? result.aviso : undefined;
      setMessage(
        aviso
          ? aviso
          : esMenajeCategoria
            ? `Menaje registrado: ${nombre.trim()} · ${catalogo.codigo} · cantidad ${cantidad}`
            : result.data?.estado_registro === "REGISTRADO"
              ? `Activo registrado. Código: ${result.data.codigo_barras ?? codigoBarrasPreview ?? "—"}.${similaresNota}`
              : `Activo preregistrado.${similaresNota} Pendiente de validación del contador.`,
      );
      resetFormulario();
      form.reset();
    }
    onSuccess?.();
  }

  const hideUbicacion =
    esEdicionSeleccion ||
    mostrarPosibleAmbiente ||
    (!soloUbicacionEdit && Boolean(fixedAmbienteId && fixedSedeId));
  const isGridForm = variant === "modal" || variant === "page";
  const formGridClass =
    isGridForm && soloUbicacionEdit
      ? "grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 md:gap-5"
      : isGridForm
        ? "grid min-w-0 grid-cols-1 gap-4 md:gap-5 lg:grid-cols-2"
        : "space-y-6";
  const colSpanHalf = soloUbicacionEdit ? "md:col-span-1" : "lg:col-span-1";
  const colSpanFull = soloUbicacionEdit ? "md:col-span-2" : "lg:col-span-2";
  const fieldsetCompact = isGridForm
    ? `${panelFieldsetClass} ${colSpanHalf}`
    : panelFieldsetClass;
  const fieldsetWide = isGridForm
    ? `${panelFieldsetClass} col-span-1 ${colSpanFull}`
    : panelFieldsetClass;
  const fieldsetUbicacionAdmin = soloUbicacionEdit ? fieldsetCompact : fieldsetWide;
  const categoriaGridClass = isGridForm ? "grid gap-3 sm:grid-cols-2" : "space-y-3";
  const detalleGridClass = isGridForm
    ? "grid min-w-0 grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4"
    : "grid gap-4 sm:grid-cols-2 lg:grid-cols-4";
  const actionsBottomRight = isGridForm;
  const messageToneClass =
    message &&
    (message.includes("Error") ||
      message.includes("no se pudieron") ||
      message.includes("obligator") ||
      message.includes("Seleccione"))
      ? "text-destructive"
      : "text-primary";
  const formActionButtons = (
    <div className="flex flex-wrap justify-end gap-2">
      <Button
        type="submit"
        disabled={pending || (!catalogo && !soloUbicacionEdit)}
      >
        {pending
          ? "Guardando…"
          : esEdicionMasiva
            ? `Guardar en ${esEdicionSeleccion ? seleccionIds.length : ejemplaresTotal} ${esEdicionSeleccion ? "bienes" : "ejemplares"}`
            : !isEdit && agregarSimilares
              ? `${esPreregistro ? "Preregistrar" : "Registrar"} y ${Math.max(0, Math.floor(Number(cantidadSimilares) || 0))} similares`
              : submitLabel}
      </Button>
      {onCancel && (
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
      )}
    </div>
  );
  return (
    <>
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      className={
        isGridForm
          ? `${formGridClass} ${datosBienMayusculaClass} relative min-w-0 w-full max-w-full`
          : `relative space-y-6 overflow-visible rounded-xl border border-border/70 bg-card p-6 shadow-sm ${datosBienMayusculaClass}`
      }
    >
      {variant === "page" && !onCancel && (
        <p className={`col-span-1 text-sm font-medium ${colSpanFull}`}>
          {soloUbicacionEdit
            ? "Editar bien"
            : isEdit
              ? "Editar activo"
              : "Nuevo activo"}
        </p>
      )}

      {(esBulkContador || esBulkAdminPreregistro) && (
        <div className="col-span-1 rounded-lg border border-primary/25 bg-primary/5 p-4 text-sm text-foreground lg:col-span-2">
          {esEdicionSeleccion ? (
            <>
              Active solo los campos que quiere copiar a los{" "}
              <strong>{seleccionIds.length} bienes seleccionados</strong>. Cada uno conserva su
              código, su serie, su ubicación y los campos que deje bloqueados.
            </>
          ) : (
            <>
              Active solo los campos que quiere copiar a los{" "}
              <strong>{ejemplaresTotal} ejemplares</strong> de este lote. Cada unidad conserva su
              código de barras, su serie y los campos que deje bloqueados.
            </>
          )}
          <div className="mt-3 border-t border-primary/15 pt-3">
            <BulkCamposBar activos={camposBulk.size} onDesactivarTodos={desactivarCamposBulk} />
          </div>
        </div>
      )}
      {esEdicionSeleccion && soloUbicacionEdit && (
        <div className="col-span-1 rounded-lg border border-primary/25 bg-primary/5 p-4 text-sm text-foreground lg:col-span-2">
          Active estado, origen u observación. Solo esos datos cambian en los{" "}
          <strong>{seleccionIds.length} bienes seleccionados</strong>. Para cambiar de ambiente
          use Mover.
          <div className="mt-3 border-t border-primary/15 pt-3">
            <BulkCamposBar activos={camposBulk.size} onDesactivarTodos={desactivarCamposBulk} />
          </div>
        </div>
      )}
      {esBulkAdminRegistrado && !esEdicionSeleccion && (
        <div className="col-span-1 rounded-lg border border-primary/25 bg-primary/5 p-4 text-sm text-foreground lg:col-span-2">
          Active ubicación, estado, origen u observación. Solo esos datos se copian a los{" "}
          <strong>{ejemplaresTotal} ejemplares</strong> del lote.
          <div className="mt-3 border-t border-primary/15 pt-3">
            <BulkCamposBar activos={camposBulk.size} onDesactivarTodos={desactivarCamposBulk} />
          </div>
        </div>
      )}

      {soloUbicacionEdit && activo && (
        <div className={`col-span-1 space-y-1 rounded-lg border border-border/50 bg-muted/20 p-4 ${colSpanFull}`}>
          <p className="font-semibold uppercase text-foreground">{activo.nombre}</p>
          <p className="font-mono text-xs text-muted-foreground">
            {activo.codigo_barras ?? activo.codigo_catalogo}
          </p>
          <p className="text-xs text-muted-foreground">
            {esEdicionSeleccion
              ? `Marque el campo que quiere copiar a los ${seleccionIds.length} bienes. La ubicación no cambia.`
              : esEdicionMasiva
                ? `Marque ubicación, estado, origen u observación. Solo eso cambia en los ${ejemplaresTotal} ejemplares.`
                : "Puede cambiar ubicación, estado del bien y agregar observaciones del administrador."}
          </p>
        </div>
      )}

      {(esBulkContador || esBulkAdminPreregistro) && activo && (
      <>
      <div className="col-span-1 space-y-1 rounded-lg border border-border/50 bg-muted/20 p-4 lg:col-span-2">
        <p className="font-semibold uppercase text-foreground">{activo.nombre}</p>
        <p className="font-mono text-xs text-muted-foreground">
          {activo.codigo_catalogo}
          {activo.codigo_barras ? ` · ${activo.codigo_barras}` : ""}
        </p>
        <p className="text-xs text-muted-foreground">
          {[activo.marca, activo.modelo, activo.color, activo.medidas].filter(Boolean).join(" · ") ||
            "Sin detalle físico adicional"}
        </p>
      </div>

      <div className="col-span-1 grid gap-4 lg:col-span-2 lg:grid-cols-2 lg:items-start lg:gap-5">
        <div className="flex min-w-0 flex-col gap-4">
          <fieldset className={panelFieldsetClass}>
            <legend className={panelLegendClass}>Categoría</legend>
            <BulkCampo
              activo={camposBulk.has("categoria")}
              onToggle={(on) => toggleCampoBulk("categoria", on)}
              etiqueta="categoría"
            >
              <CategoriaBienSelector
                value={categoria}
                onChange={handleCategoriaChange}
                ayuda={CATEGORIA_BIEN_AYUDA}
                opciones={CATEGORIAS_FORMULARIO_BIEN.map((key) => ({
                  key,
                  ...CATEGORIA_BIEN_LABELS[key],
                }))}
              />
            </BulkCampo>
          </fieldset>

          {mostrarCuentaContableBulk && (
            <fieldset className={panelFieldsetClass}>
              <legend className={panelLegendClass}>Cuenta contable</legend>
              <BulkCampo
                activo={camposBulk.has("cuenta")}
                onToggle={(on) => toggleCampoBulk("cuenta", on)}
                etiqueta="cuenta contable"
              >
                <CuentaContableFields
                  codigo={cuentaCodigo}
                  nombre={cuentaNombre}
                  onCodigoChange={setCuentaCodigo}
                  onNombreChange={setCuentaNombre}
                  searchCuentas={searchCuentasContables}
                  onCreateCuenta={upsertCuentaContable}
                  disabled={pending}
                  codigoId="activo_cuenta_codigo_bulk"
                  allowCreateNew
                />
              </BulkCampo>
            </fieldset>
          )}

          <fieldset className={panelFieldsetClass}>
            <legend className={panelLegendClass}>Detalle del bien</legend>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
              <BulkCampo
                activo={camposBulk.has("marca")}
                onToggle={(on) => toggleCampoBulk("marca", on)}
                etiqueta="marca"
              >
                <ActivoAtributoAutocomplete
                  id="marca_bulk"
                  label="Marca"
                  campo="marca"
                  value={marca}
                  onChange={setMarca}
                  onSearch={searchAtributo}
                />
              </BulkCampo>
              <BulkCampo
                activo={camposBulk.has("modelo")}
                onToggle={(on) => toggleCampoBulk("modelo", on)}
                etiqueta="modelo"
              >
                <ActivoAtributoAutocomplete
                  id="modelo_bulk"
                  label="Modelo"
                  campo="modelo"
                  value={modelo}
                  onChange={setModelo}
                  onSearch={searchAtributo}
                />
              </BulkCampo>
              <BulkCampo
                activo={camposBulk.has("color")}
                onToggle={(on) => toggleCampoBulk("color", on)}
                etiqueta="color"
              >
                <ActivoAtributoAutocomplete
                  id="color_bulk"
                  label="Color"
                  campo="color"
                  value={color}
                  onChange={setColor}
                  onSearch={searchAtributo}
                />
              </BulkCampo>
            </div>
            <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <BulkCampo
                activo={camposBulk.has("medidas")}
                onToggle={(on) => toggleCampoBulk("medidas", on)}
                etiqueta="medidas"
              >
                <ActivoAtributoAutocomplete
                  id="medidas_bulk"
                  label="Medidas"
                  campo="medidas"
                  value={medidas}
                  onChange={setMedidas}
                  onSearch={searchAtributo}
                  placeholder='Ej. 65", 120 cm, 2.5 m, 20 L'
                />
              </BulkCampo>
              <BulkCampo
                activo={camposBulk.has("caracteristicas")}
                onToggle={(on) => toggleCampoBulk("caracteristicas", on)}
                etiqueta="características"
              >
                <ActivoAtributoAutocomplete
                  id="detalle_bulk"
                  label="Características"
                  campo="detalle"
                  value={detalle}
                  onChange={setDetalle}
                  onSearch={searchAtributo}
                  placeholder="Ej. con respaldo, tapizado en cuero…"
                />
              </BulkCampo>
            </div>
          </fieldset>

          <fieldset className={panelFieldsetClass}>
            <legend className={panelLegendClass}>Valoración y documentación</legend>
            <BulkCampo
              activo={camposBulk.has("valor")}
              onToggle={(on) => toggleCampoBulk("valor", on)}
              etiqueta="valor"
            >
            <div className="grid gap-4 sm:grid-cols-2">
              <IncrementoMejoraField
                idPrefix="incremento_bulk"
                valorId="valor_bulk"
                valorLabel={
                  valorEsMercado ? "Valor de mercado (S/)" : "Precio de adquisición (S/)"
                }
                detalle={incrementoDetalle}
                incremento={valorIncremento}
                valorBase={valor}
                onValorBaseChange={setValor}
                onChange={({ detalle, incremento }) => {
                  setIncrementoDetalle(detalle);
                  setValorIncremento(incremento);
                }}
              />
              <div className="flex flex-col justify-end gap-2 pb-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={valorEsMercado}
                    onChange={(e) => handleValorEsMercadoChange(e.target.checked)}
                  />
                  Usar valor de mercado (sin factura)
                </label>
              </div>
            </div>
            </BulkCampo>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <BulkCampo
                activo={camposBulk.has("fecha_adquisicion")}
                onToggle={(on) => toggleCampoBulk("fecha_adquisicion", on)}
                etiqueta="fecha de adquisición"
              >
              <div className="space-y-2">
                <Label htmlFor="fecha_adquisicion_bulk">Fecha de adquisición</Label>
                <FechaDdMmYyyyInput
                  id="fecha_adquisicion_bulk"
                  value={fechaAdquisicion}
                  onChange={handleFechaAdquisicionChange}
                  onBlur={handleFechaAdquisicionBlur}
                  aria-invalid={Boolean(fechaAdquisicionError)}
                  className={fechaAdquisicion ? fechaAdquisicionToneClass(valorEsMercado) : undefined}
                />
                {fechaAdquisicionError && (
                  <p className="text-xs text-destructive">{fechaAdquisicionError}</p>
                )}
                {!fechaAdquisicionError && fechaAdquisicion && (
                  <p className="text-xs text-muted-foreground">
                    {valorEsMercado
                      ? "Color ámbar: fecha aproximada (valor de mercado)."
                      : "Color azul: fecha segura (precio / factura)."}
                  </p>
                )}
              </div>
              </BulkCampo>
              <BulkCampo
                activo={camposBulk.has("fecha_inicio")}
                onToggle={(on) => toggleCampoBulk("fecha_inicio", on)}
                etiqueta="fecha de inicio de depreciación"
              >
              <div className="space-y-2">
                <Label htmlFor="fecha_inicio_depreciacion_bulk">Fecha de inicio de depreciación</Label>
                <FechaDdMmYyyyInput
                  id="fecha_inicio_depreciacion_bulk"
                  value={fechaInicioDepreciacion}
                  onChange={handleFechaInicioDepreciacionChange}
                  onBlur={handleFechaInicioDepreciacionBlur}
                  aria-invalid={Boolean(fechaInicioDepreciacionError)}
                />
                {fechaInicioDepreciacionError && (
                  <p className="text-xs text-destructive">{fechaInicioDepreciacionError}</p>
                )}
                {!fechaInicioDepreciacionError && (
                  <p className="text-xs text-muted-foreground">
                    Por defecto: primer día del mes siguiente. Puede editarla.
                  </p>
                )}
              </div>
              </BulkCampo>
            </div>
            {!valorEsMercado && (
              <BulkCampo
                activo={camposBulk.has("comprobante")}
                onToggle={(on) => toggleCampoBulk("comprobante", on)}
                etiqueta="comprobante"
              >
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="comprobante_serie_bulk">Serie del comprobante</Label>
                  <Input
                    id="comprobante_serie_bulk"
                    spellCheck={false}
                    value={comprobanteSerie}
                    onChange={(e) =>
                      setComprobanteSerie(formatComprobanteSerieInput(e.target.value))
                    }
                    placeholder="Ej. E001 - 1"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="comprobante_bulk">PDF del comprobante</Label>
                  <FileInput
                    id="comprobante_bulk"
                    accept={ACTIVO_COMPROBANTE_ACCEPT}
                    file={comprobanteFile}
                    onFileChange={handleComprobanteFileSelect}
                    buttonLabel="Seleccionar PDF"
                    emptyLabel="Sin archivo adjunto"
                    hint={
                      activo.comprobante_path && !comprobanteFile
                        ? "Ya hay un PDF en el lote"
                        : "Solo se copia si deja este campo activo."
                    }
                    canPreview={Boolean(comprobanteFile || activo.comprobante_path)}
                    previewLabel="Previsualizar comprobante"
                    onPreview={openComprobanteDatosDialog}
                  />
                </div>
              </div>
              </BulkCampo>
            )}
            <BulkCampo
              activo={camposBulk.has("foto")}
              onToggle={(on) => toggleCampoBulk("foto", on)}
              etiqueta="foto"
            >
            <div className="mt-4 space-y-2">
              <Label htmlFor="foto_bulk">Foto del activo</Label>
              <FileInput
                id="foto_bulk"
                accept={ACTIVO_FOTO_ACCEPT}
                file={fotoFile}
                onFileChange={setFotoFile}
                buttonLabel={
                  activo.foto_path && !fotoFile ? "Cambiar foto" : "Seleccionar foto"
                }
                emptyLabel="Sin foto adjunta"
                hint={
                  activo.foto_path && !fotoFile
                    ? "Ya hay una foto. Si activa este campo y elige otra, reemplaza la de los bienes."
                    : "Solo se copia si deja este campo activo. Formatos: JPG, PNG, WebP, GIF, BMP, HEIC, AVIF, TIFF."
                }
                canPreview={Boolean(fotoFile || activo.foto_path)}
                previewLabel="Previsualizar foto"
                onPreview={() => setFotoPreviewOpen(true)}
              />
            </div>
            </BulkCampo>
            {mostrarDepreciacionBulk && (
              <BulkCampo
                activo={camposBulk.has("depreciacion")}
                onToggle={(on) => toggleCampoBulk("depreciacion", on)}
                etiqueta="depreciación"
              >
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="depreciacion_bulk">Depreciación anual</Label>
                  <PorcentajeInput
                    id="depreciacion_bulk"
                    value={depreciacion}
                    onChange={handleDepreciacionChange}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="vida_util_meses_bulk">Vida útil (meses)</Label>
                  <Input
                    id="vida_util_meses_bulk"
                    type="number"
                    min="1"
                    value={vidaUtilMeses}
                    onChange={(e) => handleVidaUtilChange(e.target.value)}
                  />
                </div>
              </div>
              </BulkCampo>
            )}
          </fieldset>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <fieldset className={panelFieldsetClass}>
            <legend className={panelLegendClass}>Estado del bien</legend>
            <BulkCampo
              activo={camposBulk.has("estado")}
              onToggle={(on) => toggleCampoBulk("estado", on)}
              etiqueta="estado"
            >
            <div className="space-y-2">
              <Label htmlFor="estado_bien_bulk">Estado</Label>
              <Select
                id="estado_bien_bulk"
                value={estadoBien ?? ""}
                onChange={(value) =>
                  setEstadoBien(value === "" ? null : (value as "BUENO" | "REGULAR" | "MALO"))
                }
                options={[
                  { value: "", label: "Sin especificar" },
                  { value: "BUENO", label: "Bueno" },
                  { value: "REGULAR", label: "Regular" },
                  { value: "MALO", label: "Malo" },
                ]}
              />
            </div>
            </BulkCampo>
            <div className="mt-3">
              <BulkCampo
                activo={camposBulk.has("origen")}
                onToggle={(on) => toggleCampoBulk("origen", on)}
                etiqueta="origen"
              >
                <OrigenBienField id="origen_bulk" value={origen} onChange={setOrigen} />
              </BulkCampo>
            </div>
          </fieldset>

          <fieldset className={panelFieldsetClass}>
            <legend className={panelLegendClass}>Observaciones</legend>
            <BulkCampo
              activo={camposBulk.has("observacion")}
              onToggle={(on) => toggleCampoBulk("observacion", on)}
              etiqueta="observación"
            >
              <Textarea
                id="observacion_bulk"
                className="min-h-[120px]"
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                placeholder="Notas adicionales, incidencias, condiciones especiales…"
              />
            </BulkCampo>
          </fieldset>

          {mostrarPosibleAmbiente && (
            <fieldset className={panelFieldsetClass}>
              <legend className={panelLegendClass}>Posible ambiente</legend>
              <BulkCampo
                activo={camposBulk.has("posible_ambiente")}
                onToggle={(on) => toggleCampoBulk("posible_ambiente", on)}
                etiqueta="posible ambiente"
              >
              <p className="mb-3 text-sm text-muted-foreground">
                Indique dónde podría ubicarse el bien (opcional). Al validar el preregistro se
                podrá confirmar o elegir otro ambiente.
              </p>
              <div className="space-y-2">
                <Label htmlFor="posible_sede_id_bulk">Sucursal</Label>
                <Select
                  id="posible_sede_id_bulk"
                  value={posibleSedeId}
                  onChange={(nextSede) => {
                    setPosibleSedeId(nextSede);
                    setPosibleAmbienteId("");
                  }}
                  options={[
                    { value: "", label: "Todas las sucursales…" },
                    ...sedes.map((s) => ({ value: s.id, label: s.nombre })),
                    ...(posibleSedeId &&
                    !sedes.some((s) => s.id === posibleSedeId) &&
                    (activo as Activo & { posible_sede_nombre?: string })?.posible_sede_nombre
                      ? [
                          {
                            value: posibleSedeId,
                            label: (activo as Activo & { posible_sede_nombre?: string })
                              .posible_sede_nombre!,
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
              <div className="mt-3 space-y-2">
                <Label htmlFor="posible_ambiente_id_bulk">Ambiente</Label>
                <Select
                  id="posible_ambiente_id_bulk"
                  value={posibleAmbienteId}
                  onChange={(nextAmbienteId) => {
                    setPosibleAmbienteId(nextAmbienteId);
                    if (!nextAmbienteId) return;
                    const match = posibleAmbientes.find((a) => a.id === nextAmbienteId);
                    if (match?.sede_id) setPosibleSedeId(match.sede_id);
                  }}
                  options={posibleAmbientesOpciones}
                />
              </div>
              </BulkCampo>
            </fieldset>
          )}
        </div>
      </div>
      </>
      )}

      {!esEdicionMasiva && !soloUbicacionEdit && (
      <>
      {/* Identificación */}
      <fieldset className={fieldsetCompact}>
        <legend className={panelLegendClass}>Identificación</legend>

        {!fixedEntidadId && (
          <div className="space-y-2">
            <Label htmlFor="entidad_id">Entidad</Label>
            <Select
              id="entidad_id"
              required
              value={entidadId}
              onChange={setEntidadId}
              options={[
                { value: "", label: "Seleccione…" },
                ...entidades.map((e) => ({ value: e.id, label: e.nombre })),
              ]}
            />
          </div>
        )}

        <CategoriaBienSelector
          value={categoria}
          onChange={handleCategoriaChange}
          ayuda={CATEGORIA_BIEN_AYUDA}
          opciones={CATEGORIAS_FORMULARIO_BIEN.map((key) => ({
            key,
            ...CATEGORIA_BIEN_LABELS[key],
          }))}
          className={categoriaGridClass}
          headerClassName={isGridForm ? "sm:col-span-2" : ""}
        />

        {catalogoCargando && catalogoEpoch === 0 ? (
          <p className="text-xs text-muted-foreground">Cargando catálogo…</p>
        ) : null}
        {catalogoError ? <p className="text-xs text-destructive">{catalogoError}</p> : null}
        <CatalogoPicker
          variant={
            categoria === "MENAJE" ? "menaje" : categoria === "ACTIVO" ? "nacional" : "ambos"
          }
          searchCatalogo={searchCatalogoByCategoria}
          searchEpoch={catalogoEpoch}
          debounceMs={0}
          resolveCodigo={getCatalogoByCodigo}
          selectedCodigo={catalogo?.codigo}
          selectedDenominacion={catalogo?.denominacion}
          disabled={pending || esEdicionMasiva || Boolean(catalogoAlta)}
          refreshing={catalogoCargando}
          onRefresh={() => void cargarCatalogoLocal(true)}
          onSelect={(item) => void handleCatalogoSelect(item)}
          onClear={() => {
            if (esEdicionMasiva) return;
            setCatalogo(null);
            setNombre("");
            setNombreEtiqueta("");
            setDepreciacion("");
            setVidaUtilMeses("");
            setCuentaCodigo("");
            setCuentaNombre("");
          }}
          renderAddMissing={(q) => (
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {categoria === "ACTIVO" ? (
                <button
                  type="button"
                  className="font-medium text-primary underline-offset-2 hover:underline"
                  onClick={() => setCatalogoAlta({ variant: "nacional", query: q })}
                >
                  Crear en catálogo nacional
                </button>
              ) : categoria === "MENAJE" ? (
                <button
                  type="button"
                  className="font-medium text-primary underline-offset-2 hover:underline"
                  onClick={() => setCatalogoAlta({ variant: "menaje", query: q })}
                >
                  Crear en catálogo de menajes
                </button>
              ) : (
                <button
                  type="button"
                  className="font-medium text-primary underline-offset-2 hover:underline"
                  onClick={() => setCatalogoAlta({ variant: "propio", query: q })}
                >
                  Crear en catálogo propio
                </button>
              )}
            </div>
          )}
        />

        {esMenajeCategoria ? (
          <div className="space-y-2">
            <Label htmlFor="cantidad_menaje">Cantidad en el ambiente</Label>
            <Input
              id="cantidad_menaje"
              type="number"
              min={1}
              max={MAX_CANTIDAD_MENAJE}
              required
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className="max-w-xs"
            />
            <p className="text-xs text-muted-foreground">
              {isEdit
                ? "Total de unidades de este código en el ambiente. No se imprime etiqueta."
                : "Si este código ya está en el ambiente, esta cantidad se suma. No se imprime etiqueta."}
            </p>
          </div>
        ) : (
        <div className="space-y-2">
          <Label>Código de barras</Label>
          <Input
            readOnly
            value={
              isEdit && activo?.codigo_barras
                ? activo.codigo_barras
                : asignaCodigoInmediato
                  ? codigoBarrasPreview ?? "Seleccione catálogo y entidad…"
                  : "Se asignará al validar (contador)"
            }
            className="bg-muted font-mono text-sm"
          />
        </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="nombre">Nombre del bien</Label>
          <Input
            id="nombre"
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </div>

        {mostrarCuentaContable && (
          <CuentaContableFields
            codigo={cuentaCodigo}
            nombre={cuentaNombre}
            onCodigoChange={setCuentaCodigo}
            onNombreChange={setCuentaNombre}
            searchCuentas={searchCuentasContables}
            onCreateCuenta={upsertCuentaContable}
            disabled={pending}
            codigoId="activo_cuenta_codigo"
            allowCreateNew
          />
        )}

        {mostrarNombreEtiqueta && !esMenajeCategoria && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <Label htmlFor="nombre_etiqueta">Nombre en etiqueta</Label>
            {nombreEtiquetaSugerido && nombreEtiquetaSugerido !== nombreOficial.toUpperCase() && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNombreEtiqueta(nombreEtiquetaSugerido)}
              >
                Usar sugerencia
              </Button>
            )}
          </div>
          <Input
            id="nombre_etiqueta"
            value={nombreEtiqueta}
            onChange={(e) => setNombreEtiqueta(e.target.value)}
            placeholder={
              nombreEtiquetaSugerido && nombreEtiquetaSugerido !== nombreOficial.toUpperCase()
                ? nombreEtiquetaSugerido
                : "Si está vacío, se usa el nombre del bien"
            }
          />
          <p className="text-xs text-muted-foreground">
            El nombre del bien es largo para la etiqueta 50×25 mm. Indique un texto más corto; si
            queda vacío, se usará el nombre del bien.
          </p>
        </div>
        )}

        {!esMenajeCategoria && (nombreEnEtiqueta || entidadEnEtiqueta) && (
          <LabelPrintTextPreview
            nombreBien={nombreEnEtiqueta}
            entidadNombre={entidadEnEtiqueta}
          />
        )}
      </fieldset>

      {/* Detalle físico */}
      <fieldset className={fieldsetCompact}>
        <legend className={panelLegendClass}>
          {esMenajeCategoria ? "Detalle del menaje" : "Detalle del bien"}
        </legend>
        {esMenajeCategoria ? (
          <>
            <div className={detalleGridClass}>
              <div className="space-y-2">
                <Label htmlFor="material">Material</Label>
                <Input
                  id="material"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  placeholder="Acero, loza, melamina, vidrio…"
                />
              </div>
              <ActivoAtributoAutocomplete
                id="color"
                label="Color"
                campo="color"
                value={color}
                onChange={setColor}
                onSearch={searchAtributo}
              />
              <div className="col-span-2 min-w-0">
                <ActivoAtributoAutocomplete
                  id="medidas"
                  label="Medida o capacidad"
                  campo="medidas"
                  value={medidas}
                  onChange={setMedidas}
                  onSearch={searchAtributo}
                  placeholder="20 L, 28 cm, 250 ml"
                />
              </div>
              <div className="col-span-2 min-w-0">
                <ActivoAtributoAutocomplete
                  id="detalle"
                  label="Características"
                  campo="detalle"
                  value={detalle}
                  onChange={setDetalle}
                  onSearch={searchAtributo}
                  placeholder="Con tapa, antiadherente, juego de 6…"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              El material, la medida, el color y las características distinguen la fila. La misma
              variante en el ambiente suma la cantidad. La observación es una nota del conteo y no
              crea otra fila.
            </p>
          </>
        ) : (
        <>
        <div className={detalleGridClass}>
          <ActivoAtributoAutocomplete
            id="marca"
            label="Marca"
            campo="marca"
            value={marca}
            onChange={setMarca}
            onSearch={searchAtributo}
          />
          <ActivoAtributoAutocomplete
            id="modelo"
            label="Modelo"
            campo="modelo"
            value={modelo}
            onChange={setModelo}
            onSearch={searchAtributo}
          />
          {!esEdicionMasiva && (
          <ActivoAtributoAutocomplete
            id="serie"
            label="Serie"
            campo="serie"
            value={serie}
            onChange={setSerie}
            onSearch={searchAtributo}
          />
          )}
          <ActivoAtributoAutocomplete
            id="color"
            label="Color"
            campo="color"
            value={color}
            onChange={setColor}
            onSearch={searchAtributo}
          />
        </div>
        <div className={detalleGridClass}>
          <div className="col-span-2 min-w-0">
            <ActivoAtributoAutocomplete
              id="medidas"
              label="Medidas"
              campo="medidas"
              value={medidas}
              onChange={setMedidas}
              onSearch={searchAtributo}
              placeholder='Ej. 65", 120 cm, 2.5 m, 20 L'
            />
          </div>
          <div className="col-span-2 min-w-0">
            <ActivoAtributoAutocomplete
              id="detalle"
              label="Características"
              campo="detalle"
              value={detalle}
              onChange={setDetalle}
              onSearch={searchAtributo}
              placeholder="Ej. con respaldo, tapizado en cuero…"
            />
          </div>
        </div>
        </>
        )}
        <div className="space-y-2">
          <Label htmlFor="estado_bien">Estado del bien</Label>
          <Select
            id="estado_bien"
            value={estadoBien ?? ""}
            onChange={(value) =>
              setEstadoBien(value === "" ? null : (value as "BUENO" | "REGULAR" | "MALO"))
            }
            options={[
              { value: "", label: "Sin especificar" },
              { value: "BUENO", label: "Bueno" },
              { value: "REGULAR", label: "Regular" },
              { value: "MALO", label: "Malo" },
            ]}
          />
        </div>
        <OrigenBienField id="origen" value={origen} onChange={setOrigen} />
        <div className="space-y-2 border-t border-border/50 pt-4">
          <Label>Nombre consolidado</Label>
          <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
            {nombreConsolidado || "—"}
          </p>
          <p className="text-xs text-muted-foreground">
            {esMenajeCategoria
              ? "Nombre en mayúsculas, seguido de material, color, medida y características."
              : "Nombre en mayúsculas; marca como se escribe; modelo, serie, color y medidas en minúsculas."}
          </p>
        </div>
        <div className="space-y-2 border-t border-border/50 pt-4">
          <Label htmlFor="observacion">Observaciones</Label>
          <Textarea
            id="observacion"
            className="min-h-[80px]"
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
            placeholder={
              esMenajeCategoria
                ? "Nota del conteo: faltantes, rotos, incidencias…"
                : "Notas adicionales, incidencias, condiciones especiales…"
            }
          />
        </div>
      </fieldset>

      {/* Valoración */}
      {!esMenajeCategoria && (
      <fieldset className={fieldsetCompact}>
        <legend className={panelLegendClass}>
          {esPreregistroAdmin
            ? "Valoración (opcional)"
            : categoria === "CUENTA_ORDEN"
              ? "Valoración"
              : "Valoración y depreciación"}
        </legend>
        {esPreregistroAdmin && (
          <p className="text-sm text-muted-foreground">
            La depreciación y vida útil las completará el contador al validar el preregistro.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <IncrementoMejoraField
            idPrefix="incremento"
            valorId="valor"
            valorLabel={
              valorEsMercado ? "Valor de mercado (S/)" : "Precio de adquisición (S/)"
            }
            detalle={incrementoDetalle}
            incremento={valorIncremento}
            valorBase={valor}
            onValorBaseChange={setValor}
            onChange={({ detalle, incremento }) => {
              setIncrementoDetalle(detalle);
              setValorIncremento(incremento);
            }}
          />
          <div className="flex flex-col justify-end gap-2 pb-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={valorEsMercado}
                onChange={(e) => handleValorEsMercadoChange(e.target.checked)}
              />
              Usar valor de mercado (sin factura)
            </label>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="fecha_adquisicion">Fecha de adquisición</Label>
            <FechaDdMmYyyyInput
              id="fecha_adquisicion"
              value={fechaAdquisicion}
              onChange={handleFechaAdquisicionChange}
              onBlur={handleFechaAdquisicionBlur}
              aria-invalid={Boolean(fechaAdquisicionError)}
              className={fechaAdquisicion ? fechaAdquisicionToneClass(valorEsMercado) : undefined}
            />
            {fechaAdquisicionError && (
              <p className="text-xs text-destructive">{fechaAdquisicionError}</p>
            )}
            {!fechaAdquisicionError && fechaAdquisicion && (
              <p className="text-xs text-muted-foreground">
                {valorEsMercado
                  ? "Color ámbar: fecha aproximada (valor de mercado)."
                  : "Color azul: fecha segura (precio / factura)."}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="fecha_inicio_depreciacion">Fecha de inicio de depreciación</Label>
            <FechaDdMmYyyyInput
              id="fecha_inicio_depreciacion"
              value={fechaInicioDepreciacion}
              onChange={handleFechaInicioDepreciacionChange}
              onBlur={handleFechaInicioDepreciacionBlur}
              aria-invalid={Boolean(fechaInicioDepreciacionError)}
            />
            {fechaInicioDepreciacionError && (
              <p className="text-xs text-destructive">{fechaInicioDepreciacionError}</p>
            )}
            {!fechaInicioDepreciacionError && (
              <p className="text-xs text-muted-foreground">
                Por defecto: primer día del mes siguiente. Puede editarla.
              </p>
            )}
          </div>
        </div>
        {!valorEsMercado && !esEdicionMasiva && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="comprobante_serie">Serie del comprobante</Label>
              <Input
                id="comprobante_serie"
                spellCheck={false}
                value={comprobanteSerie}
                onChange={(e) => setComprobanteSerie(formatComprobanteSerieInput(e.target.value))}
                placeholder="Ej. E001 - 1"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="comprobante">PDF del comprobante</Label>
              <FileInput
                id="comprobante"
                accept={ACTIVO_COMPROBANTE_ACCEPT}
                file={comprobanteFile}
                onFileChange={handleComprobanteFileSelect}
                buttonLabel="Seleccionar PDF"
                emptyLabel="Sin archivo adjunto"
                hint={
                  isEdit && activo?.comprobante_path && !comprobanteFile
                    ? "Ya hay un PDF adjunto"
                    : undefined
                }
                canPreview={Boolean(comprobanteFile || (isEdit && activo?.comprobante_path))}
                previewLabel="Previsualizar comprobante"
                onPreview={openComprobanteDatosDialog}
              />
            </div>
          </div>
        )}
        {!esEdicionMasiva && (
        <div className="space-y-2">
          <Label htmlFor="foto_activo">Foto del activo</Label>
          <FileInput
            id="foto_activo"
            accept={ACTIVO_FOTO_ACCEPT}
            file={fotoFile}
            onFileChange={setFotoFile}
            buttonLabel={
              isEdit && activo?.foto_path && !fotoFile ? "Cambiar foto" : "Seleccionar foto"
            }
            emptyLabel="Sin foto adjunta"
            hint={
              isEdit && activo?.foto_path && !fotoFile
                ? "Ya hay una foto. Puede elegir otra imagen (JPG, PNG, WebP, GIF, HEIC, etc.) para reemplazarla."
                : "Formatos: JPG, PNG, WebP, GIF, BMP, HEIC, AVIF, TIFF."
            }
            canPreview={Boolean(fotoFile || (isEdit && activo?.foto_path))}
            previewLabel="Previsualizar foto"
            onPreview={() => setFotoPreviewOpen(true)}
          />
        </div>
        )}
        {mostrarDepreciacion && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="depreciacion">Depreciación anual</Label>
                <PorcentajeInput
                  id="depreciacion"
                  value={depreciacion}
                  onChange={handleDepreciacionChange}
                />
                <p className="text-xs text-muted-foreground">
                  Al ingresar el % se calcula la vida útil en meses
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="vida_util_meses">Vida útil (meses)</Label>
                <Input
                  id="vida_util_meses"
                  type="number"
                  min="1"
                  value={vidaUtilMeses}
                  onChange={(e) => handleVidaUtilChange(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Al ingresar meses se calcula el % anual equivalente
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 rounded-md bg-muted/50 p-3 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">Periodo (meses)</p>
                <p className="font-medium">{fechaInicioDepreciacionIso ? periodoMeses : "—"}</p>
                <p className="mt-1 text-xs text-muted-foreground">Meses desde la fecha de adquisición</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Depreciación acumulada</p>
                <p className="font-medium">{formatSoles(depreciacionAcumulada)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  (Valor ÷ vida útil) × periodo, sin superar el valor
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Valor neto</p>
                <p className="font-medium">{formatSoles(valorNeto)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Valor menos depreciación acumulada</p>
              </div>
            </div>
          </>
        )}
      </fieldset>
      )}

      {!isEdit && !esMenajeCategoria && (
        <fieldset className={`${fieldsetCompact} self-start`}>
          <legend className={panelLegendClass}>Bienes similares</legend>
          <div className="space-y-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={agregarSimilares}
                disabled={pending}
                onChange={(e) => {
                  setAgregarSimilares(e.target.checked);
                  if (message) setMessage(null);
                }}
              />
              Agregar bienes similares
            </label>
            {agregarSimilares && (
              <div className="space-y-2">
                <Label htmlFor="cantidad_similares">Cantidad a registrar</Label>
                <Input
                  id="cantidad_similares"
                  type="number"
                  min={1}
                  max={MAX_ACTIVOS_SIMILARES_CANTIDAD}
                  value={cantidadSimilares}
                  disabled={pending}
                  onChange={(e) => {
                    setCantidadSimilares(e.target.value);
                    if (message) setMessage(null);
                  }}
                  className="max-w-xs"
                />
                <p className="text-xs text-muted-foreground">
                  Se crearán además de este bien, con los mismos datos y en la misma ubicación.
                  Máximo {MAX_ACTIVOS_SIMILARES_CANTIDAD} por operación.
                </p>
              </div>
            )}
          </div>
        </fieldset>
      )}

      </>
      )}

      {/* Posible ambiente (preregistro) — en edición masiva va a la columna derecha */}
      {mostrarPosibleAmbiente && !soloUbicacionEdit && !esEdicionMasiva && (
        <fieldset className={fieldsetWide}>
          <legend className={panelLegendClass}>Posible ambiente</legend>
          <p className="mb-3 text-sm text-muted-foreground">
            {esMenajeCategoria
              ? "Indique el ambiente del menaje. La cantidad corresponde a ese ambiente."
              : "Indique dónde podría ubicarse el bien (opcional). Al validar el preregistro se podrá confirmar o elegir otro ambiente."}
          </p>
          <div className="space-y-2">
            <Label htmlFor="posible_sede_id">Sucursal</Label>
            <Select
              id="posible_sede_id"
              value={posibleSedeId}
              onChange={(nextSede) => {
                setPosibleSedeId(nextSede);
                setPosibleAmbienteId("");
              }}
              options={[
                { value: "", label: "Todas las sucursales…" },
                ...sedes.map((s) => ({ value: s.id, label: s.nombre })),
                ...(posibleSedeId &&
                !sedes.some((s) => s.id === posibleSedeId) &&
                (activo as Activo & { posible_sede_nombre?: string })?.posible_sede_nombre
                  ? [
                      {
                        value: posibleSedeId,
                        label: (activo as Activo & { posible_sede_nombre?: string })
                          .posible_sede_nombre!,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
          <div className="mt-3 space-y-2">
            <Label htmlFor="posible_ambiente_id">Ambiente</Label>
            <Select
              id="posible_ambiente_id"
              value={posibleAmbienteId}
              onChange={(nextAmbienteId) => {
                setPosibleAmbienteId(nextAmbienteId);
                if (!nextAmbienteId) return;
                const match = posibleAmbientes.find((a) => a.id === nextAmbienteId);
                if (match?.sede_id) setPosibleSedeId(match.sede_id);
              }}
              options={posibleAmbientesOpciones}
            />
          </div>
        </fieldset>
      )}

      {/* Ubicación */}
      {!hideUbicacion && (
      <fieldset className={fieldsetUbicacionAdmin}>
        <legend className={panelLegendClass}>Ubicación</legend>
        <BulkCampo
          enabled={esBulkAdminRegistrado}
          activo={camposBulk.has("ubicacion")}
          onToggle={(on) => toggleCampoBulk("ubicacion", on)}
          etiqueta="ubicación"
        >
        {soloUbicacionEdit && esMenajeCategoria && (
          <div className="mb-3 space-y-2">
            <Label htmlFor="cantidad_menaje_ubicacion">Cantidad en el ambiente</Label>
            <Input
              id="cantidad_menaje_ubicacion"
              type="number"
              min={1}
              max={MAX_CANTIDAD_MENAJE}
              required={!esEdicionMasiva}
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className="max-w-xs"
            />
            <p className="text-xs text-muted-foreground">
              Total de unidades de este código en el ambiente. No se imprime etiqueta.
            </p>
          </div>
        )}
        <div className={soloUbicacionEdit ? "grid gap-4" : undefined}>
        {!soloUbicacionEdit && sedes.length === 0 ? (
          <div className="flex flex-wrap gap-2">
            <Input
              placeholder="Nombre de sede (ej. Sede principal)"
              value={nuevaSede}
              onChange={(e) => setNuevaSede(e.target.value)}
              className="max-w-xs"
            />
            <Button type="button" variant="secondary" onClick={handleCrearSede} disabled={!entidadEfectiva}>
              Crear sede
            </Button>
          </div>
        ) : null}

        {sedes.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor="ambiente_id">Ambiente</Label>
            <Select
              id="ambiente_id"
              required={soloUbicacionEdit && (!esEdicionMasiva || camposBulk.has("ubicacion"))}
              value={ambienteId}
              onChange={setAmbienteId}
              options={opcionesAmbienteBien(ambientes, mostrarSelectorSede)}
            />
            {ambienteElegido ? (
              <p className="text-sm text-muted-foreground">
                {rutaUbicacionFisica({
                  sedeNombre: ambienteElegido.sede_nombre,
                  edificioNombre: ambienteElegido.edificio_nombre,
                  piso: ambienteElegido.piso,
                  espacioNombre: ambienteElegido.espacio_local,
                  incluirSede: mostrarSelectorSede,
                }) || "Sin pabellón"}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                La sucursal y el pabellón salen del ambiente.
              </p>
            )}
            {!soloUbicacionEdit && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Input
                  placeholder="Nuevo ambiente"
                  value={nuevoAmbiente}
                  onChange={(e) => setNuevoAmbiente(e.target.value)}
                  className="max-w-xs"
                />
                <Button type="button" variant="outline" size="sm" onClick={handleCrearAmbiente}>
                  Agregar ambiente
                </Button>
              </div>
            )}
          </div>
        )}
        </div>
        </BulkCampo>
      </fieldset>
      )}

      {soloUbicacionEdit && (
        <>
          <fieldset className={fieldsetCompact}>
            <legend className={panelLegendClass}>Estado del bien</legend>
            <BulkCampo
              enabled={esEdicionMasiva}
              activo={camposBulk.has("estado")}
              onToggle={(on) => toggleCampoBulk("estado", on)}
              etiqueta="estado"
            >
            <div className="space-y-2">
              <Label htmlFor="estado_bien_admin">Estado</Label>
              <Select
                id="estado_bien_admin"
                value={estadoBien ?? ""}
                onChange={(value) =>
                  setEstadoBien(value === "" ? null : (value as "BUENO" | "REGULAR" | "MALO"))
                }
                options={[
                  { value: "", label: "Sin especificar" },
                  { value: "BUENO", label: "Bueno" },
                  { value: "REGULAR", label: "Regular" },
                  { value: "MALO", label: "Malo" },
                ]}
              />
            </div>
            </BulkCampo>
            <div className="mt-3">
              <BulkCampo
                enabled={esEdicionMasiva}
                activo={camposBulk.has("origen")}
                onToggle={(on) => toggleCampoBulk("origen", on)}
                etiqueta="origen"
              >
                <OrigenBienField id="origen_admin" value={origen} onChange={setOrigen} />
              </BulkCampo>
            </div>
          </fieldset>

          <fieldset className={fieldsetWide}>
            <legend className={panelLegendClass}>Observaciones</legend>
            <div className={`grid gap-4 ${soloUbicacionEdit ? "md:grid-cols-2" : "lg:grid-cols-2"}`}>
              {observacionPartes.contador && !esEdicionMasiva ? (
                <div className="space-y-1 rounded-md border border-border/50 bg-muted/20 p-3">
                  <p className="text-xs font-medium text-muted-foreground">Contador</p>
                  <p className="whitespace-pre-wrap text-sm text-foreground">{observacionPartes.contador}</p>
                </div>
              ) : null}
              <div className={`space-y-2 ${observacionPartes.contador && !esEdicionMasiva ? "" : soloUbicacionEdit ? "md:col-span-2" : "lg:col-span-2"}`}>
              <BulkCampo
                enabled={esEdicionMasiva}
                activo={camposBulk.has("observacion")}
                onToggle={(on) => toggleCampoBulk("observacion", on)}
                etiqueta="observación"
              >
              <Label htmlFor="observacion_admin">Observación (administrador)</Label>
              <Textarea
                id="observacion_admin"
                className="min-h-[80px] text-blue-600 dark:text-blue-400"
                value={observacionAdmin}
                onChange={(e) => setObservacionAdmin(e.target.value)}
                placeholder="Notas del administrador. Si cambia el estado sin escribir nada, se registrará automáticamente."
              />
              </BulkCampo>
              {!esEdicionMasiva ? (
                <p className="text-xs text-muted-foreground">
                  No puede modificar las observaciones del contador. Su texto se muestra en azul.
                </p>
              ) : null}
              </div>
            </div>
          </fieldset>
        </>
      )}

      {visitaMarca.disponible ? (
        <div className={`col-span-1 ${colSpanFull}`}>
          <VisitaMarcaFormulario
            marca={visitaMarca.marca}
            onMarcaChange={visitaMarca.setMarca}
            noAccion={visitaMarca.noAccion}
            onNoAccionChange={visitaMarca.setNoAccion}
            motivo={visitaMarca.motivo}
            onMotivoChange={visitaMarca.setMotivo}
          />
        </div>
      ) : null}

      {message && !actionsBottomRight && (
        <p className={`col-span-1 text-sm ${colSpanFull} ${messageToneClass}`}>
          {message}
        </p>
      )}

      {actionsBottomRight ? (
        <div className={`col-span-1 flex flex-col items-end gap-2 ${soloUbicacionEdit ? "md:col-start-2" : "lg:col-start-2"}`}>
          {message && <p className={`text-sm ${messageToneClass}`}>{message}</p>}
          {formActionButtons}
        </div>
      ) : (
      <div className={isGridForm ? `col-span-1 flex flex-wrap gap-2 ${colSpanFull}` : undefined}>
        {formActionButtons}
      </div>
      )}
      <div className="panel-mobile-save">{formActionButtons}</div>
    </form>

    <Dialog
      open={Boolean(catalogoAlta)}
      onClose={() => setCatalogoAlta(null)}
      title={
        catalogoAlta?.variant === "nacional"
          ? "Nuevo ítem del catálogo nacional"
          : catalogoAlta?.variant === "menaje"
            ? "Nuevo ítem de menaje"
            : "Nuevo bien de cuenta de orden"
      }
      description={
        catalogoAlta?.variant === "nacional"
          ? "Se agregará al catálogo SBN y quedará seleccionado en este activo."
          : catalogoAlta?.variant === "menaje"
            ? "Se agregará al catálogo de menajes y quedará seleccionado."
            : "Se agregará al catálogo propio y quedará seleccionado en este activo."
      }
      className={panelModalClass}
    >
      {catalogoAlta?.variant === "menaje" ? (
        <CatalogoMenajeAlta
          hideIntro
          initialDenominacion={catalogoAlta.query}
          onSubmit={createCatalogoMenaje}
          onClose={() => setCatalogoAlta(null)}
          onItemCreated={(item) => {
            setCatalogo(item);
            setNombre(item.denominacion);
            setCatalogoAlta(null);
            void cargarCatalogoLocal(true);
          }}
        />
      ) : catalogoAlta && (
        <CatalogoAltaPanel
          variant={catalogoAlta.variant === "nacional" ? "nacional" : "propio"}
          hideIntro
          initialDenominacion={
            catalogoAlta.variant === "nacional"
              ? parseCatalogoNacionalAltaPrefill(catalogoAlta.query).denominacion ?? ""
              : catalogoAlta.query
          }
          initialCodigo={
            catalogoAlta.variant === "nacional"
              ? parseCatalogoNacionalAltaPrefill(catalogoAlta.query).codigo ?? ""
              : ""
          }
          loadNextCodigo={
            catalogoAlta.variant === "propio" ? getNextCodigoCatalogoPropio : undefined
          }
          loadGrupos={listCatalogoGrupos}
          loadClases={listCatalogoClases}
          searchCuentasContables={searchCuentasContables}
          suggestGrupo={suggestCatalogoGrupo}
          suggestClase={suggestCatalogoClase}
          onRegisterOpcionPersonalizada={registerCatalogoOpcionPersonalizada}
          onDeleteOpcionPersonalizada={deleteCatalogoOpcionPersonalizada}
          onSubmit={
            catalogoAlta.variant === "nacional"
              ? createCatalogoNacionalExtension
              : createCatalogoNacional
          }
          onCreateCuentaContable={upsertCuentaContable}
          onItemCreated={(item) => {
            if (item.origen === "PROPIO") {
              setCategoria("CUENTA_ORDEN");
            }
            setCatalogo(item);
            setCatalogoAlta(null);
          }}
        />
      )}
    </Dialog>

    <ComprobanteSerieDialog
      open={serieDialogOpen}
      file={pendingComprobanteFile ?? comprobanteFile}
      path={
        !pendingComprobanteFile && !comprobanteFile
          ? (activo?.comprobante_path ?? null)
          : null
      }
      fileName={
        pendingComprobanteFile?.name ??
        comprobanteFile?.name ??
        (comprobanteSerie.trim() || undefined)
      }
      initialSerie={comprobanteSerie}
      initialFecha={fechaAdquisicion}
      initialMonto={valor}
      confirmLabel={pendingComprobanteFile ? "Confirmar" : "Guardar"}
      loadPathUrl={(p) => getSignedStorageUrl("comprobantes-activos", p)}
      onConfirm={confirmComprobanteSerie}
      onCancel={cancelComprobanteSerie}
    />

    <FotoPreviewDialog
      open={fotoPreviewOpen}
      onClose={() => setFotoPreviewOpen(false)}
      file={fotoFile}
      path={!fotoFile ? activo?.foto_path : null}
      titulo={nombreConsolidado || "Foto del activo"}
    />

    <ConfirmDialog
      open={labelWarnOpen}
      onClose={() => setLabelWarnOpen(false)}
      title="Texto largo para la etiqueta"
      description="El contenido podría verse reducido o truncado al imprimir la etiqueta 50×25 mm."
      confirmLabel="Guardar de todos modos"
      cancelLabel="Volver a editar"
      pending={pending}
      onConfirm={() => {
        setLabelWarnOpen(false);
        if (formRef.current) void performSave(formRef.current);
      }}
    >
      <p className="whitespace-pre-line text-sm text-muted-foreground">{labelWarnText}</p>
    </ConfirmDialog>
    </>
  );
}
