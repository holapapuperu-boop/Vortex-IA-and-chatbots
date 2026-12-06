# WhatsApp por QR con Baileys — guía de uso, aplicación y funciones

> Estado (25-nov-2026): implementado y probado con pruebas automáticas y una base PostgreSQL real de prueba. **No se pudo probar con un WhatsApp, un Supabase ni un Gemini reales** desde el entorno de desarrollo: la primera conexión real es la prueba que falta (ver §11).

## 1. Qué es y qué NO es

Baileys conecta el asistente al WhatsApp **normal** del negocio escaneando un QR (como WhatsApp Web), sin cuenta verificada de Meta. Es la **solución temporal y primer proveedor**; Twilio y la API oficial de Meta siguen en el sistema para cuando el negocio tenga sus documentos.

- **No es oficial.** WhatsApp puede restringir o bloquear un número que use un cliente no oficial, aunque se cumplan todos los límites. Ninguna protección de este sistema lo evita. Cada negocio debe saberlo y aceptarlo por contrato (cláusula que exime a VORTEX).
- El asistente **solo contesta** a quien escribe primero. No hace envíos masivos ni mensajes en frío (es justo lo que más bloqueos provoca).
- Una sesión por negocio. Cada cliente escanea **su propio QR** con el WhatsApp del negocio.

## 2. Cómo está armado

```
Cliente ─WhatsApp─▶ [Servidor de Baileys (Railway/Render)] ──guarda──▶ Supabase: whatsapp_inbox (cola)
                         │  buffer 15 s (junta mensajes seguidos)
                         └─ "despertador" {turn_id, organization_id} ─▶ Vercel: /api/webhooks/whatsapp
                                                                          │ reclama el turno (candado), baja archivos
                                                                          │ grandes de Storage, llama al motor de IA (Gemini)
Cliente ◀─WhatsApp─ [Servidor de Baileys] ◀── /api/whatsapp/send (clave de idempotencia) ◀─┘
        "escribiendo…" + espera 5–12 s
```

- **Dos canales HTTP separados**, ambos con `Authorization: Bearer <VORTEX_INTERNAL_SECRET>` (comparación en tiempo constante). Vercel responde 200 al instante y trabaja después, porque la IA tarda y Vercel cortaría una petición larga.
- **El servidor de Baileys no puede vivir en Vercel** (necesita un proceso que no se apague). Debe correr **una sola instancia**: dos copias con las mismas sesiones se expulsan entre sí.
- **El motor de IA no sabe de Baileys.** Solo recibe un mensaje estándar; por eso se puede cambiar de proveedor sin tocarlo.

## 3. Puesta en marcha (una vez)

1. **Migraciones en Supabase** (SQL Editor), en orden: `016_whatsapp_baileys.sql` y `017_whatsapp_queue.sql` (ver tabla en `docs/DESPLIEGUE-VERCEL.md`). Son seguras de repetir y solo agregan tablas/columnas. La 017 crea además el bucket privado `whatsapp-media`; si tu proyecto no permite crearlo por SQL, créalo en Storage (privado, límite 10 MB).
2. **Genera dos secretos** (cada uno con `openssl rand -hex 32`):
   - `VORTEX_INTERNAL_SECRET` — el **mismo valor** en Vercel y en el servidor de Baileys.
   - `SESSION_ENCRYPTION_KEY` — solo en el servidor de Baileys. **Guárdala en un gestor de contraseñas**: si se pierde, hay que volver a escanear el QR de todos los negocios.
3. **Despliega `baileys-server/`** en Railway o Render como servicio Docker (hay `Dockerfile`), **1 instancia**, con las variables de `baileys-server/.env.example`. Anota su dirección https.
4. **Variables en Vercel:** `VORTEX_INTERNAL_SECRET` y `BAILEYS_SERVER_URL` (dirección https del paso 3, sin "/" final). Vuelve a desplegar.
5. Comprueba con `npx tsx scripts/check-env.ts` (muestra si Baileys está configurado) y abre `https://<servidor>/health` (debe responder `{"ok":true,…}`).

## 4. Uso en el panel (solo administradores de VORTEX)

**Clientes → (el negocio) → tarjeta WhatsApp → "WhatsApp por QR (Baileys)"**

| Acción | Qué hace |
|---|---|
| **Conectar WhatsApp / Mostrar QR** | Abre la sesión del negocio y muestra el QR (se renueva solo; tras 6 renovaciones sin escanear se detiene → "El QR venció"). |
| **Escanear** | En el teléfono del negocio: WhatsApp → *Dispositivos vinculados* → *Vincular un dispositivo*. El panel pasa a **Conectado** y muestra el número. |
| **Reconectar** | Cierra y vuelve a abrir la conexión (cuando quedó trabada, "sin conexión" o "sesión abierta en otro lugar"). No pide QR si la sesión sigue válida. |
| **Desvincular** | Cierra la sesión en WhatsApp y **borra** lo guardado. Hay que escanear otra vez. |
| **Horario de atención** | Desde/Hasta y zona horaria (por defecto 08:00–21:00, El Salvador). Fuera de él el mensaje **se guarda pero el asistente no contesta**; una persona lo ve en las conversaciones. Inicio = fin → 24 horas. |

**Ver conversaciones de WhatsApp** (misma tarjeta): lista las conversaciones; una persona puede **pausar al asistente** y **responder desde el panel** (sale por el WhatsApp conectado del negocio). Las direcciones internas de WhatsApp (`@lid`) se muestran como "número oculto": nunca se inventa un teléfono.

**Cambiar de proveedor** a futuro: se conecta la línea de Twilio/Meta en la misma tarjeta y se cambia el proveedor del negocio (`organizations.whatsapp_provider`). El motor de IA y las conversaciones no se tocan.

### Estados de la conexión

| Estado | Significa | Qué hacer |
|---|---|---|
| Conectado | Todo bien | — |
| Esperando QR | Hay un QR para escanear | Escanearlo |
| El QR venció | Nadie lo escaneó | "Mostrar QR" |
| Reconectando (intento n de 10, próximo en…) | Falla pasajera; reintenta sola con espera creciente (2 s → 5 min) | Esperar |
| Sin conexión (reintentos agotados) | 10 intentos fallidos (o 2 si la sesión parece dañada) | "Reconectar"; si no, desvincular y escanear |
| Sesión abierta en otro lugar | Otra copia del servidor o WhatsApp Web usa la sesión | Dejar una sola y "Reconectar" |
| WhatsApp restringió el número | WhatsApp rechazó (403). **No se reintenta solo** | Esperar unas horas, "Reconectar"; si persiste, el número pudo ser bloqueado |
| Desvinculado | Se quitó el dispositivo desde el teléfono | Escanear de nuevo |

## 5. Qué hace el asistente con los mensajes

- **Espera 15 s** tras el *último* mensaje del cliente antes de contestar, para juntar mensajes seguidos en un solo turno (tope 60 s, 20 mensajes). Configurable con `DEBOUNCE_MS` (pedido del equipo: 15 s; el documento complementario mencionaba 8 s — se dejó 15 s; cámbialo en una variable si se prefiere 8).
- **Notas de voz e imágenes** las entiende Gemini directamente (`inlineData`). Hasta 2 MB viajan dentro del mensaje; de 2 a 10 MB van por Supabase Storage (privado, ruta `<id del negocio>/<archivo>`, se borra al terminar el turno). Máximo 5 archivos y 12 MB por turno; lo que no cabe se avisa al asistente con una nota para que le pida al cliente reenviarlo. Si el modelo no admite multimedia, recibe una nota de texto. Si el modelo rechaza el archivo, se reintenta sin él.
- **Solo texto saliente.** WhatsApp no muestra los botones ni las listas de los clientes no oficiales: si hace falta ofrecer opciones, el asistente usa una lista numerada en texto.
- **Responde como una persona:** marca leído, "escribiendo…", espera aleatoria de 5 a 12 s y envía; un mensaje a la vez por negocio.
- **Ignora** grupos, estados, canales, mensajes propios, reacciones y mensajes más viejos que 30 min (por ejemplo, recibidos mientras el servidor estuvo caído).

## 6. Seguridad

- **Sesión cifrada:** credenciales y llaves se cifran en el servidor de Baileys (AES-256-GCM, datos asociados = negocio + fila) **antes** de guardarse. Una filtración de la base no entrega sesiones utilizables; un valor copiado a otra fila o negocio no se puede descifrar. Si no se puede descifrar, **falla cerrado** (estado "sin conexión" con aviso; nunca se lee como texto plano).
- **Rotar la llave:** pon la nueva en `SESSION_ENCRYPTION_KEY` y la anterior en `SESSION_ENCRYPTION_KEY_PREVIOUS`; lo viejo se sigue leyendo y se re-cifra al actualizarse. Quita la anterior cuando ya no quede nada con ella.
- **Aislamiento entre negocios:** cada consulta filtra por negocio; las tablas `whatsapp_sessions`, `whatsapp_inbox` y `whatsapp_outbox` tienen RLS **sin políticas** y sin permisos para `anon`/`authenticated`: solo la clave de servicio (backend) las toca, ni administradores ni clientes desde el navegador. Los archivos de Storage solo se descargan si su ruta empieza por el id del propio negocio.
- **Secreto compartido** obligatorio en ambos sentidos; sin él, 401. La clave `service_role` solo vive en el servidor de Baileys y en Vercel (servidor), nunca en el navegador.
- **El QR** equivale a una llave de la cuenta: solo lo ve un administrador con sesión, nunca se guarda ni se cachea.

## 7. Confiabilidad: qué pasa si algo se cae

| Falla | Resultado |
|---|---|
| El servidor de Baileys se reinicia con mensajes "esperando" | Estaban guardados; el barrido (cada 60 s) los pasa a turno. Si ya son viejos (>30 min) se guardan sin contestar. |
| Vercel corta la tarea en segundo plano o está caído | El turno sigue en la cola con candado de 2 min; al vencer, el servidor lo avisa de nuevo. Hasta 8 intentos con espera creciente; pasados 30 min ya no se contesta. |
| Cae justo después de guardar el mensaje y antes de responder | Al retomar se reutiliza el mensaje y la conversación: no se duplica nada; solo se genera/entrega la respuesta. |
| La respuesta ya estaba generada pero WhatsApp estaba desconectado | Se **reenvía la misma** respuesta (sin gastar IA ni cuota) con la misma clave de idempotencia. |
| Cae el servidor mientras envía | Esa respuesta queda "fallida" y **no se reenvía** (no se sabe si salió; mejor perder una respuesta que mandar dos). Se ve en el panel. |
| Fallo temporal de la protección anti-ban | El envío se reintenta con espera (20 s y 60 s) antes de darse por fallido. |

Garantía: **al menos una vez** por mensaje entrante, y **a lo sumo una vez** por respuesta (con la excepción anterior). Los turnos terminados se vacían y se depuran a los 3 días (fallidos, 14 días).

## 8. baileys-antiban — auditoría (v4.10.0)

- **Se usa:** límites por minuto/hora/día (12/300/1500), retardos mínimos y monitor de salud/recuperación (si WhatsApp muestra señales de riesgo, el envío se frena).
- **No se usa:** las "señales de legitimidad" (inyectan erratas a propósito en los textos del cliente) ni la guarda de operaciones de grupo. Tampoco respuestas automáticas.
- **Calentamiento neutralizado:** la librería lo reinicia en cada arranque y limitaría a ~20 mensajes/día a un negocio con años en WhatsApp; se configuró para que solo cuente el tope diario.
- **Hallazgo de compatibilidad (corregido):** `sendMessage(jid, contenido)` **sin tercer argumento lanza `TypeError`** y ningún mensaje sale. Todo envío pasa por `safeSendText` (`baileys-server/src/antiban.ts`), con test de regresión que se rompe si se vuelve a usar sin opciones.
- **No es una garantía** contra suspensiones. Sube la probabilidad de no ser detectado; no la elimina.

## 9. Variables de entorno

**Vercel:** `VORTEX_INTERNAL_SECRET`, `BAILEYS_SERVER_URL`.

**Servidor de Baileys** (`baileys-server/.env.example`): `VORTEX_INTERNAL_SECRET`, `NEXT_APP_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_ENCRYPTION_KEY` (obligatorias; el servidor no arranca sin ellas y lista **todo** lo que falta) y, opcionales, `SESSION_ENCRYPTION_KEY_PREVIOUS`, `DEBOUNCE_MS` (15000), `MAX_BUFFER_WAIT_MS`, `SEND_DELAY_MIN_MS`/`MAX` (5000/12000), `MAX_MESSAGE_AGE_MIN` (30), `MEDIA_BUCKET`, `PORT`, `LOG_LEVEL`.

## 10. Agregar otro proveedor (Meta Cloud API ya existe; 360dialog, Gupshup…)

1. Un archivo de adaptador (ver `twilio.ts` / `meta.ts`): verificar firma, leer mensajes, enviar.
2. Una línea en `ADAPTERS` y en `PROVIDER_ADAPTER` (`src/lib/channels/registry.ts`); el nombre también en el `CHECK` de `organizations.whatsapp_provider`.
3. Nada más: el motor de IA, las conversaciones y el panel no cambian (hay un test con un proveedor ficticio que lo demuestra). Un proveedor oficial envía a través de su API; la cola persistente y el buffer son específicos de Baileys.

## 11. Qué se probó y qué falta

**Probado automáticamente** (≈340 pruebas en la app, 74 en el servidor): cifrado y aislamiento, clasificación de desconexiones y reintentos con tope, buffer, horario, archivos grandes → Storage, armado del turno, reclamo atómico del turno y candado vencido (SQL real), idempotencia de mensajes y respuestas, retoma tras caída, barrido de recuperación, auditoría de antiban con socket falso, panel (estados), proveedor y secreto.

**No probado (requiere el entorno real):** conexión real a WhatsApp (QR, 515 tras escanear, LID), subida/descarga real en Storage, Gemini con audio/imagen reales, despliegue en Railway/Render y Vercel. **Primera prueba recomendada:** conectar un número de prueba (no el de un cliente), enviar texto, una nota de voz y una foto de más de 2 MB, reiniciar el servidor a mitad de una conversación y confirmar que no se duplica ni se pierde nada.

## 12. Problemas frecuentes

- **"Faltan variables en Vercel"** en el panel: revisa `VORTEX_INTERNAL_SECRET` (32+ caracteres) y que `BAILEYS_SERVER_URL` sea https.
- **"El secreto no coincide"**: el valor de `VORTEX_INTERNAL_SECRET` difiere entre Vercel y el servidor.
- **El QR no aparece:** abre `/health` del servidor; si no responde, está apagado. Revisa los logs de Railway/Render.
- **Contesta tarde:** son 15 s de espera + 5–12 s de "escribiendo". Es intencional.
- **No contesta fuera de horario:** es el horario de atención (§4); el mensaje queda guardado.
- **"Sesión abierta en otro lugar":** hay dos instancias del servidor, o WhatsApp Web abierto con esa sesión.


## Probar sin segundo teléfono: "Mensajes a ti mismo" (solo desarrollo)

Para probar el bot con tu propio número vinculado, sin que otra persona te escriba, activa en el `.env.local` **del servidor de Baileys** (nunca en uno desplegado):

```
DEV_ALLOW_SELF_CHAT=1
DEV_SELF_CHAT_PREFIX=/bot    # opcional
```

Luego, en WhatsApp, abre tu propio chat ("Mensajes a ti mismo") y escribe por ejemplo `/bot ¿qué horario tienen?`. El bot responde en ese mismo chat.

Protecciones:
- **Sin bucle:** solo se atienden mensajes propios que empiezan con el prefijo, y se ignoran los mensajes que el propio servidor envió (se recuerdan sus ids). Lo que escribas sin prefijo no activa al bot.
- **Solo tu chat:** se compara tu chat con tus direcciones propias (teléfono y dirección oculta `@lid`). Un mensaje tuyo a otra persona o grupo nunca se atiende, aunque lleve el prefijo.
- **Apagado por defecto y no apto para producción:** con `NODE_ENV=production` (la imagen Docker lo fija) el servidor se niega a arrancar si `DEV_ALLOW_SELF_CHAT=1`.
- Mensajes de clientes reales siguen igual; este modo no cambia su trato.
- El horario de atención del negocio y el resto de reglas siguen aplicando (si está fuera de horario, el bot no responde).


## Mensajes sin atender: aviso al cliente y al negocio

Cuando el asistente **no puede** atender un mensaje, el cliente no se queda en silencio y el negocio se entera.

| Situación | Al cliente | Al negocio | En el panel |
|---|---|---|---|
| Escribe **fuera del horario** | Un aviso automático, **una sola vez por conversación** (texto editable por negocio) | Correo y push | Conversación pendiente + globo amarillo en "Conversaciones" |
| **Falla el motor de IA** | La respuesta fija de siempre (sin un segundo mensaje) | Correo y push | Igual |
| **Se acabó el límite del plan** | La respuesta fija de siempre | Correo y push | Igual |
| Una persona ya tomó la conversación | Nada | Nada | — |

Detalles:
- **Una vez por conversación** (aviso al cliente) y **como máximo uno cada 30 minutos por conversación** (aviso al negocio): se reclaman con un `UPDATE ... WHERE ... IS NULL` en la base, así que dos mensajes seguidos o un reintento del turno no los repiten.
- Si una persona responde desde el panel, la conversación deja de estar "sin atender" y vuelve a abierta.
- Es un aviso, no parte de la respuesta: si el marcado falla (por ejemplo falta la migración 021), el mensaje igual queda guardado y el turno no se reintenta.
- **Dónde se configura:** tarjeta de WhatsApp del cliente → "Aviso al cliente fuera de horario" (activar y editar el texto; vacío = texto por defecto, máx. 500 caracteres). Se exige aplicar la migración **021** (ya incluida en `supabase/bundles/013-021.sql`).

### Notificaciones push

Avisan en el celular o la PC aunque la página esté cerrada (estándar Web Push, sin servicios de pago).

1. Genera las llaves **una vez**: `npm run vapid`. Pega `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` (`mailto:tu-correo`) en el `.env.local` de la app y en Vercel. No las cambies después: los dispositivos ya activados dejarían de recibir avisos.
2. Reinicia la app. En el **portal del cliente**, arriba a la derecha, aparece **"Activar avisos en este dispositivo"**. Cada dueño o gerente lo activa en sus dispositivos; el botón **Probar** manda una notificación de prueba. El administrador puede activarlo para un negocio desde la tarjeta de WhatsApp de ese cliente.
3. Los avisos llegan a todos los dispositivos activados del negocio. Si un dispositivo ya no existe (navegador desinstalado o permiso revocado) se borra solo.

Notas:
- Funciona en `http://localhost` y en https. En **Brave** hay que activar "Usar servicios de Google para mensajes push" en `brave://settings/privacy`; si no, el navegador no puede registrarse.
- En iPhone solo funciona si se instala la app en la pantalla de inicio (limitación de Apple).
- El correo usa Resend (ver `docs/DESPLIEGUE-VERCEL.md`); sin `RESEND_API_KEY` no se manda correo pero el push sí, y al revés.
- El contenido del push es el nombre del negocio, quién escribió y las primeras palabras del mensaje; no incluye datos de facturación.
- Ruta del código: `src/lib/channels/core.ts` (`flagUnattended`), `src/lib/channels/store.ts` (`claimUnattended`), `src/lib/notify/unattended.ts`, `src/lib/notify/push.ts`, `public/sw.js`, `src/components/notify/push-toggle.tsx`.
