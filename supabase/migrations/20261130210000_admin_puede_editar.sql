-- El administrador siempre puede preregistrar.
-- «Puede hacer cambios» (profiles.puede_editar) habilita menaje, bienes registrados y ubicaciones.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS puede_editar BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.profiles.puede_editar IS
  'Administrador de entidad: puede modificar bienes registrados, menaje y ubicaciones. El preregistro no depende de esta columna.';

CREATE OR REPLACE FUNCTION public.admin_puede_editar()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND rol = 'ADMIN_ENTIDAD'
      AND activo = TRUE
      AND puede_editar = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.bloquear_cambio_admin_sin_permiso()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_contador() OR public.admin_puede_editar() THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND rol = 'ADMIN_ENTIDAD'
  ) THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.estado_registro = 'PREREGISTRADO' AND OLD.categoria IS DISTINCT FROM 'MENAJE' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Este administrador solo puede preregistrar. Active «Puede hacer cambios» en Usuarios';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.categoria IS DISTINCT FROM 'MENAJE' AND NEW.estado_registro = 'PREREGISTRADO' THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Este administrador solo puede preregistrar. Active «Puede hacer cambios» en Usuarios';
  END IF;

  IF OLD.estado_registro = 'PREREGISTRADO'
     AND NEW.estado_registro = 'PREREGISTRADO'
     AND OLD.categoria IS DISTINCT FROM 'MENAJE'
     AND NEW.categoria IS DISTINCT FROM 'MENAJE' THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Este administrador solo puede preregistrar. Active «Puede hacer cambios» en Usuarios';
END;
$$;

DROP TRIGGER IF EXISTS zzz_activos_bloquear_admin_sin_permiso ON public.activos;
CREATE TRIGGER zzz_activos_bloquear_admin_sin_permiso
  BEFORE INSERT OR UPDATE OR DELETE ON public.activos
  FOR EACH ROW
  EXECUTE FUNCTION public.bloquear_cambio_admin_sin_permiso();

-- Menaje: borrar solo con el permiso.
DROP POLICY IF EXISTS activos_delete ON public.activos;
CREATE POLICY activos_delete ON public.activos
  FOR DELETE TO authenticated
  USING (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND categoria = 'MENAJE'
      AND estado_registro IS DISTINCT FROM 'DADO_DE_BAJA'
      AND entidad_id = public.my_entidad_id()
    )
  );

DROP POLICY IF EXISTS menaje_comprobantes_insert ON public.menaje_comprobantes;
CREATE POLICY menaje_comprobantes_insert ON public.menaje_comprobantes
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.is_contador() OR public.admin_puede_editar())
    AND EXISTS (
      SELECT 1 FROM public.activos a
      WHERE a.id = activo_id AND public.can_access_entidad(a.entidad_id)
    )
  );

DROP POLICY IF EXISTS menaje_comprobantes_update ON public.menaje_comprobantes;
CREATE POLICY menaje_comprobantes_update ON public.menaje_comprobantes
  FOR UPDATE TO authenticated
  USING (
    (public.is_contador() OR public.admin_puede_editar())
    AND EXISTS (
      SELECT 1 FROM public.activos a
      WHERE a.id = activo_id AND public.can_access_entidad(a.entidad_id)
    )
  )
  WITH CHECK (
    (public.is_contador() OR public.admin_puede_editar())
    AND EXISTS (
      SELECT 1 FROM public.activos a
      WHERE a.id = activo_id AND public.can_access_entidad(a.entidad_id)
    )
  );

DROP POLICY IF EXISTS menaje_comprobantes_delete ON public.menaje_comprobantes;
CREATE POLICY menaje_comprobantes_delete ON public.menaje_comprobantes
  FOR DELETE TO authenticated
  USING (
    (public.is_contador() OR public.admin_puede_editar())
    AND EXISTS (
      SELECT 1 FROM public.activos a
      WHERE a.id = activo_id AND public.can_access_entidad(a.entidad_id)
    )
  );

DROP POLICY IF EXISTS catalogo_insert_contador ON public.catalogo_nacional;
CREATE POLICY catalogo_insert_contador ON public.catalogo_nacional
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      public.is_contador()
      AND origen IN ('PROPIO', 'NACIONAL', 'MENAJE')
    )
    OR (
      origen = 'MENAJE'
      AND public.admin_puede_editar()
    )
  );

DROP POLICY IF EXISTS sedes_insert_admin ON public.sedes;
CREATE POLICY sedes_insert_admin ON public.sedes FOR INSERT TO authenticated
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() = entidad_id
    )
  );

DROP POLICY IF EXISTS sedes_update ON public.sedes;
CREATE POLICY sedes_update ON public.sedes FOR UPDATE TO authenticated
  USING (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() = entidad_id
    )
  )
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() = entidad_id
    )
  );

DROP POLICY IF EXISTS sedes_delete ON public.sedes;
CREATE POLICY sedes_delete ON public.sedes FOR DELETE TO authenticated
  USING (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() = entidad_id
    )
  );

DROP POLICY IF EXISTS ambientes_insert_admin ON public.ambientes;
CREATE POLICY ambientes_insert_admin ON public.ambientes FOR INSERT TO authenticated
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.sedes s
        WHERE s.id = sede_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  );

DROP POLICY IF EXISTS ambientes_update_admin ON public.ambientes;
CREATE POLICY ambientes_update_admin ON public.ambientes FOR UPDATE TO authenticated
  USING (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.sedes s
        WHERE s.id = sede_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  )
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.sedes s
        WHERE s.id = sede_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  );

DROP POLICY IF EXISTS edificios_insert_admin ON public.edificios;
CREATE POLICY edificios_insert_admin ON public.edificios FOR INSERT TO authenticated
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.sedes s
        WHERE s.id = sede_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  );

DROP POLICY IF EXISTS edificios_update_admin ON public.edificios;
CREATE POLICY edificios_update_admin ON public.edificios FOR UPDATE TO authenticated
  USING (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.sedes s
        WHERE s.id = sede_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  )
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.sedes s
        WHERE s.id = sede_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  );

DROP POLICY IF EXISTS espacios_insert_admin ON public.espacios;
CREATE POLICY espacios_insert_admin ON public.espacios FOR INSERT TO authenticated
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.sedes s
        WHERE s.id = sede_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  );

DROP POLICY IF EXISTS espacios_update_admin ON public.espacios;
CREATE POLICY espacios_update_admin ON public.espacios FOR UPDATE TO authenticated
  USING (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.sedes s
        WHERE s.id = sede_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  )
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.sedes s
        WHERE s.id = sede_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  );

DROP POLICY IF EXISTS pisos_insert_admin ON public.pisos;
CREATE POLICY pisos_insert_admin ON public.pisos FOR INSERT TO authenticated
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.edificios e
        JOIN public.sedes s ON s.id = e.sede_id
        WHERE e.id = edificio_id AND s.entidad_id = public.my_entidad_id()
      )
    )
  );

DROP POLICY IF EXISTS responsables_insert ON public.responsables;
CREATE POLICY responsables_insert ON public.responsables
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() = entidad_id
    )
  );

DROP POLICY IF EXISTS responsables_update ON public.responsables;
CREATE POLICY responsables_update ON public.responsables
  FOR UPDATE TO authenticated
  USING (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() = entidad_id
    )
  )
  WITH CHECK (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() = entidad_id
    )
  );

DROP POLICY IF EXISTS responsables_delete ON public.responsables;
CREATE POLICY responsables_delete ON public.responsables
  FOR DELETE TO authenticated
  USING (
    public.is_contador()
    OR (
      public.admin_puede_editar()
      AND public.my_entidad_id() = entidad_id
    )
  );
