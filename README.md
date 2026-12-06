# PixelArchivo v2 — Netlify + Supabase + Gemini

Portal editorial de videojuegos y emulación. **Esta versión sustituye el backend SQLite y el servidor permanente por Netlify Functions y Supabase.** Conserva el catálogo, fichas, comunidad y panel privado; no aloja ROMs, BIOS ni archivos de juegos.

## Empieza aquí

Lee **[START_HERE.md](START_HERE.md)**. En resumen:

1. Crea un proyecto Supabase y ejecuta `supabase/schema.sql`, después `supabase/seed.sql`.
2. Crea tu usuario en Supabase Auth y autoriza su UUID en `admin_users` mediante el SQL de la guía.
3. Despliega el repositorio completo en Netlify; `netlify.toml` ya define build, rutas, API y horarios.
4. Añade las variables de `.env.example` en Netlify, contexto **Production**, ámbito **Functions**, y vuelve a desplegar.
5. Configura el autenticador 2FA, entra en `/admin`, comprueba una tarea de enlaces y activa automatización cuando esté todo listo.

**No basta con subir public/ ni con poner únicamente tres API keys.** El SQL y el alta privada del propietario son pasos iniciales obligatorios. No hay cuenta administrativa ni contraseña predeterminada en v2.

## Arquitectura

```text
Navegador → Netlify CDN (HTML/CSS/JS/medios iniciales)
          → /api/* → Netlify Function Express
                         ├─ Supabase Postgres (datos, límites, sesiones y tareas)
                         ├─ Supabase Auth (verificación de contraseña del propietario)
                         ├─ Supabase Storage (imágenes nuevas)
                         ├─ Gemini API (solo datos editoriales del juego)
                         └─ YouTube Data API v3 (señales de popularidad)

Netlify Scheduled Functions → tarea persistente en Postgres
                           → Function background protegida por CRON_SECRET
                           → resultado visible en /admin/jobs
```

No hay SQLite, escrituras persistentes en el sistema de archivos de una Function, `setInterval`, proceso 24/7, claves en el frontend ni necesidad de VPS. `server.js` sirve solo para desarrollo local.

## Implementado

- Catálogo con búsqueda, consolas, recientes, populares, ranking y relacionados.
- Fichas con texto editorial, historia, datos técnicos, captura principal y galería, requisitos y fuente oficial. Se distingue una página oficial de un archivo directo.
- Comentarios/respuestas, valoración 1–5, promedio agregado en Postgres, útil con voto único, reportes y moderación. Honeypot, cooldown y deduplicación transaccionales.
- Solicitudes con sugerencia de fuente HTTPS, moderación previa y votos únicos por conexión.
- Panel privado: estadísticas, CRUD de fichas y borradores, imágenes, comentarios/reportes, solicitudes, enlaces, automatización, tareas, publicidad e historial.
- Contraseña verificada por Supabase Auth; solo usuarios autorizados en `admin_users`. TOTP obligatorio verificado en backend; sesiones opacas HttpOnly de 8 horas, almacenadas como hash y revocables. Sin registro público de propietarios.
- RLS habilitado, sin permisos de tablas/RPC para `anon` o `authenticated`. El navegador llama a la API; solo las Functions utilizan la clave de servicio.
- Rate limits, votos, cuotas diarias, leases y bloqueos persistentes: no se reinician al cambiar de instancia serverless.
- Imágenes nuevas en Storage: JPG/PNG/WebP de entrada hasta 3 MB, recodificadas a WebP; SVG subido rechazado. El gestor permite borrar imágenes que ya no estén referenciadas.
- Metadatos y contenido básico por juego renderizados en servidor, canonical, Open Graph/Twitter, JSON-LD VideoGame, sitemap, robots y enlaces internos.
- Integración publicitaria aislada y desactivada por defecto; ubicaciones para portada/ficha/guía. No se simulan anuncios sin cuenta.

## Gemini, YouTube y publicación

`GEMINI_API_KEY` **y `GEMINI_MODEL`** son necesarios para usar IA real. Elige un modelo de tu cuenta con cuota gratuita disponible: el proyecto no elige ni sustituye automáticamente el modelo. Ante un 429, falta de configuración o JSON inválido, devuelve una **plantilla identificada como «sin IA»**, no un falso éxito.

YouTube utiliza `search.list` y `videos.list`, fechas y visualizaciones. Solo reconoce candidatos del registro editorial `services/sources.json`: los vídeos **nunca** se convierten en fuentes de descarga.

El registro inicial contiene **tres candidatos nuevos**. Puedes ampliarlo con título, plataforma, página oficial, editor y descripción documentada. Es finito y revisado por el propietario: no es un rastreador ilimitado de ROMs ni un verificador jurídico automático. Al agotarse, lo indica y no genera duplicados.

La automatización está **desactivada por defecto**. Al activarla, el máximo inicial es **un intento diario**, configurable hasta dos, contando también fallos externos para limitar consumo. Los intentos manuales respetan el interruptor y el mismo límite. Publicar sin revisión exige un segundo interruptor, respuesta real de Gemini y fuente registrada con HTTP válido; de lo contrario se guarda borrador.

## Horarios y tareas

- Automatización: **06:15 y 18:15 UTC**. Con límite 1/día, la segunda ejecución no consume una segunda generación.
- Enlaces: **00:15, 06:15, 12:15 y 18:15 UTC**. Solo se revisan los que llevan más de 24 horas sin comprobación.
- Por defecto, hasta **20 enlaces vencidos por lote**, máximo configurable 40, con presupuesto temporal de unos cuatro minutos de trabajo. Un catálogo mayor puede acumular pendientes: revisa volumen y cuotas.
- Las funciones programadas solo despachan trabajo; la Function background lo procesa y guarda el resultado. Un 202 significa **encolado**, no trabajo terminado. Consulta **Administración → Tareas**.
- Los resultados, errores y últimos intentos sobreviven a reinicios y despliegues. Los bloqueos usan tokens y vencimiento; hay controles transaccionales contra ejecuciones concurrentes.
- La retención elimina sesiones vencidas y registros antiguos para reducir uso de base de datos; no borra juegos por fallos de enlace.

HTTP 200 confirma disponibilidad de una página, no licencia, seguridad o integridad de un ejecutable. Los 404/410 o destinos internos bloqueados desactivan el enlace; los errores temporales/403 se marcan pendientes. La URL no se expone al público hasta estar validada y autorizada por el propietario.

## Catálogo inicial y diseño

`supabase/seed.sql` añade **7 proyectos públicos** con páginas oficiales (SuperTux, OpenTTD, Wesnoth, SuperTuxKart, OpenRA, Freedoom y 0 A.D.) y **16 clásicos comerciales en borrador privado** sin fuente autorizada. Los enlaces iniciales quedan pendientes hasta la primera comprobación; no hay comentarios inventados presentados como una comunidad real. El seed no sobrescribe fichas existentes.

Identidad visual: verde tinta `#1D2923`, hueso `#EAE7D9`, terracota `#B64E2F` y oliva `#D2DCB5`. Fondo oscuro sobrio, cabecera de lectura clara, serif editorial, índices monoespaciados y capturas reales; sin neón, degradados morados, glassmorphism o tarjetas redondeadas repetidas. Listados compactos, ranking y ficha técnica priorizan utilidad. Las portadas/capturas históricas son imágenes de referencia, no arte generado que se presente como original.

Créditos: [ASSETS.md](ASSETS.md), `/creditos.html`.

## Desarrollo y pruebas

Node.js **22**:

```bash
npm ci
cp .env.example .env
# Configura un proyecto Supabase propio para desarrollo.
npm run build
npm start
```

Sin credenciales, la interfaz muestra que falta configuración y las APIs de datos responden 503. No se usa una base de datos ficticia como fallback.

```bash
npm test
npx playwright install chromium
npm run test:browser
npm run test:all
```

Las pruebas usan **Postgres real en WASM (PGlite)** con el SQL del proyecto; Auth, Storage y las APIs externas se controlan localmente. No se presentan como una prueba del proyecto cloud del usuario. Evidencias y límites: [TEST_REPORT.md](TEST_REPORT.md).

## Gratis, con límites

No se requieren servicios de pago desde el código, pero las cuotas y condiciones pertenecen a los proveedores. Usa los planes gratuitos vigentes, no habilites recarga automática o facturación si no quieres cargos y vigila consumo. El código no crea suscripciones ni cambia de plan/modelo para resolver un límite. Un servicio puede pausarse o dejar de responder al agotar recursos; no se promete disponibilidad perpetua ni ilimitada.

Consulta [DEPLOY.md](DEPLOY.md) para instalación, seguridad, cuotas, recuperación y requisitos pendientes de validación real.
