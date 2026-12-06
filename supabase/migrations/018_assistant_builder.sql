-- 018: guarda cómo se armó un asistente con el constructor guiado (plantilla, reglas activadas/editadas, herramientas).
-- Segura de repetir. Solo AGREGA una columna; no toca datos. Sin ella el constructor sigue creando el asistente
-- (con sus instrucciones ya compuestas), solo que no puede volver a abrirlo en el constructor.
-- Nota: si otra rama ya usa el número 018, renombra este archivo al siguiente libre (es independiente de las demás).

ALTER TABLE public.assistants
  ADD COLUMN IF NOT EXISTS builder_config JSONB
  CHECK (builder_config IS NULL OR (jsonb_typeof(builder_config) = 'object' AND length(builder_config::text) <= 30000));
