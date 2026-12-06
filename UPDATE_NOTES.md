# Actualización integral 3 — 6 diciembre 2026

## Base

Se partió del ZIP de Drive que compartiste, no de una plantilla. Copia intacta del original conservada durante el trabajo. Se mantienen estructura, medios, identidad, configuración de horarios, IDs Monetag y workflow de importación. No se han reemplazado tus variables ni credenciales.

## Cambios

- Migraciones 003/004 repetibles para la base existente: `archived`, campos ampliados, 30 plataformas, relaciones, recursos, fuentes e historial. No reset ni recreación de tus siete fichas.
- Emuladores CRUD con consolas/SO múltiples; relaciones ordenadas por juego. Directorios por consola, plataformas y guías administrables.
- Páginas `/consolas`, `/consola/:slug`, `/emuladores`, `/guias`, `/guia/:slug`; fichas/portada SSR ampliadas y SEO.
- Búsqueda paginada en PostgreSQL con total real, filtros y orden por reciente/visitas/rating/actualización. Busca título, plataforma, desarrollador, género, etiquetas, emulador y tipo.
- Descubrimiento RSS/Atom, GitHub, releases, directorios y YouTube opcional, cola persistente, rotación, cuota de publicaciones, deduplicación y contadores. No rellena PC por defecto. Fallo de Gemini conserva texto factual/enlace.
- Enlaces: estado temporal/bloqueado/redirección/sospecha/confirmado; tres revisiones diarias 404/410 antes de archivar si no queda fuente funcional. Nunca borrar automáticamente.
- Manual: crear/editar publica sin HTTP ni cola y sale de revisión diaria. Archivar/restaurar disponibles por separado.
- CSRF explícito vinculado a sesión; las nuevas APIs CRUD se protegen por servidor, RLS y auditoría.
- Monetag con tus dos zonas de anuncio, una carga por documento, interruptores por formato/ubicación y sin slots ficticios; verificación separada.

## Evidencia y límites

Línea base del ZIP recibido: 53 pruebas correctas / 5 fallidas en la primera suite. Entrega actual: 128 comprobaciones/grupos locales correctos, 0 fallidos. Se corrigieron tanto defectos reales (CHECK de `archived`, error de shell HTML, reintentos SSRF) como expectativas obsoletas sobre manual/borradores y horarios.

No se ha desplegado en tus cuentas ni aplicado SQL en tu base real. Las verificaciones de disponibilidad son públicas y no certifican descargas. OpenPortsGames queda como recurso externo; su extracción automática está desactivada por superar el presupuesto de HTML. GitHub anónimo mostró cuota 403 en una consulta de releases; queda registrado, no ocultado como éxito. No se prueban impresiones ni ingresos de Monetag.

Documentos y reportes anteriores se conservan como historia en `docs/history-v2/` y `reports/history-v2/`; **no son evidencia de esta entrega**.
