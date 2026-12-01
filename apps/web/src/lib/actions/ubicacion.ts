"use server";

import { revalidatePath } from "next/cache";
import type { Ambiente, Edificio, Espacio, EspacioConOcupacion, Piso, Sede, SedeConConteo, UbicacionEspacioInput } from "@inventario/types";
import { rechazoCambioAdmin } from "@inventario/types";
import { espacioRepetidoEnSucursal, etiquetaNombreEspacio, mensajeEspacioRepetido, nombreEspacioDesdeNumero, pisoEspacio, resumenOcupacionEspacio } from "@inventario/types";
import { createClient } from "@/lib/supabase/server";
import { loadSedesForEntidad } from "@/lib/sede-principal-direccion";
import { getProfile, requireProfile } from "@/lib/auth/profile";

function revalidateEntidad(entidadId: string, sedeId?: string) {
  revalidatePath("/contador/entidades");
  revalidatePath(`/contador/entidades/${entidadId}`);
  revalidatePath(`/contador/entidades/${entidadId}/responsables`);
  if (sedeId) {
    revalidatePath(`/contador/entidades/${entidadId}/sedes/${sedeId}`);
    revalidatePath(`/admin/sedes/${sedeId}`);
  }
  revalidatePath("/admin/activos");
  revalidatePath("/admin/responsables");
  revalidatePath("/admin");
}

/** Contador (cualquier entidad) o admin de esa entidad. */
async function assertPuedeGestionarSedes(entidadId: string) {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." as const };
  if (profile.rol === "CONTADOR") return { profile };
  if (profile.rol === "ADMIN_ENTIDAD" && profile.entidad_id === entidadId) {
    const bloqueo = rechazoCambioAdmin(profile);
    if (bloqueo) return { error: bloqueo };
    return { profile };
  }
  return { error: "No tiene permiso para gestionar sucursales de esta entidad." as const };
}

export async function getSedePrincipal(entidadId: string): Promise<Sede | null> {
  const supabase = await createClient();
  const sedes = await loadSedesForEntidad(supabase, entidadId);
  return sedes.find((sede) => sede.es_principal) ?? null;
}

export async function getSede(sedeId: string): Promise<Sede | null> {
  const profile = await getProfile();
  if (!profile) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sedes")
    .select("*")
    .eq("id", sedeId)
    .eq("activo", true)
    .maybeSingle();

  if (error || !data) return null;
  return data as Sede;
}

/** Asegura el ambiente sistema de preregistros (nombre con año actual) y lo devuelve. */
export async function getAmbientePreregistro(entidadId: string): Promise<Ambiente | null> {
  const profile = await getProfile();
  if (!profile) return null;

  const supabase = await createClient();
  const { data: ambienteId, error } = await supabase.rpc("ensure_ambiente_preregistro", {
    p_entidad_id: entidadId,
  });

  if (error || !ambienteId) return null;

  const { data } = await supabase
    .from("ambientes")
    .select("*")
    .eq("id", ambienteId as string)
    .maybeSingle();

  return (data as Ambiente) ?? null;
}

export async function listSedesConConteo(entidadId: string): Promise<SedeConConteo[]> {
  const profile = await getProfile();
  if (!profile) return [];

  const supabase = await createClient();
  const sedes = await loadSedesForEntidad(supabase, entidadId);

  const sorted = sedes.sort((a, b) => {
    if (a.es_principal !== b.es_principal) return a.es_principal ? -1 : 1;
    return a.nombre.localeCompare(b.nombre);
  });

  const result: SedeConConteo[] = [];
  for (const sede of sorted) {
    const { count } = await supabase
      .from("ambientes")
      .select("*", { count: "exact", head: true })
      .eq("sede_id", sede.id)
      .eq("activo", true);
    result.push({ ...sede, ambiente_count: count ?? 0 });
  }
  return result;
}

export async function listSedes(entidadId: string): Promise<Sede[]> {
  const profile = await getProfile();
  if (!profile) return [];

  const supabase = await createClient();
  return loadSedesForEntidad(supabase, entidadId);
}

export type AmbienteConSede = Ambiente & {
  sede_nombre: string;
  sede_es_principal: boolean;
  espacio_nombre?: string | null;
  espacio_local?: string | null;
  espacio_descripcion?: string | null;
  piso?: number | null;
  edificio_nombre?: string | null;
  activo_count: number;
};

function camposUbicacionEspacio(ubicacion?: UbicacionEspacioInput) {
  return {
    edificio_id: ubicacion?.edificioId || null,
    piso: pisoEspacio(ubicacion?.piso),
  };
}

async function activoCountByAmbienteIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ambienteIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (ambienteIds.length === 0) return counts;

  const { data } = await supabase
    .from("activos")
    .select("ambiente_id")
    .in("ambiente_id", ambienteIds);

  for (const row of data ?? []) {
    const ambienteId = row.ambiente_id as string | null;
    if (!ambienteId) continue;
    counts.set(ambienteId, (counts.get(ambienteId) ?? 0) + 1);
  }
  return counts;
}

export async function listAmbientesPorEntidad(
  entidadId: string,
  sedeId?: string,
): Promise<AmbienteConSede[]> {
  const profile = await getProfile();
  if (!profile) return [];

  const supabase = await createClient();
  let query = supabase
    .from("ambientes")
    .select("*, sedes!inner(nombre, es_principal, entidad_id)")
    .eq("activo", true);

  if (sedeId) {
    query = query.eq("sede_id", sedeId);
  } else {
    query = query.eq("sedes.entidad_id", entidadId);
  }

  const { data, error } = await query.order("nombre");

  if (error || !data) return [];

  const mapped = data.map((row) => {
    const sede = row.sedes as { nombre: string; es_principal: boolean } | null;
    const { sedes: _, ...ambiente } = row;
    return {
      ...(ambiente as Ambiente),
      sede_nombre: sede?.nombre ?? "",
      sede_es_principal: sede?.es_principal ?? false,
      espacio_nombre: null as string | null,
      espacio_local: null as string | null,
      espacio_descripcion: null as string | null,
      piso: null as number | null,
      edificio_nombre: null as string | null,
      activo_count: 0,
    };
  });

  const espacioIds = [
    ...new Set(
      mapped
        .map((a) => a.espacio_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  if (espacioIds.length > 0) {
    const { data: espaciosRows } = await supabase
      .from("espacios")
      .select("id, nombre, descripcion, piso, edificio_id, edificios(nombre)")
      .in("id", espacioIds);
    const porId = new Map(
      (espaciosRows ?? []).map((e) => {
        const edificio = e.edificios as { nombre: string } | { nombre: string }[] | null;
        const edificioNombre = Array.isArray(edificio) ? edificio[0]?.nombre : edificio?.nombre;
        return [
          e.id as string,
          {
            espacio_nombre: etiquetaNombreEspacio(e.nombre as string, e.descripcion as string | null),
            espacio_local: e.nombre as string,
            espacio_descripcion: (e.descripcion as string | null)?.trim() || null,
            piso: pisoEspacio(e.piso as number | null),
            edificio_nombre: edificioNombre?.trim() || null,
          },
        ] as const;
      }),
    );
    for (const amb of mapped) {
      const meta = amb.espacio_id ? porId.get(amb.espacio_id) : undefined;
      if (!meta) continue;
      amb.espacio_nombre = meta.espacio_nombre;
      amb.espacio_local = meta.espacio_local;
      amb.espacio_descripcion = meta.espacio_descripcion;
      amb.piso = meta.piso;
      amb.edificio_nombre = meta.edificio_nombre;
    }
  }

  const edificioIds = [
    ...new Set(mapped.map((a) => a.edificio_id).filter((id): id is string => Boolean(id))),
  ];
  if (edificioIds.length > 0) {
    const { data: edificiosRows } = await supabase
      .from("edificios")
      .select("id, nombre")
      .in("id", edificioIds);
    const porEdificio = new Map(
      (edificiosRows ?? []).map((e) => [e.id as string, ((e.nombre as string) ?? "").trim()]),
    );
    for (const amb of mapped) {
      const nombre = amb.edificio_id ? porEdificio.get(amb.edificio_id) : undefined;
      if (nombre) amb.edificio_nombre = nombre;
    }
  }

  const activoCounts = await activoCountByAmbienteIds(
    supabase,
    mapped.map((ambiente) => ambiente.id),
  );

  const withCounts = mapped.map((ambiente) => ({
    ...ambiente,
    activo_count: activoCounts.get(ambiente.id) ?? 0,
  }));

  return withCounts.sort((a, b) => {
    if (a.es_preregistro !== b.es_preregistro) return a.es_preregistro ? -1 : 1;
    if (Boolean(a.es_faltante) !== Boolean(b.es_faltante)) return a.es_faltante ? -1 : 1;
    if (a.sede_es_principal !== b.sede_es_principal) {
      return a.sede_es_principal ? -1 : 1;
    }
    if (a.sede_nombre !== b.sede_nombre) {
      return a.sede_nombre.localeCompare(b.sede_nombre);
    }
    return a.nombre.localeCompare(b.nombre);
  });
}

export async function listAmbientes(sedeId: string): Promise<Ambiente[]> {
  const profile = await getProfile();
  if (!profile) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ambientes")
    .select("*")
    .eq("sede_id", sedeId)
    .eq("activo", true)
    .eq("es_preregistro", false)
    .order("nombre");

  if (error) return [];
  return (data ?? []) as Ambiente[];
}

export async function getAmbiente(ambienteId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ambientes")
    .select("*, sedes(entidad_id, nombre)")
    .eq("id", ambienteId)
    .eq("activo", true)
    .maybeSingle();

  if (!data) return null;
  const sede = data.sedes as { entidad_id: string; nombre: string } | null;
  const { sedes: _, ...ambiente } = data;
  return {
    ambiente: ambiente as Ambiente,
    entidad_id: sede?.entidad_id ?? "",
    sede_nombre: sede?.nombre ?? "",
  };
}

export async function createSede(entidadId: string, nombre: string, direccion?: string) {
  const auth = await assertPuedeGestionarSedes(entidadId);
  if (auth.error) return { error: auth.error };

  const trimmed = nombre.trim();
  if (!trimmed) return { error: "Nombre de sucursal obligatorio." };
  if (trimmed.toLowerCase() === "principal") {
    return { error: 'Use otro nombre; "Principal" está reservado.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sedes")
    .insert({
      entidad_id: entidadId,
      nombre: trimmed,
      direccion: direccion?.trim() || null,
      es_principal: false,
    })
    .select()
    .single();

  if (error) return { error: error.message };
  revalidateEntidad(entidadId);
  return { success: true, data: data as Sede };
}

export async function updateSede(sedeId: string, nombre: string, direccion?: string) {
  const trimmed = nombre.trim();
  if (!trimmed) return { error: "Nombre obligatorio." };

  const supabase = await createClient();
  const { data: sede } = await supabase.from("sedes").select("*").eq("id", sedeId).single();
  if (!sede) return { error: "Sucursal no encontrada." };

  const auth = await assertPuedeGestionarSedes((sede as Sede).entidad_id);
  if (auth.error) return { error: auth.error };

  if ((sede as Sede).es_principal) return { error: "La sucursal Principal no se puede editar." };

  const { error } = await supabase
    .from("sedes")
    .update({
      nombre: trimmed,
      direccion: direccion?.trim() || null,
    })
    .eq("id", sedeId);
  if (error) return { error: error.message };

  revalidateEntidad((sede as Sede).entidad_id);
  return { success: true };
}

export async function deleteSede(sedeId: string) {
  const supabase = await createClient();
  const { data: sede } = await supabase.from("sedes").select("*").eq("id", sedeId).single();
  if (!sede) return { error: "Sucursal no encontrada." };

  const auth = await assertPuedeGestionarSedes((sede as Sede).entidad_id);
  if (auth.error) return { error: auth.error };

  if ((sede as Sede).es_principal) return { error: "La sucursal Principal no se puede eliminar." };

  const { count } = await supabase
    .from("ambientes")
    .select("*", { count: "exact", head: true })
    .eq("sede_id", sedeId)
    .eq("activo", true);

  if ((count ?? 0) > 0) {
    return { error: "Solo puede eliminar sucursales sin ambientes asociados." };
  }

  const { error } = await supabase.from("sedes").update({ activo: false }).eq("id", sedeId);
  if (error) return { error: error.message };

  revalidateEntidad((sede as Sede).entidad_id);
  return { success: true };
}

export interface CreateAmbienteInput {
  sedeId: string;
  nombre: string;
  descripcion?: string;
  responsableId?: string | null;
  espacioId?: string | null;
  edificioId?: string | null;
}

const ESPACIO_OCUPADO_MSG = "Ese espacio ya está ocupado por otro ambiente.";

function mapAmbienteEspacioError(message: string): string {
  const m = message.toLowerCase();
  if (
    m.includes("idx_ambientes_espacio_unico") ||
    (m.includes("duplicate key") && m.includes("espacio"))
  ) {
    return ESPACIO_OCUPADO_MSG;
  }
  return message;
}

function descripcionEspacio(raw: string | null | undefined): { descripcion: string } {
  return { descripcion: raw?.trim() ?? "" };
}

export async function createAmbiente(input: CreateAmbienteInput) {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." };
  const bloqueoAmbiente = rechazoCambioAdmin(profile);
  if (bloqueoAmbiente) return { error: bloqueoAmbiente };

  const trimmed = input.nombre.trim();
  if (!trimmed) return { error: "Nombre de ambiente obligatorio." };

  const supabase = await createClient();
  const { data: sede } = await supabase
    .from("sedes")
    .select("entidad_id")
    .eq("id", input.sedeId)
    .single();

  const { data, error } = await supabase
    .from("ambientes")
    .insert({
      sede_id: input.sedeId,
      nombre: trimmed,
      descripcion: input.descripcion?.trim() || null,
      responsable_id: input.responsableId || null,
      espacio_id: input.edificioId ? null : input.espacioId || null,
      edificio_id: input.edificioId || null,
    })
    .select()
    .single();

  if (error) return { error: mapAmbienteEspacioError(error.message) };

  if (sede?.entidad_id) revalidateEntidad(sede.entidad_id as string);
  revalidatePath(`/contador/entidades/${sede?.entidad_id}/ambientes/${data.id}`);
  return { success: true, data: data as Ambiente };
}

/** Crea ambiente en la sede Principal de la entidad */
export async function createAmbienteEnPrincipal(
  entidadId: string,
  input: Omit<CreateAmbienteInput, "sedeId">,
) {
  const principal = await getSedePrincipal(entidadId);
  if (!principal) return { error: "No existe sede Principal para esta entidad." };
  return createAmbiente({ ...input, sedeId: principal.id });
}

export async function updateAmbiente(
  ambienteId: string,
  input: Omit<CreateAmbienteInput, "sedeId">,
) {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." };
  if (profile.rol !== "CONTADOR" && profile.rol !== "ADMIN_ENTIDAD") {
    return { error: "No autorizado." };
  }
  const bloqueoUbicacion = rechazoCambioAdmin(profile);
  if (bloqueoUbicacion) return { error: bloqueoUbicacion };

  const trimmed = input.nombre.trim();
  if (!trimmed) return { error: "Nombre de ambiente obligatorio." };

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("ambientes")
    .select("id, sede_id, es_preregistro, es_faltante")
    .eq("id", ambienteId)
    .eq("activo", true)
    .single();

  if (!existing) return { error: "Ambiente no encontrado." };
  if ((existing as Ambiente).es_preregistro) {
    return { error: "El ambiente de preregistros no se puede editar." };
  }
  if ((existing as Ambiente).es_faltante) {
    return { error: "El ambiente Faltante no se puede editar." };
  }

  if (profile.rol === "ADMIN_ENTIDAD") {
    const { data: sedeRow } = await supabase
      .from("sedes")
      .select("entidad_id")
      .eq("id", existing.sede_id)
      .maybeSingle();
    if (!sedeRow || sedeRow.entidad_id !== profile.entidad_id) {
      return { error: "No autorizado." };
    }
  }

  const { error } = await supabase
    .from("ambientes")
    .update({
      nombre: trimmed,
      descripcion: input.descripcion?.trim() || null,
      responsable_id: input.responsableId ?? null,
      espacio_id: input.edificioId ? null : (input.espacioId ?? null),
      edificio_id: input.edificioId ?? null,
    })
    .eq("id", ambienteId);

  if (error) return { error: mapAmbienteEspacioError(error.message) };

  const { data: sede } = await supabase
    .from("sedes")
    .select("entidad_id")
    .eq("id", existing.sede_id)
    .single();
  const entidadId = sede?.entidad_id as string | undefined;
  if (entidadId) revalidateEntidad(entidadId);
  revalidatePath(`/contador/entidades/${entidadId}/ambientes/${ambienteId}`);
  return { success: true };
}

export async function deleteAmbiente(ambienteId: string) {
  await requireProfile("CONTADOR");
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("ambientes")
    .select("id, sede_id, es_preregistro, es_faltante")
    .eq("id", ambienteId)
    .eq("activo", true)
    .single();

  if (!existing) return { error: "Ambiente no encontrado." };
  if ((existing as Ambiente).es_preregistro) {
    return { error: "El ambiente de preregistros no se puede eliminar." };
  }
  if ((existing as Ambiente).es_faltante) {
    return { error: "El ambiente Faltante no se puede eliminar." };
  }

  const { count } = await supabase
    .from("activos")
    .select("*", { count: "exact", head: true })
    .eq("ambiente_id", ambienteId);

  if ((count ?? 0) > 0) {
    return { error: "No puede eliminar un ambiente que tiene activos registrados." };
  }

  const { error } = await supabase.from("ambientes").update({ activo: false }).eq("id", ambienteId);
  if (error) return { error: error.message };

  const { data: sede } = await supabase
    .from("sedes")
    .select("entidad_id")
    .eq("id", existing.sede_id)
    .single();
  const entidadId = sede?.entidad_id as string | undefined;
  if (entidadId) revalidateEntidad(entidadId);
  return { success: true };
}

function nombreEspacioNumerado(n: number): string {
  return `Espacio ${String(n).padStart(2, "0")}`;
}

function maxNumeroEspacioExistente(existentes: Array<{ nombre: string }>): number {
  let max = 0;
  for (const e of existentes) {
    const match = e.nombre.trim().match(/^espacio\s*0*(\d+)$/i);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max;
}

export async function listEspacios(sedeId: string): Promise<EspacioConOcupacion[]> {
  const profile = await getProfile();
  if (!profile) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("espacios")
    .select("*, ambientes(id, nombre, activo)")
    .eq("sede_id", sedeId)
    .eq("activo", true)
    .order("piso")
    .order("nombre");

  if (error || !data) return [];

  return data.map((row) => {
    const ambientes = (row.ambientes as Array<{ id: string; nombre: string; activo: boolean }> | null) ?? [];
    const { ambientes: _, ...espacio } = row;
    const base = espacio as Espacio;
    return {
      ...base,
      descripcion: base.descripcion ?? "",
      edificio_id: base.edificio_id ?? null,
      piso: pisoEspacio(base.piso),
      ...resumenOcupacionEspacio(ambientes),
    };
  });
}

export async function listEspaciosPorEntidad(entidadId: string): Promise<Espacio[]> {
  const profile = await getProfile();
  if (!profile) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("espacios")
    .select("*, sedes!inner(entidad_id), edificios(nombre)")
    .eq("activo", true)
    .eq("sedes.entidad_id", entidadId)
    .order("piso")
    .order("nombre");

  if (error || !data) return [];
  return data.map((row) => {
    const edificio = row.edificios as { nombre: string } | { nombre: string }[] | null;
    const { sedes: _, edificios: __, ...espacio } = row;
    return {
      ...(espacio as Espacio),
      edificio_id: (espacio.edificio_id as string | null) ?? null,
      piso: pisoEspacio(espacio.piso as number | null),
      edificio_nombre: (Array.isArray(edificio) ? edificio[0]?.nombre : edificio?.nombre)?.trim() || null,
    };
  });
}

export async function createEspacio(
  sedeId: string,
  nombre: string,
  descripcion: string,
  ubicacion?: UbicacionEspacioInput,
) {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." };
  if (profile.rol !== "CONTADOR" && profile.rol !== "ADMIN_ENTIDAD") {
    return { error: "No autorizado." };
  }
  const bloqueoUbicacion = rechazoCambioAdmin(profile);
  if (bloqueoUbicacion) return { error: bloqueoUbicacion };

  const ingresado = nombre.trim();
  if (!ingresado) return { error: "Nombre de espacio obligatorio." };
  const trimmed = nombreEspacioDesdeNumero(ingresado) ?? ingresado;
  const desc = descripcionEspacio(descripcion);

  const supabase = await createClient();

  if (profile.rol === "ADMIN_ENTIDAD") {
    const { data: sedeRow } = await supabase
      .from("sedes")
      .select("entidad_id")
      .eq("id", sedeId)
      .maybeSingle();
    if (!sedeRow || sedeRow.entidad_id !== profile.entidad_id) {
      return { error: "No autorizado." };
    }
  }

  const { data: existentes } = await supabase
    .from("espacios")
    .select("nombre")
    .eq("sede_id", sedeId)
    .eq("activo", true);

  if (espacioRepetidoEnSucursal(trimmed, existentes ?? [])) {
    return { error: mensajeEspacioRepetido(trimmed) };
  }

  const { data, error } = await supabase
    .from("espacios")
    .insert({
      sede_id: sedeId,
      nombre: trimmed,
      descripcion: desc.descripcion,
      ...camposUbicacionEspacio(ubicacion),
    })
    .select()
    .single();

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("idx_espacios_sede_nombre_activo") || msg.includes("duplicate key")) {
      return { error: mensajeEspacioRepetido(trimmed) };
    }
    return { error: error.message };
  }

  const { data: sede } = await supabase.from("sedes").select("entidad_id").eq("id", sedeId).single();
  if (sede?.entidad_id) revalidateEntidad(sede.entidad_id as string, sedeId);
  return { success: true, data: data as Espacio };
}

/** Agrega `cantidad` espacios a continuación del último número (ej. tras Espacio 10 → 11, 12…). */
export async function ensureEspaciosHasta(
  sedeId: string,
  cantidad: number,
  descripcion: string,
  ubicacion?: UbicacionEspacioInput,
): Promise<{ success?: true; creados?: number; data?: EspacioConOcupacion[]; error?: string }> {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." };
  if (profile.rol !== "CONTADOR" && profile.rol !== "ADMIN_ENTIDAD") {
    return { error: "No autorizado." };
  }
  const bloqueoUbicacion = rechazoCambioAdmin(profile);
  if (bloqueoUbicacion) return { error: bloqueoUbicacion };
  if (!Number.isFinite(cantidad) || cantidad < 1 || cantidad > 500) {
    return { error: "Indique una cantidad entre 1 y 500." };
  }
  const desc = descripcionEspacio(descripcion);

  const supabase = await createClient();

  if (profile.rol === "ADMIN_ENTIDAD") {
    const { data: sedeRow } = await supabase
      .from("sedes")
      .select("entidad_id")
      .eq("id", sedeId)
      .maybeSingle();
    if (!sedeRow || sedeRow.entidad_id !== profile.entidad_id) {
      return { error: "No autorizado." };
    }
  }

  const existentes = await listEspacios(sedeId);
  const nombres = new Set(existentes.map((e) => e.nombre.trim().toLowerCase()));
  const desde = maxNumeroEspacioExistente(existentes) + 1;
  const ubicacionCampos = camposUbicacionEspacio(ubicacion);
  const aCrear: { sede_id: string; nombre: string; descripcion: string; edificio_id: string | null; piso: number }[] = [];
  for (let i = 0; i < cantidad; i++) {
    const nombre = nombreEspacioNumerado(desde + i);
    if (!nombres.has(nombre.toLowerCase())) {
      aCrear.push({ sede_id: sedeId, nombre, descripcion: desc.descripcion, ...ubicacionCampos });
    }
  }

  if (aCrear.length === 0) {
    return { success: true, creados: 0, data: existentes };
  }

  const { error } = await supabase.from("espacios").insert(aCrear);
  if (error) return { error: error.message };

  const { data: sede } = await supabase.from("sedes").select("entidad_id").eq("id", sedeId).single();
  if (sede?.entidad_id) revalidateEntidad(sede.entidad_id as string, sedeId);

  const actualizados = await listEspacios(sedeId);
  return { success: true, creados: aCrear.length, data: actualizados };
}

export async function deleteEspacio(espacioId: string) {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." };
  if (profile.rol !== "CONTADOR" && profile.rol !== "ADMIN_ENTIDAD") {
    return { error: "No autorizado." };
  }
  const bloqueoUbicacion = rechazoCambioAdmin(profile);
  if (bloqueoUbicacion) return { error: bloqueoUbicacion };

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("espacios")
    .select("id, sede_id")
    .eq("id", espacioId)
    .eq("activo", true)
    .maybeSingle();

  if (!existing) return { error: "Espacio no encontrado." };

  if (profile.rol === "ADMIN_ENTIDAD") {
    const { data: sedeRow } = await supabase
      .from("sedes")
      .select("entidad_id")
      .eq("id", existing.sede_id)
      .maybeSingle();
    if (!sedeRow || sedeRow.entidad_id !== profile.entidad_id) {
      return { error: "No autorizado." };
    }
  }

  await supabase.from("ambientes").update({ espacio_id: null }).eq("espacio_id", espacioId);

  const { error } = await supabase
    .from("espacios")
    .update({ activo: false })
    .eq("id", espacioId);

  if (error) return { error: error.message };

  const { data: sede } = await supabase
    .from("sedes")
    .select("entidad_id")
    .eq("id", existing.sede_id)
    .single();
  if (sede?.entidad_id) revalidateEntidad(sede.entidad_id as string, existing.sede_id);
  return { success: true };
}

export async function updateEspacio(
  espacioId: string,
  descripcion: string,
  ubicacion?: UbicacionEspacioInput,
) {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." };
  if (profile.rol !== "CONTADOR" && profile.rol !== "ADMIN_ENTIDAD") {
    return { error: "No autorizado." };
  }
  const bloqueoUbicacion = rechazoCambioAdmin(profile);
  if (bloqueoUbicacion) return { error: bloqueoUbicacion };

  const desc = descripcionEspacio(descripcion);

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("espacios")
    .select("id, sede_id")
    .eq("id", espacioId)
    .eq("activo", true)
    .maybeSingle();

  if (!existing) return { error: "Espacio no encontrado." };

  if (profile.rol === "ADMIN_ENTIDAD") {
    const { data: sedeRow } = await supabase
      .from("sedes")
      .select("entidad_id")
      .eq("id", existing.sede_id)
      .maybeSingle();
    if (!sedeRow || sedeRow.entidad_id !== profile.entidad_id) {
      return { error: "No autorizado." };
    }
  }

  const { error } = await supabase
    .from("espacios")
    .update({
      descripcion: desc.descripcion,
      ...(ubicacion ? camposUbicacionEspacio(ubicacion) : {}),
    })
    .eq("id", espacioId);

  if (error) return { error: error.message };

  const { data: sede } = await supabase
    .from("sedes")
    .select("entidad_id")
    .eq("id", existing.sede_id)
    .single();
  if (sede?.entidad_id) revalidateEntidad(sede.entidad_id as string, existing.sede_id);
  return { success: true };
}

export async function listEdificios(sedeId: string): Promise<Edificio[]> {
  const profile = await getProfile();
  if (!profile) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("edificios")
    .select("*")
    .eq("sede_id", sedeId)
    .eq("activo", true)
    .order("orden")
    .order("nombre");
  if (error || !data) return [];
  return data as Edificio[];
}

export async function listEdificiosPorEntidad(entidadId: string): Promise<Edificio[]> {
  const profile = await getProfile();
  if (!profile) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("edificios")
    .select("*, sedes!inner(entidad_id)")
    .eq("activo", true)
    .eq("sedes.entidad_id", entidadId)
    .order("nombre");
  if (error || !data) return [];
  return data.map((row) => {
    const { sedes: _, ...edificio } = row;
    return edificio as Edificio;
  });
}

export async function createEdificio(sedeId: string, nombre: string, descripcion?: string) {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." };
  if (profile.rol !== "CONTADOR" && profile.rol !== "ADMIN_ENTIDAD") {
    return { error: "No autorizado." };
  }
  const bloqueoUbicacion = rechazoCambioAdmin(profile);
  if (bloqueoUbicacion) return { error: bloqueoUbicacion };
  const trimmed = nombre.trim();
  if (!trimmed) return { error: "Nombre de pabellón obligatorio." };

  const supabase = await createClient();
  if (profile.rol === "ADMIN_ENTIDAD") {
    const { data: sedeRow } = await supabase
      .from("sedes")
      .select("entidad_id")
      .eq("id", sedeId)
      .maybeSingle();
    if (!sedeRow || sedeRow.entidad_id !== profile.entidad_id) {
      return { error: "No autorizado." };
    }
  }

  const { data: existentes } = await supabase
    .from("edificios")
    .select("nombre")
    .eq("sede_id", sedeId)
    .eq("activo", true);
  if ((existentes ?? []).some((e) => e.nombre.trim().toLowerCase() === trimmed.toLowerCase())) {
    return { error: "Ya existe un pabellón con ese nombre en la sucursal." };
  }

  const { data, error } = await supabase
    .from("edificios")
    .insert({ sede_id: sedeId, nombre: trimmed, descripcion: descripcion?.trim() ?? "" })
    .select()
    .single();
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("duplicate") || msg.includes("idx_edificios_sede_nombre_activo")) {
      return { error: "Ya existe un pabellón con ese nombre en la sucursal." };
    }
    return { error: error.message };
  }

  const { data: sede } = await supabase.from("sedes").select("entidad_id").eq("id", sedeId).single();
  if (sede?.entidad_id) revalidateEntidad(sede.entidad_id as string, sedeId);
  return { success: true, data: data as Edificio };
}

export async function updateEdificio(edificioId: string, nombre: string, descripcion?: string) {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." };
  if (profile.rol !== "CONTADOR" && profile.rol !== "ADMIN_ENTIDAD") {
    return { error: "No autorizado." };
  }
  const bloqueoUbicacion = rechazoCambioAdmin(profile);
  if (bloqueoUbicacion) return { error: bloqueoUbicacion };
  const trimmed = nombre.trim();
  if (!trimmed) return { error: "Nombre de pabellón obligatorio." };

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("edificios")
    .select("id, sede_id")
    .eq("id", edificioId)
    .eq("activo", true)
    .maybeSingle();
  if (!existing) return { error: "Pabellón no encontrado." };

  if (profile.rol === "ADMIN_ENTIDAD") {
    const { data: sedeRow } = await supabase
      .from("sedes")
      .select("entidad_id")
      .eq("id", existing.sede_id)
      .maybeSingle();
    if (!sedeRow || sedeRow.entidad_id !== profile.entidad_id) {
      return { error: "No autorizado." };
    }
  }

  const { data: hermanos } = await supabase
    .from("edificios")
    .select("id, nombre")
    .eq("sede_id", existing.sede_id)
    .eq("activo", true);
  if (
    (hermanos ?? []).some(
      (e) => e.id !== edificioId && e.nombre.trim().toLowerCase() === trimmed.toLowerCase(),
    )
  ) {
    return { error: "Ya existe un pabellón con ese nombre en la sucursal." };
  }

  const { error } = await supabase
    .from("edificios")
    .update({ nombre: trimmed, descripcion: descripcion?.trim() ?? "" })
    .eq("id", edificioId);
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("duplicate") || msg.includes("idx_edificios_sede_nombre_activo")) {
      return { error: "Ya existe un pabellón con ese nombre en la sucursal." };
    }
    return { error: error.message };
  }

  const { data: sede } = await supabase
    .from("sedes")
    .select("entidad_id")
    .eq("id", existing.sede_id)
    .single();
  if (sede?.entidad_id) revalidateEntidad(sede.entidad_id as string, existing.sede_id as string);
  return { success: true as const };
}

export async function listPisos(sedeId: string): Promise<Piso[]> {
  const profile = await getProfile();
  if (!profile) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pisos")
    .select("*, edificios!inner(sede_id)")
    .eq("edificios.sede_id", sedeId)
    .order("numero");
  if (error || !data) return [];
  return data.map((row) => {
    const { edificios: _, ...piso } = row;
    return piso as Piso;
  });
}

export async function createPiso(edificioId: string) {
  const profile = await getProfile();
  if (!profile) return { error: "Sesión no válida." };
  if (profile.rol !== "CONTADOR" && profile.rol !== "ADMIN_ENTIDAD") {
    return { error: "No autorizado." };
  }
  const bloqueoUbicacion = rechazoCambioAdmin(profile);
  if (bloqueoUbicacion) return { error: bloqueoUbicacion };

  const supabase = await createClient();
  const { data: edificio } = await supabase
    .from("edificios")
    .select("id, sede_id, sedes(entidad_id)")
    .eq("id", edificioId)
    .eq("activo", true)
    .maybeSingle();
  if (!edificio) return { error: "El edificio no existe." };
  const sede = edificio.sedes as { entidad_id: string } | { entidad_id: string }[] | null;
  const entidadId = Array.isArray(sede) ? sede[0]?.entidad_id : sede?.entidad_id;
  if (profile.rol === "ADMIN_ENTIDAD" && entidadId !== profile.entidad_id) {
    return { error: "No autorizado." };
  }

  const { data: actuales } = await supabase
    .from("pisos")
    .select("numero")
    .eq("edificio_id", edificioId);
  const numeros = (actuales ?? []).map((p) => p.numero);
  const siguiente = numeros.length === 0 ? 1 : Math.max(...numeros) + 1;
  const { error } = await supabase.from("pisos").insert({ edificio_id: edificioId, numero: siguiente });
  if (error) return { error: error.message };
  if (entidadId) revalidateEntidad(entidadId, edificio.sede_id as string);
  return { success: true as const, numero: siguiente };
}
