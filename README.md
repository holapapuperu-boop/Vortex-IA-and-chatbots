# VORTEX — PROJECT MASTER DOCUMENT
**Versión:** 2.1  
**Estado:** En desarrollo

## 1. Visión del proyecto

VORTEX es una plataforma de gestión y creación de asistentes inteligentes para negocios.

Su objetivo es permitir que VORTEX administre, configure, personalice y publique asistentes para diferentes empresas, sin tener que programar un chatbot independiente para cada cliente.

VORTEX debe poder expandirse hacia automatizaciones, integraciones y herramientas inteligentes.

## 2. Arquitectura general

El ecosistema se divide en tres componentes:

### A. VORTEX Platform

Es la plataforma de administración y gestión.

**Estado:** Ya existe una primera versión desarrollada.

No debe reconstruirse desde cero ni reemplazarse innecesariamente.

Debe evolucionar para incorporar las funcionalidades necesarias para administrar VORTEX Engine.

Se divide conceptualmente en:

- Panel de administración VORTEX.
- Portal de clientes.
- Gestión de negocios y organizaciones.
- Gestión de asistentes.
- Assistant Builder.
- Configuración de herramientas y automatizaciones.
- Pruebas, conversaciones y monitoreo.
- Gestión de planes, límites y consumo.

### B. VORTEX Engine

Es el núcleo que ejecuta los asistentes inteligentes.

**Estado:** Desarrollo todavía no implementado; solamente existe un inicio de trabajo.

Debe ser reutilizable y no depender de un negocio, nicho o chatbot específico.

Responsabilidades:

- Procesar mensajes.
- Interpretar solicitudes.
- Utilizar proveedores de IA.
- Recuperar información de la base de conocimientos.
- Mantener el contexto de las conversaciones.
- Aplicar instrucciones y reglas.
- Ejecutar herramientas autorizadas.
- Gestionar errores y límites de consumo.
- Mantener conversaciones independientes por asistente y usuario.

Gemini será el primer proveedor de IA. La arquitectura debe permitir incorporar otros proveedores posteriormente.

### C. Integraciones

Permiten conectar los asistentes con canales y servicios externos.

Orden previsto:

1. Chat web.
2. WhatsApp Cloud API oficial.
3. Otros canales e integraciones futuras.

## 3. Assistant Builder

Es una funcionalidad de VORTEX Platform que permitirá crear y configurar asistentes sin programarlos individualmente.

Solo los administradores de VORTEX podrán crear asistentes para los clientes.

Tendrá dos modalidades:

**Modo guiado:**
- Nombre del asistente.
- Nombre y descripción del negocio.
- Nicho o categoría.
- Productos y servicios.
- Preguntas frecuentes.
- Personalidad y tono.
- Instrucciones y reglas.
- Información adicional.
- Herramientas que puede utilizar.

**Modo avanzado:**
- Edición detallada de instrucciones.
- Configuración del proveedor y modelo.
- Configuración de herramientas.
- Parámetros avanzados.
- Límites y permisos.

La IA podrá ayudar a generar instrucciones, preguntas frecuentes y configuraciones, pero ningún contenido generado podrá publicarse sin aprobación humana.

## 4. Modelo de negocio y organizaciones

- VORTEX administra la creación de los asistentes.
- Cada negocio puede tener uno o varios asistentes.
- Cada asistente puede tener una configuración independiente.
- Los negocios pueden tener acceso a un portal para consultar y administrar las funciones que VORTEX les permita.
- Los datos de cada organización deben permanecer aislados.

Ejemplos de asistentes:

- Ventas.
- Atención al cliente.
- Reservaciones.
- Soporte.
- Consultas sobre productos y servicios.

## 5. Configuración de asistentes

El Engine debe recibir una configuración estructurada denominada Assistant Configuration.

Debe contemplar, como mínimo:

- Identificador de organización.
- Identificador de asistente.
- Nombre y descripción.
- Nicho.
- Personalidad.
- Instrucciones.
- Base de conocimientos.
- Proveedor y modelo de IA.
- Herramientas habilitadas.
- Canales habilitados.
- Límites y permisos.
- Estado y versión de la configuración.

El Engine debe ejecutar asistentes a partir de estas configuraciones, sin necesitar código exclusivo para cada negocio.

## 6. Herramientas y automatizaciones

Las capacidades deben ser modulares y activarse según las necesidades de cada negocio y asistente.

Ejemplos futuros:

- Consultar disponibilidad.
- Registrar solicitudes.
- Gestionar reservaciones.
- Consultar información.
- Derivar conversaciones a una persona.
- Conectarse con servicios externos.

El modelo de IA nunca debe ser la autoridad final para conceder permisos. Las herramientas deben validarse y ejecutarse desde el backend.

## 7. Seguridad y arquitectura

- Arquitectura multi-tenant.
- Separación de datos por organización.
- Autorización en el servidor.
- Políticas RLS cuando corresponda.
- Protección de credenciales y secretos.
- Límites de uso y rate limiting.
- Validación de entradas.
- Registro de errores sin exponer secretos.
- Versionado de configuraciones.
- Pruebas de aislamiento y seguridad.

No se deben exponer claves privadas ni credenciales administrativas al frontend.

## 8. Reglas de desarrollo

1. No reconstruir VORTEX Platform desde cero.
2. No convertir VORTEX Engine en un chatbot exclusivo para una óptica.
3. La óptica es únicamente un ejemplo de prueba.
4. Priorizar la reutilización y modularidad.
5. Evitar complejidad y microservicios prematuros.
6. No contratar servicios ni generar gastos sin autorización.
7. No conectar integraciones externas antes de que sean necesarias.
8. No eliminar funcionalidades existentes sin justificarlo y obtener autorización.
9. Trabajar por fases pequeñas y verificables.
10. Ejecutar pruebas y reportar resultados reales.
11. No afirmar que una funcionalidad está terminada si solo existe su estructura.
12. Documentar las decisiones técnicas importantes.

## 9. Orden de desarrollo

**Fase 1:** Auditar el estado actual del proyecto y comprender lo que ya existe.

**Fase 2:** Diseñar y completar la arquitectura de VORTEX Engine.

**Fase 3:** Implementar el sistema de configuraciones de asistentes.

**Fase 4:** Probar varios asistentes independientes utilizando el mismo Engine.

**Fase 5:** Integrar VORTEX Engine con VORTEX Platform.

**Fase 6:** Desarrollar Assistant Builder.

**Fase 7:** Implementar pruebas, publicación, versiones y monitoreo.

**Fase 8:** Incorporar chat web y posteriormente WhatsApp Cloud API.

**Fase 9:** Preparar el producto para su lanzamiento comercial.

## 10. Objetivo final

VORTEX debe permitir que sus administradores creen asistentes inteligentes personalizados para distintos negocios desde una misma plataforma.

Todos los asistentes deben utilizar un Engine compartido, pero mantener sus propias instrucciones, conocimientos, herramientas, permisos y conversaciones.

La arquitectura debe permitir ampliar el producto sin tener que reconstruir el sistema cada vez que se incorpore un nuevo nicho o funcionalidad.
