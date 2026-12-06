# Variables exactas — PixelArchivo 3

Conserva los valores que ya tienes. El ZIP no incluye `.env`, contraseñas ni claves privilegiadas. En Netlify: **Site configuration → Environment variables**, contexto **Production**, disponibles para **Functions/runtime**. Vuelve a desplegar después de cambiar valores. No uses prefijos públicos.

| Nombre | Necesaria para | Valor / dónde obtenerlo | Coste / límites |
|---|---|---|---|
| `SUPABASE_URL` | Datos y Storage | Supabase → Connect / Project settings → Data API: origen HTTPS de tu proyecto | Según plan Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend | Supabase → Project settings → API keys → clave legacy `service_role`. Solo servidor. No usar una clave `anon` en su lugar | No tiene coste propio; cuenta uso de DB/Storage/Auth |
| `SUPABASE_ANON_KEY` | Auth, opcional | Clave pública/anon del mismo proyecto. Si falta se usa un cliente separado de Auth con service role; los tokens nunca se envían al navegador | Según cuotas Auth |
| `SITE_URL` | Canonical, sitemap y despacho de tareas | Origen publicado de tu sitio Netlify, `https://tu-sitio.netlify.app` o dominio propio, sin ruta ni barra final | Variable propia, sin coste. `URL` de Netlify es fallback automático |
| `SESSION_SECRET` | Sesiones y antispam | Tu secreto actual; al menos 32 caracteres aleatorios. Solo para una instalación nueva: `npm run secrets` en terminal privada | Sin servicio adicional. Rotarlo cierra sesiones y cambia huellas de votos |
| `CRON_SECRET` | Tareas | Tu secreto actual, distinto de sesión y de 32 caracteres o más. Lo comparten dispatcher y worker | Sin coste propio |
| `ADMIN_TOTP_SECRET` | Segundo factor obligatorio | Tu secreto Base32 actual en el autenticador. Instalación nueva: generar una vez con `npm run secrets` | Sin proveedor 2FA de pago |
| `GEMINI_API_KEY` | Prosa IA opcional | Google AI Studio: https://aistudio.google.com/apikey | Cuota/modelos según cuenta/región; sin garantía de gratuidad ilimitada |
| `GEMINI_MODEL` | Solo si usas Gemini | ID de un modelo disponible en tu cuenta de AI Studio. No se selecciona ni sustituye automáticamente por otro | Modelo/cuota elegidos por ti; el código hace como máximo una petición por candidato |
| `YOUTUBE_API_KEY` | Referencias y señal de interés opcionales | Google Cloud Console → APIs & Services → activar YouTube Data API v3 → Credentials. Restringir a esa API | Cuota diaria; `search.list` consume más que lectura de estadísticas. Sin clave no se llama a YouTube |
| `GITHUB_TOKEN` | GitHub opcional | GitHub → Settings → Developer settings → token con acceso de lectura pública mínimo. Sin él se usan endpoints públicos sujetos a límites por IP | Opcional, no requiere servicio de pago; mejora límites respecto al acceso anónimo |
| `LINK_BATCH_SIZE` | Opcional | `20` por defecto, máximo efectivo 40; controla fuentes principales por lote | Más consultas/duración si aumenta |
| `LINK_REDIRECT_ALLOWLIST` | Opcional | Hosts adicionales exactos revisados, separados por comas. No pongas `*` | Solo para el verificador de disponibilidad, no autoriza una distribución |

**No son variables necesarias:** `MONETAG_SCRIPT_URL`, `MONETAG_ZONE_ID`, `MONETAG_BANNER_URL`. Se mantienen tus zonas concretas en el frontend y se administran desde el panel. Las variables antiguas pueden quedarse sin efecto, sin sustituir tus credenciales.

## Monetag

- Vignette: `12438831` → `https://n6wxm.com/vignette.min.js`.
- In-Page Push: `12438826` → `https://nap5k.com/tag.min.js`.
- Verificación/service worker heredado: `12438820`, dominio `3nbf4.com`. No es la zona del anuncio Vignette.
- Verifica dominio, zona y requisitos del panel Monetag. La aplicación no solicita permisos push por su cuenta ni registra otro service worker automáticamente.
- CSP permite estos hosts y los subdominios habituales de Supabase para imágenes. Un dominio personalizado de Storage o nuevos hosts usados por el proveedor requieren revisar CSP; no abras `script-src https:` ni uses `unsafe-inline` para scripts como solución general.

## No pongas en el repositorio

Claves de servicio, `.env`, secretos TOTP/sesión/cron, exports de comunidad ni tokens personales. No se necesita token de Netlify en las variables de runtime; autenticar el CLI es un paso de despliegue distinto.
