import { personaNombreArchivo, prefijoNumeroArchivo, tokenNombreArchivo } from "@/lib/nombre-archivo";

export const DOCUMENTOS_PLANILLAS_BUCKET = "documentos-planillas";

export const DOCUMENTO_ACCEPT = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/bmp",
  "image/tiff",
  "image/avif",
  "image/heic",
  "image/heif",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".bmp",
  ".tif",
  ".tiff",
  ".avif",
  ".heic",
  ".heif",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
].join(",");

export const DOCUMENTO_MAX_BYTES = 100 * 1024 * 1024;
export const DOCUMENTO_MAX_ETIQUETA = "100 MB";
export const DOCUMENTO_AYUDA = `PDF, Word, Excel o imagen. Se guarda como PDF. Máximo ${DOCUMENTO_MAX_ETIQUETA}.`;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const EXTENSIONES_GUARDADAS = new Set(["pdf", "jpg", "jpeg", "png", "webp"]);
const EXTENSIONES_ENTRADA = new Set([
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "bmp",
  "tif",
  "tiff",
  "avif",
  "heic",
  "heif",
  "doc",
  "docx",
  "xls",
  "xlsx",
]);

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function extensionDocumento(fileName: string): string | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (!EXTENSIONES_ENTRADA.has(ext)) return null;
  return ext === "jpeg" ? "jpg" : ext;
}

export function pathDocumento(entidadId: string, relacionId: string, documentoId: string, ext: string): string {
  return `${entidadId}/${relacionId}/${documentoId}.${ext}`;
}

export function pathSolicitudRegistro(entidadId: string, solicitudId: string, ext: string): string {
  return `${entidadId}/solicitudes/${solicitudId}.${ext}`;
}

export type ArchivoVidaLeyLote = "constancia" | "factura";

export function pathVidaLeyComprobanteEmpresa(entidadId: string, ext: string): string {
  return `${entidadId}/vida-ley/comprobante-empresa.${ext}`;
}

export function pathPerteneceAComprobanteEmpresa(entidadId: string, path: string): boolean {
  if (!isUuid(entidadId)) return false;
  const prefix = `${entidadId}/vida-ley/comprobante-empresa.`;
  if (!path.startsWith(prefix)) return false;
  const ext = path.slice(prefix.length).toLowerCase();
  return EXTENSIONES_GUARDADAS.has(ext) && !ext.includes("/");
}

export function pathVidaLeyLote(
  entidadId: string,
  loteId: string,
  tipo: ArchivoVidaLeyLote,
  ext: string,
): string {
  return `${entidadId}/vida-ley/${loteId}/${tipo}.${ext}`;
}

export function pathPerteneceAVidaLeyLote(
  entidadId: string,
  loteId: string,
  tipo: ArchivoVidaLeyLote,
  path: string,
): boolean {
  if (!isUuid(entidadId) || !isUuid(loteId)) return false;
  const prefix = `${entidadId}/vida-ley/${loteId}/${tipo}.`;
  if (!path.startsWith(prefix)) return false;
  const ext = path.slice(prefix.length).toLowerCase();
  return EXTENSIONES_GUARDADAS.has(ext) && !ext.includes("/");
}

export function pathPerteneceASolicitud(entidadId: string, solicitudId: string, path: string): boolean {
  if (!isUuid(entidadId) || !isUuid(solicitudId)) return false;
  const prefix = `${entidadId}/solicitudes/${solicitudId}.`;
  if (!path.startsWith(prefix)) return false;
  const ext = path.slice(prefix.length).toLowerCase();
  return EXTENSIONES_GUARDADAS.has(ext) && !ext.includes("/");
}

export function pathDocumentoValido(entidadId: string, relacionId: string, path: string): boolean {
  if (!isUuid(entidadId) || !isUuid(relacionId)) return false;
  const prefix = `${entidadId}/${relacionId}/`;
  if (!path.startsWith(prefix)) return false;
  const rest = path.slice(prefix.length);
  const [id, ext] = rest.split(".");
  return Boolean(id && isUuid(id) && ext && EXTENSIONES_GUARDADAS.has(ext));
}

export function pathPerteneceAlDocumento(
  entidadId: string,
  relacionId: string,
  documentoId: string,
  path: string,
): boolean {
  if (!isUuid(documentoId) || !pathDocumentoValido(entidadId, relacionId, path)) return false;
  return path.startsWith(`${entidadId}/${relacionId}/${documentoId}.`);
}

export function nombreDescargaDocumento(
  tipoLabel: string,
  path: string,
  opts?: { numero?: number | null; nombres?: string; apellidoPaterno?: string | null },
): string {
  const ext = path.split(".").pop()?.toLowerCase() || "pdf";
  const tipo = tokenNombreArchivo(tipoLabel) || "DOCUMENTO";
  const persona = opts?.nombres ? personaNombreArchivo(opts.nombres, opts.apellidoPaterno) : "";
  const cuerpo = [tipo, persona].filter(Boolean).join(" - ");
  return `${prefijoNumeroArchivo(opts?.numero)}${cuerpo}.${ext}`;
}

export function errorArchivoDocumento(file: File): string | null {
  if (file.size > DOCUMENTO_MAX_BYTES) return `El archivo no puede superar ${DOCUMENTO_MAX_ETIQUETA}.`;
  if (!extensionDocumento(file.name)) return "Solo se admiten PDF, Word, Excel o imagen.";
  return null;
}
