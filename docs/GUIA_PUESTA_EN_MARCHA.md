# Guía de puesta en marcha (lo que le toca al dueño)

Todo el código ya está subido (rama `engine/fase-1`) y probado con pruebas automáticas. Lo que sigue necesita TUS cuentas y credenciales. Hazlo en este orden; la pantalla **Dashboard → Configuración → "Estado de la instalación"** te dice en vivo qué falta (✔ listo, ● falta; nunca muestra secretos).

## 1. Base de datos (15 min) — obligatorio
1. Supabase → SQL Editor → New query.
2. Abre `supabase/bundles/013-021.sql` (en el repo), copia TODO y pégalo → Run. Incluye 013, 014, 015, 016, 017, 018, 019, 020 y 021 y es seguro repetirlo.
3. Si NUNCA aplicaste 007, 010, 011 o 012, aplícalas antes (están en `supabase/migrations/`, una por una, en orden).
4. Las migraciones 016 y 017 (WhatsApp por QR / Baileys) ya vienen dentro del paquete del paso 2; no hay que aplicarlas aparte.
5. Verifica en "Estado de la instalación" que las migraciones salgan ✔.

## 2. Credenciales en Vercel (15 min) — Settings → Environment Variables
| Variable | Para qué | Cómo conseguirla |
|---|---|---|
| `GEMINI_API_KEY` (**obligatoria**) | La IA de los asistentes | https://aistudio.google.com/apikey → Create API key |
| `NEXT_PUBLIC_APP_URL` (**obligatoria**) | Enlaces de correos e invitaciones | La dirección pública, p. ej. `https://vortex-ia-y-automatizaciones.vercel.app` |
| `RESEND_API_KEY` y `NOTIFY_FROM_EMAIL` (recomendada) | Avisos por correo (transferencias, solicitudes, citas) | https://resend.com → API Keys. Con el remitente de prueba solo llegan a TU correo; para clientes verifica un dominio en Resend |
| `GOOGLE_SERVICE_ACCOUNT_JSON` (opcional) | Citas en Google Calendar | Ver sección 3 |
| `WOMPI_APP_ID`, `WOMPI_API_SECRET` (opcional) | Cobros con tarjeta | Cuenta Wompi (requiere negocio registrado) |
Después de guardar variables: Vercel → Deployments → ⋯ → **Redeploy**.

## 3. Google Calendar (20 min) — opcional
1. https://console.cloud.google.com → crear proyecto "VORTEX".
2. APIs y servicios → Biblioteca → habilitar **Google Calendar API**.
3. IAM y administración → Cuentas de servicio → Crear (nombre `vortex-calendar`, sin roles) → pestaña Claves → Agregar clave → JSON (se descarga).
4. Abre el archivo, copia TODO su contenido y pégalo como valor de `GOOGLE_SERVICE_ACCOUNT_JSON` en Vercel → Redeploy.
5. **Por cada negocio:** el dueño abre Google Calendar → Configuración de su calendario → "Compartir con personas específicas" → agrega el correo de la cuenta de servicio (lo muestra la tarjeta "Google Calendar" en la ficha del cliente) con permiso **"Hacer cambios en eventos"** → copia el "ID del calendario" (sección "Integrar el calendario") → tú lo pegas en la tarjeta y pulsas "Probar conexión".

## 4. Prueba de punta a punta (30 min)
1. Dashboard → Clientes → entra a un negocio con plan Secretaria o superior (o crea uno de prueba).
2. **Constructor guiado**: elige plantilla → ajusta reglas → crea. Sube el catálogo (plantilla Excel) en Conocimiento. Pruébalo y actívalo.
3. Tarjeta **"Citas del asistente"**: activa, define horario, guarda.
4. En el chat del asistente pide una cita (ej. "quiero una cita el martes a las 3"). Debe: confirmar con un texto del sistema, aparecer en Portal → Citas, llegar el correo y (si conectaste Google) aparecer en el calendario.
5. Confirma o cancela la cita desde el portal y revisa que el evento cambie en Google.

## 5. WhatsApp con Baileys (WhatsApp por QR) — es el primer proveedor
Ya está en el repositorio (`engine/fase-1`). Guía completa: `docs/WHATSAPP-BAILEYS.md`; traspaso técnico: `docs/README_BAILEYS_HANDOFF.md`. Lo que te toca:
1. Las migraciones 016 y 017 ya van en el paquete del paso 1 (verifica que "Estado de la instalación" muestre ✔ en ambas; la 017 crea el bucket privado `whatsapp-media`; si no se creó, créalo en Supabase → Storage, privado, límite 10 MB).
2. Genera dos secretos (cada uno con `openssl rand -hex 32`): `VORTEX_INTERNAL_SECRET` (el MISMO valor en Vercel y en el servidor de Baileys) y `SESSION_ENCRYPTION_KEY` (solo en el servidor de Baileys; guárdala en un gestor de contraseñas: si se pierde hay que re-escanear el QR de todos los negocios).
3. Despliega la carpeta `baileys-server/` en Railway o Render como servicio Docker, **UNA sola instancia**, con las variables de `baileys-server/.env.example`.
4. En Vercel agrega `VORTEX_INTERNAL_SECRET` y `BAILEYS_SERVER_URL` (https, sin "/" final) → Redeploy.
5. Prueba con un número de prueba (no el de un cliente): Clientes → negocio → tarjeta WhatsApp → "Conectar WhatsApp" → escanea el QR → envía texto, una nota de voz y una foto de más de 2 MB; reinicia el servidor a mitad de una conversación y confirma que no se duplica ni se pierde nada.

## 6. Negocio (no es código)
- Contrato con cláusula que exime a VORTEX si WhatsApp bloquea el número del cliente.
- Definir qué incluye cada plan según lo que realmente funciona hoy (sin mensajes masivos, bloqueados por política).
- Para WhatsApp oficial más adelante: registrar la empresa y verificar con Meta.
