# Lista de despliegue a Vercel — VORTEX

> Estado: **preparada, NO ejecutada**. No se despliega nada sin tu autorización. Todo esto se puede hacer desde el celular
> (Supabase y Vercel funcionan en el navegador), salvo correr comandos en la terminal.

## 0. Antes de empezar
- La rama con todo el trabajo es `engine/fase-1`. Vercel la despliega como *Preview* sin tocar producción. Pasarla a `main` es una
  decisión aparte (Pull Request) que haces tú cuando hayas probado.
- **Next.js se actualizó a 15.5.29** porque la versión anterior (15.0.3) tenía fallos de seguridad críticos, entre ellos uno que
  permitía saltarse el middleware que protege el panel. Quedan avisos menores en dependencias (ver "Seguridad conocida").

> **Atajo:** `supabase/bundles/013-021.sql` junta las migraciones 013–021 (menos 016/017 de Baileys) en un solo archivo seguro de repetir; se genera con `node scripts/build-sql-bundle.mjs 13 21`. Pantalla **Configuración → Estado de la instalación** muestra qué migraciones y credenciales faltan. Guía paso a paso: `docs/GUIA_PUESTA_EN_MARCHA.md`.

## 1. Base de datos (Supabase → SQL Editor, en este orden)
Cada una se pega completa y se pulsa **Run**; todas se pueden repetir sin romper nada.

| Archivo | Para qué | Cuándo |
|---|---|---|
| `006_public_chat.sql` | chat público | (ya la aplicaste) |
| `007_assistant_versions.sql` | niveles de plan y versiones | antes de desplegar |
| `008_update_gemini_model.sql` | pasa los asistentes a un modelo Gemini vigente | antes de desplegar |
| `010_advanced_knowledge.sql` | catálogo, documentos y búsqueda | antes de desplegar |
| `011_leads.sql` | solicitudes de contacto | antes de desplegar |
| `012_unanswered_questions.sql` | registro de preguntas que el asistente no supo contestar | antes o después de desplegar (el chat funciona sin ella) |
| `013_catalog_enrichment.sql` | sinónimos, descripciones sugeridas y calidad de datos (mejora con IA) | antes o después de desplegar (el chat funciona sin ella) |
| `014_notifications.sql` | avisos por correo al negocio cuando un cliente pide hablar con una persona | antes de activar los avisos (el chat funciona sin ella, pero sin avisos) |
| `015_channels.sql` | WhatsApp por proveedor intercambiable: conexiones por negocio, pausa del asistente, mensajes sin duplicar | antes de conectar una línea de WhatsApp (sin ella todo lo demás funciona igual) |
| `016_whatsapp_baileys.sql` | WhatsApp por QR (Baileys): sesión guardada (cifrada), estado y horario de atención por negocio, proveedor vigente | antes de conectar WhatsApp por QR |
| `017_whatsapp_queue.sql` | cola persistente de mensajes (entrada y salida, sin duplicados) y bucket privado `whatsapp-media` para archivos grandes | junto con la 016 (aplícalas en orden) |
| `018_assistant_builder.sql` | Guarda cómo se armó cada asistente con el constructor guiado | recomendada (sin ella el constructor crea el asistente igual, pero no se puede reabrir). Si otra rama ya usa el 018, renómbrala al siguiente libre |
| `019_booking.sql` | Citas del asistente: horario por negocio, reserva sin dobles reservas y aviso por correo | necesaria para el Plan Secretaria en adelante (sin ella las citas no funcionan; el resto sigue igual) |
| `020_google_calendar.sql` | Guarda el calendario de Google de cada negocio y el vínculo de cada cita con su evento | opcional (solo si usas Google Calendar) |
| `009_assistants_client_read_only.sql` | el cliente solo **lee** sus asistentes | **después** de que el código nuevo esté desplegado y probado |

(No existe una "010" duplicada ni se saltó un número: la 009 va al final a propósito.)

## 2. Supabase → Authentication → URL Configuration
- **Site URL:** la dirección pública de Vercel (`https://tu-app.vercel.app`, o tu dominio).
- **Redirect URLs:** agrega `https://tu-app.vercel.app/auth/callback` (y la de tu dominio si tienes uno).
  Sin esto los enlaces de invitación y de recuperar contraseña no funcionan.

## 3. Vercel → Add New Project → importar el repositorio
Framework: Next.js (se detecta solo). **Environment Variables** (Production y Preview):

| Variable | De dónde sale | Notas |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API → Project URL | pública |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API → anon public | pública |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API → service_role | **SECRETA**: márcala *Sensitive* |
| `NEXT_PUBLIC_APP_URL` | la dirección pública final (`https://…`, sin `/` al final) | cambia al poner dominio propio |
| `GEMINI_API_KEY` | https://aistudio.google.com/apikey | **SECRETA** |
| `AI_DEFAULT_PROVIDER` | opcional (`gemini`) | |

`NEXT_PUBLIC_*` se incrustan **al compilar**: si cambias una, hay que volver a desplegar.
Para revisar tu archivo local sin mostrar claves: `npm run check:env` (y `npm run check:env -- --prod` para producción).

## 4. Después del primer despliegue (en este orden)
1. Abrir `https://tu-app.vercel.app/api/health` → debe decir `{"status":"ok"}`. Si dice `degraded`, mira los *Logs* de Vercel.
2. Abrir `/chat/optica-demo` y hacer una pregunta (necesita la clave de Gemini y el seed de demo cargado).
3. Entrar como administrador → Clientes → abrir uno → **Nuevo asistente**, **Catálogo y documentos**.
4. Entrar como cliente (invitación) → ver que **no** puede crear/editar asistentes, y que **Solicitudes** carga.
5. Recién entonces aplicar `009` y repetir el paso 4.

## 4b. Avisos por correo (cuando un cliente pide hablar con una persona)
Sin esto el negocio solo ve la solicitud al entrar a su portal. Con esto le llega un correo al momento. Es **gratis** hasta 3.000 correos al mes (Resend).
1. Crea una cuenta en https://resend.com y entra a **API Keys → Create API Key** (permiso "Sending access"). Copia la clave (empieza con `re_`).
2. En Vercel → Settings → Environment Variables agrega `RESEND_API_KEY` con esa clave y haz **Redeploy**.
3. **Para probar ya:** no necesitas nada más. Sin `NOTIFY_FROM_EMAIL` se usa el remitente de pruebas de Resend, que **solo entrega al correo con el que creaste la cuenta de Resend**. Pon ese correo como "correo de avisos" de un negocio de prueba.
4. **Para clientes reales:** en Resend → Domains agrega tu dominio (te pide registros DNS) y, cuando diga *Verified*, agrega en Vercel `NOTIFY_FROM_EMAIL` = `VORTEX <avisos@tudominio.com>` y Redeploy.
5. En VORTEX → Clientes → (negocio) → tarjeta **Avisos de solicitudes**: revisa a quién se avisa, agrega un correo de avisos si hace falta y pulsa **Enviar aviso de prueba**. El historial de envíos (y los errores) se ve en **Solicitudes**.
Se avisa a: el correo de avisos del negocio + sus dueños y gerentes activos (máximo 5). Cada negocio se puede silenciar con el interruptor "Avisos activados".

## 4c. WhatsApp (puente: Twilio primero, intercambiable)

El asistente de cada negocio puede atender por WhatsApp con el mismo cerebro que el chat web (catálogo, cuota del plan, transferencia a una persona, avisos por correo). El proveedor es un "adaptador": hoy **Twilio** y **Meta Cloud API** (para cuando haya cuenta de WhatsApp Business verificada). Cambiar de proveedor = conectar la línea con el otro proveedor en el panel; nada más del sistema cambia.

**Probar con el sandbox de Twilio (gratis, sin documentos):**
1. Aplica `015_channels.sql` en Supabase.
2. Crea cuenta en Twilio → Messaging → Try it out → *Send a WhatsApp message* (sandbox). Copia `Account SID` y `Auth Token` (Console → Account info).
3. En Vercel agrega `TWILIO_ACCOUNT_SID` y `TWILIO_AUTH_TOKEN` y vuelve a desplegar. `NEXT_PUBLIC_APP_URL` debe ser la dirección pública exacta (https://…vercel.app, sin barra final).
4. En Twilio → sandbox settings, en *When a message comes in* pega `https://TU-APP/api/channels/twilio/webhook` con método **POST**.
5. En VORTEX → Clientes → (el negocio) → tarjeta **WhatsApp** → proveedor *Twilio*, línea `+14155238886` (el número del sandbox) → Conectar. En el sandbox una línea solo puede atender a UN negocio a la vez.
6. Desde tu WhatsApp envía el código `join …` que Twilio te indica y luego una pregunta. Debe contestar el asistente. Si no: en la tarjeta se ve el último error y en Vercel → Logs líneas `[canales]`.

**Qué hace por dentro:** valida la firma del proveedor (sin firma válida no procesa nada), responde al proveedor al instante y procesa después (IA + envío), ignora reintentos del mismo mensaje, reutiliza la conversación del cliente por 24 h, y si el asistente transfiere guarda la solicitud con el número de WhatsApp del cliente y avisa por correo. Desde *Ver conversaciones de WhatsApp* una persona puede leer, pausar al asistente y responder.

**Límites a saber:** WhatsApp solo permite respuestas libres hasta 24 h después del último mensaje del cliente (después hacen falta plantillas aprobadas; aún no incluidas). Solo texto: fotos y audios reciben una respuesta fija. Para producción con números reales hay que confirmar con Twilio cómo registrar el remitente sin empresa constituida y que el número del negocio no esté activo en la app de WhatsApp.

## 4d. Google Calendar (citas en el calendario del negocio) — opcional

El asistente crea cada cita también en el Google Calendar del negocio, la actualiza al confirmarla/cancelarla, y no agenda encima de lo que el dueño puso a mano. Sin credenciales todo funciona igual (solo sin Google).

**Una sola vez (VORTEX):**
1. https://console.cloud.google.com → crear un proyecto (p. ej. "VORTEX").
2. “APIs y servicios” → “Biblioteca” → habilitar **Google Calendar API**.
3. “IAM y administración” → “Cuentas de servicio” → crear una (p. ej. `vortex-calendar`), sin roles. En la pestaña “Claves” → “Agregar clave” → JSON (se descarga un archivo).
4. En Vercel → Settings → Environment Variables: `GOOGLE_SERVICE_ACCOUNT_JSON` = el contenido completo del archivo JSON (en una sola línea). Alternativa: `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY`. Volver a desplegar.
5. Aplicar la migración `020_google_calendar.sql`.

**Por cada negocio:** en su ficha (dashboard → cliente → tarjeta “Google Calendar”) aparecen los pasos y el correo de la cuenta de servicio: el negocio comparte su calendario con ese correo (permiso “Hacer cambios en eventos”), pegas el “ID del calendario” y pulsas “Probar conexión”.

Notas: es una cuenta de servicio (no pide pantalla de consentimiento ni verificación de Google). Los eventos de día completo y los marcados como “disponible” no bloquean horarios. Si Google falla, la cita igual queda guardada en VORTEX (se anota el error y se reintenta al cambiar de estado).

## 5. Límites y cosas a saber
- **Límite de mensajes por minuto** (anti-abuso): hoy vive en la memoria de cada instancia de Vercel; con mucho tráfico se reparte entre
  instancias y protege menos. Solución futura: Upstash Redis (requiere crear una cuenta y 2 claves).
- **Duración de las funciones:** el chat y la carga de archivos piden hasta 60 s (`maxDuration`); el límite real depende de tu plan de
  Vercel (no lo verifiqué). El asistente corta a los 45 s por su cuenta.
- **Subidas:** máximo 4 MB por archivo (límite de Vercel para el cuerpo de una petición).
- **No hay** aviso automático (correo/WhatsApp) cuando llega una solicitud: el negocio la ve al entrar al portal.
- **Cabeceras de seguridad** activas (HSTS, nosniff, X-Frame-Options en panel y portal). No hay CSP todavía: configurarla a ciegas
  podía romper la app.

## 6. Seguridad conocida (revisado con `npm audit`)
- Next.js 15.5.29: sin avisos abiertos de Next en ese reporte.
- `zod` 3.x (aviso de memoria con listas enormes): nuestros formularios limitan el tamaño de lo que reciben; subir a zod 4 es un cambio
  mayor que se hará aparte.
- `uuid` dentro de `exceljs` (aviso en funciones que no usamos) y `postcss` dentro de Next (solo en compilación): riesgo bajo.
- Si alguna vez una clave `service_role` o de IA se filtra: rotarla en Supabase/Google y actualizar Vercel de inmediato.

## 7. Lo que NO incluye este despliegue
WhatsApp, citas automáticas, publicación con aprobación y constructor guiado (ver el plan en `docs/VORTEX-ENGINE.md`).
