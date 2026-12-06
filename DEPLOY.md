# Despliegue y operación — PixelArchivo 3

## 1. Arquitectura conservada

`public/` es el frontend vanilla y medios optimizados; Express en `lib/app.js` se adapta con `serverless-http` en Netlify. Supabase conserva Postgres, Auth y Storage. No hay SQLite, servidor propio, registro de visitantes, descarga de juegos al servidor ni servicio de pago obligatorio. Gemini, YouTube y el token GitHub son opcionales.

Extensiones: `lib/directory.js` (validación/API/relaciones), `lib/ssr.js` (páginas indexables), `services/discovery.js` (adaptadores/evidencia), `services/web.js` (GET de metadatos acotado), `public/directory.js` (editor ampliado). Se conserva comunidad, moderación, ratings, solicitudes y media manager.

## 2. Migrar TU instalación existente

**Primero backup. No reiniciar ni ejecutar seed histórico sobre tu base.**

En SQL Editor de Supabase:

1. `supabase/migrations/003_directory.sql`
2. `supabase/migrations/004_editorial_seed.sql`

Son transaccionales y repetibles. Añaden columnas/tablas/RPC/RLS, amplían CHECK de estado para `archived` y la cuota de publicaciones. El seed nuevo no reemplaza tus fichas ni configuración y no cambia credenciales. Un pequeño backfill asigna solo plataformas heredadas de nombre inequívoco; no supone que PC también significa Linux/macOS/Android.

Se añaden 30 plataformas, 9 emuladores, 11 recomendaciones y 5 guías. Se configuran 20 fuentes de descubrimiento, algunas desactivadas por defecto. Los datos se pueden editar, ordenar y desactivar desde administración. No se crean juegos ficticios para llenar plataformas: las siete fichas públicas existentes se mantienen. Algunas plataformas tendrán recursos pero todavía ningún juego publicado.

Las migraciones no son un rollback: volver al código anterior con `archived` u otros campos nuevos no garantiza compatibilidad. Restaura un backup si necesitas revertir completamente. Probar primero sobre una copia del proyecto es recomendable.

### Instalación completamente nueva (NO tu caso)

Ejecuta `supabase/schema.sql`, `supabase/seed.sql`, `003_directory.sql`, `004_editorial_seed.sql`, por ese orden. En Auth desactiva nuevos registros públicos. Crea manualmente tu usuario desde el panel de Supabase; copia su UUID real y añádelo a `public.admin_users(user_id)` con SQL parametrizado o el editor de tablas. No hay usuario ni contraseña predeterminados.

El esquema crea el bucket público `game-images`: solo imágenes WebP, máximo 3 MB, escritura de servidor. El backend decodifica JPG/PNG/WebP, rechaza SVG, elimina metadatos al recodificar y redimensiona a un máximo de 1400 px. El bucket público solo alberga imágenes; no APK/ROM/ISO ni juegos.

## 3. Netlify

1. Conserva tus variables en Netlify; tabla completa en `NETLIFY_VARIABLES.md`.
2. Publica el contenido de `pixelarchivo/` en la raíz usada por Netlify, sin anidar otra carpeta accidentalmente.
3. Git conectado a Netlify: Node 22, build `npm run build`, publish `public`, functions `netlify/functions`; `netlify.toml` ya lo declara. Alternativa local: CLI de Netlify autenticado, `netlify deploy --build --prod`.
4. No publiques únicamente `public/` mediante upload estático: perderías API, Auth, SSR y tareas.
5. Las rutas de API, juego, consola, guías, emuladores, sitemap y robots se reescriben a la Function, por delante de los assets. El admin es un shell sin datos privados; todas las nuevas APIs quedan detrás del guard de sesión.
6. Usa `/api/health` para comprobar conexión; **un 200 no valida todas las migraciones ni la entrega de anuncios**. Abre las rutas nuevas y realiza las comprobaciones de producción siguientes.

El workflow `.github/workflows/import-zip.yml` existente se conserva: al subir `PixelArchivo-Netlify-Ready-Supabase.zip` extrae `pixelarchivo/` y hace commit. Solo usuarios de confianza deben poder subir ese ZIP. Puedes importar manualmente si no quieres usar Actions.

## 4. Seguridad privada

Contraseña comprobada por Supabase Auth; UUID habilitado en `admin_users`; TOTP obligatorio. Sesión aleatoria de 8 h, solo hash HMAC en DB, cookie HttpOnly/SameSite Lax/Secure en HTTPS. CSRF ligado a sesión en `x-csrf-token`, control de origen, rate limits persistentes y auditoría. Desactivar al propietario revoca inmediatamente sus sesiones. No hay tokens privilegiados en el navegador ni registro público del portal.

Todas las tablas de aplicación nuevas tienen RLS; anon/authenticated no leen ni escriben directamente. Los RPC `pa_*` nuevos son `security invoker` y solo service role tiene permiso. Storage de imágenes es público para lectura, no para escritura anónima. Revisa que tu proyecto no tenga políticas permisivas antiguas ajenas a esta aplicación.

## 5. Flujo editorial

### Manual — excepción deliberada

Guardar desde crear/editar publica inmediatamente, conserva la URL externa y marca `manual_upload=true`, `link_state=manual`. No se ejecuta HTTP, no entra en cola ni en revisión diaria. Sí se valida sintaxis HTTPS y los campos/imágenes; esto no es verificación de accesibilidad ni de autorización. El nombre heredado `source_authorized` se usa internamente como admisión editorial, **no demuestra licencia ni oficialidad**; la procedencia real se declara en `source_kind`.

Para ocultar una ficha usa Archivar. Restaurar conserva registro/comentarios. Guardarla de nuevo la publica, incluso si antes era borrador o estaba archivada. Borrar es permanente, con confirmación, y elimina relaciones dependientes.

Selecciona plataformas de ejecución múltiples; la plataforma original va en otro campo. Los emuladores tienen catálogo reutilizable; se asocian por IDs y orden, con nota específica. El editor ofrece selección y orden por IDs; enlaces adicionales se editan como JSON validado. Los formatos desconocidos se omiten, no se completan por suposición.

### Descubrimiento automático

Desactivado globalmente por defecto; se respetan ajustes ya existentes. Fuentes iniciales con `auto_publish=false`. Activa explícitamente los permisos global y por fuente tras revisarlas.

Adaptadores RSS/Atom, búsqueda GitHub, releases GitHub, directorio HTML con selector configurable y YouTube opcional. Por defecto rotan hasta 5 fuentes y se procesan hasta 12 candidatos por ejecución; configurable a 10 fuentes/30 candidatos. Una cola de más de 600 pendientes suspende la cosecha nueva hasta procesar el atraso. El límite diario es **publicaciones**, inicialmente 5 si ese era tu ajuste; configurable entre 1 y 100. Cambiarlo no aumenta el presupuesto de tiempo de cada ejecución ni garantiza alcanzar esa cantidad.

Deduplicación normalizada de título+versión+plataformas. Una versión nueva puede actualizar una ficha automática existente y registrar el historial si se admite publicación; nunca sobrescribe una ficha manual. Se conservan fuentes, errores, descartes y contadores; los errores pueden reintentarse desde el panel.

Para autopublicar se exige correspondencia de título y una declaración explícita de plataforma de ejecución en la página, además de fuente/global autorizados y texto suficiente. No se infiere PC por defecto ni se usa una etiqueta como prueba. Un vídeo no se convierte en una descarga: queda como referencia/borrador. No se rechaza una fuente solo por ser de terceros. La automatización no puede demostrar licencia, integridad o funcionamiento y no ejecuta archivos.

Los selectores y heurísticas son conservadores y pueden requerir adaptación cuando una web cambia. Un proyecto válido puede quedar como borrador si no publica evidencia legible. Los borradores no deben guardarse sin revisión: Guardar los convierte al flujo manual.

Gemini solo redacta con los hechos recibidos; URL y plataformas no dependen del modelo. Si falta clave/modelo, responde inválido, cuota agotada o incluso lanza una excepción, se conserva la descripción factual. No se garantiza ausencia de alucinaciones del proveedor: revisa los textos. YouTube es señal opcional, no popularidad universal ni garantía de identidad.

**Limitación detectada realmente:** OpenPortsGames entrega unos 7,9 MB de HTML; su adaptador de extracción queda desactivado para respetar el límite de metadatos. Sigue recomendado como directorio externo. FanGamesDB sí produjo candidatos con el parser real. GitHub puede responder 403 por cuota anónima compartida: configura token opcional o espera la recuperación; no se interpreta como caída del proyecto.

## 6. Tareas y revisión de enlaces

- Discovery: **07:15 UTC diario** (03:15 Caracas / 02:15 Miami en diciembre).
- Enlaces: **08:15 UTC diario** (04:15 Caracas / 03:15 Miami en diciembre).
- Horarios declarados en `netlify.toml`, preservados del ZIP. Solo se ejecutan automáticamente en producción Netlify.
- Las funciones programadas registran/despachan; `job-worker-background` ejecuta con secreto, claim, lease y lock de DB. Los botones encolan y devuelven 202, no simulan trabajo terminado.
- Cada ficha automática se revisa como máximo al vencer 24 h; lote predeterminado 20 fichas, máximo 40. Si hay más, continúa en días posteriores: **no se promete revisar todo un catálogo grande cada día**. Cada ficha admite hasta 20 enlaces adicionales; el presupuesto temporal limita el trabajo de cada lote.
- Distingue working, redirected, blocked, temporary, suspected_dead y confirmed_dead. Para confirmar caída hacen falta 3 revisiones diarias consecutivas 404/410. Si todas las fuentes están confirmadas, se archiva la ficha; no se borra.
- 403/451/CAPTCHA/timeout/5xx y cambios de dominio no autorizados conservan la ficha. La URL original no se reemplaza silenciosamente.
- HEAD y GET con Range mínimo para disponibilidad; GET de metadatos solo acepta tipos textuales y tiene tope/timer. Se bloquean redes internas/SSRF, DNS mixto/rebinding, credenciales, puertos arbitrarios y downgrade HTTPS. El contenido binario no se ingiere.

## 7. Monetag

Se conservan Vignette 12438831 (`n6wxm.com/vignette.min.js`), In-Page Push 12438826 (`nap5k.com/tag.min.js`) y el service worker de verificación 12438820 (`3nbf4.com`). Carga una vez por documento, solo para ubicación/formato activado, nunca en admin. La navegación pública cambia de documento para que scripts ya ejecutados no sobrevivan a una ubicación desactivada.

No se generan banners ficticios, iframes incompatibles ni métricas. La implementación no añade overlays propios sobre navegación o descarga. **No puede garantizarse el comportamiento visual de los scripts de terceros ni inventario/impresiones reales:** validar en la cuenta, con dominio verificado y navegador sin bloqueador. Si el formato del proveedor molesta al contenido, desactívalo en el panel. La CSP no permite scripts arbitrarios; si el proveedor cambia de host, verifica antes de ampliar.

## 8. SEO y accesibilidad

SSR para portada, fichas, plataformas, directorio de emuladores y guías; títulos/descripciones, canonical, OG/Twitter, JSON-LD y breadcrumbs. Sitemap público excluye borradores y archivados. Filtros de plataformas/emuladores llevan noindex; administración bloqueada por robots y cabeceras noindex. No se inventan valoraciones agregadas sin votos.

Las plataformas nuevas son accesibles aunque aún no tengan fichas: introducción y recursos disponibles, sin juegos simulados ni secciones vacías repetidas. Se conservan cubiertas, créditos y estilos editoriales. Pruebas de navegador a 320/390 px verifican ausencia de desbordamiento en rutas representativas; no es una auditoría WCAG completa.

## 9. Coste y mantenimiento

No hay servicios pagados obligatorios, pero **no se garantiza gratuidad ilimitada**. Netlify consume builds, invocaciones, duración y transferencia; Supabase consume DB, Auth, Storage y egreso. Revisa límites y tarifas de tus planes actuales antes de activar muchos candidatos/anuncios. Gemini/YouTube/GitHub tienen cuotas propias. No se descargan juegos, lo que reduce el tráfico del portal a páginas y medios.

Se consultan páginas con límites y fuentes por rotación; no scraping masivo. Discovery usa GET para contenido, comprobación diaria HEAD/Range para disponibilidad. `ETag` se reserva en esquema para evolución; no se implementa caché condicional HTTP en esta versión. Hay limpieza de sesiones/rate limits, logs limitados, runs 90 días y reducción de payloads antiguos. Los pendientes se conservan para no perder revisión; revisa el atraso periódicamente.

`npm run export` produce JSON privado paginado con tablas editoriales/comunitarias nuevas y heredadas, no contraseñas/sesiones Auth. No sustituye `pg_dump` ni backup de Storage; guarda las imágenes por separado. Nunca publiques exports o backups. Proyectos gratuitos de Supabase pueden pausarse por inactividad y no incluyen todas las garantías de backups de planes de pago.

## 10. Comprobación final en TUS cuentas (pendiente)

1. Aplicar migraciones y confirmar conservación de datos/propietario.
2. Build/deploy Netlify sin hallazgos de Secrets Scanning; comprobar Functions y rewrites.
3. Login con contraseña+TOTP, CSRF, cerrar sesión y revocación.
4. Subir imagen real a Storage y comprobar la lectura pública/CSP.
5. Crear/editar una ficha manual: publicada inmediatamente, URL conservada, ninguna tarea HTTP para ella.
6. CRUD de emuladores/directorios/plataformas, relaciones ordenadas y páginas públicas.
7. Activar una fuente revisada y ejecutar discovery; comprobar historial/errores/cuota sin dar candidatos por publicados.
8. Confirmar una ejecución programada de producción y la respuesta 202 del worker.
9. Si usas proveedores, probar tus cuotas y fallos reales; no deducirlo de tests controlados.
10. Revisar Monetag desde su panel: verificación, ubicaciones, consentimiento aplicable, layout e impresiones. Probar bots SEO sin JS y sitemap en tu dominio.

No se han ejecutado estos pasos contra tus cuentas desde esta sesión. Las evidencias locales y HTTP públicas están separadas en `TEST_REPORT.md`.
