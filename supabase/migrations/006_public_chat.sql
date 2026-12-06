-- VORTEX Engine · Fase 1: chat público de asistentes.
--
-- 1) assistants.public_chat: un asistente solo se expone en /chat/[slug] si el negocio (o VORTEX) lo
--    activa de forma explícita. Por defecto NINGÚN asistente es público.
-- 2) assistants.welcome_message / quick_replies: saludo y atajos propios de cada negocio (opcionales;
--    si están vacíos el chat usa textos genéricos que sirven para cualquier rubro).
-- 3) conversations.session_token_hash: el visitante anónimo recibe un token aleatorio al iniciar la
--    conversación; aquí se guarda solo su hash SHA-256. Sin el token nadie puede continuar ni leer
--    una conversación ajena, aunque conozca su UUID.

ALTER TABLE public.assistants
  ADD COLUMN IF NOT EXISTS public_chat BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.assistants
  ADD COLUMN IF NOT EXISTS welcome_message TEXT,
  ADD COLUMN IF NOT EXISTS quick_replies TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS session_token_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_assistants_public_chat
  ON public.assistants(organization_id) WHERE public_chat;
