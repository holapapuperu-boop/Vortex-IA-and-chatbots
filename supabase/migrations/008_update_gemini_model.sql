-- 008: Google retiró gemini-2.5-* (responden 404); gemini-3.6-flash es lento para chat. Pasa los asistentes que lo usan al modelo actual.
-- Solo cambia filas con esos modelos; el modelo siempre puede editarse por asistente.
UPDATE public.assistants
SET model = 'gemini-3.5-flash-lite'
WHERE provider = 'gemini' AND model IN ('gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-3.6-flash');
