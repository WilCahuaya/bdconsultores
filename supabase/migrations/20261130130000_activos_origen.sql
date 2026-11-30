-- Origen del bien (CDSP o Asociación), independiente de la observación.
-- La observación se conserva tal cual.

ALTER TABLE public.activos
  ADD COLUMN IF NOT EXISTS origen text;

ALTER TABLE public.activos
  DROP CONSTRAINT IF EXISTS activos_origen_check;

ALTER TABLE public.activos
  ADD CONSTRAINT activos_origen_check
  CHECK (origen IS NULL OR origen IN ('CDSP', 'ASOCIACION'));

COMMENT ON COLUMN public.activos.origen IS
  'Titular del bien: CDSP o ASOCIACION. No reemplaza la observación.';

UPDATE public.activos
SET origen = CASE nota.token
  WHEN 'CDSP' THEN 'CDSP'
  WHEN 'ASOCIACION' THEN 'ASOCIACION'
  ELSE public.activos.origen
END
FROM (
  SELECT
    id,
    regexp_replace(
      translate(
        upper(trim(
          CASE
            WHEN position(E'\n---ADMIN---\n' IN coalesce(observacion, '')) > 0
              THEN left(observacion, position(E'\n---ADMIN---\n' IN observacion) - 1)
            ELSE coalesce(observacion, '')
          END
        )),
        'ÁÉÍÓÚÜ',
        'AEIOUU'
      ),
      '[^A-Z0-9]',
      '',
      'g'
    ) AS token
  FROM public.activos
  WHERE origen IS NULL
    AND observacion IS NOT NULL
) AS nota
WHERE public.activos.id = nota.id
  AND nota.token IN ('CDSP', 'ASOCIACION');

CREATE OR REPLACE FUNCTION public.create_activos_similares(
  p_activo_id UUID,
  p_cantidad INTEGER,
  p_sede_id UUID DEFAULT NULL,
  p_ambiente_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_template public.activos%ROWTYPE;
  v_i INTEGER;
  v_first TEXT;
  v_last TEXT;
  v_codigo TEXT;
  v_estado public.estado_registro;
  v_sede_id UUID;
  v_ambiente_id UUID;
  v_posible_ambiente_id UUID;
  v_ambiente public.ambientes%ROWTYPE;
  v_sede_entidad_id UUID;
BEGIN
  IF p_cantidad IS NULL OR p_cantidad < 1 OR p_cantidad > 500 THEN
    RAISE EXCEPTION 'La cantidad debe estar entre 1 y 500';
  END IF;

  SELECT * INTO v_template
  FROM public.activos
  WHERE id = p_activo_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Activo no encontrado';
  END IF;

  IF NOT public.can_access_entidad(v_template.entidad_id) THEN
    RAISE EXCEPTION 'Sin permiso para esta entidad';
  END IF;

  IF v_template.estado_registro = 'DADO_DE_BAJA' THEN
    RAISE EXCEPTION 'No puede duplicar un activo dado de baja';
  END IF;

  v_posible_ambiente_id := v_template.posible_ambiente_id;

  IF p_ambiente_id IS NOT NULL THEN
    SELECT * INTO v_ambiente
    FROM public.ambientes
    WHERE id = p_ambiente_id
      AND activo = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Ambiente no encontrado o inactivo';
    END IF;

    SELECT entidad_id INTO v_sede_entidad_id
    FROM public.sedes
    WHERE id = v_ambiente.sede_id
      AND activo = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Sede del ambiente no encontrada o inactiva';
    END IF;

    IF v_sede_entidad_id <> v_template.entidad_id THEN
      RAISE EXCEPTION 'El ambiente debe pertenecer a la misma entidad';
    END IF;

    IF p_sede_id IS NOT NULL AND p_sede_id <> v_ambiente.sede_id THEN
      RAISE EXCEPTION 'La sede no coincide con el ambiente seleccionado';
    END IF;

    v_sede_id := v_ambiente.sede_id;
    v_ambiente_id := p_ambiente_id;

    IF v_template.estado_registro = 'PREREGISTRADO'
       AND NOT v_ambiente.es_preregistro THEN
      v_posible_ambiente_id := p_ambiente_id;
    END IF;
  ELSE
    v_sede_id := v_template.sede_id;
    v_ambiente_id := v_template.ambiente_id;
  END IF;

  FOR v_i IN 1..p_cantidad LOOP
    INSERT INTO public.activos (
      entidad_id,
      sede_id,
      ambiente_id,
      posible_ambiente_id,
      codigo_catalogo,
      nombre,
      nombre_etiqueta,
      descripcion,
      caracteristicas,
      estado_bien,
      categoria,
      marca,
      modelo,
      color,
      medidas,
      medida_largo,
      medida_ancho,
      medida_altura,
      depreciacion,
      observacion,
      origen,
      responsable,
      valor_adquisicion,
      valor_es_mercado,
      fecha_adquisicion,
      fecha_inicio_depreciacion,
      incremento_detalle,
      valor_incremento,
      vida_util_meses,
      comprobante_serie,
      comprobante_path,
      foto_path,
      estado_registro
    )
    VALUES (
      v_template.entidad_id,
      v_sede_id,
      v_ambiente_id,
      v_posible_ambiente_id,
      v_template.codigo_catalogo,
      v_template.nombre,
      v_template.nombre_etiqueta,
      v_template.descripcion,
      v_template.caracteristicas,
      v_template.estado_bien,
      v_template.categoria,
      v_template.marca,
      v_template.modelo,
      v_template.color,
      v_template.medidas,
      v_template.medida_largo,
      v_template.medida_ancho,
      v_template.medida_altura,
      v_template.depreciacion,
      v_template.observacion,
      v_template.origen,
      v_template.responsable,
      v_template.valor_adquisicion,
      v_template.valor_es_mercado,
      v_template.fecha_adquisicion,
      v_template.fecha_inicio_depreciacion,
      v_template.incremento_detalle,
      v_template.valor_incremento,
      v_template.vida_util_meses,
      v_template.comprobante_serie,
      v_template.comprobante_path,
      v_template.foto_path,
      v_template.estado_registro
    )
    RETURNING codigo_barras, estado_registro INTO v_codigo, v_estado;

    IF v_i = 1 THEN
      v_first := v_codigo;
    END IF;
    v_last := v_codigo;
  END LOOP;

  RETURN jsonb_build_object(
    'creados', p_cantidad,
    'estado_registro', v_estado::TEXT,
    'primer_codigo_barras', v_first,
    'ultimo_codigo_barras', v_last,
    'sede_id', v_sede_id,
    'ambiente_id', v_ambiente_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_activos_similares(
  p_activo_id UUID,
  p_patch JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_template public.activos%ROWTYPE;
  v_updated INTEGER;
  v_total INTEGER;
  v_responsable TEXT;
  v_sede_id UUID;
  v_ambiente_id UUID;
  v_es_contador BOOLEAN;
  v_key TEXT;
  v_allowed TEXT[];
  v_forbidden TEXT[] := ARRAY[
    'id', 'entidad_id', 'correlativo', 'codigo_barras', 'serie',
    'estado_registro', 'motivo_baja', 'created_by', 'created_at', 'updated_at',
    'nombre', 'codigo_catalogo', 'nombre_etiqueta', 'descripcion'
  ];
  v_clear_comprobante BOOLEAN := FALSE;
BEGIN
  IF p_patch IS NULL OR p_patch = '{}'::JSONB THEN
    RAISE EXCEPTION 'No hay cambios para aplicar';
  END IF;

  SELECT * INTO v_template
  FROM public.activos
  WHERE id = p_activo_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Activo no encontrado';
  END IF;

  IF NOT public.can_access_entidad(v_template.entidad_id) THEN
    RAISE EXCEPTION 'Sin permiso para esta entidad';
  END IF;

  IF v_template.estado_registro = 'DADO_DE_BAJA' THEN
    RAISE EXCEPTION 'No puede editar ejemplares de un activo dado de baja';
  END IF;

  SELECT count(*)::INTEGER INTO v_total
  FROM public.activos a
  WHERE public.activo_es_ejemplar_similar(a, v_template);

  IF v_total < 2 THEN
    RAISE EXCEPTION 'No hay suficientes ejemplares para edición masiva';
  END IF;

  FOR v_key IN SELECT jsonb_object_keys(p_patch)
  LOOP
    IF v_key = ANY (v_forbidden) THEN
      RAISE EXCEPTION 'Campo no permitido en edición masiva: %', v_key;
    END IF;
  END LOOP;

  v_es_contador := public.is_contador();

  IF v_es_contador THEN
    v_allowed := ARRAY[
      'categoria',
      'cuenta_contable_codigo',
      'cuenta_contable_nombre',
      'marca',
      'modelo',
      'color',
      'medidas',
      'caracteristicas',
      'estado_bien',
      'observacion',
      'origen',
      'valor_adquisicion',
      'valor_es_mercado',
      'fecha_adquisicion',
      'fecha_inicio_depreciacion',
      'incremento_detalle',
      'valor_incremento',
      'comprobante_serie',
      'comprobante_path',
      'foto_path',
      'depreciacion',
      'vida_util_meses'
    ];
    IF v_template.estado_registro = 'PREREGISTRADO' THEN
      v_allowed := v_allowed || ARRAY['posible_ambiente_id'];
    END IF;
  ELSIF v_template.estado_registro = 'PREREGISTRADO' THEN
    v_allowed := ARRAY[
      'categoria',
      'marca',
      'modelo',
      'color',
      'medidas',
      'caracteristicas',
      'estado_bien',
      'observacion',
      'origen',
      'valor_adquisicion',
      'valor_es_mercado',
      'fecha_adquisicion',
      'fecha_inicio_depreciacion',
      'incremento_detalle',
      'valor_incremento',
      'comprobante_serie',
      'comprobante_path',
      'foto_path',
      'posible_ambiente_id'
    ];
  ELSE
    v_allowed := ARRAY[
      'sede_id',
      'ambiente_id',
      'estado_bien',
      'observacion_admin',
      'origen'
    ];
  END IF;

  FOR v_key IN SELECT jsonb_object_keys(p_patch)
  LOOP
    IF NOT (v_key = ANY (v_allowed)) THEN
      RAISE EXCEPTION 'Campo no permitido para su rol: %', v_key;
    END IF;
  END LOOP;

  IF p_patch ? 'valor_es_mercado' AND (p_patch->>'valor_es_mercado')::BOOLEAN THEN
    v_clear_comprobante := TRUE;
  END IF;

  v_sede_id := CASE
    WHEN p_patch ? 'sede_id' THEN NULLIF(p_patch->>'sede_id', '')::UUID
    ELSE NULL
  END;
  v_ambiente_id := CASE
    WHEN p_patch ? 'ambiente_id' THEN NULLIF(p_patch->>'ambiente_id', '')::UUID
    ELSE NULL
  END;

  IF v_ambiente_id IS NOT NULL THEN
    SELECT a.sede_id, coalesce(trim(a.responsable), '')
    INTO v_sede_id, v_responsable
    FROM public.ambientes a
    WHERE a.id = v_ambiente_id
      AND a.activo = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Ambiente no encontrado o inactivo';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.sedes s
      WHERE s.id = v_sede_id
        AND s.entidad_id = v_template.entidad_id
        AND s.activo = TRUE
    ) THEN
      RAISE EXCEPTION 'La sede del ambiente no pertenece a la entidad';
    END IF;

    IF p_patch ? 'sede_id' AND v_sede_id IS DISTINCT FROM NULLIF(p_patch->>'sede_id', '')::UUID THEN
      RAISE EXCEPTION 'La sede no coincide con el ambiente seleccionado';
    END IF;
  ELSIF v_sede_id IS NOT NULL AND NOT (p_patch ? 'ambiente_id') THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.sedes s
      WHERE s.id = v_sede_id
        AND s.entidad_id = v_template.entidad_id
        AND s.activo = TRUE
    ) THEN
      RAISE EXCEPTION 'Sede no válida para la entidad';
    END IF;
  END IF;

  IF v_template.estado_registro = 'REGISTRADO'
     AND (p_patch ? 'sede_id' OR p_patch ? 'ambiente_id')
     AND (v_sede_id IS NULL OR v_ambiente_id IS NULL) THEN
    RAISE EXCEPTION 'Seleccione sede y ambiente';
  END IF;

  UPDATE public.activos a
  SET
    categoria = CASE WHEN p_patch ? 'categoria'
      THEN (p_patch->>'categoria')::public.categoria_bien ELSE a.categoria END,
    cuenta_contable_codigo = CASE WHEN p_patch ? 'cuenta_contable_codigo'
      THEN NULLIF(trim(p_patch->>'cuenta_contable_codigo'), '') ELSE a.cuenta_contable_codigo END,
    cuenta_contable_nombre = CASE WHEN p_patch ? 'cuenta_contable_nombre'
      THEN NULLIF(trim(p_patch->>'cuenta_contable_nombre'), '') ELSE a.cuenta_contable_nombre END,
    marca = CASE WHEN p_patch ? 'marca'
      THEN NULLIF(trim(p_patch->>'marca'), '') ELSE a.marca END,
    modelo = CASE WHEN p_patch ? 'modelo'
      THEN NULLIF(trim(p_patch->>'modelo'), '') ELSE a.modelo END,
    color = CASE WHEN p_patch ? 'color'
      THEN NULLIF(trim(p_patch->>'color'), '') ELSE a.color END,
    medidas = CASE WHEN p_patch ? 'medidas'
      THEN NULLIF(trim(p_patch->>'medidas'), '') ELSE a.medidas END,
    caracteristicas = CASE WHEN p_patch ? 'caracteristicas'
      THEN NULLIF(trim(p_patch->>'caracteristicas'), '') ELSE a.caracteristicas END,
    estado_bien = CASE WHEN p_patch ? 'estado_bien'
      THEN (p_patch->>'estado_bien')::public.estado_bien ELSE a.estado_bien END,
    observacion = CASE
      WHEN p_patch ? 'observacion_admin'
        THEN public.merge_observacion_admin(a.observacion, p_patch->>'observacion_admin')
      WHEN p_patch ? 'observacion'
        THEN NULLIF(trim(p_patch->>'observacion'), '')
      ELSE a.observacion
    END,
    origen = CASE WHEN p_patch ? 'origen'
      THEN NULLIF(translate(upper(trim(p_patch->>'origen')), 'ÁÉÍÓÚÜ', 'AEIOUU'), '')
      ELSE a.origen
    END,
    valor_adquisicion = CASE WHEN p_patch ? 'valor_adquisicion'
      THEN NULLIF(p_patch->>'valor_adquisicion', '')::NUMERIC ELSE a.valor_adquisicion END,
    valor_es_mercado = CASE WHEN p_patch ? 'valor_es_mercado'
      THEN (p_patch->>'valor_es_mercado')::BOOLEAN ELSE a.valor_es_mercado END,
    fecha_adquisicion = CASE WHEN p_patch ? 'fecha_adquisicion'
      THEN NULLIF(p_patch->>'fecha_adquisicion', '')::DATE ELSE a.fecha_adquisicion END,
    fecha_inicio_depreciacion = CASE WHEN p_patch ? 'fecha_inicio_depreciacion'
      THEN NULLIF(p_patch->>'fecha_inicio_depreciacion', '')::DATE ELSE a.fecha_inicio_depreciacion END,
    incremento_detalle = CASE WHEN p_patch ? 'incremento_detalle'
      THEN NULLIF(trim(p_patch->>'incremento_detalle'), '') ELSE a.incremento_detalle END,
    valor_incremento = CASE WHEN p_patch ? 'valor_incremento'
      THEN NULLIF(p_patch->>'valor_incremento', '')::NUMERIC ELSE a.valor_incremento END,
    comprobante_serie = CASE
      WHEN v_clear_comprobante THEN NULL
      WHEN p_patch ? 'comprobante_serie'
        THEN NULLIF(trim(p_patch->>'comprobante_serie'), '')
      ELSE a.comprobante_serie
    END,
    comprobante_path = CASE
      WHEN v_clear_comprobante THEN NULL
      WHEN p_patch ? 'comprobante_path'
        THEN NULLIF(trim(p_patch->>'comprobante_path'), '')
      ELSE a.comprobante_path
    END,
    foto_path = CASE WHEN p_patch ? 'foto_path'
      THEN NULLIF(trim(p_patch->>'foto_path'), '') ELSE a.foto_path END,
    depreciacion = CASE WHEN p_patch ? 'depreciacion'
      THEN NULLIF(trim(p_patch->>'depreciacion'), '') ELSE a.depreciacion END,
    vida_util_meses = CASE WHEN p_patch ? 'vida_util_meses'
      THEN NULLIF(p_patch->>'vida_util_meses', '')::INTEGER ELSE a.vida_util_meses END,
    sede_id = CASE
      WHEN p_patch ? 'ambiente_id' AND v_ambiente_id IS NOT NULL THEN v_sede_id
      WHEN p_patch ? 'sede_id' THEN v_sede_id
      ELSE a.sede_id
    END,
    ambiente_id = CASE WHEN p_patch ? 'ambiente_id'
      THEN v_ambiente_id ELSE a.ambiente_id END,
    posible_ambiente_id = CASE WHEN p_patch ? 'posible_ambiente_id'
      THEN NULLIF(p_patch->>'posible_ambiente_id', '')::UUID ELSE a.posible_ambiente_id END,
    responsable = CASE
      WHEN p_patch ? 'ambiente_id' AND v_ambiente_id IS NOT NULL THEN NULLIF(v_responsable, '')
      ELSE a.responsable
    END,
    updated_by = auth.uid()
  WHERE public.activo_es_ejemplar_similar(a, v_template)
    AND a.estado_registro <> 'DADO_DE_BAJA';

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  RETURN jsonb_build_object('actualizados', v_updated);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_activos_seleccion(
  p_ids UUID[],
  p_patch JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ids UUID[];
  v_esperados INTEGER;
  v_encontrados INTEGER;
  v_entidades INTEGER;
  v_nombres INTEGER;
  v_estados INTEGER;
  v_bajas INTEGER;
  v_entidad UUID;
  v_nombre TEXT;
  v_estado public.estado_registro;
  v_updated INTEGER;
  v_es_contador BOOLEAN;
  v_key TEXT;
  v_allowed TEXT[];
  v_forbidden TEXT[] := ARRAY[
    'id', 'entidad_id', 'correlativo', 'codigo_barras', 'serie',
    'estado_registro', 'motivo_baja', 'created_by', 'created_at', 'updated_at',
    'nombre', 'codigo_catalogo', 'nombre_etiqueta', 'descripcion',
    'sede_id', 'ambiente_id'
  ];
  v_clear_comprobante BOOLEAN := FALSE;
BEGIN
  IF p_patch IS NULL OR p_patch = '{}'::JSONB THEN
    RAISE EXCEPTION 'No hay cambios para aplicar';
  END IF;

  SELECT coalesce(array_agg(DISTINCT id), '{}')
  INTO v_ids
  FROM unnest(coalesce(p_ids, '{}'::UUID[])) AS id
  WHERE id IS NOT NULL;

  v_esperados := coalesce(cardinality(v_ids), 0);
  IF v_esperados < 2 THEN
    RAISE EXCEPTION 'Seleccione al menos dos bienes';
  END IF;
  IF v_esperados > 500 THEN
    RAISE EXCEPTION 'Máximo 500 bienes por edición';
  END IF;

  SELECT
    count(*)::INTEGER,
    count(DISTINCT a.entidad_id)::INTEGER,
    count(DISTINCT trim(a.nombre))::INTEGER,
    count(DISTINCT a.estado_registro)::INTEGER,
    count(*) FILTER (WHERE a.estado_registro = 'DADO_DE_BAJA')::INTEGER,
    min(a.entidad_id::text)::uuid,
    min(trim(a.nombre)),
    min(a.estado_registro)
  INTO
    v_encontrados,
    v_entidades,
    v_nombres,
    v_estados,
    v_bajas,
    v_entidad,
    v_nombre,
    v_estado
  FROM public.activos a
  WHERE a.id = ANY (v_ids);

  IF v_encontrados <> v_esperados THEN
    RAISE EXCEPTION 'Alguno de los bienes seleccionados ya no existe';
  END IF;
  IF v_bajas > 0 THEN
    RAISE EXCEPTION 'No puede editar bienes dados de baja';
  END IF;
  IF v_entidades <> 1 OR v_entidad IS NULL THEN
    RAISE EXCEPTION 'Los bienes seleccionados deben ser de la misma entidad';
  END IF;
  IF NOT public.can_access_entidad(v_entidad) THEN
    RAISE EXCEPTION 'Sin permiso para esta entidad';
  END IF;
  IF v_nombres <> 1 OR v_nombre IS NULL OR v_nombre = '' THEN
    RAISE EXCEPTION 'Solo puede editar juntos bienes con el mismo nombre';
  END IF;
  IF v_estados <> 1 OR v_estado IS NULL THEN
    RAISE EXCEPTION 'Los bienes seleccionados deben tener el mismo estado de registro';
  END IF;

  FOR v_key IN SELECT jsonb_object_keys(p_patch)
  LOOP
    IF v_key = ANY (v_forbidden) THEN
      RAISE EXCEPTION 'Campo no permitido en edición de la selección: %', v_key;
    END IF;
  END LOOP;

  v_es_contador := public.is_contador();

  IF v_es_contador THEN
    v_allowed := ARRAY[
      'categoria',
      'cuenta_contable_codigo',
      'cuenta_contable_nombre',
      'marca',
      'modelo',
      'color',
      'medidas',
      'caracteristicas',
      'estado_bien',
      'observacion',
      'origen',
      'valor_adquisicion',
      'valor_es_mercado',
      'fecha_adquisicion',
      'fecha_inicio_depreciacion',
      'incremento_detalle',
      'valor_incremento',
      'comprobante_serie',
      'comprobante_path',
      'foto_path',
      'depreciacion',
      'vida_util_meses'
    ];
    IF v_estado = 'PREREGISTRADO' THEN
      v_allowed := v_allowed || ARRAY['posible_ambiente_id'];
    END IF;
  ELSIF v_estado = 'PREREGISTRADO' THEN
    v_allowed := ARRAY[
      'categoria',
      'marca',
      'modelo',
      'color',
      'medidas',
      'caracteristicas',
      'estado_bien',
      'observacion',
      'origen',
      'valor_adquisicion',
      'valor_es_mercado',
      'fecha_adquisicion',
      'fecha_inicio_depreciacion',
      'incremento_detalle',
      'valor_incremento',
      'comprobante_serie',
      'comprobante_path',
      'foto_path',
      'posible_ambiente_id'
    ];
  ELSE
    v_allowed := ARRAY[
      'estado_bien',
      'observacion_admin',
      'origen'
    ];
  END IF;

  FOR v_key IN SELECT jsonb_object_keys(p_patch)
  LOOP
    IF NOT (v_key = ANY (v_allowed)) THEN
      RAISE EXCEPTION 'Campo no permitido para su rol: %', v_key;
    END IF;
  END LOOP;

  IF p_patch ? 'valor_es_mercado' AND (p_patch->>'valor_es_mercado')::BOOLEAN THEN
    v_clear_comprobante := TRUE;
  END IF;

  UPDATE public.activos a
  SET
    categoria = CASE WHEN p_patch ? 'categoria'
      THEN (p_patch->>'categoria')::public.categoria_bien ELSE a.categoria END,
    cuenta_contable_codigo = CASE WHEN p_patch ? 'cuenta_contable_codigo'
      THEN NULLIF(trim(p_patch->>'cuenta_contable_codigo'), '') ELSE a.cuenta_contable_codigo END,
    cuenta_contable_nombre = CASE WHEN p_patch ? 'cuenta_contable_nombre'
      THEN NULLIF(trim(p_patch->>'cuenta_contable_nombre'), '') ELSE a.cuenta_contable_nombre END,
    marca = CASE WHEN p_patch ? 'marca'
      THEN NULLIF(trim(p_patch->>'marca'), '') ELSE a.marca END,
    modelo = CASE WHEN p_patch ? 'modelo'
      THEN NULLIF(trim(p_patch->>'modelo'), '') ELSE a.modelo END,
    color = CASE WHEN p_patch ? 'color'
      THEN NULLIF(trim(p_patch->>'color'), '') ELSE a.color END,
    medidas = CASE WHEN p_patch ? 'medidas'
      THEN NULLIF(trim(p_patch->>'medidas'), '') ELSE a.medidas END,
    caracteristicas = CASE WHEN p_patch ? 'caracteristicas'
      THEN NULLIF(trim(p_patch->>'caracteristicas'), '') ELSE a.caracteristicas END,
    estado_bien = CASE WHEN p_patch ? 'estado_bien'
      THEN (p_patch->>'estado_bien')::public.estado_bien ELSE a.estado_bien END,
    observacion = CASE
      WHEN p_patch ? 'observacion_admin'
        THEN public.merge_observacion_admin(a.observacion, p_patch->>'observacion_admin')
      WHEN p_patch ? 'observacion'
        THEN NULLIF(trim(p_patch->>'observacion'), '')
      ELSE a.observacion
    END,
    origen = CASE WHEN p_patch ? 'origen'
      THEN NULLIF(translate(upper(trim(p_patch->>'origen')), 'ÁÉÍÓÚÜ', 'AEIOUU'), '')
      ELSE a.origen
    END,
    valor_adquisicion = CASE WHEN p_patch ? 'valor_adquisicion'
      THEN NULLIF(p_patch->>'valor_adquisicion', '')::NUMERIC ELSE a.valor_adquisicion END,
    valor_es_mercado = CASE WHEN p_patch ? 'valor_es_mercado'
      THEN (p_patch->>'valor_es_mercado')::BOOLEAN ELSE a.valor_es_mercado END,
    fecha_adquisicion = CASE WHEN p_patch ? 'fecha_adquisicion'
      THEN NULLIF(p_patch->>'fecha_adquisicion', '')::DATE ELSE a.fecha_adquisicion END,
    fecha_inicio_depreciacion = CASE WHEN p_patch ? 'fecha_inicio_depreciacion'
      THEN NULLIF(p_patch->>'fecha_inicio_depreciacion', '')::DATE ELSE a.fecha_inicio_depreciacion END,
    incremento_detalle = CASE WHEN p_patch ? 'incremento_detalle'
      THEN NULLIF(trim(p_patch->>'incremento_detalle'), '') ELSE a.incremento_detalle END,
    valor_incremento = CASE WHEN p_patch ? 'valor_incremento'
      THEN NULLIF(p_patch->>'valor_incremento', '')::NUMERIC ELSE a.valor_incremento END,
    comprobante_serie = CASE
      WHEN v_clear_comprobante THEN NULL
      WHEN p_patch ? 'comprobante_serie'
        THEN NULLIF(trim(p_patch->>'comprobante_serie'), '')
      ELSE a.comprobante_serie
    END,
    comprobante_path = CASE
      WHEN v_clear_comprobante THEN NULL
      WHEN p_patch ? 'comprobante_path'
        THEN NULLIF(trim(p_patch->>'comprobante_path'), '')
      ELSE a.comprobante_path
    END,
    foto_path = CASE WHEN p_patch ? 'foto_path'
      THEN NULLIF(trim(p_patch->>'foto_path'), '') ELSE a.foto_path END,
    depreciacion = CASE WHEN p_patch ? 'depreciacion'
      THEN NULLIF(trim(p_patch->>'depreciacion'), '') ELSE a.depreciacion END,
    vida_util_meses = CASE WHEN p_patch ? 'vida_util_meses'
      THEN NULLIF(p_patch->>'vida_util_meses', '')::INTEGER ELSE a.vida_util_meses END,
    posible_ambiente_id = CASE WHEN p_patch ? 'posible_ambiente_id'
      THEN NULLIF(p_patch->>'posible_ambiente_id', '')::UUID ELSE a.posible_ambiente_id END,
    updated_by = auth.uid()
  WHERE a.id = ANY (v_ids)
    AND a.entidad_id = v_entidad
    AND trim(a.nombre) = v_nombre
    AND a.estado_registro = v_estado;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated <> v_esperados THEN
    RAISE EXCEPTION 'No se pudieron actualizar todos los bienes seleccionados';
  END IF;

  RETURN jsonb_build_object('actualizados', v_updated);
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_activos_seleccion(UUID[], JSONB) TO authenticated;

NOTIFY pgrst, 'reload schema';
