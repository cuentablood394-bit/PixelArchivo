# Informe de pruebas — PixelArchivo v2

**Fecha:** 6 de diciembre de 2026. **Arquitectura:** Netlify Functions + Supabase + Gemini. Este informe sustituye al de v1; no reutiliza sus 72 resultados para afirmar que la migración esté probada.

## Resultado final

Instalación limpia y ejecución en **Node.js v22.23.5**:

| Batería | Superadas | Fallidas | Qué se ejecutó |
|---|---:|---:|---|
| API, esquema Postgres, RLS, RPC, sesiones y tareas | 57 | 0 | Express real + PostgreSQL en WASM (PGlite); Auth, Storage y proveedores controlados localmente. |
| Verificador HTTP y protección SSRF | 16 | 0 | Servicio real, respuestas DNS/HTTP controladas para provocar riesgos. |
| Netlify/configuración y falta de credenciales | 8 | 0 | Parseo TOML, rutas, horarios, restricciones y respuesta real sin configuración cloud. |
| Chromium E2E | 17 | 0 | UI real con API y Postgres local; integraciones cloud controladas. |
| **Total automatizado** | **98** | **0** | `npm run test:all`. |

Además: **7 páginas oficiales respondieron HTTP 200** en una revisión externa real con el nuevo verificador. Esas siete comprobaciones no se suman al total de tests controlados.

**No se han utilizado credenciales del usuario, creado proyectos en sus cuentas ni desplegado en su Netlify.** Auth/Storage reales, cron publicado y respuestas reales con claves de Gemini/YouTube siguen pendientes de configurar y validar.

## 1. Instalación y empaquetado

- Copia limpia de fuentes, sin `.env`, node_modules, base SQLite ni datos de sesiones anteriores.
- `npm ci`: correcto.
- `npm run build`: correcto, sin conectar a servicios ni incrustar secretos.
- `npm run test:all`: 98/98 en Node 22.
- `npm audit`: cero vulnerabilidades conocidas en las dependencias entregadas en ese momento. No equivale a una auditoría de seguridad. npm avisa de deprecación de otplib 12; revisar al mantener dependencias.
- Empaquetado local con **@netlify/zip-it-and-ship-it**, cuatro Functions generadas: `api`, `automation-schedule`, `links-schedule`, `job-worker-background`.
- ZIP de API extraído y ejecutado localmente en Node 22: ruta de consolas y HTML de portada responden 200. Se corrigió durante estas pruebas un problema de rutas a index.html tras el bundle.
- `sharp` se externaliza solo para la API; las funciones de programación/worker no arrastran sus binarios nativos.

**Límite:** empaquetar localmente no prueba un despliegue, las cuotas o el programador real de Netlify. El empaquetador de verificación se instaló como herramienta temporal separada; no se añadió a las dependencias del proyecto entregado.

## 2. Postgres, permisos y concurrencia

El esquema se ejecutó **dos veces** en PGlite, verificando idempotencia. El entorno local proporciona las tablas auxiliares `auth.users` y `storage.buckets` de prueba; **no reproduce todo el servicio administrado de Supabase**.

Comprobado:

- Seed con 7 juegos públicos y 16 borradores privados.
- RLS habilitado en todas las tablas de aplicación.
- Roles `anon` y `authenticated` sin acceso de lectura/escritura a juegos ni sesiones.
- RPC privilegiadas sin ejecución para PUBLIC/anon/authenticated; `service_role` puede operar.
- Bucket declarado público para lectura, con WebP y límite 3 MB.
- Cuotas y rate limits transaccionales: peticiones paralelas no superan el máximo.
- Adquisición de bloqueo con token; otro worker no puede adquirir ni liberar un lock ajeno.
- Reclamación idempotente de tarea y resultado guardado.
- Fallo de tarea registrado como `failed`, no como resultado terminado.
- Dos reservas diarias máximas incluso con invocaciones concurrentes.

**Límite:** falta ejecutar el SQL en un proyecto Supabase real, comprobar su API PostgREST, los permisos efectivos de su proyecto y cualquier política preexistente. Se recomienda un proyecto dedicado.

## 3. Catálogo, fichas y SEO

- Búsqueda, filtros de consola, populares, recuentos agregados en Postgres y relacionados.
- Borradores no accesibles públicamente; APIs privadas exigen sesión antes de validar escrituras o procesar imágenes.
- Incremento de visitas mediante RPC.
- URLs pendientes o sin autorización ocultas tanto en JSON público como en HTML SSR.
- El editor privado sí conserva la URL para poder sustituirla.
- Título único, canonical, OG, imagen y JSON-LD VideoGame válido.
- Texto con `</script><script>` escapado sin romper JSON-LD ni inyectar script.
- Sitemap solo con fichas públicas; robots bloquea administración y API.
- HTML básico renderizado en servidor, no exclusivamente una página vacía a la espera de JavaScript.

## 4. Comunidad y solicitudes

- Publicación de comentario con valoración y promedio agregado en Postgres.
- Anti-duplicados, espera entre comentarios y honeypot sin guardar contenido del bot.
- Respuestas solo al mismo juego; listado anidado sin hash de conexión expuesto.
- «Útil» con voto único por conexión.
- Reporte, revisión, bloqueo y desbloqueo desde administración.
- Solicitud con fuente HTTPS guardada como pendiente, oculta hasta moderación.
- Solicitud duplicada y URL peligrosa rechazadas.
- Voto único solo en solicitud aprobada.
- En navegador, texto con un elemento HTML malicioso se muestra como texto, sin ejecutarse.

**Límites:** los participantes son anónimos. Una conexión no equivale a una identidad personal; NAT, VPN o un ataque distribuido requieren considerar defensas adicionales. No se ha hecho una prueba de spam masivo.

## 5. Acceso privado

- Contraseña incorrecta rechazada mediante un doble controlado de Supabase Auth.
- Usuario válido pero no incluido en `admin_users`: rechazado.
- TOTP ausente/incorrecto: rechazado; TOTP válido con propietario: sesión.
- Sesión opaca HttpOnly, SameSite Lax, guardada como HMAC; no tokens de Supabase en JSON ni localStorage.
- Cookie manipulada no da acceso.
- Desactivar la fila del propietario revoca acceso de sesiones ya emitidas.
- Origen externo rechazado para escritura.
- Limitación persistente de intentos de login.
- Logout revoca la sesión.
- No existe cuenta o contraseña predeterminada ni endpoint de alta pública de administradores.

**Límites:** se usa TOTP del portal en backend, no el flujo MFA integrado de Supabase. No se ha validado todavía un login contra la cuenta real, cookies sobre el dominio HTTPS publicado, recuperación del propietario ni políticas de su proveedor de correo. Cambiar contraseña requiere revocar también las sesiones propias del portal, como indica DEPLOY.md.

## 6. Imágenes

- Subida autenticada JPG/PNG/WebP, decodificada y recodificada a WebP.
- SVG con script rechazado.
- URL ajena a los medios locales o al bucket del mismo proyecto: rechazada.
- Galería y colores malformados: rechazados.
- Almacenamiento mediante el adaptador Storage, sin escribir a un disco persistente de la Function.
- Gestor lista imágenes y bloquea borrar una imagen todavía referenciada; permite borrar tras retirarla de la ficha.

**Límite:** Storage se controla con un doble local que recibe los bytes y opciones. Falta validar subida/lectura/eliminación en el bucket real y sus políticas. El SQL sí se ejecutó en el motor Postgres local.

## 7. Automatización y proveedores

- Interruptor general respetado: desactivado no consume proveedor.
- Máximo de dos intentos diarios comprobado en Postgres, también para ejecuciones concurrentes.
- Selección del registro editorial y deduplicación contra juegos/candidatos.
- Sin Gemini real se crea borrador, aunque el interruptor de publicación esté activo.
- Botones manuales responden **202 en cola**, sin afirmar que el trabajo terminó.
- Dispatcher usa `SITE_URL` configurado y secreto, no dominio de una petición entrante.
- Dedupe persistente de disparos programados.
- Worker rechaza secreto incorrecto y payload inválido antes de tocar Supabase.
- Gemini: solicitud al endpoint oficial, API key en cabecera, JSON estructurado y lista explícita de campos; no se envía un campo de contraseña arbitrario.
- Respuesta 429 o JSON inválido: plantilla identificada, sin reintento de generación ni cambio de modelo.
- YouTube: llamadas search/statistics y clasificación de títulos conocidos por visualizaciones/fecha, con respuestas de prueba controladas.

**Límites:** los tests de Gemini y YouTube verifican el contrato de petición/respuesta con dobles, no una llamada real con cuota de usuario. No se ha esperado un día completo ni comprobado cron, reintentos o recuperación tras caída en Netlify publicado. El registro inicial tiene tres candidatos, no un descubrimiento infinito de fuentes; la autorización editorial no se puede deducir de un HTTP 200 ni de un vídeo.

## 8. Verificador de enlaces

Pruebas controladas:

- Redes IPv4 privadas, loopback, link-local, multicast y CGNAT.
- IPv6 privadas/locales y direcciones IPv4 mapeadas.
- DNS que resuelve a destino privado o mezcla público/privado.
- IP validada fijada a la conexión para evitar una segunda resolución no controlada.
- Protocolos, puertos, credenciales de URL, bucles y HTTPS→HTTP.
- Salto a metadatos internos bloqueado antes de solicitar el destino.
- Cambio de dominio exige revisión; salto permitido revalidado.
- HEAD no admitido: GET acotado con Range y respuesta cerrada, no descarga completa.
- 503 reintentado; 404 confirmado distinto de 403 inconcluso.
- Última comprobación persistente y selección solo de entradas vencidas.
- Resultado antiguo no valida una URL nueva editada mientras se comprobaba.
- Estado, historial y avisos guardados; juego conservado.

### Verificación externa real

`reports/live-http-v2.json` registra siete respuestas **HTTP 200** con el nuevo servicio:

- https://www.supertux.org/download.html
- https://www.openttd.org/downloads/openttd-releases/latest
- https://www.wesnoth.org/
- https://supertuxkart.net/Download
- https://www.openra.net/download/
- https://freedoom.github.io/download.html
- https://play0ad.com/download/

Son comprobaciones de páginas oficiales desde este entorno. **No verifican licencias jurídicas, malware, hashes, tamaño o instalación de los ejecutables**, y no actualizan automáticamente el proyecto Supabase del usuario. Las respuestas pueden cambiar después de la entrega.

## 9. Chromium y móvil

Recorridos E2E con API real y Postgres local:

- Portada editorial y medios locales.
- Búsqueda, ficha, galería, fuente oficial y comentario con valoración/XSS escapado.
- Orden de comentarios y preparación de respuesta.
- Solicitud privada con sugerencia de fuente.
- Portada 390×844 sin desbordamiento horizontal del documento.
- Portada, ficha y solicitudes 320×700 sin desbordamiento horizontal del documento.
- Login con TOTP, panel, crear/editar borrador y plantilla identificada sin IA.
- Moderación de solicitud.
- Encolar revisión y consultar tareas con estado real «En cola».
- Configuración de automatización y publicidad.
- Guía editorial, créditos y cierre de sesión.
- Sin excepciones JavaScript no controladas en esos recorridos.

Las capturas usan **datos locales de prueba**, no un Supabase configurado del usuario. En pruebas previas hubo esperas intermitentes de navegación en el sandbox; tras fijar espera por DOMContentLoaded y permitir 60 s de navegación, la ejecución final limpia pasó. No se deduce de ello una garantía de latencia en producción.

**No probado:** Safari, Firefox, móvil físico, Lighthouse/Core Web Vitals, accesibilidad auditada, carga sostenida, ataque distribuido o penetración independiente. No se inventan puntuaciones.

## 10. Publicidad, cuotas y puesta en producción

Los interruptores se guardan y se leen; sin cuenta/zona no se muestra un anuncio fingido. El documento y el aislamiento publicitario están preparados.

**Pendiente:** entrega y compatibilidad de una zona real de Monetag, consentimiento aplicable, límites reales de planes gratuitos, proyecto Supabase, modelo/cuota Gemini, cuota de YouTube, consumo de builds/Functions y horarios reales de Netlify. No se han activado pagos ni se promete coste cero ilimitado.

## Evidencias y reproducción

```bash
# Node 22
npm ci
npm run build
npm test
npx playwright install chromium
npm run test:browser
```

- `reports/api-v2.json` — 57 resultados.
- `reports/links-v2.json` — 16 resultados controlados de red.
- `reports/config-v2.json` — 8 comprobaciones de configuración/falta de credenciales.
- `reports/browser-v2.json` — 17 recorridos/comprobaciones.
- `reports/bundle-v2.json` — cuatro paquetes y smoke test del ZIP de API extraído.
- `reports/clean-install-v2.json` — instalación limpia Node 22.
- `reports/live-http-v2.json` — HTTP externo real, sin claves cloud.
- `reports/screenshots-v2/desktop.png`, `mobile.png`, `admin.png`.

Los tests no usan la base de datos real ni credenciales del propietario. Las funciones programadas deben validarse tras seguir START_HERE.md y publicar en las cuentas del usuario.
