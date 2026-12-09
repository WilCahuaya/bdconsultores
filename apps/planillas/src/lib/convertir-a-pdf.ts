import { errorArchivoDocumento, extensionDocumento, DOCUMENTO_MAX_BYTES, DOCUMENTO_MAX_ETIQUETA } from "@/lib/documento-storage";
import { excelComoPdf } from "@/lib/excel-a-pdf";

const A4_ANCHO = 595.28;
const A4_ALTO = 841.89;
const MARGEN = 40;
const TAMANO = 11;
const INTERLINEADO = 15;
const MAX_LADO = 3500;
const MAX_FILAS_EXCEL = 3000;

const IMAGENES = new Set(["jpg", "png", "webp", "gif", "bmp", "tif", "tiff", "avif", "heic", "heif"]);

export async function archivoParaGuardar(file: File): Promise<{ file?: File; error?: string }> {
  const invalid = errorArchivoDocumento(file);
  if (invalid) return { error: invalid };
  try {
    const pdf = await convertirAPdf(file);
    if (pdf.size > DOCUMENTO_MAX_BYTES) return { error: `El PDF resultante supera ${DOCUMENTO_MAX_ETIQUETA}.` };
    return { file: pdf };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("No se pudo")) return { error: message };
    return { error: "No se pudo convertir el archivo a PDF." };
  }
}

async function convertirAPdf(file: File): Promise<File> {
  const ext = extensionDocumento(file.name);
  if (ext === "pdf" || file.type === "application/pdf") {
    if (file.type === "application/pdf" && file.name.toLowerCase().endsWith(".pdf")) return file;
    return new File([file], nombrePdf(file.name), { type: "application/pdf" });
  }
  if (ext === "doc") throw new Error("No se pudo convertir el Word antiguo. Guárdelo como .docx.");
  const bytes =
    ext && (IMAGENES.has(ext) || file.type.startsWith("image/"))
      ? await imagenArchivoAPdf(file)
      : ext === "docx"
        ? await docxAPdf(await file.arrayBuffer())
        : ext === "xlsx"
          ? await excelComoPdf(await file.arrayBuffer())
          : ext === "xls"
            ? await excelAPdf(await file.arrayBuffer())
          : null;
  if (!bytes) throw new Error("No se pudo convertir el archivo a PDF.");
  return archivoPdf(bytes, nombrePdf(file.name));
}

/** Los datos rellenados van en cuadros de texto. El capturador no dibuja el texto dentro de un SVG. */
function mostrarTextoDeCuadros(raiz: ParentNode) {
  for (const caja of raiz.querySelectorAll("foreignObject")) {
    const svg = caja.ownerSVGElement;
    if (!svg || caja.childNodes.length === 0) continue;
    const capa = document.createElement("div");
    capa.style.cssText = svg.getAttribute("style") ?? "";
    capa.style.zIndex = "5";
    capa.style.overflow = "hidden";
    capa.style.color = "#000";
    capa.style.whiteSpace = "pre";
    while (caja.firstChild) capa.appendChild(caja.firstChild);
    svg.replaceWith(capa);
  }
}

function nombrePdf(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "").trim();
  return `${base || "documento"}.pdf`;
}

function copiaBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  return copia;
}

function archivoPdf(bytes: Uint8Array, nombre: string): File {
  return new File([copiaBytes(bytes)], nombre, { type: "application/pdf" });
}

export async function girarPaginasPdf(bytes: ArrayBuffer, grados: number): Promise<Uint8Array<ArrayBuffer>> {
  const { PDFDocument, degrees } = await import("pdf-lib");
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const delta = ((grados % 360) + 360) % 360;
  for (const page of doc.getPages()) {
    const actual = page.getRotation().angle;
    page.setRotation(degrees((actual + delta) % 360));
  }
  return copiaBytes(await doc.save());
}

export async function contarPaginasPdf(file: File): Promise<number> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  return doc.getPageCount();
}

/** Índices desde 0, en el orden elegido. Si son todas, devuelve el mismo archivo. */
export async function pdfSoloPaginas(file: File, indices: number[]): Promise<File> {
  const { PDFDocument } = await import("pdf-lib");
  const origen = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const total = origen.getPageCount();
  const validos = [...new Set(indices)].filter((indice) => indice >= 0 && indice < total).sort((a, b) => a - b);
  if (validos.length === 0) throw new Error("Elija al menos una página.");
  if (validos.length === total) return file;
  const destino = await PDFDocument.create();
  const copiadas = await destino.copyPages(origen, validos);
  for (const pagina of copiadas) destino.addPage(pagina);
  return archivoPdf(await destino.save(), nombrePdf(file.name));
}

async function imagenArchivoAPdf(file: File): Promise<Uint8Array> {
  const dibujo = await archivoAJpeg(file);
  const pdf = await import("pdf-lib").then((mod) => mod.PDFDocument.create());
  const image = await pdf.embedJpg(dibujo.jpeg);
  const apaisado = dibujo.ancho > dibujo.alto;
  const ancho = apaisado ? A4_ALTO : A4_ANCHO;
  const alto = apaisado ? A4_ANCHO : A4_ALTO;
  const maxAncho = ancho - MARGEN * 2;
  const maxAlto = alto - MARGEN * 2;
  const escala = Math.min(maxAncho / image.width, maxAlto / image.height);
  const w = image.width * escala;
  const h = image.height * escala;
  const page = pdf.addPage([ancho, alto]);
  page.drawImage(image, { x: (ancho - w) / 2, y: (alto - h) / 2, width: w, height: h });
  return pdf.save();
}

async function archivoAJpeg(file: File): Promise<{ jpeg: Uint8Array; ancho: number; alto: number }> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("No se pudo leer la imagen.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("No se pudo leer la imagen. Use JPG, PNG o WEBP.");
  }
  try {
    return bitmapAJpeg(bitmap);
  } finally {
    bitmap.close();
  }
}

function bitmapAJpeg(bitmap: ImageBitmap): Promise<{ jpeg: Uint8Array; ancho: number; alto: number }> {
  const escala = Math.min(1, MAX_LADO / Math.max(bitmap.width, bitmap.height));
  const ancho = Math.max(1, Math.round(bitmap.width * escala));
  const alto = Math.max(1, Math.round(bitmap.height * escala));
  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("No se pudo leer la imagen."));
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, ancho, alto);
  ctx.drawImage(bitmap, 0, 0, ancho, alto);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error("No se pudo leer la imagen."));
          return;
        }
        resolve({ jpeg: new Uint8Array(await blob.arrayBuffer()), ancho, alto });
      },
      "image/jpeg",
      0.9,
    );
  });
}

async function docxAPdf(buffer: ArrayBuffer): Promise<Uint8Array> {
  if (typeof document === "undefined") throw new Error("No se pudo convertir el Word.");
  const { renderAsync } = await import("docx-preview");
  const { default: html2canvas } = await import("html2canvas");
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-10000px;top:0;background:#ffffff;pointer-events:none;";
  document.body.appendChild(host);
  try {
    await renderAsync(buffer, host, host, {
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      breakPages: true,
      useBase64URL: true,
      renderHeaders: true,
      renderFooters: true,
      ignoreLastRenderedPageBreak: false,
    });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))));
    mostrarTextoDeCuadros(host);
    const paginas = [...host.querySelectorAll("section.docx")] as HTMLElement[];
    if (paginas.length === 0) throw new Error("No se pudo convertir el Word. El archivo no tiene contenido.");
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    for (const pagina of paginas) {
      pagina.style.boxShadow = "none";
      pagina.style.margin = "0";
      const canvas = await html2canvas(pagina, {
        scale: 2,
        backgroundColor: "#ffffff",
        useCORS: true,
        logging: false,
      });
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
      if (!png) throw new Error("No se pudo convertir el Word.");
      const image = await pdf.embedPng(new Uint8Array(await png.arrayBuffer()));
      const ancho = (Math.max(pagina.offsetWidth, 1) * 72) / 96;
      const alto = (Math.max(pagina.offsetHeight, 1) * 72) / 96;
      const page = pdf.addPage([ancho, alto]);
      page.drawImage(image, { x: 0, y: 0, width: ancho, height: alto });
    }
    return pdf.save();
  } finally {
    host.remove();
  }
}

async function excelAPdf(buffer: ArrayBuffer): Promise<Uint8Array> {
  const { valorExcelATextoDDMMYYYY } = await import("@inventario/types");
  const XLSX = await import("xlsx-js-style");
  const libro = XLSX.read(buffer, { type: "array", cellDates: true });
  const bloques: Bloque[] = [];
  let filas = 0;
  for (const nombre of libro.SheetNames) {
    const hoja = libro.Sheets[nombre];
    if (!hoja) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(hoja, {
      header: 1,
      raw: false,
      dateNF: "dd/mm/yyyy",
      defval: "",
    });
    const utiles = rows.filter((row) => row.some((celda) => valorExcelATextoDDMMYYYY(celda)));
    if (utiles.length === 0) continue;
    bloques.push({ tipo: "titulo", texto: nombre });
    for (const row of utiles) {
      if (filas >= MAX_FILAS_EXCEL) {
        bloques.push({ tipo: "texto", texto: "Hay más filas en el Excel. Este PDF muestra las primeras 3000." });
        return bloquesAPdf(bloques);
      }
      filas += 1;
      bloques.push({
        tipo: "texto",
        texto: row.map((celda) => valorExcelATextoDDMMYYYY(celda)).filter(Boolean).join("  ·  "),
      });
    }
  }
  if (bloques.length === 0) throw new Error("No se pudo convertir el Excel. La hoja está vacía.");
  return bloquesAPdf(bloques);
}

type Bloque = { tipo: "titulo" | "texto" | "imagen"; texto?: string; bytes?: Uint8Array; mime?: string };

async function bloquesAPdf(bloques: Bloque[]): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([A4_ANCHO, A4_ALTO]);
  let y = A4_ALTO - MARGEN;
  const anchoTexto = A4_ANCHO - MARGEN * 2;

  const nuevaPagina = () => {
    page = pdf.addPage([A4_ANCHO, A4_ALTO]);
    y = A4_ALTO - MARGEN;
  };
  const asegurar = (alto: number) => {
    if (y - alto < MARGEN) nuevaPagina();
  };
  const escribir = (texto: string, fuente: typeof normal, tamano: number) => {
    const lineas = partirLineas(winAnsi(texto), (linea) => fuente.widthOfTextAtSize(linea, tamano), anchoTexto);
    for (const linea of lineas) {
      asegurar(INTERLINEADO);
      page.drawText(linea, { x: MARGEN, y: y - tamano, size: tamano, font: fuente });
      y -= INTERLINEADO;
    }
    y -= 4;
  };

  for (const bloque of bloques) {
    if (bloque.tipo === "imagen" && bloque.bytes && bloque.mime) {
      const jpeg = await bytesImagenAJpeg(bloque.bytes, bloque.mime);
      if (!jpeg) continue;
      const image = await pdf.embedJpg(jpeg.bytes);
      const maxAlto = A4_ALTO - MARGEN * 2;
      const escala = Math.min(anchoTexto / image.width, maxAlto / image.height);
      const w = image.width * escala;
      const h = image.height * escala;
      asegurar(h + 8);
      page.drawImage(image, { x: MARGEN, y: y - h, width: w, height: h });
      y -= h + 8;
      continue;
    }
    if (!bloque.texto) continue;
    escribir(bloque.texto, bloque.tipo === "titulo" ? negrita : normal, bloque.tipo === "titulo" ? 13 : TAMANO);
  }
  return pdf.save();
}

async function bytesImagenAJpeg(bytes: Uint8Array, mime: string): Promise<{ bytes: Uint8Array } | null> {
  if (mime === "image/jpeg" || mime === "image/jpg") return { bytes };
  try {
    const blob = new Blob([copiaBytes(bytes)], { type: mime });
    const bitmap = await createImageBitmap(blob);
    try {
      const jpeg = await bitmapAJpeg(bitmap);
      return { bytes: jpeg.jpeg };
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

function winAnsi(texto: string): string {
  return texto
    .replace(/\u2013|\u2014/g, "-")
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/[^\u0000-\u00ff]/g, "?");
}

function partirLineas(texto: string, anchoDe: (linea: string) => number, maximo: number): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [];
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of palabras) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (anchoDe(prueba) <= maximo) {
      actual = prueba;
      continue;
    }
    if (actual) lineas.push(actual);
    actual = anchoDe(palabra) <= maximo ? palabra : partirPalabra(palabra, anchoDe, maximo).join("\n");
    if (actual.includes("\n")) {
      const trozos = actual.split("\n");
      lineas.push(...trozos.slice(0, -1));
      actual = trozos[trozos.length - 1] ?? "";
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

function partirPalabra(palabra: string, anchoDe: (linea: string) => number, maximo: number): string[] {
  const trozos: string[] = [];
  let actual = "";
  for (const char of palabra) {
    const prueba = actual + char;
    if (anchoDe(prueba) <= maximo) {
      actual = prueba;
      continue;
    }
    if (actual) trozos.push(actual);
    actual = char;
  }
  if (actual) trozos.push(actual);
  return trozos.length > 0 ? trozos : [palabra];
}
