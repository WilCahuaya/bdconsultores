import Link from "next/link";
import { redirect } from "next/navigation";
import { esUsuarioEntidad } from "@inventario/types";
import { PlanillasShell } from "@/components/PlanillasShell";
import { NuevoTrabajadorForm } from "@/components/NuevoTrabajadorForm";
import { puedeCrearEntidad, puedeCrearTrabajador, requirePlanillasProfile } from "@/lib/auth/access";
import { listEntidadesPlanillas } from "@/lib/actions/entidades";
import { AyudaIcono } from "@/components/AyudaIcono";

export default async function NuevoTrabajadorPage({
  searchParams,
}: {
  searchParams: { entidadId?: string };
}) {
  const profile = await requirePlanillasProfile();
  if (!puedeCrearTrabajador(profile)) redirect("/");

  const entidades = await listEntidadesPlanillas();
  const defaultEntidadId =
    searchParams.entidadId && entidades.some((e) => e.id === searchParams.entidadId)
      ? searchParams.entidadId
      : entidades[0]?.id ?? "";

  return (
    <PlanillasShell profile={profile} entidadId={defaultEntidadId || undefined}>
      <div className="space-y-6">
        <div>
          <Link href={defaultEntidadId ? `/?entidadId=${defaultEntidadId}` : "/"} className="text-sm text-primary hover:underline">
            ← Trabajadores
          </Link>
          <div className="mt-2 flex items-center gap-2">
            <h1 className="text-xl font-bold text-primary sm:text-2xl">Nuevo trabajador</h1>
            <AyudaIcono
              texto={
                esUsuarioEntidad(profile.rol)
                  ? "Empiece por el DNI. El alta (documentos, persona, puesto y contrato) continúa en Contratos. El estudio validará el alta."
                  : "Empiece por el DNI. El alta (documentos, persona, puesto y contrato) continúa en Contratos."
              }
            />
          </div>
        </div>
        {entidades.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay empresas activas.
            {puedeCrearEntidad(profile) ? (
              <>
                {" "}
                <Link href="/empresas/nueva" className="font-medium text-primary hover:underline">
                  Crear empresa
                </Link>
              </>
            ) : null}
          </p>
        ) : (
          <NuevoTrabajadorForm
            entidades={entidades}
            defaultEntidadId={defaultEntidadId}
            lockEntidad={esUsuarioEntidad(profile.rol)}
          />
        )}
      </div>
    </PlanillasShell>
  );
}
