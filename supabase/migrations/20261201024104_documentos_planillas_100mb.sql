-- El contrato firmado a veces llega unido, con los documentos de toda la entidad.
UPDATE storage.buckets
SET file_size_limit = 104857600
WHERE id = 'documentos-planillas';
