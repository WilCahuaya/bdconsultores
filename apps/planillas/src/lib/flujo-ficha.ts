import {
  tiposDocumentosAltaRequeridos,
  type EstadoContratoPlanilla,
  type EstadoDocumentoPlanilla,
  type EstadoTramitePension,
  type EstadoValidacionAltaPlanilla,
  type TipoDocumentoPlanilla,
  type TipoPension,
  type TipoTRegistro,
} from "@inventario/types";
import { horarioEstaCompleto } from "@/lib/horario-laboral";
import { contratoDeInicioMasAntiguo, contratoQueCubreHoy, trabajadorActivoEnMes } from "@/lib/horario-asistencia";
import { ESTADO_CONTRATO_LABEL, TIPO_DOCUMENTO_LABEL, resolverEtapaVidaLey } from "@/lib/planillas-labels";
import { diasVacacionesPorJornada, saldoVacaciones, tieneDerechoVacaciones } from "@/lib/vacaciones";

export const PASOS_ALTA = [
  { id: "documentos", n: 1, label: "Documentos" },
  { id: "persona", n: 2, label: "Persona" },
  { id: "puesto", n: 3, label: "Puesto" },
  { id: "contratos", n: 4, label: "Contrato" },
  { id: "alta", n: 5, label: "Dar de alta" },
] as const;

export type PasoAltaId = (typeof PASOS_ALTA)[number]["id"];
export type PasoFichaId = Exclude<PasoAltaId, "contratos" | "alta">;
export const PASOS_FICHA = [PASOS_ALTA[0], PASOS_ALTA[1], PASOS_ALTA[2]] as const;
export type FlujoTab = PasoAltaId | "firma" | "pensiones" | "t-registro" | "vida-ley" | "asistencia" | "vacaciones";
export type EnlaceProceso = { href: string; etiqueta: string };

export function esTabFicha(tab: FlujoTab): tab is PasoFichaId {
  return tab === "documentos" || tab === "persona" || tab === "puesto";
}

export function esPasoAltaSistemas(tab: FlujoTab): boolean {
  return tab === "alta" || tab === "pensiones" || tab === "t-registro";
}

export function tabFichaInicial(completados: Record<PasoAltaId, boolean>): PasoFichaId {
  if (!completados.persona) return "persona";
  if (!completados.puesto) return "puesto";
  return "documentos";
}

export function pasoAltaInicial(completados: Record<PasoAltaId, boolean>): PasoAltaId {
  if (!completados.persona) return "persona";
  if (!completados.puesto) return "puesto";
  if (!completados.contratos) return "contratos";
  if (!completados.alta) return "alta";
  if (!completados.documentos) return "documentos";
  return "contratos";
}

export function parseContratoPaso(value: string | undefined): PasoAltaId {
  if (value === "documentos" || value === "persona" || value === "puesto" || value === "contratos" || value === "alta") {
    return value;
  }
  if (value === "pensiones" || value === "t-registro") return "alta";
  return "contratos";
}

export type FlujoDocumento = {
  id?: string;
  tipo: TipoDocumentoPlanilla;
  estado: EstadoDocumentoPlanilla;
  storage_path: string | null;
};

export type FlujoContrato = {
  estado: EstadoContratoPlanilla;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  remuneracion: number | null;
  es_vigente: boolean;
  version?: number;
  datos_confirmados?: boolean;
  documento_id?: string | null;
  solicitud_registro_id?: string | null;
  solicitud_storage_path?: string | null;
  jornada?: string | null;
};

export type FlujoPension = {
  tipo: TipoPension | null;
  afp_nombre: string | null;
  cuspp: string | null;
  tramite_estado: EstadoTramitePension | null;
  fecha_tramite: string | null;
};

export type FlujoTRegistro = {
  tipo: TipoTRegistro;
  realizado: boolean;
};

export type FlujoFichaInput = {
  nombres: string | null;
  apellidoPaterno: string | null;
  apellidoMaterno: string | null;
  fechaNacimiento: string | null;
  celular: string | null;
  correo: string | null;
  direccion: string | null;
  tipoVia: string | null;
  viaNombre: string | null;
  region: string | null;
  provincia: string | null;
  distrito: string | null;
  cargo: string | null;
  clasificacion: string | null;
  jornada: string | null;
  horario: string | null;
  fechaIngreso: string | null;
  recibeAsignacionFamiliar: boolean | null;
  validacion: EstadoValidacionAltaPlanilla;
  contratos: FlujoContrato[];
  documentos: FlujoDocumento[];
  pension: FlujoPension | null;
  tRegistro: FlujoTRegistro[];
};

export type FaltaPaso = { id: string; etiqueta: string };
export type FaltasPasosAlta = Record<PasoAltaId, FaltaPaso[]>;

export type SiguientePaso = {
  paso: PasoAltaId | "listo";
  tab: FlujoTab;
  etiqueta: string;
  rol: "empresa" | "estudio" | "hecho" | "alerta";
};

export function documentoCargado(docs: FlujoDocumento[], tipo: TipoDocumentoPlanilla): boolean {
  return docs.some((d) => d.tipo === tipo && d.estado === "SI" && Boolean(d.storage_path));
}

/** La solicitud de registro al MT solo corresponde al tiempo parcial. */
export function solicitudRegistroAplica(jornada: string | null | undefined): boolean {
  return jornada !== "TIEMPO_COMPLETO";
}

export function etiquetaSubirRespaldo(jornada: string | null | undefined): string {
  return solicitudRegistroAplica(jornada)
    ? "Subir contrato firmado o solicitud de registro"
    : "Subir contrato firmado";
}

export function etiquetaFaltaRespaldo(jornada: string | null | undefined): string {
  return solicitudRegistroAplica(jornada)
    ? "Falta el contrato firmado o la solicitud de registro"
    : "Falta el contrato firmado";
}

export function contratoTieneFirmado(
  contrato: Pick<FlujoContrato, "documento_id" | "solicitud_storage_path" | "jornada"> | null | undefined,
  docs: FlujoDocumento[],
): boolean {
  if (!contrato) return false;
  const solicitud = solicitudRegistroAplica(contrato.jornada) && Boolean(contrato.solicitud_storage_path);
  if (contrato.documento_id) {
    const pdf = docs.some(
      (d) => d.id === contrato.documento_id && d.estado === "SI" && Boolean(d.storage_path),
    );
    return pdf || solicitud;
  }
  return documentoCargado(docs, "CONTRATO_FIRMADO") || solicitud;
}

export function documentosAltaFaltantes(
  input: Pick<FlujoFichaInput, "documentos" | "recibeAsignacionFamiliar">,
): TipoDocumentoPlanilla[] {
  return tiposDocumentosAltaRequeridos(input.recibeAsignacionFamiliar).filter(
    (tipo) => !documentoCargado(input.documentos, tipo),
  );
}

export function etiquetaAlertaDocumentos(
  input: Pick<FlujoFichaInput, "documentos" | "recibeAsignacionFamiliar">,
): string | null {
  const faltantes = documentosAltaFaltantes(input);
  if (faltantes.length === 0) return null;
  const nombres = faltantes.map((tipo) => TIPO_DOCUMENTO_LABEL[tipo]);
  if (nombres.length === 1) return `Alerta: falta ${nombres[0]}`;
  return `Alerta: faltan ${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

export function afpConNombreYCuspp(
  pension: { afp_nombre?: string | null; cuspp?: string | null } | null | undefined,
): boolean {
  return Boolean(pension?.afp_nombre?.trim()) && Boolean(pension?.cuspp?.trim());
}

export function faltaCuspp(
  pension: { tipo?: string | null; cuspp?: string | null } | null | undefined,
): boolean {
  return pension?.tipo === "AFP" && !pension.cuspp?.trim();
}

export function pensionAltaLista(input: Pick<FlujoFichaInput, "pension">): boolean {
  const pension = input.pension;
  if (pension?.tipo === "ONP") return true;
  if (pension?.tipo !== "AFP") return false;
  return Boolean(pension.afp_nombre?.trim());
}

export function tRegistroAltaLista(input: Pick<FlujoFichaInput, "documentos" | "tRegistro">): boolean {
  return (
    input.tRegistro.some((item) => item.tipo === "ALTA" && item.realizado) &&
    documentoCargado(input.documentos, "TR_ALTA")
  );
}

export function altasAfiliacionListas(
  input: Pick<FlujoFichaInput, "pension" | "tRegistro" | "documentos">,
): boolean {
  return pensionAltaLista(input) && tRegistroAltaLista(input);
}

export function contratoVigente(contratos: FlujoContrato[]): FlujoContrato | null {
  if (contratos.length === 0) return null;
  return contratos.find((c) => c.es_vigente) ?? contratos[0];
}

export function contratoMasReciente<T extends { version?: number; estado: string }>(contratos: T[]): T | null {
  const vivos = contratos.filter((c) => c.estado !== "BAJA");
  const lista = vivos.length > 0 ? vivos : contratos;
  if (lista.length === 0) return null;
  return [...lista].sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0];
}

export function contratoTienePdfPropio(
  contrato: Pick<FlujoContrato, "documento_id"> | null | undefined,
  docs: Pick<FlujoDocumento, "id" | "estado" | "storage_path">[],
): boolean {
  if (!contrato?.documento_id) return false;
  return docs.some((d) => d.id === contrato.documento_id && d.estado === "SI" && Boolean(d.storage_path));
}

const ESTADOS_CONTRATO_VALIDADO = new Set<EstadoContratoPlanilla>([
  "FIRMADO",
  "PRESENTADO_MTPE",
  "RECEPCIONADO",
  "RECOGIDO",
  "REGISTRADO",
  "ALTA_TR",
  "COMPLETO",
]);

export function esContratoValidado(
  contrato: Pick<FlujoContrato, "estado" | "datos_confirmados">,
): boolean {
  if (contrato.estado === "BAJA") return false;
  return Boolean(contrato.datos_confirmados) || ESTADOS_CONTRATO_VALIDADO.has(contrato.estado);
}

/** Fecha de fin del contrato validado de mayor versión. El generado, sin confirmar, no cuenta. */
export function fechaFinUltimoContratoValidado(
  contratos: Pick<FlujoContrato, "estado" | "datos_confirmados" | "version" | "fecha_fin">[],
): string | null {
  const ultimo = [...contratos]
    .filter(esContratoValidado)
    .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0];
  const fin = ultimo?.fecha_fin?.trim();
  return fin || null;
}

export type TonoEstadoContrato = "gris" | "verde" | "azul";
export type EtiquetaEstadoContratoTabla = "Elaborado" | "Validado" | "Alta";
export type EtiquetaDocumentosContrato = "Contrato firmado" | "Solicitud" | "Contrato y solicitud";

/** Qué respaldo tiene esta versión: el PDF, la solicitud o los dos. */
export function etiquetaDocumentosSubidos(pdf: boolean, solicitud: boolean): EtiquetaDocumentosContrato | null {
  if (pdf && solicitud) return "Contrato y solicitud";
  if (pdf) return "Contrato firmado";
  if (solicitud) return "Solicitud";
  return null;
}

export function documentosSubidosDeContrato(
  contrato: Pick<FlujoContrato, "documento_id" | "solicitud_storage_path" | "jornada"> | null | undefined,
  docs: FlujoDocumento[],
): { pdf: boolean; solicitud: boolean; etiqueta: EtiquetaDocumentosContrato | null } {
  if (!contrato) return { pdf: false, solicitud: false, etiqueta: null };
  const pdf = contrato.documento_id
    ? contratoTienePdfPropio(contrato, docs)
    : documentoCargado(docs, "CONTRATO_FIRMADO");
  const solicitud =
    solicitudRegistroAplica(contrato.jornada) && Boolean(contrato.solicitud_storage_path?.trim());
  return { pdf, solicitud, etiqueta: etiquetaDocumentosSubidos(pdf, solicitud) };
}

/** Elaborado sin respaldo, validado al subir PDF o solicitud, alta si el T-Registro ya se dio. */
export function estadoVisibleContrato(
  contrato: Pick<FlujoContrato, "documento_id" | "solicitud_storage_path" | "jornada">,
  docs: FlujoDocumento[],
  alta: boolean,
): {
  etiqueta: EtiquetaEstadoContratoTabla;
  tono: TonoEstadoContrato;
  documentos: EtiquetaDocumentosContrato | null;
  pdf: boolean;
  solicitud: boolean;
} {
  const respaldo = documentosSubidosDeContrato(contrato, docs);
  if (alta) return { etiqueta: "Alta", tono: "azul", documentos: respaldo.etiqueta, pdf: respaldo.pdf, solicitud: respaldo.solicitud };
  if (contratoTieneFirmado(contrato, docs)) {
    return { etiqueta: "Validado", tono: "verde", documentos: respaldo.etiqueta, pdf: respaldo.pdf, solicitud: respaldo.solicitud };
  }
  return { etiqueta: "Elaborado", tono: "gris", documentos: respaldo.etiqueta, pdf: respaldo.pdf, solicitud: respaldo.solicitud };
}

export function claseTonoEstadoContrato(tono: TonoEstadoContrato): string {
  if (tono === "verde") return "bg-emerald-100 text-emerald-950";
  if (tono === "azul") return "bg-sky-100 text-sky-950";
  return "bg-muted text-muted-foreground";
}

export function etiquetaEstadoRespaldoContrato(
  contrato: Pick<FlujoContrato, "estado" | "datos_confirmados" | "documento_id" | "solicitud_storage_path" | "jornada">,
  docs: Pick<FlujoDocumento, "id" | "estado" | "storage_path">[],
): "Elaborado" | "Validado por contrato" | "Solicitud" {
  const validado = Boolean(contrato.datos_confirmados) || ESTADOS_CONTRATO_VALIDADO.has(contrato.estado);
  if (!validado) return "Elaborado";
  if (contratoTienePdfPropio(contrato, docs)) return "Validado por contrato";
  if (solicitudRegistroAplica(contrato.jornada) && contrato.solicitud_storage_path?.trim()) return "Solicitud";
  return "Elaborado";
}

export function contratoBorrador(contratos: FlujoContrato[]): FlujoContrato | null {
  return (
    contratos.find(
      (c) =>
        !c.datos_confirmados &&
        c.estado !== "RECOGIDO" &&
        c.estado !== "BAJA" &&
        c.estado !== "COMPLETO",
    ) ?? null
  );
}

/** Contratos confirmados (PDF firmado o solicitud), sin bajas. */
function contratosFirmados(contratos: FlujoContrato[]): FlujoContrato[] {
  return contratos.filter((c) => c.datos_confirmados && c.estado !== "BAJA");
}

function conFechas(contrato: FlujoContrato) {
  return {
    contrato,
    inicio: contrato.fecha_inicio,
    fin: contrato.fecha_fin,
    version: contrato.version ?? 0,
  };
}

/** Contrato confirmado que cubre hoy y empezó más tarde. */
export function contratoConfirmado(contratos: FlujoContrato[]): FlujoContrato | null {
  const confirmados = contratosFirmados(contratos);
  if (confirmados.length === 0) return null;
  return contratoQueCubreHoy(confirmados.map(conFechas))?.contrato ?? null;
}

/** Validó con solicitud (u otro respaldo) pero aún no hay PDF firmado de esa versión. */
export function faltaContratoFirmadoUltimoValidado(
  contratos: FlujoContrato[],
  docs: FlujoDocumento[],
): boolean {
  const ultimo = contratoConfirmado(contratos);
  if (!ultimo) return false;
  return !documentosSubidosDeContrato(ultimo, docs).pdf;
}

export const ETIQUETA_FALTA_CONTRATO_FIRMADO_VALIDADO = "Falta documento de contrato firmado";

export type PendienteAlertaFicha = {
  id: string;
  etiqueta: string;
  href: string;
};

function yaTienePrefijoFalta(texto: string): boolean {
  return /^(falta|faltan|alerta:)\b/i.test(texto.trim());
}

function conPrefijoFalta(texto: string): string {
  const t = texto.trim();
  if (!t) return "Falta completar datos";
  if (yaTienePrefijoFalta(t)) return t;
  if (/^[A-Z0-9ÁÉÍÓÚÜÑ.-]+$/.test(t)) return `Falta ${t}`;
  return `Falta ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
}

function etiquetaPendienteDocumento(id: string, label: string): string {
  if (id === "DNI") return "Falta documento DNI escaneado";
  if (id === "CONTRATO_FIRMADO") return ETIQUETA_FALTA_CONTRATO_FIRMADO_VALIDADO;
  if (id === "ASISTENCIA") return "Falta PDF de asistencia del mes";
  const nombre = label.trim();
  if (/^[A-Z0-9ÁÉÍÓÚÜÑ.-]+$/.test(nombre)) return `Falta documento ${nombre}`;
  return `Falta documento ${nombre.charAt(0).toLowerCase()}${nombre.slice(1)}`;
}

function etiquetaPendienteDato(id: string, label: string): string {
  if (id === "correo") return "Falta correo electrónico";
  return conPrefijoFalta(label);
}

/** Lista operativa completa (asistencia, vida ley, vacaciones), sin quedarse en el primero. */
export function listarPendientesOperativos(input: Parameters<typeof enlaceProcesoOperativo>[0]): EnlaceProceso[] {
  if (input.estado !== "ACTIVA") return [];
  const items: EnlaceProceso[] = [];
  if (input.esEstudio && input.validacion !== "PENDIENTE") {
    const afiliacionCargada =
      input.pension !== undefined || input.tRegistro !== undefined || input.documentos !== undefined;
    const afiliacion = {
      pension: input.pension ?? null,
      tRegistro: input.tRegistro ?? [],
      documentos: input.documentos ?? [],
    };
    if (afiliacionCargada && input.contratoCerrado && input.relacionId && !pensionAltaLista(afiliacion)) {
      items.push({ href: hrefAltaTrabajador(input.relacionId, "alta"), etiqueta: "Falta alta AFP y T-Registro" });
    } else if (afiliacionCargada && input.contratoCerrado && input.relacionId && !tRegistroAltaLista(afiliacion)) {
      items.push({ href: hrefAltaTrabajador(input.relacionId, "alta"), etiqueta: "Falta alta T-Registro" });
    }
    if (!afiliacionCargada || altasAfiliacionListas(afiliacion)) {
      const etapa = resolverEtapaVidaLey(input.vidaLey, { hoy: input.hoy, limite: input.limite });
      if (etapa.pendiente) {
        items.push({ href: `/vida-ley?entidadId=${input.entidadId}`, etiqueta: conPrefijoFalta(etapa.etiqueta) });
      }
    }
  }
  if (trabajadorActivoEnMes(input.mes, input.fechaIngreso, input.fechaCese) && !input.pdfAsistenciaMes) {
    items.push({
      href: `/asistencias?entidadId=${input.entidadId}`,
      etiqueta: "Falta PDF de asistencia del mes",
    });
  }
  if (tieneDerechoVacaciones(input.fechaIngreso)) {
    const saldo = saldoVacaciones(input.diasVacacionPeriodo, diasVacacionesPorJornada(input.jornada));
    if (saldo > 0) {
      items.push({
        href: `/vacaciones?entidadId=${input.entidadId}`,
        etiqueta:
          input.diasVacacionPeriodo === 0
            ? `Falta registrar vacaciones en ${input.periodo}`
            : `Faltan ${saldo} día${saldo === 1 ? "" : "s"} de goce en ${input.periodo}`,
      });
    }
  }
  return items;
}

/**
 * Pendientes de alerta de la ficha: cada falta una sola vez, con texto «Falta…».
 * No mezcla el resumen del siguiente paso con los ítems ya listados.
 */
export function armarPendientesAlertaFicha(input: {
  relacionId: string;
  entidadId: string;
  flujo: FlujoFichaInput;
  esEstudio: boolean;
  estado: string;
  fechaCese?: string | null;
  vidaLey: { estado?: string | null; fecha_fin?: string | null } | null;
  pdfAsistenciaMes: boolean;
  diasVacacionPeriodo: number;
  mes: string;
  periodo: number;
  hoy: string;
  limite: string;
}): PendienteAlertaFicha[] {
  const { relacionId, flujo, esEstudio } = input;
  const faltas = faltasPorPaso(flujo);
  const items: PendienteAlertaFicha[] = [];
  const vistos = new Set<string>();

  const push = (id: string, etiqueta: string, href: string) => {
    const idKey = id.trim().toLowerCase();
    const etiqKey = etiqueta.trim().toLowerCase().replace(/\s+/g, " ");
    if (vistos.has(`id:${idKey}`) || vistos.has(`e:${etiqKey}`)) return;
    vistos.add(`id:${idKey}`);
    vistos.add(`e:${etiqKey}`);
    items.push({ id, etiqueta, href });
  };

  for (const falta of faltas.documentos) {
    push(falta.id, etiquetaPendienteDocumento(falta.id, falta.etiqueta), hrefAltaTrabajador(relacionId, "documentos"));
  }
  for (const falta of faltas.persona) {
    push(falta.id, etiquetaPendienteDato(falta.id, falta.etiqueta), hrefAltaTrabajador(relacionId, "persona"));
  }
  for (const falta of faltas.puesto) {
    push(falta.id, etiquetaPendienteDato(falta.id, falta.etiqueta), hrefAltaTrabajador(relacionId, "puesto"));
  }
  for (const falta of faltas.contratos) {
    push(falta.id, conPrefijoFalta(falta.etiqueta), hrefAltaTrabajador(relacionId));
  }
  if (faltaContratoFirmadoUltimoValidado(flujo.contratos, flujo.documentos)) {
    push("CONTRATO_FIRMADO", ETIQUETA_FALTA_CONTRATO_FIRMADO_VALIDADO, hrefAltaTrabajador(relacionId));
  }
  for (const falta of faltas.alta) {
    push(falta.id, conPrefijoFalta(falta.etiqueta), hrefAltaTrabajador(relacionId, "alta"));
  }

  const siguiente = resolverSiguientePaso(flujo, esEstudio);
  const pasoYaCubierto =
    (siguiente.paso === "documentos" && faltas.documentos.length > 0) ||
    (siguiente.paso === "persona" && faltas.persona.length > 0) ||
    (siguiente.paso === "puesto" && faltas.puesto.length > 0) ||
    (siguiente.paso === "contratos" &&
      (faltas.contratos.length > 0 || faltaContratoFirmadoUltimoValidado(flujo.contratos, flujo.documentos))) ||
    (siguiente.paso === "alta" && faltas.alta.length > 0) ||
    (siguiente.rol === "alerta" &&
      (siguiente.etiqueta === ETIQUETA_FALTA_CONTRATO_FIRMADO_VALIDADO ||
        faltas.documentos.length > 0));

  if (siguiente.paso !== "listo" && !pasoYaCubierto) {
    const enlace = enlaceProcesoPendiente(relacionId, siguiente);
    if (enlace) push(`paso-${siguiente.paso}-${siguiente.etiqueta}`, conPrefijoFalta(enlace.etiqueta), enlace.href);
  }

  const confirmado = contratoConfirmado(flujo.contratos);
  for (const operativo of listarPendientesOperativos({
    entidadId: input.entidadId,
    relacionId,
    esEstudio,
    estado: input.estado,
    validacion: flujo.validacion,
    fechaIngreso: flujo.fechaIngreso,
    fechaCese: input.fechaCese ?? null,
    pension: flujo.pension,
    tRegistro: flujo.tRegistro,
    documentos: flujo.documentos,
    contratoCerrado: confirmado?.estado === "RECOGIDO" || confirmado?.estado === "COMPLETO",
    vidaLey: input.vidaLey,
    pdfAsistenciaMes: input.pdfAsistenciaMes,
    diasVacacionPeriodo: input.diasVacacionPeriodo,
    jornada: flujo.jornada,
    mes: input.mes,
    periodo: input.periodo,
    hoy: input.hoy,
    limite: input.limite,
  })) {
    // AFP / T-Registro ya salen de faltas.alta; aquí solo asistencia, vida ley, vacaciones, etc.
    if (/AFP|T-Registro/i.test(operativo.etiqueta) && faltas.alta.length > 0) continue;
    push(`op-${operativo.etiqueta}`, operativo.etiqueta, operativo.href);
  }

  return items;
}

/** Contrato confirmado de inicio más antiguo: el primer día en la empresa. */
export function contratoPrimeroFirmado(contratos: FlujoContrato[]): FlujoContrato | null {
  const confirmados = contratosFirmados(contratos);
  if (confirmados.length === 0) return null;
  return contratoDeInicioMasAntiguo(confirmados.map(conFechas))?.contrato ?? null;
}

function campoVacio(value: string | null | undefined): boolean {
  return !value?.trim();
}

function faltaSiVacio(id: string, etiqueta: string, value: string | null | undefined): FaltaPaso | null {
  return campoVacio(value) ? { id, etiqueta } : null;
}

export function faltasPorPaso(input: FlujoFichaInput): FaltasPasosAlta {
  const documentos = tiposDocumentosAltaRequeridos(input.recibeAsignacionFamiliar)
    .filter((tipo) => !documentoCargado(input.documentos, tipo))
    .map((tipo) => ({ id: tipo, etiqueta: TIPO_DOCUMENTO_LABEL[tipo] }));

  const persona = [
    faltaSiVacio("nombres", "Nombres", input.nombres),
    faltaSiVacio("apellido_paterno", "Apellido paterno", input.apellidoPaterno),
    faltaSiVacio("apellido_materno", "Apellido materno", input.apellidoMaterno),
    faltaSiVacio("fecha_nacimiento", "Fecha de nacimiento", input.fechaNacimiento),
    faltaSiVacio("celular", "Celular", input.celular),
    faltaSiVacio("correo", "Correo", input.correo),
    faltaSiVacio("region", "Región", input.region),
    faltaSiVacio("provincia", "Provincia", input.provincia),
    faltaSiVacio("distrito", "Distrito", input.distrito),
    faltaSiVacio("tipo_via", "Tipo de vía", input.tipoVia),
    faltaSiVacio("via_nombre", "Nombre de avenida, calle o jirón", input.viaNombre),
  ].filter((item): item is FaltaPaso => item !== null);

  const puesto = [
    faltaSiVacio("cargo", "Cargo", input.cargo),
    faltaSiVacio("jornada", "Jornada", input.jornada),
    horarioEstaCompleto(input.horario) ? null : { id: "horario", etiqueta: "Horario laboral" },
    faltaSiVacio("fecha_ingreso", "Fecha de ingreso a la empresa", input.fechaIngreso),
  ].filter((item): item is FaltaPaso => item !== null);

  const confirmado = contratoConfirmado(input.contratos);
  const borrador = contratoBorrador(input.contratos);
  const firmado = contratoTieneFirmado(borrador, input.documentos);
  const contratos: FaltaPaso[] = [];
  if (borrador && !confirmado) {
    if (!firmado) contratos.push({ id: "firmar", etiqueta: etiquetaSubirRespaldo(borrador?.jornada ?? input.jornada) });
    contratos.push({ id: "confirmar", etiqueta: "Confirmar datos del respaldo" });
  }

  const alta: FaltaPaso[] = [];
  if (!pensionAltaLista(input)) {
    alta.push({
      id: "afp",
      etiqueta: input.pension?.tipo === "AFP" ? "Completar alta AFP" : "AFP u ONP",
    });
  } else if (faltaCuspp(input.pension)) {
    alta.push({ id: "cuspp", etiqueta: "CUSPP" });
  }
  if (!tRegistroAltaLista(input)) {
    alta.push({ id: "t-registro", etiqueta: "Alta T-Registro" });
  }

  return { documentos, persona, puesto, contratos, alta };
}

export function estadoPasosAlta(input: FlujoFichaInput): Record<PasoAltaId, boolean> {
  const faltas = faltasPorPaso(input);
  return {
    documentos: faltas.documentos.length === 0,
    persona: faltas.persona.length === 0,
    puesto: faltas.puesto.length === 0,
    contratos: faltas.contratos.length === 0,
    alta: faltas.alta.length === 0,
  };
}

export function textoListaFaltas(etiquetas: string[]): string {
  if (etiquetas.length === 0) return "";
  if (etiquetas.length === 1) return etiquetas[0];
  if (etiquetas.length === 2) return `${etiquetas[0]} y ${etiquetas[1]}`;
  return `${etiquetas.slice(0, -1).join(", ")} y ${etiquetas[etiquetas.length - 1]}`;
}

/** Texto para pendientes: «Falta correo» / «Faltan correo y celular». */
export function etiquetaFaltaEspecifica(faltas: FaltaPaso[]): string {
  const nombres = faltas.map((item) => item.etiqueta.trim()).filter(Boolean);
  if (nombres.length === 0) return "Falta completar datos";
  const lista = nombres.map((nombre) => {
    if (/^[A-Z0-9ÁÉÍÓÚÜÑ.-]+$/.test(nombre)) return nombre;
    return nombre.charAt(0).toLowerCase() + nombre.slice(1);
  });
  if (lista.length === 1) return `Falta ${lista[0]}`;
  return `Faltan ${textoListaFaltas(lista)}`;
}

export function resolverSiguientePaso(input: FlujoFichaInput, esEstudio: boolean): SiguientePaso {
  const borrador = contratoBorrador(input.contratos);
  const confirmado = contratoConfirmado(input.contratos);
  const vigente = confirmado ?? contratoVigente(input.contratos);
  const firmado = contratoTieneFirmado(borrador ?? vigente, input.documentos);
  const pasos = estadoPasosAlta(input);
  const faltas = faltasPorPaso(input);

  if (!pasos.documentos) {
    return { paso: "documentos", tab: "documentos", etiqueta: etiquetaFaltaEspecifica(faltas.documentos), rol: "empresa" };
  }
  if (!pasos.persona) {
    return { paso: "persona", tab: "persona", etiqueta: etiquetaFaltaEspecifica(faltas.persona), rol: "empresa" };
  }
  if (!pasos.puesto) {
    return { paso: "puesto", tab: "puesto", etiqueta: etiquetaFaltaEspecifica(faltas.puesto), rol: "empresa" };
  }
  if (
    (vigente?.estado === "ELABORADO" || vigente?.estado === "PENDIENTE_DOCS") &&
    !vigente.datos_confirmados &&
    !firmado
  ) {
    const jornada = vigente.jornada ?? input.jornada;
    if (!solicitudRegistroAplica(jornada)) {
      return { paso: "contratos", tab: "contratos", etiqueta: etiquetaSubirRespaldo(jornada), rol: "empresa" };
    }
    return { paso: "contratos", tab: "contratos", etiqueta: "Presentar contrato al MTPE", rol: "empresa" };
  }
  if (borrador && vigente?.estado === "PRESENTADO_MTPE" && !firmado) {
    return { paso: "contratos", tab: "contratos", etiqueta: etiquetaSubirRespaldo(borrador?.jornada ?? vigente?.jornada ?? input.jornada), rol: "empresa" };
  }
  if (borrador && !firmado) {
    return { paso: "contratos", tab: "contratos", etiqueta: etiquetaSubirRespaldo(borrador?.jornada ?? vigente?.jornada ?? input.jornada), rol: "empresa" };
  }
  if (borrador && firmado) {
    return { paso: "contratos", tab: "contratos", etiqueta: "Validar contrato", rol: "empresa" };
  }
  if (input.validacion === "PENDIENTE") {
    return esEstudio
      ? { paso: "contratos", tab: "contratos", etiqueta: "Validar alta", rol: "estudio" }
      : { paso: "contratos", tab: "contratos", etiqueta: "En revisión del estudio", rol: "empresa" };
  }
  if (
    (vigente?.estado === "ELABORADO" || vigente?.estado === "PRESENTADO_MTPE") &&
    firmado &&
    vigente.datos_confirmados
  ) {
    return esEstudio
      ? { paso: "contratos", tab: "contratos", etiqueta: "Cerrar contrato (marcar recogido)", rol: "estudio" }
      : { paso: "contratos", tab: "contratos", etiqueta: "En revisión del estudio", rol: "empresa" };
  }
  if (faltas.alta.length > 0) {
    const detalle = etiquetaFaltaEspecifica(faltas.alta);
    return {
      paso: "alta",
      tab: "alta",
      etiqueta: esEstudio ? detalle : `En estudio: ${detalle.charAt(0).toLowerCase()}${detalle.slice(1)}`,
      rol: esEstudio ? "estudio" : "empresa",
    };
  }
  if (vigente?.estado === "RECOGIDO" || vigente?.estado === "COMPLETO" || !vigente) {
    if (faltaContratoFirmadoUltimoValidado(input.contratos, input.documentos)) {
      return {
        paso: "contratos",
        tab: "contratos",
        etiqueta: ETIQUETA_FALTA_CONTRATO_FIRMADO_VALIDADO,
        rol: "alerta",
      };
    }
    const alertaDocs = etiquetaAlertaDocumentos(input);
    if (alertaDocs) {
      return { paso: "documentos", tab: "documentos", etiqueta: alertaDocs, rol: "alerta" };
    }
    return { paso: "listo", tab: "contratos", etiqueta: vigente ? "Recogido" : "Ficha lista", rol: "hecho" };
  }
  return { paso: "contratos", tab: "contratos", etiqueta: "Revisar contrato", rol: "empresa" };
}

export function hrefFichaTrabajador(relacionId: string): string {
  return `/trabajadores/${relacionId}`;
}

export function hrefAltaTrabajador(relacionId: string, paso?: PasoAltaId): string {
  return `/contratos/${relacionId}?paso=${paso ?? "contratos"}`;
}

export function hrefPasoTrabajador(relacionId: string, tab: FlujoTab): string {
  if (tab === "contratos" || tab === "firma") return hrefAltaTrabajador(relacionId);
  if (tab === "documentos" || tab === "persona" || tab === "puesto") return hrefAltaTrabajador(relacionId, tab);
  if (esPasoAltaSistemas(tab)) return hrefAltaTrabajador(relacionId, "alta");
  return `/trabajadores/${relacionId}?tab=${tab}`;
}

export function hrefSiguientePaso(relacionId: string, siguiente: SiguientePaso): string {
  if (siguiente.paso === "listo") return hrefFichaTrabajador(relacionId);
  if (siguiente.paso === "alta" || esPasoAltaSistemas(siguiente.tab)) {
    return hrefAltaTrabajador(relacionId, "alta");
  }
  if (siguiente.paso === "contratos" || siguiente.tab === "contratos" || siguiente.tab === "firma") {
    return hrefAltaTrabajador(relacionId);
  }
  if (esTabFicha(siguiente.tab)) return hrefAltaTrabajador(relacionId, siguiente.tab);
  return hrefPasoTrabajador(relacionId, siguiente.tab);
}

export function hrefListaProceso(tab: FlujoTab, entidadId: string): string | null {
  if (tab === "vida-ley") return `/vida-ley?entidadId=${entidadId}`;
  if (tab === "asistencia") return `/asistencias?entidadId=${entidadId}`;
  if (tab === "vacaciones") return `/vacaciones?entidadId=${entidadId}`;
  if (tab === "contratos" || tab === "firma" || esPasoAltaSistemas(tab)) return `/contratos?entidadId=${entidadId}`;
  return null;
}

export function enlaceProcesoPendiente(relacionId: string, siguiente: SiguientePaso): EnlaceProceso | null {
  if (siguiente.paso === "listo") return null;
  return { href: hrefSiguientePaso(relacionId, siguiente), etiqueta: siguiente.etiqueta };
}

export function enlaceProcesoOperativo(input: {
  entidadId: string;
  relacionId?: string;
  esEstudio: boolean;
  estado: string;
  validacion: EstadoValidacionAltaPlanilla;
  fechaIngreso: string | null;
  fechaCese: string | null;
  pension?: FlujoPension | null;
  tRegistro?: FlujoTRegistro[];
  documentos?: FlujoDocumento[];
  contratoCerrado?: boolean;
  vidaLey: { estado?: string | null; fecha_fin?: string | null } | null;
  pdfAsistenciaMes: boolean;
  diasVacacionPeriodo: number;
  jornada?: string | null;
  mes: string;
  periodo: number;
  hoy: string;
  limite: string;
}): EnlaceProceso | null {
  if (input.estado !== "ACTIVA") return null;
  if (input.esEstudio && input.validacion !== "PENDIENTE") {
    const afiliacionCargada =
      input.pension !== undefined || input.tRegistro !== undefined || input.documentos !== undefined;
    const afiliacion = {
      pension: input.pension ?? null,
      tRegistro: input.tRegistro ?? [],
      documentos: input.documentos ?? [],
    };
    if (afiliacionCargada && input.contratoCerrado && input.relacionId && !pensionAltaLista(afiliacion)) {
      return { href: hrefAltaTrabajador(input.relacionId, "alta"), etiqueta: "Dar de alta AFP y T-Registro" };
    }
    if (afiliacionCargada && input.contratoCerrado && input.relacionId && !tRegistroAltaLista(afiliacion)) {
      return { href: hrefAltaTrabajador(input.relacionId, "alta"), etiqueta: "Dar de alta T-Registro" };
    }
    if (!afiliacionCargada || altasAfiliacionListas(afiliacion)) {
      const etapa = resolverEtapaVidaLey(input.vidaLey, { hoy: input.hoy, limite: input.limite });
      if (etapa.pendiente) {
        return { href: `/vida-ley?entidadId=${input.entidadId}`, etiqueta: etapa.etiqueta };
      }
    }
  }
  if (trabajadorActivoEnMes(input.mes, input.fechaIngreso, input.fechaCese) && !input.pdfAsistenciaMes) {
    return { href: `/asistencias?entidadId=${input.entidadId}`, etiqueta: "Falta PDF firmado del mes" };
  }
  if (tieneDerechoVacaciones(input.fechaIngreso)) {
    const saldo = saldoVacaciones(input.diasVacacionPeriodo, diasVacacionesPorJornada(input.jornada));
    if (saldo > 0) {
      return {
        href: `/vacaciones?entidadId=${input.entidadId}`,
        etiqueta:
          input.diasVacacionPeriodo === 0
            ? `Sin vacaciones registradas en ${input.periodo}`
            : `Quedan ${saldo} día${saldo === 1 ? "" : "s"} de goce en ${input.periodo}`,
      };
    }
  }
  return null;
}

export const HORIZONTE_VENCIMIENTO_DIAS = 30;

export const ETAPAS_CONTRATO = [
  "alta",
  "generar",
  "mtpe",
  "firmar",
  "confirmar",
  "validar",
  "recoger",
  "afp",
  "t-registro",
  "vence",
  "revisar",
  "listo",
] as const;

export type EtapaContratoId = (typeof ETAPAS_CONTRATO)[number];

export type EtapaContrato = {
  id: EtapaContratoId;
  etiqueta: string;
  tab: FlujoTab;
  rol: SiguientePaso["rol"];
  pendiente: boolean;
};

export const ETAPA_CONTRATO_FILTRO_LABEL: Record<EtapaContratoId | "pendientes", string> = {
  pendientes: "Pendientes",
  alta: "Alta incompleta",
  generar: "Generar",
  mtpe: "Presentar al MTPE",
  firmar: "Subir firmado",
  confirmar: "Validar contrato",
  validar: "Validar alta",
  recoger: "Cerrar contrato",
  afp: "Dar de alta",
  "t-registro": "Alta T-Registro",
  vence: "Por vencer",
  revisar: "Revisar",
  listo: "Recogido",
};

export function parseEtapaContratoFiltro(value: string | undefined): EtapaContratoId | "pendientes" | "todos" {
  if (value === "pendientes") return "pendientes";
  return ETAPAS_CONTRATO.some((etapa) => etapa === value) ? (value as EtapaContratoId) : "todos";
}

export function resolverEtapaContrato(
  trabajador: Parameters<typeof flujoDesdeTrabajador>[0],
  esEstudio: boolean,
  opts?: { hoy?: string; limite?: string },
): EtapaContrato {
  const flujo = flujoDesdeTrabajador(trabajador);
  const pasos = estadoPasosAlta(flujo);
  const faltas = faltasPorPaso(flujo);
  const borrador = contratoBorrador(flujo.contratos);
  const confirmado = contratoConfirmado(flujo.contratos);
  const vigente = confirmado ?? contratoVigente(flujo.contratos);
  const firmado = contratoTieneFirmado(borrador ?? vigente, flujo.documentos);

  if (!pasos.documentos) {
    return {
      id: "alta",
      etiqueta: etiquetaFaltaEspecifica(faltas.documentos),
      tab: "documentos",
      rol: "empresa",
      pendiente: true,
    };
  }
  if (!pasos.persona) {
    return {
      id: "alta",
      etiqueta: etiquetaFaltaEspecifica(faltas.persona),
      tab: "persona",
      rol: "empresa",
      pendiente: true,
    };
  }
  if (!pasos.puesto) {
    return {
      id: "alta",
      etiqueta: etiquetaFaltaEspecifica(faltas.puesto),
      tab: "puesto",
      rol: "empresa",
      pendiente: true,
    };
  }
  if (
    (vigente?.estado === "ELABORADO" || vigente?.estado === "PENDIENTE_DOCS") &&
    !vigente.datos_confirmados &&
    !firmado
  ) {
    const jornada = vigente.jornada ?? flujo.jornada;
    if (!solicitudRegistroAplica(jornada)) {
      return { id: "firmar", etiqueta: etiquetaFaltaRespaldo(jornada), tab: "contratos", rol: "empresa", pendiente: true };
    }
    return { id: "mtpe", etiqueta: "Falta presentar el contrato al MTPE", tab: "contratos", rol: "empresa", pendiente: true };
  }
  if (borrador && vigente?.estado === "PRESENTADO_MTPE" && !firmado) {
    return { id: "firmar", etiqueta: etiquetaFaltaRespaldo(borrador?.jornada ?? vigente?.jornada ?? flujo.jornada), tab: "contratos", rol: "empresa", pendiente: true };
  }
  if (borrador && !firmado) {
    return { id: "firmar", etiqueta: etiquetaFaltaRespaldo(borrador?.jornada ?? vigente?.jornada ?? flujo.jornada), tab: "contratos", rol: "empresa", pendiente: true };
  }
  if (borrador && firmado) {
    return { id: "confirmar", etiqueta: "Falta validar el contrato", tab: "contratos", rol: "empresa", pendiente: true };
  }
  if (flujo.validacion === "PENDIENTE") {
    return esEstudio
      ? { id: "validar", etiqueta: "Alta pendiente de validación", tab: "contratos", rol: "estudio", pendiente: true }
      : { id: "validar", etiqueta: "Contrato en revisión del estudio", tab: "contratos", rol: "empresa", pendiente: true };
  }
  if (
    (vigente?.estado === "ELABORADO" || vigente?.estado === "PRESENTADO_MTPE") &&
    firmado &&
    vigente.datos_confirmados
  ) {
    return esEstudio
      ? { id: "recoger", etiqueta: "Contrato validado: falta cerrar el proceso", tab: "contratos", rol: "estudio", pendiente: true }
      : { id: "recoger", etiqueta: "Contrato en revisión del estudio", tab: "contratos", rol: "empresa", pendiente: true };
  }
  if (faltas.alta.length > 0) {
    const detalle = etiquetaFaltaEspecifica(faltas.alta);
    return {
      id: !pensionAltaLista(flujo) || faltaCuspp(flujo.pension) ? "afp" : "t-registro",
      etiqueta: esEstudio ? detalle : `En estudio: ${detalle.charAt(0).toLowerCase()}${detalle.slice(1)}`,
      tab: "alta",
      rol: esEstudio ? "estudio" : "empresa",
      pendiente: true,
    };
  }

  const hoy = opts?.hoy ?? new Date().toISOString().slice(0, 10);
  if (vigente?.fecha_fin && opts?.limite && vigente.fecha_fin <= opts.limite && vigente.estado !== "BAJA") {
    return {
      id: "vence",
      etiqueta: vigente.fecha_fin < hoy ? `Contrato vencido el ${vigente.fecha_fin}` : `Contrato vence el ${vigente.fecha_fin}`,
      tab: "contratos",
      rol: "empresa",
      pendiente: true,
    };
  }
  if (vigente && vigente.estado !== "RECOGIDO" && vigente.estado !== "COMPLETO") {
    return {
      id: "revisar",
      etiqueta: `Contrato: ${ESTADO_CONTRATO_LABEL[vigente.estado]}`,
      tab: "contratos",
      rol: "empresa",
      pendiente: true,
    };
  }
  if (faltaContratoFirmadoUltimoValidado(flujo.contratos, flujo.documentos)) {
    return {
      id: "firmar",
      etiqueta: ETIQUETA_FALTA_CONTRATO_FIRMADO_VALIDADO,
      tab: "contratos",
      rol: "alerta",
      pendiente: true,
    };
  }
  const alertaDocs = etiquetaAlertaDocumentos(flujo);
  if (alertaDocs) {
    return { id: "alta", etiqueta: alertaDocs, tab: "documentos", rol: "alerta", pendiente: true };
  }
  return { id: "listo", etiqueta: vigente ? "Recogido" : "Sin contrato registrado", tab: "contratos", rol: "hecho", pendiente: false };
}

export function claseBadgePaso(rol: SiguientePaso["rol"]): string {
  if (rol === "alerta") return "bg-amber-100 text-amber-950 ring-1 ring-amber-400";
  if (rol === "estudio") return "bg-amber-100 text-amber-950";
  if (rol === "hecho") return "bg-emerald-100 text-emerald-950";
  return "bg-sky-100 text-sky-950";
}

export function flujoDesdeTrabajador(input: {
  cargo: string | null;
  clasificacion?: string | null;
  jornada?: string | null;
  horario: string | null;
  fecha_ingreso?: string | null;
  recibe_asignacion_familiar?: boolean | null;
  persona: {
    nombres: string;
    apellido_paterno?: string | null;
    apellido_materno?: string | null;
    fecha_nacimiento?: string | null;
    celular?: string | null;
    correo?: string | null;
    direccion: string | null;
    tipo_via?: string | null;
    via_nombre?: string | null;
    region?: string | null;
    provincia?: string | null;
    distrito?: string | null;
  };
  validacion: EstadoValidacionAltaPlanilla;
  contratos: FlujoContrato[];
  documentos: FlujoDocumento[];
  pension?: FlujoPension | null;
  tRegistro?: FlujoTRegistro[];
}): FlujoFichaInput {
  return {
    nombres: input.persona.nombres,
    apellidoPaterno: input.persona.apellido_paterno ?? null,
    apellidoMaterno: input.persona.apellido_materno ?? null,
    fechaNacimiento: input.persona.fecha_nacimiento ?? null,
    celular: input.persona.celular ?? null,
    correo: input.persona.correo ?? null,
    direccion: input.persona.direccion,
    tipoVia: input.persona.tipo_via ?? null,
    viaNombre: input.persona.via_nombre ?? null,
    region: input.persona.region ?? null,
    provincia: input.persona.provincia ?? null,
    distrito: input.persona.distrito ?? null,
    cargo: input.cargo,
    clasificacion: input.clasificacion ?? null,
    jornada: input.jornada ?? null,
    horario: input.horario,
    fechaIngreso: input.fecha_ingreso ?? null,
    recibeAsignacionFamiliar: input.recibe_asignacion_familiar ?? null,
    validacion: input.validacion,
    contratos: input.contratos,
    documentos: input.documentos,
    pension: input.pension ?? null,
    tRegistro: input.tRegistro ?? [],
  };
}
