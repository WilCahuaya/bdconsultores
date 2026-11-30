-- Clasifica observaciones que son solo CDSP o Asociación más un año
-- (ej. "2022 CDSP", "Asociacion 2026"). No modifica la observación.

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
      '[^A-Z]',
      '',
      'g'
    ) AS token
  FROM public.activos
  WHERE origen IS NULL
    AND observacion IS NOT NULL
) AS nota
WHERE public.activos.id = nota.id
  AND nota.token IN ('CDSP', 'ASOCIACION');
