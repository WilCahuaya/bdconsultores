-- Un trabajador tiene una sola alta y una sola baja de T-Registro.
-- El doble clic en «Guardar alta» insertaba una segunda fila igual.

DELETE FROM planillas.t_registro AS repetida
USING planillas.t_registro AS queda
WHERE repetida.relacion_id = queda.relacion_id
  AND repetida.tipo = queda.tipo
  AND (
    repetida.created_at > queda.created_at
    OR (repetida.created_at = queda.created_at AND repetida.id > queda.id)
  );

CREATE UNIQUE INDEX IF NOT EXISTS t_registro_relacion_tipo_unique
  ON planillas.t_registro (relacion_id, tipo);
