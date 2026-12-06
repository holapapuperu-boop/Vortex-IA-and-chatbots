-- 009: los asistentes los administra solo VORTEX. El cliente (miembro de la organización) pasa a SOLO LECTURA.
-- Antes la política "Cliente ve y edita sus asistentes" permitía escribir directo desde el navegador
-- (con la clave pública), saltándose la app. Los administradores conservan "Admin puede todo en assistants".
-- Nota: las pantallas del portal ya no escriben en esta tabla (la app usa la clave de servidor en el panel admin).
DROP POLICY IF EXISTS "Cliente ve y edita sus asistentes" ON public.assistants;
DROP POLICY IF EXISTS "Cliente ve sus asistentes" ON public.assistants;

CREATE POLICY "Cliente ve sus asistentes" ON public.assistants
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.organization_members
      WHERE organization_id = assistants.organization_id
        AND user_id = auth.uid()
        AND status = 'active'
    )
  );
