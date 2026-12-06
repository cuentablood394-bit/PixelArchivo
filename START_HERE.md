# Empieza aquí — Netlify + Supabase + Gemini

Esta es la versión **v2**. Ya no necesitas un servidor propio ni SQLite.

## 1. Supabase ya está preparado

El proyecto de Supabase de PixelArchivo ya fue creado y preparado. Ya están instaladas las tablas, funciones, permisos privados y siete fichas públicas iniciales. **No vuelvas a ejecutar `schema.sql` ni `seed.sql` en ese proyecto**.

La URL del proyecto se copia desde Supabase → Project Settings → API y se guarda únicamente en las variables de entorno de Netlify, no en archivos del repositorio.

1. En **Authentication → Users**, crea tu usuario con correo, contraseña fuerte y correo confirmado.
2. Desactiva el registro público de nuevos usuarios en la configuración de Auth.
3. Ejecuta este SQL, sustituyendo el correo por el tuyo:

```sql
insert into public.admin_users(user_id)
select id from auth.users
where lower(email) = lower('TU_CORREO_AQUI')
on conflict(user_id) do update set enabled = true;

select a.user_id,u.email,a.enabled
from public.admin_users a join auth.users u on u.id=a.user_id;
```

No basta con crear un usuario en Auth: sin `admin_users` no puede entrar al panel.

## 2. Sube el proyecto completo a Netlify

Importa el repositorio con la integración Git de Netlify.

Configuración incluida en `netlify.toml`:
- Build: `npm run build`
- Publish: `public`
- Functions: `netlify/functions`
- Node: 22

## 3. Añade las variables en Netlify

En **Environment variables**, contexto **Production** y ámbito **Functions**:

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | URL de tu proyecto, copiada desde Supabase → Project Settings → API. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave secreta del proyecto → API Keys → Secret keys. Nunca la publiques ni la envíes por chat. |
| `SUPABASE_ANON_KEY` | Clave publishable del mismo proyecto (opcional). |
| `GEMINI_API_KEY` | Clave de Gemini API de Google AI Studio. |
| `GEMINI_MODEL` | ID exacto de un modelo disponible con cuota gratuita en tu cuenta. |
| `YOUTUBE_API_KEY` | Clave con YouTube Data API v3 activada. |
| `SITE_URL` | URL de producción de Netlify, sin barra final. |
| `SESSION_SECRET` | Secreto aleatorio propio de al menos 32 caracteres. |
| `CRON_SECRET` | Otra cadena aleatoria distinta de al menos 32 caracteres. |
| `ADMIN_TOTP_SECRET` | Secreto Base32 del autenticador 2FA. |

Para generar los tres secretos en una terminal **local y privada**:

```bash
npm ci
npm run secrets -- TU_CORREO
```

Añade el secreto TOTP a tu aplicación autenticadora. **No ejecutes `npm run secrets` en el build de Netlify ni compartas su salida.**

## 4. Vuelve a desplegar

Después de guardar las variables, lanza un **nuevo deploy de producción**.

Comprueba:
1. `/api/health` responde `ok: true`.
2. Aparecen las siete fichas iniciales.
3. En `/admin`, entras con tu contraseña de Supabase Auth y el código del autenticador.
4. Prueba la cola de enlaces y las tareas.
5. Mantén la automatización con publicación automática desactivada hasta revisar los borradores.

## 5. Horarios

En Netlify → Functions deben aparecer:
- `api`
- `automation-schedule`
- `links-schedule`
- `job-worker-background`

Las tareas automáticas se ejecutan en el sitio publicado.

## Importante

- Las API keys no crean por sí solas las tablas ni el propietario.
- No se buscan ROMs protegidas ni se inventan enlaces.
- Sin claves o al agotar una cuota, no se simula IA ni una descarga funcional.
