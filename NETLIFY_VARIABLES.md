# Variables de Netlify — PixelArchivo

Configura todas las variables en **Netlify → Site configuration → Environment variables**, para el contexto **Production** y el ámbito **Functions**. Después ejecuta un nuevo deploy.

## Supabase (proyecto ya preparado)

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | `https://qpjchibgkqncuyqhtcqx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | La clave secreta del proyecto en Supabase → Project Settings → API Keys → Secret keys. No se incluye en este ZIP. |
| `SUPABASE_ANON_KEY` | `sb_publishable_326eHIOdIarIjOQt6_816g_iuO1TSUm` (opcional; también está en `.env.example`) |

**Importante:** `SUPABASE_SERVICE_ROLE_KEY` es privada y solo va en Netlify Functions. No la pongas en `public/`, en GitHub, en el ZIP público ni en el navegador. No la compartas por este chat.

## APIs y sitio

| Variable | Valor |
|---|---|
| `GEMINI_API_KEY` | Tu clave de Google AI Studio. |
| `GEMINI_MODEL` | ID exacto de un modelo Gemini disponible para tu cuenta y cuota. |
| `YOUTUBE_API_KEY` | API key de Google Cloud con YouTube Data API v3 habilitada. |
| `SITE_URL` | URL final de Netlify, sin `/` al final. |
| `SESSION_SECRET` | Secreto aleatorio generado localmente con `npm run secrets`. |
| `CRON_SECRET` | Secreto aleatorio distinto, generado por el mismo comando. |
| `ADMIN_TOTP_SECRET` | Secreto Base32 del autenticador, generado por `npm run secrets`. |

## Opcionales

- `MONETAG_SCRIPT_URL`
- `MONETAG_ZONE_ID`
- `MONETAG_BANNER_URL`
- `LINK_REDIRECT_ALLOWLIST`
- `LINK_BATCH_SIZE` (por defecto 20; máximo 40)

## Antes de abrir el panel

1. Crear tu usuario en Supabase → Authentication → Users.
2. Desactivar el registro público.
3. Insertar tu `user_id` en `public.admin_users` usando el SQL de `START_HERE.md`.
4. Generar y guardar los secretos localmente.
5. Configurar las variables y volver a desplegar.

No existe contraseña de administrador preconfigurada.
