# Traspaso: integración de WhatsApp con Baileys (VORTEX Platform)

> Para otro chat de Claude (o una persona) que continúe este trabajo. Léelo completo antes de tocar código. Fecha: 26-nov-2026. Ramas: `engine/baileys`, `engine/fase-1` y `main` están en el mismo commit (todo subido; el usuario pidió empujar a las tres). No hagas commit/push sin que el usuario lo pida.

Guía de uso para el usuario final / administrador: `docs/WHATSAPP-BAILEYS.md`. Este documento explica **qué se hizo, por qué y cómo seguir**.

---

## 1. Contexto y pedido

- **Proyecto:** VORTEX Platform — app Next.js + Supabase + Gemini, multi-tenant, para negocios de El Salvador (repo `holapapuperu-boop/vortex-ia-y-automatizaciones`). Idioma de trabajo: **español** (comentarios, mensajes, docs).
- **Pedido original:** integrar WhatsApp con **Baileys** (por QR, no oficial) como **primer proveedor**, dejando Twilio (y Meta Cloud API) para el futuro; buscar y corregir fallas **solo de Baileys**; documentar uso en la web/app.
- **Especificación principal:** documento "Especificaciones Técnicas Baileys Multi-Sesión" (estado en Supabase, buffer de debounce, flujo HTTP asíncrono en dos canales con secreto bearer, audio/imagen con Gemini `inlineData`, sin botones, patrón `WhatsAppProvider`, reglas del gestor de conexiones). Instrucción: no reconstruir lo existente, modificar solo lo necesario.
- **Complemento posterior (7 puntos):** cola persistente + idempotencia; sesión cifrada y aislamiento estricto; recuperación con clasificación de errores y estados visibles; Storage para archivos >2 MB; no depender solo de `after()` de Vercel; mantener `WhatsAppProvider` intercambiable; auditar `baileys-antiban` y no tratarlo como garantía. Restricciones: no sustituir Baileys por Evolution API/WAHA; inspeccionar antes de modificar.
- **Decisiones del usuario:** espera del buffer **15 s** (pedido explícito; un documento posterior mencionaba "8 s" → se mantuvo 15 s y es configurable con `DEBOUNCE_MS`, se le avisó). Baileys es solución **temporal** en un VPS aparte (Railway/Render), una instancia, cada cliente escanea su QR, cláusula contractual que exime a VORTEX de bloqueos de Meta.

## 2. Estado actual

| Área | Estado |
|---|---|
| Servidor `baileys-server/` | Hecho, compila, 88 pruebas pasan |
| App Next.js (adaptador, cola, webhook, panel) | Hecho, `tsc` limpio, 522 pruebas pasan |
| Migraciones 016, 017 y 021 | Escritas y probadas contra PostgreSQL real (PGlite). **El usuario debe aplicarlas en Supabase** (junto con 013–015 si aún no) |
| Docs | `docs/WHATSAPP-BAILEYS.md` (guía), este traspaso, secciones en `VORTEX-ENGINE.md` (§26) y `DESPLIEGUE-VERCEL.md` (tabla de migraciones) |
| Prueba real con WhatsApp/Supabase/Gemini/Storage | **NO hecha** (el entorno de desarrollo no puede) |
| `next build` | No se pudo completar aquí **solo porque no hay red para Google Fonts** (Inter); `tsc` y pruebas sí pasan. Verifícalo en Vercel o con red |
| Commit/push | **Sí** (a `main`, `engine/fase-1` y `engine/baileys`) |

## 3. Arquitectura (resumen)

```
Cliente ─WhatsApp─▶ baileys-server (VPS, 1 instancia) ─guarda─▶ whatsapp_inbox (Supabase)
   buffer 15 s ─▶ turno (turn_id) ─▶ POST {turn_id, organization_id} ─▶ Vercel /api/webhooks/whatsapp  (despertador)
   Vercel: reclama turno (UPDATE atómico + candado 120 s) → arma payload (baja Storage) → handleInbound (motor de IA)
   Vercel ─▶ POST baileys-server /api/whatsapp/send (idempotency_key "reply:<id>") ─▶ whatsapp_outbox ─▶ "escribiendo…" 5–12 s ─▶ WhatsApp
   VPS cada 60 s: avisa de nuevo turnos sin atender, recupera mensajes huérfanos, envíos pendientes; limpia a los 3/14 días
```

Ideas clave:
- **La verdad está en la base, no en memoria ni en `after()`.** El aviso HTTP es solo un despertador; si se pierde, el barrido lo repite.
- **El motor de IA no conoce Baileys**: recibe un `InboundMessage` estándar. Cambiar de proveedor = adaptador + `organizations.whatsapp_provider`.
- Un turno = varios mensajes seguidos del cliente. Su `externalId` es el id del primer mensaje (orden determinista) y es la base de la idempotencia.

## 4. Mapa de archivos

### `baileys-server/` (paquete aparte, ESM, Node ≥ 20; `npm test` = `node --import tsx --test test/*.test.ts`)
| Archivo | Responsabilidad |
|---|---|
| `src/index.ts` | Arranque, cifrado del almacén, cierre ordenado (vacía buffer/cola de envío) |
| `src/config.ts` | `loadConfig`: valida TODAS las variables y las reporta juntas |
| `src/manager.ts` | `SessionManager`: una sesión por negocio; conexión/QR/desconexión, recepción (guarda antes de bufferizar), `deliverTurn`, `send` (idempotente), barrido `recoverTick`, depuración |
| `src/recovery.ts` | **Puro:** `classifyDisconnect` (purge/stop/immediate/retry), `backoffMs`, topes (10 transitorios, 2 sesión dañada), `allowImmediate` (515 ≤3/min), `STABLE_AFTER_MS` (2 min para reiniciar intentos) |
| `src/crypto.ts` | AES-256-GCM, AAD `${org}|${fila}`, anillo de llaves (rotación), `encryptedStore` (falla cerrado) |
| `src/auth-state.ts` | `useSupabaseAuthState` sobre `SessionStore` (BufferJSON, cola de escritura ordenada) |
| `src/db.ts` | Supabase con service key: sesión, estado, cola de entrada/salida, Storage, ventana horaria |
| `src/inbound.ts` | `classify` de mensajes de Baileys, `toBufferItems` (≤2 MB inline, >2 MB a Storage), límites (10 MB/archivo, 12 MB/turno, 5 archivos) |
| `src/buffer.ts` | `MessageBuffer` con debounce (15 s), tope 60 s, 20 ítems |
| `src/outbox.ts` | Cola de envío por negocio: leído → escribiendo → espera 5–12 s → envío; ganchos de persistencia; reintentos solo para bloqueos temporales |
| `src/antiban.ts` | Integración auditada de `baileys-antiban` + `safeSendText` (**ver §6, bug**) |
| `src/webhook.ts` | Cliente hacia Vercel (`TurnRef`, reintentos 2/8/30 s), `isAuthorized` en tiempo constante |
| `src/http.ts` | `/health`, `/api/whatsapp/send` (acepta `idempotency_key`), `/api/whatsapp/sessions…` (start/status/restart/logout) |
| `src/hours.ts` | Ventana de atención (zona horaria, cruza medianoche, igual = 24 h) |
| `Dockerfile`, `.env.example` | Despliegue Railway/Render |
| `test/core.test.ts`, `durable.test.ts`, `antiban.test.ts` | 74 pruebas |

### App Next.js
| Archivo | Responsabilidad |
|---|---|
| `src/lib/channels/types.ts` | `WhatsAppProvider`, `InboundMessage` (+`phone`, `batched`, `media`, `outsideHours`, `resume`), `SendInput.idempotencyKey` |
| `src/lib/channels/baileys.ts` | `BaileysProvider` (envío al VPS, `normalizeIncomingPayload` con zod estricto), `baileysAdapter`, `isInternalAuthorized`. `adapter.parse` **rechaza** el webhook genérico a propósito |
| `src/lib/channels/turns.ts` | **Puro:** candado/reintentos (`LOCK_MS`, `MAX_ATTEMPTS` 8, `TURN_MAX_AGE_MS` 30 min), `isOwnPath`, `buildTurnPayload`, `isFinalOutcome` |
| `src/lib/channels/inbox.ts` | `server-only`: `claimTurn` (UPDATE atómico), `completeTurn`, `failTurn`, `downloadMedia` (valida ruta = id del negocio) |
| `src/lib/channels/service.ts` | `processTurn`, `scheduleTurn` (+ lo previo) |
| `src/lib/channels/core.ts` | `handleInbound` con **retoma** (`resume`, `findTurnState`) y clave `reply:<externalId>`; resultado `outside_hours` |
| `src/lib/channels/store.ts` | `findTurnState`, `insertInbound` con metadata |
| `src/lib/channels/registry.ts` | Baileys primero; `PROVIDER_ADAPTER`/`adapterIdOf` (valor de `whatsapp_provider` → adaptador) |
| `src/lib/channels/baileys-control.ts` | Cliente de control hacia el VPS (start/status/restart/logout) |
| `src/lib/channels/wa-status.ts` | **Puro:** `describeWaState`, `formatContact` (`@lid` ≠ teléfono) |
| `src/app/api/webhooks/whatsapp/route.ts` | Despertador: bearer, cuerpo `{turn_id, organization_id}` estricto, 200 inmediato + `scheduleTurn` |
| `src/app/dashboard/clients/[id]/whatsapp/qr/route.ts` | Estado + QR (solo admin de plataforma, `no-store`) |
| `src/components/dashboard/baileys-panel.tsx`, `channel-card.tsx` | Panel: QR en vivo, estado con intento n/N, conectar/reconectar/desvincular, horario |
| `src/lib/dashboard/channel-actions.ts` | Acciones `connectBaileysAction`, `restartBaileysAction`, `logoutBaileysAction`, `saveHoursAction`, `setWhatsappProviderAction` |
| `src/lib/ai/{types,catalog,media,providers,engine,prompt}.ts`, `chat/core.ts` | Multimodal: audio/imagen → Gemini `inlineData` en el último mensaje del usuario; política de medios; reintento sin medios; reglas del prompt (sin botones) |
| `supabase/migrations/016_*.sql`, `017_*.sql` | Sesión, estado, horario, proveedor; cola entrada/salida, bucket privado `whatsapp-media` |
| `tests/baileys-queue.test.ts`, `db-whatsapp-queue.test.ts`, `channel-flow.test.ts` | Pruebas de cola, proveedor, SQL real, retoma |

## 5. Decisiones de diseño (y por qué)

1. **15 s de buffer** (usuario). Configurable.
2. **Fuera de horario:** el mensaje se guarda y el asistente **no contesta** (`outsideHours`). Ventana por defecto 08:00–21:00 `America/El_Salvador`; inicio = fin → 24 h.
3. **Cola en una sola tabla de entrada** (`whatsapp_inbox`, una fila por mensaje, `turn_id` agrupa). Estados `buffered→queued→processing→done|failed`.
4. **Candado que vence (120 s) + barrido del VPS cada 60 s** en lugar de cron de Vercel (el plan hobby solo permite cron diario).
5. **Reenvío seguro:** si ya hay respuesta guardada, se reenvía la MISMA (sin gastar IA/cuota) con la misma clave; el VPS dedupe por `(org, clave)`.
6. **Respuestas `sending` abandonadas NO se reenvían** (se marcan fallidas): mejor perder una que duplicarla.
7. **Teléfono vs `@lid`:** el teléfono real viene de `remoteJidAlt`; nunca se deriva de un LID.
8. **Errores permanentes no se reintentan** (403 bloqueo, 440 reemplazada, 401 cerrada); QR vence tras 6 renovaciones; 515 (reinicio tras escanear) es inmediato pero con tope de 3/min; los intentos solo se reinician tras 2 min estable (corrige un fallo mío anterior: reiniciarlos al abrir hacía que el "flapping" nunca llegara al tope).
9. **Cifrado en el VPS** (no en la base): la llave nunca está junto a los datos. AAD = negocio+fila; falla cerrado.
10. **Webhook como despertador** (sin base64 por HTTP): evita el límite de 4,5 MB de Vercel y hace repetible el aviso.
11. **Archivos:** ≤2 MB en la fila; 2–10 MB a Storage; ruta = `<id del negocio>/<uuid>.<ext>`, validada antes de descargar; se borran al terminar.
12. **Anti-ban:** solo límites de frecuencia y salud; sin "legitimacy signals" (erratas) ni guarda de grupos; calentamiento neutralizado (la librería lo reinicia en cada arranque). **No es garantía.**

## 6. Trampas y hallazgos (léelos)

- **BUG de `baileys-antiban@4.10.0`:** `sendMessage(jid, contenido)` sin tercer argumento lanza `Cannot read properties of undefined (reading 'circuitBreaker')` (el parámetro `options` tapa la configuración interna). **Todo envío debe pasar por `safeSendText`** (`baileys-server/src/antiban.ts`, pasa `{}`). Hay prueba de regresión. Si actualizas la librería, vuelve a correr `test/antiban.test.ts`.
- **El servidor de Baileys debe ser UNA instancia.** Dos copias con la misma sesión → estado `replaced` (440) y se expulsan. El buffer en memoria y el set de envíos en vuelo son por proceso.
- **Si se pierde `SESSION_ENCRYPTION_KEY`**, hay que re-escanear el QR de todos los negocios (la sesión no se puede descifrar; estado `failed`). Rotación: llave nueva en `SESSION_ENCRYPTION_KEY` y la vieja en `SESSION_ENCRYPTION_KEY_PREVIOUS`.
- **Las filas de sesión sin cifrar (formato anterior) ya no se leen** (falla cerrado). No hay sesiones de producción previas, pero si apareciera alguna, hay que re-vincular.
- **Los tests del servidor de Baileys no corren en `npm test` de la raíz** (`tsconfig` raíz excluye `baileys-server`): usar `npm run test:baileys` desde la raíz o `npm test` dentro de `baileys-server/`.
- **`handleInbound` sin `findTurnState`** trata `resume` como duplicado (seguro por defecto); el almacén de Supabase sí lo implementa.
- **Webhook genérico `/api/channels/baileys/webhook`** responde 400 a propósito; Baileys solo entra por `/api/webhooks/whatsapp`.
- **WhatsApp solo texto saliente:** no hay botones/listas en clientes no oficiales (el prompt usa listas numeradas en texto).

## 7. Cómo verificar

```bash
cd vortex-ia-y-automatizaciones
npm ci && npx tsc --noEmit && npm test            # app: 522 pruebas
npm run test:baileys                              # servidor: 88 pruebas  (o: cd baileys-server && npm ci && npm test)
cd baileys-server && npx tsc --noEmit && npm run build
```
No existe prueba automática contra un WhatsApp real. `next build` necesita red (Google Fonts).

## 8. Pendiente / siguientes pasos

1. **El usuario aplica las migraciones** 016 y 017 (y 013–015 si faltan) en Supabase; comprueba que existe el bucket privado `whatsapp-media`.
2. Desplegar `baileys-server/` (Railway/Render, 1 instancia) y poner variables (ver `baileys-server/.env.example`); en Vercel: `VORTEX_INTERNAL_SECRET`, `BAILEYS_SERVER_URL`.
3. **Primera prueba real** con un número de prueba: texto, nota de voz, foto >2 MB, reinicio del servidor a mitad de conversación, desconexión desde el teléfono; confirmar que no hay duplicados ni pérdidas.
4. Revisar con el usuario si quiere **commit/push/PR** de `engine/baileys` (atribución de commits indicada por el sistema).
5. Posibles mejoras: panel de turnos fallidos (`whatsapp_inbox.status='failed'`) para reintento manual; métricas de la cola; plantillas fuera de la ventana de 24 h (solo proveedores oficiales); migrar a Meta Cloud API cuando haya cuenta verificada (adaptador `meta` ya existe, sin cola persistente: es específica de Baileys).
6. Contrato con cada cliente: cláusula que exime a VORTEX de bloqueos de WhatsApp/Meta (decisión del usuario).

## 9. Convenciones del repo

- Comentarios y mensajes visibles al usuario en **español**, tono claro y directo. Módulos puros separados de los que tocan red/datos para poder probarlos (`turns.ts` vs `inbox.ts`, `recovery.ts`, `wa-status.ts`).
- Pruebas con `node:test` + `tsx`; SQL real con `@electric-sql/pglite` (`tests/db-*.test.ts`, fixture `tests/fixtures/db-stub.sql`).
- Seguridad: claves solo en variables de entorno; tablas de sesión/cola con RLS sin políticas; el panel solo para administradores de plataforma; comparaciones de secretos en tiempo constante.


## Actualización (28–29 nov 2026)
- **Modo de pruebas "Mensajes a ti mismo"** (`DEV_ALLOW_SELF_CHAT=1`, solo local): ver `docs/WHATSAPP-BAILEYS.md`. Bloqueado con `NODE_ENV=production`.
- **El servidor de Baileys ahora lee `.env.local` y `.env`** al arrancar (`process.loadEnvFile`); las variables de la plataforma mandan.
- **Mensajes sin atender** (migración **021**): aviso automático al cliente fuera de horario (una vez por conversación, texto editable), conversación pendiente en el panel, correo y **notificaciones push** al negocio (`web-push`, llaves VAPID con `npm run vapid`). Detalle y límites en `docs/WHATSAPP-BAILEYS.md`. Bundle de migraciones ahora `supabase/bundles/013-021.sql`.
