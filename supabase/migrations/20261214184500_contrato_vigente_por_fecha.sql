-- El vigente es el contrato validado que cubre hoy y empezó más tarde.
-- El puesto copia cargo, horario y jornada de ese contrato.

CREATE TEMP TABLE elegido_vigente ON COMMIT DROP AS
WITH marcados AS (
  SELECT
    id,
    relacion_id,
    cargo,
    horario,
    jornada,
    fecha_inicio,
    fecha_fin,
    version,
    (
      fecha_inicio <= (timezone('America/Lima', now()))::date
      AND (fecha_fin IS NULL OR fecha_fin >= (timezone('America/Lima', now()))::date)
    ) AS cubre,
    fecha_inicio <= (timezone('America/Lima', now()))::date AS ya_inicio
  FROM planillas.contratos
  WHERE datos_confirmados
    AND estado <> 'BAJA'
    AND fecha_inicio IS NOT NULL
),
grupo AS (
  SELECT
    relacion_id,
    bool_or(cubre) AS hay_cubre,
    bool_or(ya_inicio) AS hay_pasado
  FROM marcados
  GROUP BY relacion_id
)
SELECT DISTINCT ON (m.relacion_id)
  m.id,
  m.relacion_id,
  m.cargo,
  m.horario,
  m.jornada
FROM marcados m
JOIN grupo g ON g.relacion_id = m.relacion_id
ORDER BY
  m.relacion_id,
  CASE
    WHEN g.hay_cubre AND m.cubre THEN 0
    WHEN NOT g.hay_cubre AND g.hay_pasado AND m.ya_inicio THEN 1
    WHEN NOT g.hay_cubre AND NOT g.hay_pasado THEN 2
    ELSE 3
  END,
  CASE
    WHEN (g.hay_cubre AND m.cubre) OR (NOT g.hay_cubre AND g.hay_pasado AND m.ya_inicio)
      THEN m.fecha_inicio
  END DESC NULLS LAST,
  CASE
    WHEN NOT g.hay_cubre AND NOT g.hay_pasado THEN m.fecha_inicio
  END ASC NULLS LAST,
  m.version DESC;

UPDATE planillas.contratos AS contrato
SET es_vigente = false
WHERE contrato.relacion_id IN (SELECT relacion_id FROM elegido_vigente)
  AND contrato.es_vigente;

UPDATE planillas.contratos AS contrato
SET es_vigente = true
FROM elegido_vigente AS elegido
WHERE contrato.id = elegido.id;

UPDATE planillas.relaciones_laborales AS relacion
SET
  cargo = COALESCE(elegido.cargo, relacion.cargo),
  horario = COALESCE(elegido.horario, relacion.horario),
  jornada = COALESCE(elegido.jornada, relacion.jornada)
FROM elegido_vigente AS elegido
WHERE relacion.id = elegido.relacion_id;
