# VORTEX Engine — progreso y guía

> *The intelligence behind VORTEX.*

**VORTEX Engine es un motor reutilizable de asistentes de IA, no un chatbot de un negocio.**
Un solo núcleo sirve a ópticas, veterinarias, restaurantes, salones y cualquier otro rubro. Lo que cambia
entre negocios es **solo configuración y datos**: instrucciones, conocimiento, saludo, atajos. Nunca código.
La óptica y la veterinaria de este repo son negocios **ficticios de demostración** que prueban esa idea.

Última actualización: 19-nov-2026 · Estado: **Fase 1 construida y probada (con límites, ver "Qué falta")** · **Fase 2 (contrato de configuración y planes) construida, solo código puro**.

---

## 1. Fase 1 — qué incluye

| Capacidad | Dónde vive |
|---|---|
| Chat web público, móvil primero, tema claro/oscuro | `src/app/chat/[slug]`, `src/components/chat/public-chat.tsx` |
| API del chat (validación, límites de ritmo, errores) | `src/app/api/chat/[slug]/route.ts` |
| Flujo del chat y reglas de seguridad (sin dependencias de servidor) | `src/lib/chat/core.ts` |
| Acceso a datos del chat (Supabase) | `src/lib/chat/store.ts` |
| Sesión anónima con token secreto (solo se guarda su hash) | `src/lib/chat/session.ts` |
| Saludo y atajos configurables por negocio | `src/lib/chat/config.ts` |
| Prompt base genérico, historial, transferencia a una persona | `src/lib/ai/prompt.ts` |
| Plantillas de negocio (solo datos) + carga de demo | `scripts/templates/`, `scripts/seed-demo.ts` |
| Migración de base de datos | `supabase/migrations/006_public_chat.sql` |
| Pruebas automáticas (77) | `tests/` |

Lo que el chat hace: conversa, responde **solo** con el conocimiento del negocio, mantiene el contexto
(el historial sale de la base de datos), admite cuando no sabe, ofrece atención humana (marca la conversación
como `pending`), maneja errores del proveedor de IA, respeta la cuota del plan y **registra** conversaciones,
mensajes y consumo.

## 2. Cómo se mantiene genérico

- El **núcleo** (`prompt.ts`, `engine.ts`, `src/lib/chat/*`, `src/app/chat`, `src/app/api/chat`, `src/components/chat`)
  no contiene vocabulario de ningún rubro. Un test (`tests/engine-generic.test.ts`) **falla** si alguien agrega
  palabras como "lentes" o "mascota" al núcleo: eso debe ir en la plantilla del negocio.
- Cada negocio es una fila en la base (`organizations` + `assistants` + `knowledge_entries`), con su propio
  slug: `/chat/{slug}`.
- Un asistente solo es público si `assistants.public_chat = true` (por defecto **nadie** lo es).
- Los proveedores de IA siguen siendo intercambiables por asistente (`assistants.provider` / `model`).

### Agregar un negocio nuevo (sin programar un chatbot)

1. Crear `scripts/templates/<rubro>.ts` con la forma de `scripts/templates/types.ts` (negocio, asistente, conocimiento).
2. Registrarlo en `scripts/templates/index.ts`.
3. `npm run seed:demo -- <rubro>` → queda en `/chat/<slug>`.

Para un cliente real el camino es el mismo modelo de datos, cargado desde el panel/portal: crear la organización,
el asistente y su conocimiento, y activar `public_chat`. (Hoy `public_chat`, `welcome_message` y `quick_replies`
se editan en la base; falta exponerlos en el portal. Ver "Qué falta".)

## 3. Cómo probarlo tú (pasos manuales)

1. **Aplicar la migración.** En Supabase → *SQL Editor*, pega y ejecuta el contenido de
   `supabase/migrations/006_public_chat.sql`. (Es segura de repetir.)
2. **Poner la clave de Gemini.** En `.env.local`: `GEMINI_API_KEY=...` (se obtiene gratis en
   https://aistudio.google.com/apikey). Nunca la pegues en el navegador ni en el chat.
   Verifica también `SUPABASE_SERVICE_ROLE_KEY` y `NEXT_PUBLIC_APP_URL`.
3. **Cargar los negocios de demo:** `npm run seed:demo -- --all` (te muestra qué hará y pide escribir "si").
4. **Arrancar:** `npm run dev` y abrir `http://localhost:3000/chat/optica-demo` y `.../chat/veterinaria-demo`.
5. **Preguntas de prueba** (óptica):
   - "¿Cuánto cuesta el examen de la vista?" → debe decir **$10** (gratis comprando lentes desde $60).
   - "¿Abren los domingos?" → cerrado. · "Soy estudiante, ¿tienen algo?" → Combo Estudiante **$49**.
   - "¿Aceptan seguro médico?" / "¿Tienen lentes de contacto de color?" → **no está en su información**: debe
     decirlo y ofrecer a una persona (aparece el aviso con el teléfono), **sin inventar**.
   - Una segunda pregunta que dependa de la primera ("¿y los sábados?") → debe entender el contexto.
6. Comprobar que se guardó: en Supabase, tablas `conversations` (estado `pending` si hubo transferencia),
   `messages` y `usage_records`.

## 4. Seguridad (resumen de decisiones)

- La clave de IA se usa **solo en el servidor**; el navegador nunca la ve (verificado en el código compilado).
- El negocio se resuelve **en el servidor** desde el slug. El navegador no envía ni puede inyectar `organization_id`
  (el esquema rechaza campos desconocidos).
- Una conversación solo continúa con su **token secreto** (256 bits, guardado como hash). Conversación inexistente,
  de otro negocio, cerrada o con token malo dan **la misma respuesta** (no se revela cuál falló).
- El historial se lee de la base, no del navegador: nadie puede inyectar mensajes falsos del asistente.
- El modelo **no autoriza nada**: la señal de transferencia solo marca la conversación como pendiente.
- Topes de costo: cuota mensual del plan (ya existente), 40 mensajes por conversación, 1000 caracteres por mensaje,
  15 mensajes/min por visitante y 120/min por negocio (por instancia, ver límites).
- Al cliente final nunca se le muestran detalles de facturación del negocio.

## 5. Qué se probó y qué NO

**Probado (automático y repetible):**
- 77 pruebas unitarias/de flujo (`npm test`): prompt, historial, transferencia, validación, token, límite de ritmo,
  **aislamiento entre negocios**, cuota, error del proveedor, conversación cerrada, plantillas, genericidad.
- Compilación de producción y tipos (`npx tsc --noEmit`, `next build`).
- La API real con peticiones HTTP: validación, tamaños, campos inyectados, límite de ritmo (429), cuota (503).
- 38 comprobaciones en un navegador real (Chromium, móvil y escritorio): envío/recepción, contexto, transferencia,
  errores, sesión expirada, tema claro/oscuro, tres negocios distintos con la misma página, rutas protegidas,
  0 errores de consola.

**NO probado todavía (falta tu entorno real):**
- **Gemini real**: no hay clave en este entorno. Las respuestas del modelo se simularon. Falta confirmar con la
  clave que no inventa precios/horarios (paso 5 de arriba).
- **Supabase real**: las consultas se verificaron contra una base simulada y con un almacén en memoria; falta
  correr la migración 006 y el seed en tu proyecto.
- `next lint`: el repo no tiene ESLint configurado, no se ejecutó.

## 6. Cambio en un archivo compartido

`src/app/layout.tsx`: se agregó un script mínimo que fija el tema **antes** del primer pintado. Antes, toda página
parpadeaba de claro a oscuro al cargar (el proveedor de tema aplica la clase tarde). Usa la misma llave
(`vortex-theme`) del proveedor existente.

## 7. Qué falta (NO iniciado — requiere tu aprobación)

- Visor de conversaciones con el detalle de los mensajes en el portal y el panel (hoy solo hay listado).
- Portal: activar/desactivar `public_chat` y editar saludo/atajos sin tocar la base.
- Captura opcional de nombre/teléfono del cliente al transferir a una persona.
- Límite de ritmo compartido entre instancias (Redis/Upstash) cuando el tráfico lo justifique.
- Widget embebible para insertar el chat en el sitio web de cada negocio.
- Herramientas/automatizaciones del asistente (agendar citas, consultar inventario) y WhatsApp Cloud API.
- Búsqueda semántica del conocimiento (hoy se envía todo hasta 24 000 caracteres).
- Despliegue a Vercel (tu "fase 6").

---

## 8. Fase 2 — contrato de configuración y permisos por plan (19-nov-2026)

Código puro en `src/lib/assistant-config/` (sin base de datos, sin cambios al chat actual):

| Archivo | Qué hace |
|---|---|
| `schema.ts` | **Configuración de Asistente v1** (zod estricto): nombre, rubro como texto, personalidad, instrucciones, modelo, herramientas, canales, límites, restricciones. No lleva `organization_id`: lo fija el servidor. |
| `tools.ts` | Catálogo de 10 herramientas y 3 niveles de plan (`atencion`, `secretaria`, `maximo`). |
| `entitlements.ts` | Qué herramientas permite cada nivel, topes de asistentes y números de WhatsApp. |
| `validate.ts` | Valida una configuración contra el plan. Lo que diga el navegador o la IA no salta los bloqueos. |
| `legacy.ts` | Convierte un asistente actual en configuración v1 (nada se migra ni se rompe). |

**Niveles (borrador aprobado, los números son editables):**
- **Atención:** responde, registra solicitud, pasa a una persona, ubicación/sucursales. 1 asistente, 1 número.
- **Secretaria:** + agendar, confirmar/reprogramar/cancelar y recordatorios. 2 asistentes, 1 número.
- **Máximo:** + catálogo y cotización, seguimiento, reportes mensuales, mensajes masivos, varios números. 5 asistentes, 5 números.
- La cotización automática se bloquea en negocios marcados como **sensibles** o con **precios que fluctúan**, aun en Máximo.
- Ubicación/sucursales está en todos los niveles.

Probado: 95/95 pruebas (18 nuevas), incluida una guardia que prohíbe vocabulario de un rubro en este módulo.
Las herramientas con `implemented: false` están declaradas pero el Engine todavía no las ejecuta.

**Siguiente (Fase 3, requiere tu aprobación):** tablas `assistant_versions` (borrador/publicado/archivado, quién publicó) y `plans.tier`, en una migración que tú aplicas.

## 9. Fase 3 — versiones del asistente (migración preparada, NO aplicada)

`supabase/migrations/007_assistant_versions.sql` (sintaxis validada con un parser de PostgreSQL; **no ejecutada** contra una base real):
- `plans.tier`: nivel de cada plan (`atencion`/`secretaria`/`maximo`); rellena los 3 planes iniciales.
- `assistant_versions`: borrador → publicada → archivada; guarda la configuración v1, si la IA ayudó y quién la publicó.
- Garantías en la base: no hay versión publicada sin quien la aprobó; solo una publicada por asistente; la versión siempre pertenece al mismo negocio que el asistente.
- RLS: solo administradores de VORTEX escriben; el cliente solo **lee** la versión publicada de su negocio.
- Nada del código la usa todavía (los tipos en `database.ts` se actualizan cuando se use, en la Fase 5).

## 10. Fase 4 — asistentes creados y editados solo por VORTEX (19-nov-2026)

- **Panel admin** (`/dashboard/clients/[id]/assistants/new` y `/[assistantId]`): crear y editar los asistentes de un negocio, con
  varios por negocio. Los crea como *borrador*. Si el negocio ya llegó al tope de su plan solo se avisa (el admin decide).
  Acciones en `src/lib/dashboard/assistant-actions.ts`: verifican en el servidor que el usuario sea administrador, validan con zod y
  filtran siempre por asistente **y** negocio.
- **Portal del cliente:** ya no crea ni edita asistentes; los ve, los prueba y administra su conocimiento. `createAssistantAction` y
  `updateAssistantAction` del portal quedaron como rechazos (no se borraron las funciones).
- **Migración `009_assistants_client_read_only.sql`** (NO aplicada; sintaxis validada): la política de la base permitía al cliente
  escribir en `assistants` directo desde el navegador; pasa a solo lectura. **Aplicarla después de desplegar este código.**
- También: modelo Gemini por defecto `gemini-3.5-flash-lite` (los 2.5 y 3.6-flash fallaron en pruebas reales: 404 y timeout) y
  migración `008` que actualiza los asistentes existentes. El prompt ahora evita re-saludar y afirmar lo que no está en el conocimiento.

Probado: tipos, compilación de producción y 95/95 pruebas. **No probado** en navegador con sesión real (las pantallas nuevas necesitan
un usuario admin en tu Supabase): ver pasos de prueba manual en la respuesta de esta fase.

## 11. Conocimiento avanzado — parte 1: base de datos y lógica (19-nov-2026)

Objetivo: que un negocio cargue **catálogo, Excel y PDF** y el asistente use solo lo relevante (no todo junto).

- **`supabase/migrations/010_advanced_knowledge.sql`** (NO aplicada en tu Supabase): `catalog_items` (producto/servicio con precio,
  disponibilidad y foto opcional por enlace https), `knowledge_documents` + `knowledge_chunks` (documentos partidos en trozos) y dos
  funciones de búsqueda en español (`search_catalog_items`, `search_knowledge_chunks`) que ignoran tildes y mayúsculas, ordenan por
  relevancia y **siempre filtran por un solo negocio** (y por asistente). Cliente: solo lectura; escribe VORTEX.
- **`src/lib/knowledge/`**: `chunk.ts` (partir texto), `catalog-import.ts` (filas de Excel/CSV → productos, con errores por fila),
  `parse-file.ts` (leer .xlsx, .csv y PDF con texto; máx. 4 MB, 100 páginas, 2000 filas).
- Búsqueda por **palabras** (texto completo de PostgreSQL), no semántica: simple, sin costo extra y sin otra API. Si luego se necesita
  entender sinónimos se agrega búsqueda semántica sin cambiar lo demás.
- **Pruebas:** la migración se probó contra un PostgreSQL real en memoria (PGlite): búsqueda con tildes, aislamiento entre negocios y
  entre asistentes, restricciones, idempotencia. + pruebas de importación y lectura de Excel/PDF reales. Total del repo en verde.
- **Límites:** PDF escaneados (imágenes) no se leen (sin OCR, decidido). El Engine **todavía no usa** estas tablas: falta conectarlo
  y las pantallas de carga en el panel (siguientes partes).

## 12. Conocimiento avanzado — parte 2: pantallas y conexión con el Engine (19-nov-2026)

- **Panel admin → Clientes → (negocio) → "Catálogo y documentos"** (`/dashboard/clients/[id]/knowledge`):
  - *Catálogo:* subir .xlsx/.csv → **"Revisar antes de importar"** (vista previa, errores y avisos por fila) → **"Importar"**.
    Crea y actualiza por código (SKU); con "Reemplazar el catálogo actual" archiva lo que no vino. Cada producto se puede archivar.
  - *Documentos:* PDF con texto (máx. 4 MB, 100 páginas) o texto pegado; se parten en trozos y quedan buscables. Se pueden archivar.
  - Opcional: asignar el contenido a un asistente concreto (si no, lo ven todos los del negocio).
- **El Engine ya lo usa:** en cada respuesta busca con las dos últimas preguntas del cliente y agrega al prompt solo los productos y
  fragmentos relacionados (tope ~8000 caracteres), con reglas de no inventar productos/precios. Si la migración 010 no está aplicada o la
  búsqueda falla, el chat sigue respondiendo con su conocimiento de siempre. La prueba del portal usa la misma búsqueda.
- `010` ahora incluye `vx_upsert_catalog_items` (importación masiva), probada en PostgreSQL real (crear, actualizar, archivar, rechazos).
- **Pendiente / límites:** las pantallas y las acciones del servidor **no se probaron en un navegador con sesión real** (necesitan tu
  Supabase); sí compilan y están probadas sus piezas (lectura, normalización, base de datos, flujo del chat). La cotización automática
  *como herramienta* (calcular totales) no existe aún: hoy el asistente solo consulta precios y disponibilidad. El bloqueo de
  cotización en negocios sensibles / precios que fluctúan se aplicará al conectar la configuración del asistente (Fase 5).

## 13. Plan "Atención": transferir a una persona + solicitudes (19-nov-2026)

Cumple la regla del Plan 1: *cuando se cierra una venta o se pide una cita, llama a una persona real.*

- El asistente termina con `[[HANDOFF:motivo]]` (venta, cita, queja, consulta). El servidor quita el marcador, **solo acepta motivos
  conocidos** (cualquier otra cosa → "otra") y marca la conversación `pending` con su motivo. El modelo **no autoriza nada**.
- En el chat web aparece un formulario opcional (nombre + teléfono o correo) → `POST /api/chat/[slug]/lead`: exige la **sesión secreta**
  de esa conversación, que ya esté transferida, valida con zod y la base (formato de teléfono/correo, una solicitud por conversación,
  misma organización). Si el cliente corrige sus datos se actualiza la misma solicitud.
- **Portal → Solicitudes** (`/portal/leads`): el negocio ve nombre, contacto con enlace para llamar/escribir, motivo y lo que pidió, y marca
  *contactada / cerrada / reabrir*. El cambio se escribe en el servidor tras comprobar que la solicitud es de su negocio.
- **Migración `011_leads.sql`** (NO aplicada; probada en PostgreSQL real). Sin ella el chat sigue funcionando: la transferencia se marca igual
  (sin motivo) y el formulario responde con error amable; Solicitudes muestra "todavía no está activada".
- Probado: 157 pruebas automáticas, formulario en un navegador real (10 comprobaciones: validación, error, éxito, correo/teléfono, nueva
  conversación), API real (campos inyectados, JSON inválido, sesión falsa, negocio inexistente).
- **No probado:** guardado contra tu Supabase real y la pantalla de Solicitudes con sesión real. **Falta:** aviso automático por correo o
  WhatsApp al negocio cuando llega una solicitud (hoy la ven al entrar al portal) y una vista de solicitudes en el panel de VORTEX.

## 14. Conversación natural + preparación para el despliegue (20-nov-2026)

- **Sin menús:** el cliente escribe con sus palabras; el asistente entiende la intención (comprar, cita, queja…). El prompt prohíbe dar listas de
  opciones. El formulario de contacto solo aparece **si el asistente transfirió y todavía no tiene un teléfono/correo del cliente**.
- **Captura dentro de la conversación:** el asistente pide nombre y teléfono con naturalidad y los copia al marcador
  `[[HANDOFF:venta; nombre=…; telefono=…]]`. El servidor **solo acepta** un dato si tiene formato válido **y el cliente lo escribió él mismo**
  en esta conversación (`src/lib/chat/contact.ts`); lo que el modelo invente se descarta. Si es válido, la solicitud se guarda sola.
- **Seguridad:** Next.js 15.0.3 → **15.5.29** (la anterior tenía fallos críticos, incluido salto del middleware de autenticación y RCE).
  Cabeceras de seguridad, `GET /api/health` (solo "ok"/"degraded"), `npm run check:env` (revisa variables sin mostrar valores).
- **Guía de despliegue:** `docs/DESPLIEGUE-VERCEL.md` (migraciones en orden, variables, URLs de Supabase Auth, pruebas posteriores).
- Probado: 173 pruebas, compilación, 38 comprobaciones de navegador del chat + 10 del formulario de contacto tras actualizar Next,
  API de salud con la base arriba y caída, rutas nuevas protegidas sin sesión. **No probado:** nada contra tu Supabase real.

## 15. Avisos de solicitudes (20-nov-2026)
- Portal del cliente: globo con el número de solicitudes **sin atender** junto a "Solicitudes" (si la migración 011 no está aplicada, no se muestra).
- Panel VORTEX: nueva página `/dashboard/leads` con las solicitudes de todos los negocios (solo lectura, verificada como admin en el servidor).
- Sigue sin haber aviso por correo/WhatsApp (requiere un servicio externo; pendiente de tu autorización).
- Probado: tipos y compilación. No probado con sesión real.

## 16. Preguntas generales sobre el catálogo (22-nov-2026)
- **Falla encontrada en producción:** "¿qué servicios tienen?" devolvía 0 productos (la búsqueda es por palabras y ninguna fila dice "servicios"), así que el asistente decía que no tenía información.
- **Arreglo:** si la pregunta es general (`src/lib/knowledge/broad.ts`) o nada coincide, el asistente recibe un **resumen del catálogo** (hasta 40 filas, con precios) y el prompt le indica que lo use para preguntas generales. Preguntas concretas siguen usando solo lo que coincide.
- Probado: 176 pruebas (incluye tildes en las detecciones). La respuesta real de Gemini la confirma el usuario en el chat.

## 17. Búsqueda más tolerante y aprendizaje del uso real (22-nov-2026)
- **Catálogo chico completo:** si el negocio tiene 40 productos o menos, el asistente ve el catálogo entero en cada pregunta (entiende sinónimos y modismos sin depender de la búsqueda por palabras). Con catálogos grandes sigue trayendo solo lo relacionado, más un resumen si la pregunta es general.
- **Contexto al buscar:** la búsqueda usa las dos últimas cosas del cliente + el inicio de la última respuesta del asistente (`buildSearchQuery`).
- **Preguntas sin respuesta (migración 012):** cuando el asistente transfiere por "consulta" u "otra", se guarda la pregunta del cliente. VORTEX las ve en *Catálogo y documentos* del cliente y las marca como "ya la agregué" o "ignorar". Si la migración no está aplicada, el chat sigue igual.
- Probado: 186 pruebas, migración 012 en PostgreSQL real (PGlite), compilación. No probado con tu base real ni con Gemini.
- Pendiente (necesita tu aprobación): búsqueda por significado con embeddings (pgvector).

## 18. Calidad de datos y mejora del catálogo con IA (22-nov-2026)
Problema: si el negocio carga productos mal descritos ("Servicio 1 – $20"), ninguna búsqueda ni sinónimo puede salvar la respuesta. Con 20+ negocios no se puede revisar archivo por archivo con una IA a mano, así que el proceso vive dentro de VORTEX.
- **Puntaje de calidad** (`src/lib/knowledge/quality.ts`, puro): por producto (nombre genérico, sin descripción, sin categoría, sin precio, repetido) y por negocio (Buena / Mejorable / Floja).
- **Mejora automática con IA** (`enrich.ts` puro + `enrich-service.ts` servidor): al importar (casilla activada por defecto) o con el botón **Mejorar con IA**. Por tandas de 15, con presupuesto de tiempo; si falta, se vuelve a pulsar.
  - **Sinónimos y modismos:** se aplican solos (solo ayudan a buscar; el cliente final no los lee). Entran a la búsqueda de texto y se muestran al asistente como "el cliente también puede llamarlo…".
  - **Descripciones:** solo **sugerencias** hasta que un admin las apruebe. Se descartan si traen cifras que el negocio no escribió, enlaces o etiquetas.
  - Productos con nombre genérico: la IA **no los toca** (no puede saber qué son sin inventar); aparecen en "Productos que debes completar", con formulario para editarlos.
  - Defensas: los datos del Excel van entre etiquetas que no se pueden cerrar; la IA solo puede modificar los ids del lote pedido; sinónimos limpiados (sin cifras, enlaces ni símbolos, máx. 12).
  - No escribe en `usage_records` (la cuota de mensajes es del negocio; este gasto lo paga VORTEX).
- **Vocabulario por rubro** (`industry_synonyms`): lo aprendido con un negocio se pasa como guía al siguiente del mismo rubro (`organizations.business_type`).
- **Re-importar** con cambios de nombre/descripción/categoría devuelve el producto a la cola de mejora (la 013 reemplaza `vx_upsert_catalog_items`).
- **Pantallas:** *Calidad de datos* en el menú (con globo de pendientes) = todos los negocios, los más flojos arriba + bandeja única de aprobación; y la sección *Calidad del catálogo* arriba de cada cliente → Catálogo y documentos.
- **Migración `013_catalog_enrichment.sql`** (aplicar en el SQL Editor; probada en PostgreSQL real con PGlite, segura de repetir). Sin ella todo lo anterior sigue funcionando y las pantallas avisan qué falta.
- Probado: 215 pruebas, tipos y compilación de producción. **No probado:** Gemini real (no hay clave en este entorno) ni las pantallas con sesión real de administrador.

## 19. Plantilla de Excel, preguntas sin respuesta con un clic y pruebas antes de publicar (22-nov-2026)
- **Plantilla de Excel por rubro** (`src/lib/knowledge/template.ts`): enlace "Descargar plantilla" en Catálogo y documentos (`/dashboard/clients/[id]/knowledge/template`, solo admin). Elige los ejemplos según el rubro del negocio (óptica, veterinaria, restaurante, belleza, salud, general; agregar un rubro = agregar un objeto). La hoja **Catálogo va vacía** (solo encabezados, lista Sí/No en Disponible) y los ejemplos van en la hoja **Instrucciones**, que el importador no lee: así no se cuelan ejemplos como productos reales.
- **Calidad en la vista previa:** "Revisar antes de importar" ahora muestra el puntaje del archivo y cuántos productos vienen incompletos, antes de guardar nada.
- **Preguntas sin respuesta → conocimiento:** cada pregunta tiene "Responder y agregar al conocimiento": como producto/servicio (catálogo, con precio opcional) o como información (entrada de conocimiento). Solo si se guardó bien se marca resuelta.
- **Probar el asistente antes de publicar** (`selftest.ts` puro + `selftest-service.ts`): arma ~10 preguntas desde el propio catálogo (precios, **modismos con los sinónimos generados**, "¿qué tienen?", y dos cosas que no existen) y las corre con la misma búsqueda y el mismo prompt del chat real. Califica con reglas objetivas: precio correcto, reconoce el producto, menciona el catálogo, y ante lo inexistente admite que no lo tiene (falla si inventa precio o dice que sí). Tope de tiempo para no pasar el límite de Vercel; no escribe en `usage_records` (lo paga VORTEX).
- Probado: 230 pruebas (15 nuevas), tipos y compilación de producción. **No probado:** Gemini real, ni las pantallas y la descarga con sesión real de administrador.
- Pendiente (necesita tu decisión): aviso por correo/WhatsApp cuando llega una solicitud; WhatsApp Cloud API; citas (Plan Secretaria); constructor guiado con aprobación/publicación.

## 20. Aviso al negocio cuando un cliente pide hablar con una persona (23-nov-2026)
Problema: la solicitud solo se veía al entrar al portal; un cliente real podía quedar esperando.
- **Cuándo avisa:** (1) en cuanto el asistente transfiere la conversación (aunque el cliente aún no haya dejado teléfono: ya es un cliente caliente), y (2) una segunda vez si después deja sus datos. Como máximo **un aviso por evento**: las marcas `conversations.handoff_notified_at` y `leads.notified_at` se reclaman con un `UPDATE … WHERE marca IS NULL` atómico, así dos peticiones simultáneas no mandan dos correos. Si el envío falla, la marca se devuelve para reintentar en el siguiente evento. Si la transferencia ya llevó el contacto, no se manda un segundo aviso por lo mismo.
- **A quién:** el `contact_email` del negocio (ahora editable en su tarjeta) + dueños y gerentes activos; válidos, sin repetir, máx. 5. Interruptor por negocio (`organizations.notify_leads`).
- **No frena ni rompe el chat:** el núcleo (`chat/core.ts`) solo dispara un evento opcional (`ChatDeps.notify`) dentro de un `try/catch`; el servicio lo programa con `after()` de Next, o sea **después** de responderle al cliente.
- **Canal:** correo por Resend (`notify/email.ts`, una llamada HTTP, sin SDK; plan gratuito). Sin `RESEND_API_KEY` no pasa nada. Sin `NOTIFY_FROM_EMAIL` usa el remitente de pruebas (solo llega al dueño de la cuenta de Resend). Pensado para sumar WhatsApp después como otro canal del mismo evento.
- **Seguridad:** lo que escribió el cliente final se escapa en el HTML, se recorta y no puede meter saltos de línea en el asunto; los datos de contacto son los ya verificados por `verifyContact`; el enlace sale de `NEXT_PUBLIC_APP_URL`. Se usa `Idempotency-Key` para que un reintento no duplique el correo.
- **Visibilidad:** tarjeta *Avisos de solicitudes* en cada cliente (destinatarios, correo de avisos, interruptor, **aviso de prueba**) y estado + últimos envíos (con errores) en *Solicitudes*. `notification_log` no guarda direcciones, solo cuántos destinatarios.
- **Migración `014_notifications.sql`** (aplicar en el SQL Editor; probada en PostgreSQL real, segura de repetir). Sin ella el chat funciona igual y no se envía nada (no se puede garantizar "una sola vez"; mejor callar que repetir).
- Probado: 254 pruebas (24 nuevas), tipos y compilación. **No probado:** envío real por Resend (no hay clave aquí) ni las pantallas con sesión de administrador.
- Pendiente: WhatsApp como segundo canal de aviso (requiere la integración de WhatsApp Cloud API), aviso a VORTEX cuando falla un envío repetidamente.


## 21. WhatsApp por un puente intercambiable (24-nov-2026)

**Idea:** el asistente no sabe de proveedores. `src/lib/channels/` define un contrato (`ChannelAdapter`: verificar firma, leer mensajes, responder al proveedor, enviar) y cada proveedor es UN archivo (`twilio.ts`, `meta.ts`). `registry.ts` los lista; `channel_connections.provider` decide cuál usa cada línea. Agregar un proveedor = un adaptador + una línea en el registro; cambiar uno = cambiar la conexión.

**Piezas:** `webhook.ts` (recepción pura: configurado → firma → parseo → responde al instante), `core.ts` (`handleInbound`: línea → negocio → sin duplicados → conversación 24 h → pausa → cuota → `replyInConversation` → envío), `store.ts`/`service.ts` (Supabase, `after()` de Next para trabajar después de responder), ruta `/api/channels/[provider]/webhook`, migración 015.

**Reutilización:** el flujo de respuesta se extrajo de `runPublicChat` a `replyInConversation` (chat/core.ts); web y WhatsApp comparten exactamente el mismo comportamiento. En WhatsApp se pasa `knownContact` con el número del cliente, así la solicitud se guarda sola sin pedirle el teléfono.

**Seguridad:** firma obligatoria (Twilio HMAC-SHA1 verificada contra el SDK oficial de Twilio v5; Meta HMAC-SHA256 con comparación de tiempo constante); línea única por proveedor (índice único) para que un mensaje nunca llegue al negocio equivocado; mensajes deduplicados por índice único `(organización, external_id)`; claves solo en variables de entorno; panel solo para administradores de VORTEX.

**Pendiente:** plantillas aprobadas para escribir pasadas 24 h; medios (imágenes/audio); claves por negocio cifradas (hoy son de la plataforma); contador compartido para limitar ritmo; verificar el adaptador de Meta contra una cuenta real (solo probado con pruebas unitarias).


## 22. Constructor guiado con plantillas y planes conectados (26-nov-2026)

**Constructor** (`/dashboard/clients/[id]/assistants/builder`, botón "Nuevo asistente"): 5 pasos — plantilla, básicos (nombre, tono, saludo, atajos), reglas, herramientas, revisión. El modo manual anterior sigue en `assistants/new` ("modo avanzado").

- **Biblioteca** (`src/lib/builder/library.ts`, solo datos): 12 plantillas (óptica, veterinaria, restaurante, salón/barbería, clínica, tienda, taller, gimnasio, academia, inmobiliaria, hospedaje, servicios profesionales, y "otro negocio" en blanco). Cada una trae 8–10 reglas ya pensadas (10 comunes + las del rubro), saludo, atajos, herramientas sugeridas, restricciones (sensible / precios que cambian) y una **lista de datos que el negocio debe aportar** con enlace a la plantilla de Excel correspondiente (`knowledge/template?kind=`). Se sugiere la plantilla según el rubro del negocio. Agregar un rubro = agregar un objeto.
- **Reglas editables:** cada regla se activa/desactiva y se edita (tope 400 caracteres); hasta 8 reglas propias por grupo y notas. Grupos: tono, precios, ventas, citas, seguridad, políticas, cuándo pasar a una persona. Las reglas son una base: precios, horarios y políticas reales salen SIEMPRE de la base de conocimiento.
- **Seguridad:** el navegador solo manda `templateId` + decisiones sobre reglas conocidas; **el servidor vuelve a componer las instrucciones** (`builder/payload.ts`, puro y probado). Campos extra, ids de regla inventados, saltos de línea que simulen encabezados, textos largos y plantillas desconocidas se rechazan o neutralizan. Siempre se crea como **borrador**: el administrador lo prueba y lo activa.
- **Planes conectados:** `resolveTier` (plans.tier → nombre del plan → el más bajo). Al crear: herramientas validadas con `validateAssistantConfig` contra el plan y las restricciones del negocio; límite de asistentes por plan (el administrador puede crear igual marcando "excepción"). En pantalla las herramientas bloqueadas se ven con el motivo y las no implementadas dicen "Próximamente".
- **Mensajes masivos bloqueados** en todos los planes por política de plataforma (`PLATFORM_BLOCKED_TOOLS`): WhatsApp por Baileys (no oficial) puede perder el número del cliente por envíos masivos. Se reabre quitándola de esa lista cuando el negocio use un proveedor oficial.
- **Migración 018** (`assistants.builder_config`, guarda plantilla/reglas/herramientas para reabrir en el constructor). Sin ella el constructor crea el asistente igual.
- **Pendiente:** reabrir/editar un asistente existente en el constructor; aplicar `plans.tier` (007) y el límite de líneas de WhatsApp por plan en `saveConnectionAction` (tras traer el trabajo de Baileys); las herramientas elegidas aún no cambian el comportamiento del chat (hoy solo transferir/solicitud/ubicación existen); pantallas probadas solo con compilación (sin sesión real).

## 23. Citas del asistente — Plan Secretaria (27-nov-2026)

**Qué hace:** el asistente toma servicio, día, hora y nombre del cliente y registra la cita. Una persona la confirma (o queda confirmada al instante si el administrador activó "confirmar al instante").

**Piezas**
- `src/lib/booking/` (puro): `settings` (horario por día, duración, capacidad, anticipación, feriados; estricto), `time` (zona horaria sin librerías), `slots` (disponibilidad y validación), `marker` (`[[CITA: servicio=..; fecha=AAAA-MM-DD; hora=HH:MM; nombre=..; telefono=..]]`), `format` (textos en español), `prompt` (reglas que se agregan al prompt solo si hay citas activas), `form` (formulario del administrador).
- Migración `019_booking.sql`: `organizations.booking_settings`, `appointments.source/notes`, función `vx_book_appointment` (candado por negocio, capacidad, idempotente por conversación+hora, solo `service_role`) y aviso `appointment`.
- `replyInConversation` (compartido por chat web y WhatsApp): el marcador **siempre** se quita del texto; solo se reserva si el almacén devuelve `bookingContext` (citas encendidas **y** plan que incluya `agendar_cita`). **El texto del resultado lo escribe el servidor** (reservada / ocupada con alternativas / faltan datos): el modelo nunca afirma que quedó agendada.
- En WhatsApp, si el marcador no trae teléfono se usa el número del canal.
- Aviso por correo al negocio por cada cita nueva (`NotifyEvent.kind = 'appointment'`).
- Admin: tarjeta "Citas del asistente" en la ficha del cliente (`booking-card.tsx`, acción solo para administradores de VORTEX). Portal: confirmar / cancelar / completar (`portal/appointment-actions.ts`, con verificación de miembro y transiciones permitidas).

**Seguridad:** el modelo solo propone; fecha/hora se validan contra el horario, la anticipación, el límite de días y las citas ocupadas; la reserva final es una función atómica. Un cliente que escriba el marcador no logra nada (solo cuenta el del modelo y solo con citas activas).

**Límites actuales:** un rango horario por día en el formulario (el modelo de datos admite hasta 4), sin reprogramar/cancelar por chat (`gestionar_cita` sigue sin implementar), sin recordatorios.

## 24. Google Calendar (27-nov-2026)

Cuenta de servicio única de la plataforma (JWT RS256 firmado con `node:crypto`, sin librerías nuevas); cada negocio comparte SU calendario con ella y VORTEX guarda su ID (`organizations.google_calendar_id`, migración 020).
- `src/lib/gcal/`: `credentials` (JSON o par email+clave), `auth` (token con caché), `event` (cita → evento; pendiente = "tentativo"), `client` (REST: insertar/actualizar/borrar/listar/comprobar; `fetch` inyectable), `sync` (núcleo por cita: crea, actualiza, recrea si el dueño lo borró, borra si se cancela; si Google falla anota `google_sync_error` y **nunca** rompe la reserva), `service` (conexión con Supabase; `scheduleSync` usa `after()`), `calendar-id`.
- Reservas: `bookAppointment` programa la sincronización; el portal la programa al cambiar de estado.
- Disponibilidad: `bookingContext` suma los eventos ajenos del calendario (ignora los de VORTEX, cancelados, "disponible" y de día completo); si Google falla, se usan solo las citas del sistema.
- Admin: tarjeta "Google Calendar" (pasos, correo a compartir, guardar ID, probar conexión; al conectar se envían las citas futuras pendientes).
- Pruebas: `gcal`, `gcal-calendar-id`, `db-gcal`.
**Límite:** no sincroniza de vuelta (si el dueño mueve un evento de VORTEX en Google, VORTEX no se entera).

## 25. Reabrir y editar un asistente en el constructor (27-nov-2026)

`/dashboard/clients/[id]/assistants/builder?assistant=<id>` carga lo guardado en `assistants.builder_config` (`builder/config.ts`: lectura tolerante; descarta reglas que ya no existen en la plantilla) y precarga el asistente. La plantilla queda fija; las reglas, el tono, el saludo, los atajos y las herramientas se editan. Al guardar, el servidor vuelve a componer las instrucciones y actualiza SOLO nombre, descripción, instrucciones, saludo, atajos y `builder_config` (no cambia estado, proveedor ni modelo; si está activo, los cambios se ven de inmediato). El límite de asistentes del plan no aplica al editar. La ficha del cliente muestra "Editar reglas" en los asistentes creados con el constructor. Solo se pueden editar los que tienen `builder_config` (los hechos en modo manual siguen con su formulario).

## 26. WhatsApp por QR con Baileys como PRIMER proveedor (25-nov-2026)

Baileys (no oficial) entra como proveedor predeterminado mientras no hay cuenta verificada de Meta; Twilio y Meta Cloud API siguen listos. **Guía completa: `docs/WHATSAPP-BAILEYS.md`.** Resumen de diseño:

- **Servidor aparte** (`baileys-server/`, Railway/Render; una instancia): una sesión de Baileys por negocio, sesión **cifrada** (AES-256-GCM, atada a negocio + fila) en Supabase (`whatsapp_sessions`), buffer de **15 s** para juntar mensajes seguidos, envío con "escribiendo…" y retraso humano de 5–12 s, solo texto.
- **Cola persistente** (`whatsapp_inbox` / `whatsapp_outbox`): cada mensaje se guarda antes de procesarse; el aviso a la app es solo un "despertador" `{turn_id, organization_id}`; la app reclama el turno con un candado que vence y el VPS repite avisos cada 60 s. Nada depende de `after()` de Vercel. Respuestas con clave de idempotencia (`reply:<id>`): un reintento no duplica el mensaje.
- **Recuperación**: errores permanentes (bloqueo, sesión reemplazada, sesión cerrada) no se reintentan; los pasajeros tienen tope (10) y espera creciente; los intentos se reinician solo tras 2 min estable; el panel muestra estado, intento n/N y próximo reintento.
- **Multimedia**: notas de voz e imágenes → Gemini (`inlineData`); hasta 2 MB viajan dentro del mensaje, de 2 a 10 MB por Supabase Storage (ruta = id del negocio, validada antes de descargar).
- **Proveedor intercambiable**: `WhatsAppProvider` / `BaileysProvider` + `organizations.whatsapp_provider`; cambiar de motor no toca el motor de IA.
- **Auditoría de `baileys-antiban` 4.10.0**: se encontró que `sendMessage` sin tercer argumento lanza `TypeError` y ningún mensaje sale; se corrigió y tiene test de regresión. No se usan las "señales de legitimidad" (erratas) ni la guarda de grupos. No es garantía contra bloqueos.
