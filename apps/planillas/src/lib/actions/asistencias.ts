"use server";

import { revalidatePath } from "next/cache";
import type { EstadoDocumentoPlanilla, TipoDocumentoPlanilla } from "@inventario/types";
import { getEntidadPlanillas } from "@/lib/actions/entidades";
import { getTrabajador, listTrabajadores, type TrabajadorListItem } from "@/lib/actions/trabajadores";
import { puedeEditarFichaLaboral, requirePlanillasProfile } from "@/lib/auth/access";
import { nombreCompleto } from "@/lib/planillas-labels";
import {
  diasIsoDelMes,
  esMesAsistencia,
  feriadosValidosDelMes,
  horarioAsistenciaDelMes,
  horarioContratoEnFecha,
  trabajadorActivoEnMes,
  type ContratoHorarioMes,
  type RangoFecha,
} from "@/lib/horario-asistencia";
import type { AsistenciaExcelEmpresa, AsistenciaExcelTrabajador } from "@/lib/asistencia-excel";
import { planillasDb } from "@/lib/supabase/planillas";

function aFilaExcel(
  t: TrabajadorListItem,
  mes: string,
  contratos: ContratoHorarioMes[],
): AsistenciaExcelTrabajador {
  return {
    relacionId: t.id,
    numero: t.numero,
    nombres: t.persona.nombres,
    apellidoPaterno: t.persona.apellido_paterno,
    nombre: nombreCompleto(t.persona),
    dni: t.persona.dni,
    horario: horarioAsistenciaDelMes(mes, contratos, t.horario),
    horarioEnFecha: (iso) => horarioContratoEnFecha(iso, contratos) ?? t.horario,
    fechaIngreso: t.fecha_ingreso,
    fechaCese: t.fecha_cese,
  };
}

async function leerFeriadosMes(entidadId: string, mes: string): Promise<string[]> {
  const db = await planillasDb();
  const { data, error } = await db
    .from("feriados_mes")
    .select("fechas")
    .eq("entidad_id", entidadId)
    .eq("mes", mes)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return feriadosValidosDelMes(mes, (data?.fechas ?? []) as string[]);
}

export async function listInsumosHorasAsistencia(
  entidadId: string,
  mes: string,
): Promise<{
  contratos: (ContratoHorarioMes & { relacionId: string })[];
  vacaciones: (RangoFecha & { relacionId: string })[];
}> {
  await requirePlanillasProfile();
  const dias = diasIsoDelMes(mes);
  const inicio = dias[0];
  const fin = dias[dias.length - 1];
  if (!esMesAsistencia(mes) || !inicio || !fin) return { contratos: [], vacaciones: [] };
  const empresa = await getEntidadPlanillas(entidadId);
  if (!empresa) return { contratos: [], vacaciones: [] };
  const db = await planillasDb();
  const [contratosRes, vacacionesRes] = await Promise.all([
    db
      .from("contratos")
      .select("relacion_id, horario, fecha_inicio, fecha_fin, version, datos_confirmados")
      .eq("entidad_id", entidadId)
      .neq("estado", "BAJA"),
    db
      .from("vacaciones")
      .select("relacion_id, fecha_inicio, fecha_fin")
      .eq("entidad_id", entidadId)
      .lte("fecha_inicio", fin)
      .gte("fecha_fin", inicio),
  ]);
  if (contratosRes.error) throw new Error(contratosRes.error.message);
  if (vacacionesRes.error) throw new Error(vacacionesRes.error.message);
  return {
    contratos: (contratosRes.data ?? []).map((row) => ({
      relacionId: String(row.relacion_id),
      horario: (row.horario as string | null) ?? null,
      inicio: (row.fecha_inicio as string | null) ?? null,
      fin: (row.fecha_fin as string | null) ?? null,
      version: Number(row.version) || 0,
      confirmado: Boolean(row.datos_confirmados),
    })),
    vacaciones: (vacacionesRes.data ?? []).map((row) => ({
      relacionId: String(row.relacion_id),
      inicio: String(row.fecha_inicio),
      fin: String(row.fecha_fin),
    })),
  };
}

export async function listarFeriadosMes(entidadId: string, mes: string): Promise<string[]> {
  await requirePlanillasProfile();
  if (!esMesAsistencia(mes)) return [];
  const empresa = await getEntidadPlanillas(entidadId);
  if (!empresa) return [];
  return leerFeriadosMes(entidadId, mes);
}

export async function guardarFeriadosMes(
  entidadId: string,
  mes: string,
  fechas: string[],
): Promise<{ error?: string }> {
  const profile = await requirePlanillasProfile();
  if (!puedeEditarFichaLaboral(profile)) return { error: "No tiene permiso para guardar feriados." };
  if (!esMesAsistencia(mes)) return { error: "Indique el mes (AAAA-MM)." };
  const empresa = await getEntidadPlanillas(entidadId);
  if (!empresa) return { error: "Empresa no encontrada." };
  const validas = feriadosValidosDelMes(mes, fechas);
  const db = await planillasDb();
  const { error } = await db.from("feriados_mes").upsert(
    { entidad_id: entidadId, mes, fechas: validas },
    { onConflict: "entidad_id,mes" },
  );
  if (error) return { error: error.message };
  revalidatePath("/asistencias");
  return {};
}

export async function datosAsistenciaEmpresa(
  entidadId: string,
  mes: string,
): Promise<{
  error?: string;
  empresa?: AsistenciaExcelEmpresa;
  trabajadores?: AsistenciaExcelTrabajador[];
  feriados?: string[];
}> {
  const profile = await requirePlanillasProfile();
  if (!puedeEditarFichaLaboral(profile)) return { error: "No tiene permiso para generar asistencia." };
  if (!esMesAsistencia(mes)) return { error: "Indique el mes (AAAA-MM)." };
  const empresa = await getEntidadPlanillas(entidadId);
  if (!empresa) return { error: "Empresa no encontrada." };
  const trabajadores = await listTrabajadores(entidadId);
  const db = await planillasDb();
  const ids = trabajadores.map((t) => t.id);
  const { data: contratos, error } = ids.length
    ? await db
        .from("contratos")
        .select("relacion_id, horario, fecha_inicio, fecha_fin, version, datos_confirmados")
        .in("relacion_id", ids)
        .neq("estado", "BAJA")
    : { data: [], error: null };
  if (error) return { error: error.message };
  const porRelacion = new Map<string, ContratoHorarioMes[]>();
  for (const row of contratos ?? []) {
    const lista = porRelacion.get(row.relacion_id) ?? [];
    lista.push({
      horario: row.horario,
      inicio: row.fecha_inicio,
      fin: row.fecha_fin,
      version: Number(row.version) || 0,
      confirmado: Boolean(row.datos_confirmados),
    });
    porRelacion.set(row.relacion_id, lista);
  }
  const filas = trabajadores
    .filter((t) => trabajadorActivoEnMes(mes, t.fecha_ingreso, t.fecha_cese))
    .map((t) => aFilaExcel(t, mes, porRelacion.get(t.id) ?? []))
    .sort((a, b) => {
      const an = a.numero ?? Number.MAX_SAFE_INTEGER;
      const bn = b.numero ?? Number.MAX_SAFE_INTEGER;
      if (an !== bn) return an - bn;
      return a.nombre.localeCompare(b.nombre, "es");
    });
  if (filas.length === 0) return { error: "No hay trabajadores activos en ese mes." };
  let feriados: string[] = [];
  try {
    feriados = await leerFeriadosMes(entidadId, mes);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "No se pudieron leer los feriados." };
  }
  return {
    empresa: { nombre: empresa.nombre, ruc: empresa.ruc, direccion: empresa.direccion ?? null },
    trabajadores: filas,
    feriados,
  };
}

export async function datosAsistenciaTrabajador(
  relacionId: string,
  mes: string,
): Promise<{
  error?: string;
  empresa?: AsistenciaExcelEmpresa;
  trabajador?: AsistenciaExcelTrabajador;
  feriados?: string[];
}> {
  const profile = await requirePlanillasProfile();
  if (!puedeEditarFichaLaboral(profile)) return { error: "No tiene permiso para generar asistencia." };
  if (!esMesAsistencia(mes)) return { error: "Indique el mes (AAAA-MM)." };
  const trabajador = await getTrabajador(relacionId);
  if (!trabajador) return { error: "Trabajador no encontrado." };
  if (!trabajadorActivoEnMes(mes, trabajador.fecha_ingreso, trabajador.fecha_cese)) {
    return { error: "Este trabajador no estuvo activo en ese mes." };
  }
  const empresa = await getEntidadPlanillas(trabajador.entidad_id);
  if (!empresa) return { error: "Empresa no encontrada." };
  const db = await planillasDb();
  const { data: contratos, error } = await db
    .from("contratos")
    .select("horario, fecha_inicio, fecha_fin, version, datos_confirmados")
    .eq("relacion_id", relacionId)
    .neq("estado", "BAJA");
  if (error) return { error: error.message };
  const contratosMes: ContratoHorarioMes[] = (contratos ?? []).map((row) => ({
    horario: row.horario,
    inicio: row.fecha_inicio,
    fin: row.fecha_fin,
    version: Number(row.version) || 0,
    confirmado: Boolean(row.datos_confirmados),
  }));
  let feriados: string[] = [];
  try {
    feriados = await leerFeriadosMes(trabajador.entidad_id, mes);
  } catch (feriadosError) {
    return {
      error: feriadosError instanceof Error ? feriadosError.message : "No se pudieron leer los feriados.",
    };
  }
  return {
    empresa: { nombre: empresa.nombre, ruc: empresa.ruc, direccion: empresa.direccion ?? null },
    trabajador: aFilaExcel(
      trabajador,
      mes,
      contratosMes,
    ),
    feriados,
  };
}

export async function listDocumentosAsistenciaMes(
  entidadId: string,
  mes: string,
): Promise<{ relacion_id: string; id: string; storage_path: string | null; estado: string; nota: string | null }[]> {
  await requirePlanillasProfile();
  const trabajadores = await listTrabajadores(entidadId);
  const ids = trabajadores.map((t) => t.id);
  if (ids.length === 0) return [];
  const db = await planillasDb();
  const { data, error } = await db
    .from("documentos")
    .select("id, storage_path, estado, relacion_id, nota")
    .eq("tipo", "ASISTENCIA")
    .eq("observaciones", mes)
    .in("relacion_id", ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as {
    relacion_id: string;
    id: string;
    storage_path: string | null;
    estado: string;
    nota: string | null;
  }[];
}

export async function listDocumentosAsistenciaAnio(
  entidadId: string,
  anio: number,
): Promise<{ relacion_id: string; mes: string; storage_path: string | null; nota: string | null }[]> {
  await requirePlanillasProfile();
  if (!Number.isInteger(anio) || anio < 1900 || anio > 9999) return [];
  const trabajadores = await listTrabajadores(entidadId);
  const ids = trabajadores.map((t) => t.id);
  if (ids.length === 0) return [];
  const db = await planillasDb();
  const { data, error } = await db
    .from("documentos")
    .select("storage_path, relacion_id, nota, observaciones")
    .eq("tipo", "ASISTENCIA")
    .like("observaciones", `${anio}-%`)
    .in("relacion_id", ids);
  if (error) throw new Error(error.message);
  return (data ?? []).flatMap((row) => {
    const mes = String(row.observaciones ?? "");
    if (!esMesAsistencia(mes)) return [];
    return [
      {
        relacion_id: row.relacion_id as string,
        mes,
        storage_path: (row.storage_path as string | null) ?? null,
        nota: (row.nota as string | null) ?? null,
      },
    ];
  });
}

export async function asegurarDocumentoAsistenciaMes(
  relacionId: string,
  mes: string,
): Promise<{ error?: string; documentoId?: string }> {
  const profile = await requirePlanillasProfile();
  if (!puedeEditarFichaLaboral(profile)) return { error: "No tiene permiso para guardar asistencia." };
  if (!esMesAsistencia(mes)) return { error: "Indique el mes (AAAA-MM)." };
  const trabajador = await getTrabajador(relacionId);
  if (!trabajador) return { error: "Trabajador no encontrado." };
  if (trabajador.estado === "CESADA") return { error: "Esta ficha está de baja. Los datos se consultan." };
  const db = await planillasDb();
  const { data: existente, error: loadError } = await db
    .from("documentos")
    .select("id")
    .eq("relacion_id", relacionId)
    .eq("tipo", "ASISTENCIA")
    .eq("observaciones", mes)
    .maybeSingle();
  if (loadError) return { error: loadError.message };
  if (existente) return { documentoId: existente.id };
  const { data: creado, error } = await db
    .from("documentos")
    .insert({
      relacion_id: relacionId,
      tipo: "ASISTENCIA" as TipoDocumentoPlanilla,
      estado: "PENDIENTE" as EstadoDocumentoPlanilla,
      observaciones: mes,
    })
    .select("id")
    .single();
  if (error || !creado) return { error: error?.message ?? "No se pudo registrar la asistencia." };
  revalidatePath(`/trabajadores/${relacionId}`);
  revalidatePath("/asistencias");
  revalidatePath("/pendientes");
  return { documentoId: creado.id };
}

export async function guardarNotaAsistenciaMes(
  relacionId: string,
  mes: string,
  nota: string,
): Promise<{ error?: string }> {
  const asegurado = await asegurarDocumentoAsistenciaMes(relacionId, mes);
  if (asegurado.error || !asegurado.documentoId) {
    return { error: asegurado.error ?? "No se pudo registrar el mes." };
  }
  const db = await planillasDb();
  const { error } = await db
    .from("documentos")
    .update({ nota: nota.trim() || null })
    .eq("id", asegurado.documentoId)
    .eq("relacion_id", relacionId);
  if (error) return { error: error.message };
  revalidatePath(`/trabajadores/${relacionId}`);
  revalidatePath("/asistencias");
  revalidatePath("/pendientes");
  return {};
}

export async function registrarAsistenciaExcel(params: {
  mes: string;
  relacionIds: string[];
  entidadId?: string;
}): Promise<{ error?: string }> {
  const profile = await requirePlanillasProfile();
  if (!puedeEditarFichaLaboral(profile)) return { error: "No tiene permiso para generar asistencia." };
  if (!esMesAsistencia(params.mes)) return { error: "Indique el mes (AAAA-MM)." };
  const relacionIds = [...new Set(params.relacionIds.filter(Boolean))];
  if (relacionIds.length === 0) return {};

  const db = await planillasDb();
  const { data: relaciones, error: relError } = await db
    .from("relaciones_laborales")
    .select("id, entidad_id, estado")
    .in("id", relacionIds);
  if (relError) return { error: relError.message };
  const editables = ((relaciones ?? []) as { id: string; entidad_id: string; estado: string }[]).filter(
    (row) => row.estado !== "CESADA",
  );
  const entidadPorRelacion = new Map(editables.map((row) => [row.id, row.entidad_id]));
  const now = new Date().toISOString();
  const rows = editables
    .map((row) => {
      const entidad_id = params.entidadId ?? entidadPorRelacion.get(row.id);
      if (!entidad_id) return null;
      return {
        relacion_id: row.id,
        entidad_id,
        mes: params.mes,
        generado_en: now,
        generado_por: profile.id,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);
  if (rows.length === 0) return {};
  const { error } = await db.from("asistencia_excel").upsert(rows, { onConflict: "relacion_id,mes" });
  if (error) return { error: error.message };
  revalidatePath("/asistencias");
  revalidatePath("/tablero");
  return {};
}
