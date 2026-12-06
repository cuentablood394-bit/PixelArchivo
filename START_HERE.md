# Empieza aquí — Netlify + Supabase + Gemini

Esta es la versión **v2**. Ya no necesitas un servidor propio ni SQLite.

## 1. Supabase ya está preparado

El proyecto de Supabase de PixelArchivo ya fue creado y preparado. Su URL es **`https://qpjchibgkqncuyqhtcqx.supabase.co`**. Ya están instaladas las tablas, funciones, permisos privados y siete fichas públicas iniciales. **No vuelvas a ejecutar `schema.sql` ni `seed.sql` en ese proyecto**, porque ya están aplicados.

Si en el futuro decides usar otro proyecto Supabase, entonces sí: ejecuta primero `supabase/schema.sql` y después `supabase/seed.sql`.

1. En **Authentication → Users**, crea tu usuario con correo, contraseña fuerte y correo confirmado. No hay usuario ni contraseña inicial.
2. Desactiva el registro público de nuevos usuarios en la configuración de Auth. La comunidad no necesita cuentas de Supabase.
3. Ejecuta este SQL, sustituyendo el correo por el tuyo:

```sql
insert into public.admin_users(user_id)
select id from auth.users
where lower(email) = lower('TU_CORREO_AQUI')
on conflict(user_id) do update set enabled = true;

-- Debe devolver tu cuenta y enabled=true:
select a.user_id,u.email,a.enabled
from public.admin_users a join auth.users u on u.id=a.user_id;
```

No basta con crear un usuario en Auth: sin `admin_users` no puede entrar al panel.

## 2. Sube el proyecto completo a Netlify

Importa un repositorio con el contenido completo de esta carpeta mediante la integración Git de Netlify, o usa Netlify CLI con build. **No arrastres solo `public/`**: ese método no compila las funciones.

Configuración ya incluida en `netlify.toml`:

- Build: `npm run build`
- Publish: `public`
- Functions: `netlify/functions`
- Node: 22

No selecciones una plantilla de Next.js ni sobrescribas las rutas como una SPA genérica. El primer despliegue puede mostrar «pendiente de configuración» hasta completar los siguientes pasos.

## 3. Añade las variables en Netlify

En **Environment variables**, contexto **Production** y ámbito **Functions** (o todos los ámbitos si la UI no permite separarlos):

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | `https://qpjchibgkqncuyqhtcqx.supabase.co` (ya incluida en `.env.example`). |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave secreta del proyecto (servidor). Consíguela en Supabase → Project Settings → API Keys → Secret keys. No uses la publishable. Nunca la publiques ni la envíes por chat. |
| `GEMINI_API_KEY` | Clave de Gemini API de Google AI Studio. |
| `GEMINI_MODEL` | ID exacto de un modelo disponible con cuota gratuita en tu cuenta. |
| `YOUTUBE_API_KEY` | Clave con YouTube Data API v3 activada. |
| `SITE_URL` | Tu URL de producción: `https://tu-sitio.netlify.app`, sin barra final. |
| `SESSION_SECRET` | Cadena aleatoria propia de al menos 32 caracteres. |
| `CRON_SECRET` | Otra cadena aleatoria distinta de al menos 32 caracteres. |
| `ADMIN_TOTP_SECRET` | Secreto Base32 del autenticador 2FA. |

`SUPABASE_ANON_KEY` ya incluye la clave pública `sb_publishable_...` de este proyecto y es opcional para aislar la llamada de contraseña a Auth; las tablas siguen siendo privadas. La clave pública no reemplaza `SUPABASE_SERVICE_ROLE_KEY`. Copia nombres/formato desde `.env.example`, pero no publiques tus claves en el repositorio.

Para generar los tres secretos en una terminal **local y privada**:

```bash
npm ci
npm run secrets -- TU_CORREO
```

El comando imprime claves nuevas y una URI de autenticación. Añade `ADMIN_TOTP_SECRET` a Google Authenticator, Aegis, 2FAS u otra app TOTP como clave manual: **6 dígitos, 30 segundos**. Guarda copia privada del secreto y de las credenciales de Supabase. **No ejecutes `npm run secrets` en el build de Netlify ni compartas su salida.**

Cambiar el modelo puede cambiar sus condiciones de cuota. El código no selecciona otro si agotas la cuota; no actives facturación de pago para solventarlo si tu objetivo es coste cero.

## 4. Vuelve a desplegar

Después de guardar las variables, lanza un **nuevo deploy de producción**. Mantén la misma `SITE_URL` y los mismos secretos entre despliegues.

Comprueba:

1. `/api/health` responde `ok: true`.
2. Aparecen las siete fichas iniciales.
3. En `/admin`, entras con tu contraseña de Supabase Auth y el código de tu autenticador.
4. En **Enlaces**, pulsa **Encolar revisión**. Después abre **Tareas** y actualiza hasta ver el resultado.
5. Cuando la tarea termine, las páginas oficiales accesibles tendrán habilitado su botón. Un enlace pendiente sigue oculto.
6. En **Automatización**, empieza con **un intento diario y publicación automática desactivada**, guarda y ejecuta una prueba. Comprueba el borrador y el estado real de la tarea.

## 5. Comprueba los horarios

En Netlify → Functions deben aparecer:

- `api`
- `automation-schedule` — programada a las 06:15 y 18:15 UTC.
- `links-schedule` — programada cada seis horas.
- `job-worker-background` — ejecuta el trabajo en segundo plano.

Las tareas automáticas se ejecutan en el sitio **publicado**, no por tener una vista previa de una rama abierta. Puedes disparar las programadas desde **Run now** en el panel de Netlify. No abras la URL del worker directamente: exige un secreto interno.

## Importante

- Las tres API keys no crean por sí solas las tablas ni el propietario. Los pasos de Supabase anteriores son necesarios.
- El registro inicial de automatización tiene **tres candidatos**, en `services/sources.json`. Amplíalo con fuentes legítimas revisadas para mantener candidatos disponibles. No busca ROMs por Internet ni inventa enlaces.
- Sin claves o al agotar una cuota, no se simula IA ni una descarga funcional.
- No se incluyen credenciales ni se ha desplegado dentro de tus cuentas. Sigue [DEPLOY.md](DEPLOY.md) para diagnóstico y [TEST_REPORT.md](TEST_REPORT.md) para el alcance de lo probado.
