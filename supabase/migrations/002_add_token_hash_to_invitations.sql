-- Migración 002: agregar token_hash a invitations
-- El token raw se envía en el URL; aquí solo guardamos el hash SHA-256 por seguridad

-- Agregar columna token_hash
ALTER TABLE public.invitations
  ADD COLUMN IF NOT EXISTS token_hash TEXT;

-- Índice único para búsquedas rápidas por token
CREATE UNIQUE INDEX IF NOT EXISTS invitations_token_hash_idx
  ON public.invitations (token_hash)
  WHERE token_hash IS NOT NULL;

-- Comentario descriptivo
COMMENT ON COLUMN public.invitations.token_hash IS
  'SHA-256 del token raw que viaja en el URL. Nunca almacenamos el token en texto plano.';
