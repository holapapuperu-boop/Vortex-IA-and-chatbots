-- ============================================================
-- Migración 004: Endurecimiento de seguridad RLS
-- ============================================================

-- 1. Función helper SECURITY DEFINER para verificar rol admin sin recursión RLS en profiles
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND platform_role = 'admin'
  );
$$;

-- 2. Reemplazar política recursiva en profiles y proteger platform_role contra escalada de privilegios
DROP POLICY IF EXISTS "Admin ve todos los perfiles" ON public.profiles;
CREATE POLICY "Admin ve todos los perfiles" ON public.profiles
  FOR SELECT USING (public.is_platform_admin());

DROP POLICY IF EXISTS "Perfil propio editable" ON public.profiles;
CREATE POLICY "Perfil propio editable" ON public.profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND platform_role = (SELECT p.platform_role FROM public.profiles p WHERE p.id = auth.uid())
  );

-- 3. Eliminar exposición pública de invitations (el servidor valida tokens con service_role)
DROP POLICY IF EXISTS "Invitación visible por token (pública para verificar)" ON public.invitations;

-- 4. Restringir escritura en assistants, knowledge_entries e integrations a owner/manager (staff solo lectura)
DROP POLICY IF EXISTS "Cliente ve y edita sus asistentes" ON public.assistants;
CREATE POLICY "Cliente ve sus asistentes" ON public.assistants
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = assistants.organization_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
    )
  );
CREATE POLICY "Owner/Manager edita sus asistentes" ON public.assistants
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = assistants.organization_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
        AND om.role IN ('owner', 'manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = assistants.organization_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
        AND om.role IN ('owner', 'manager')
    )
  );

DROP POLICY IF EXISTS "Acceso por organización en knowledge" ON public.knowledge_entries;
CREATE POLICY "Lectura de knowledge por organización" ON public.knowledge_entries
  FOR SELECT USING (
    public.is_platform_admin() OR EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = knowledge_entries.organization_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
    )
  );
CREATE POLICY "Escritura de knowledge por owner/manager o admin" ON public.knowledge_entries
  FOR ALL USING (
    public.is_platform_admin() OR EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = knowledge_entries.organization_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
        AND om.role IN ('owner', 'manager')
    )
  )
  WITH CHECK (
    public.is_platform_admin() OR EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = knowledge_entries.organization_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
        AND om.role IN ('owner', 'manager')
    )
  );

DROP POLICY IF EXISTS "Acceso por organización en integrations" ON public.integrations;
CREATE POLICY "Integrations solo owner/manager o admin" ON public.integrations
  FOR ALL USING (
    public.is_platform_admin() OR EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = integrations.organization_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
        AND om.role IN ('owner', 'manager')
    )
  )
  WITH CHECK (
    public.is_platform_admin() OR EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = integrations.organization_id
        AND om.user_id = auth.uid()
        AND om.status = 'active'
        AND om.role IN ('owner', 'manager')
    )
  );
