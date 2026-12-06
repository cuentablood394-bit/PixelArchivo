# Informe de pruebas — PixelArchivo 3

Fecha: 6 diciembre 2026. Base: ZIP del usuario recibido por Drive. Se han vuelto a ejecutar las suites sobre esta ampliación; los reportes v2 son historia, no evidencia actual.

## Resultado reproducible

Comando ejecutado con Node 22: `npm ci && npm run build && npm run test:all`.

| Suite | Correctas | Fallidas | Alcance |
|---|---:|---:|---|
| API/regresión con PostgreSQL local | 58 | 0 | `reports/api-v3.json` |
| Servicio de enlaces con DNS/HTTP controlados | 16 | 0 | `reports/links-v3.json` |
| Netlify/configuración/sin credenciales | 8 | 0 | `reports/config-v3.json` |
| 22 grupos de aceptación de la ampliación | 22 | 0 | `reports/directory-v3.json` |
| Chromium local con PostgreSQL y proveedores controlados | 24 | 0 | `reports/browser-v3.json` |

**Total: 128 comprobaciones/grupos correctos, 0 fallidos.** Un grupo puede contener múltiples aserciones; no son 128 despliegues ni pruebas cloud. Build revisa 16 archivos JavaScript, conserva 12 imágenes locales y no consulta servicios. También se extrajo el ZIP en otro directorio, sin `.env` ni dependencias heredadas, y se ejecutó `npm ci && npm run build && npm run test:all`: 128/0 otra vez (`reports/clean-install-v3.json`). Instalación limpia completada; audit reportó 0 vulnerabilidades en las dependencias del proyecto en ese momento, sin garantía de seguridad futura.

La línea base recibida era 53 correctas/5 fallidas en la primera suite; las suites siguientes no corrían por `&&`. Se actualizaron expectativas que contradecían el flujo manual y se corrigieron fallos reales. Los tests no se han sustituido por contadores simulados: PGlite ejecuta el esquema, migraciones, consultas y RPC de PostgreSQL. Auth, Storage, colas entregadas por Netlify y proveedores en estas suites usan dobles declarados, no cuentas reales.

## 22 grupos de aceptación ejecutados

- **Correcto:** 01 · Migraciones repetibles conservan siete fichas, comunidad y configuración.
- **Correcto:** 02 · 30 plataformas reales y páginas editoriales SSR, incluidos sistemas sin fichas.
- **Correcto:** 03 · Todas las nuevas APIs privadas rechazan anónimos antes de validar.
- **Correcto:** 04 · Auth+TOTP, CSRF y origen cruzado; service role no va al cliente.
- **Correcto:** 05 · CRUD de directorios por consola: añadir, editar, ordenar, desactivar y eliminar.
- **Correcto:** 06 · Catálogo reutilizable de emuladores y filtros reales de consola/SO.
- **Correcto:** 07 · Manual publica sin HTTP ni cola, URL intacta y relación multiplataforma N:M.
- **Correcto:** 08 · Relaciones de emuladores/enlaces ordenadas y campos ampliados persisten.
- **Correcto:** 09 · Búsqueda servidor: título, plataforma, desarrollador, género, tags, emulador y tipo.
- **Correcto:** 10 · Paginación con total, sin duplicados y orden reciente/visitas/rating/actualización.
- **Correcto:** 11 · RSS, Atom, GitHub, releases y directorios son adaptadores estructurados, no tres estáticos.
- **Correcto:** 12 · Verificación exige identidad y plataforma explícitas; 200/tag/mención histórica no bastan.
- **Correcto:** 13 · Gemini que lanza error conserva descripción y enlace; publica varios candidatos si se permite.
- **Correcto:** 14 · Deduplicación título+versión+plataformas, sin consumir cuota por repetición.
- **Correcto:** 15 · Cuota limita publicaciones, no borra candidatos: exceso queda como borrador.
- **Correcto:** 16 · Errores de fuente se registran; rotación de fuentes y sin evidencia no se autopublica.
- **Correcto:** 17 · Manual fuera de revisiones; guardar edición restaura sin HTTP y sin cambiar URL.
- **Correcto:** 18 · 403/CAPTCHA, 503 y timeout conservan ficha; redirecciones se distinguen.
- **Correcto:** 19 · Tres revisiones diarias 404/410 archivan sin borrar; admin restaura.
- **Correcto:** 20 · Metadatos bloquean SSRF/protocolos/puertos antes de conectar.
- **Correcto:** 21 · SEO SSR único, OG/Twitter/Schema/breadcrumbs, guías y sitemap sin privados.
- **Correcto:** 22 · Comunidad, RLS de tablas/RPC nuevos y configuración Monetag separada.

## Navegador

24 recorridos Chromium: búsqueda, ficha/galería, comentarios/ratings/respuestas/XSS, solicitudes privadas, login TOTP/logout, creación/edición manual y fallback editorial, colas, interruptores, directorios/emuladores CRUD, relaciones ordenadas, fuentes/guías, páginas nuevas y móvil 320/390 px. Se comprobaron scripts Monetag con entrega controlada de JavaScript vacío: IDs/hosts, una carga en portada activa y cero en admin/ficha desactivados. **Esto no mide anuncios reales ni impresiones.** No hubo excepciones JavaScript sin capturar en esos recorridos. Las capturas están en `reports/screenshots-v3/`. No es una auditoría de todos los navegadores ni WCAG completa.

## Bundling de Functions

Se ejecutó `@netlify/zip-it-and-ship-it` con esbuild y los included files declarados: cuatro Functions empaquetadas. Se extrajo el ZIP de API y se llamó su handler a consolas (200), portada (200) y emuladores privados sin sesión (401). Sharp nativo se empaquetó en API; el worker/schedules no lo arrastran. Reporte: `reports/bundle-v3.json`. **No es un deploy Netlify ni ejecución del cron de producción.**

## Red pública real (solo metadatos)

- `docs/verified-sources.json`: 24 URLs comprobadas durante la revisión, con HTTP/título y bloqueos; no todas fueron 200. Se conservaron 403 sin declararlos caídas. No demuestra licencia ni seguridad del software.
- `docs/research-links.json`: enlaces extraídos de páginas de referencia de emuladores/directorios. Las tiendas se incluyen cuando la web del proyecto las enlazó; no se instaló ninguna app.
- `reports/live-discovery-v3.json`: parser real de RSS itch.io GBA produjo 20 referencias; GitHub PS2 15; OpenPortsGames excedió el límite de metadatos.
- `reports/live-adapters-v3.json`: directorio FanGamesDB produjo 30 referencias; releases GitHub respondió 403 en ese momento (cuota pública compartida). Quedó registrado como fallo, no como resultado positivo.

Estas referencias no fueron publicadas en tu base. En los ensayos de publicación múltiple/fallback/archivado se usan fuentes y respuestas controladas expresamente.

## No probado / pendiente en tus cuentas

- Aplicar migraciones en tu Supabase real y comprobar que tus datos/ajustes se conservan allí.
- Auth/TOTP/Storage con tus credenciales, políticas preexistentes o dominio personalizado.
- Deploy, Secrets Scanning, panel Functions, horario de cron y worker 202 en Netlify de producción.
- Cuotas reales Gemini/YouTube/GitHub autenticado, facturación, rendimiento/carga sostenida.
- Identidad editorial de cada candidato futuro, contenido de archivos, funcionamiento en dispositivos, licencias y análisis antivirus.
- Verificación Monetag, consentimiento aplicable, carga de inventario real, UX de terceros, impresiones o ingresos.
- Auditoría de seguridad profesional, penetración, accesibilidad completa e indexación efectiva por buscadores.

No hay credenciales cloud conectadas a la sesión. Ninguna de estas comprobaciones pendientes se declara terminada. Sigue la lista final de `DEPLOY.md`.
