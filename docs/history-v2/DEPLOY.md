# Despliegue y operación — PixelArchivo v2

La guía corta está en **START_HERE.md**. Este documento amplía decisiones de seguridad, tareas y mantenimiento.

## Arquitectura desplegable

- **Netlify CDN:** `public/`, con medios iniciales optimizados y fuentes de sistema.
- **Netlify Function `api`:** Express adaptado mediante `serverless-http` para datos, acceso privado y SEO.
- **Supabase Postgres:** fichas, comentarios, solicitudes, límites transaccionales, sesiones, bloqueos y tareas.
- **Supabase Auth:** verifica la contraseña del propietario. Solo UUIDs habilitados en `admin_users` pueden recibir una sesión del portal.
- **Supabase Storage:** bucket público `game-images`, escritura solamente mediante Functions; recodificación de imágenes a WebP.
- **Gemini / YouTube:** llamadas exclusivamente desde Functions.
- **Dos Scheduled Functions:** despachan tareas breves a `job-worker-background`; no hay servidor permanente ni temporizadores en memoria.

Sube el proyecto completo con Git conectado a Netlify o CLI con build. Un upload estático de `public/` no instala Functions. No hace falta conectar estas cuentas a Arena para utilizar los archivos.

## Variables

Todas las claves van en Netlify Environment variables, ámbito Functions y contexto Production. Nunca uses prefijos `VITE_` o `NEXT_PUBLIC_` ni copies claves privilegiadas a `public/`.

| Variable | Obligatoria | Explicación |
|---|---|---|
| `SUPABASE_URL` | Sí | Origen HTTPS del proyecto. |
| `SUPABASE_SERVICE_ROLE_KEY` | Sí | Clave de servicio con acceso a tablas y Storage. No confundir con anon. |
| `SUPABASE_ANON_KEY` | No | Clave pública para el cliente aislado que llama a Auth. Si no está, esa llamada usa un cliente separado con la clave de servicio; nunca modifica el cliente compartido de datos. |
| `GEMINI_API_KEY` | Para IA | Clave de Google AI Studio. |
| `GEMINI_MODEL` | Para IA | ID exacto disponible en la cuenta y en su cuota. No hay sustitución automática por otro modelo. |
| `YOUTUBE_API_KEY` | Para popularidad | Habilita YouTube Data API v3; restringe la clave a esa API. |
| `SITE_URL` | Sí, recomendada explícita | URL publicada HTTPS, sin ruta ni barra final. Las tareas internas nunca toman el dominio de una cabecera del visitante. Puede utilizarse la variable `URL` de Netlify como fallback. |
| `SESSION_SECRET` | Sí para participación/admin | Al menos 32 caracteres aleatorios, sin valores compartidos. HMAC para sesiones y huellas de conexión. |
| `CRON_SECRET` | Sí para tareas | Otro secreto aleatorio de al menos 32 caracteres; protege el worker. |
| `ADMIN_TOTP_SECRET` | Sí para admin | Base32, generado por ti. TOTP verificado en el backend del portal. |
| `LINK_BATCH_SIZE` | No | 20 por defecto, máximo 40. Sube solo tras revisar cuotas y duración. |
| `LINK_REDIRECT_ALLOWLIST` | No | Hosts adicionales exactos revisados, separados por comas. |
| `MONETAG_SCRIPT_URL` + `MONETAG_ZONE_ID` | No | Zona no intrusiva, compatible con iframe. |
| `MONETAG_BANNER_URL` | No | Alternativa: documento HTTPS con banner ya alojado. |

Los secretos se generan **una vez**, no en cada build. `npm run secrets -- tu-correo` solo en terminal privada. Una rotación de `SESSION_SECRET` invalida sesiones y cambia las huellas anti-spam/votos. Una rotación de `CRON_SECRET` exige volver a desplegar todas las funciones con el mismo valor.

Tras modificar variables, realiza un nuevo deploy. Mantén secretos fuera de repositorios y logs. No se necesitan tokens de administración de Netlify, contraseña Postgres ni un servidor de pago en las variables de la aplicación.

## Supabase: instalación y propietario

1. Usa un proyecto dedicado para no heredar políticas Storage permisivas de otras aplicaciones.
2. Ejecuta `supabase/schema.sql`. Crea tablas, índices, RPC transaccionales y el bucket; se puede volver a ejecutar.
3. Ejecuta `supabase/seed.sql`, opcional si prefieres empezar sin catálogo. No sobrescribe fichas existentes.
4. Crea una cuenta de correo confirmado desde Supabase Authentication → Users.
5. Añade su UUID a `public.admin_users` con el SQL de START_HERE.md.
6. Deshabilita el registro de nuevos usuarios de Auth. El portal no utiliza registro público.
7. Configura tu secreto 2FA en Netlify y en tu autenticador.

La contraseña se gestiona desde Supabase Auth. **El segundo factor del portal se verifica con `ADMIN_TOTP_SECRET` en las Functions; no es el flujo MFA integrado de Supabase Auth.** No se envía al navegador la clave de servicio ni una sesión JWT/refresh token de Supabase. Tras verificar contraseña, lista de propietarios y TOTP, el portal crea una sesión aleatoria de ocho horas, guardada como HMAC en Postgres y en una cookie HttpOnly/SameSite Lax/Secure sobre HTTPS.

Para revocar inmediatamente:

```sql
-- Revocar todas las sesiones del portal:
delete from public.admin_sessions;
-- O inhabilitar un UUID concreto (sustituye por el UUID real de tu cuenta):
-- update public.admin_users set enabled=false where user_id='UUID_REAL';
```

El backend comprueba `enabled` en cada petición privada. Cambiar una contraseña de Auth **no revoca automáticamente** las sesiones propias del portal: ejecuta también el borrado anterior. Para recuperar TOTP, genera uno nuevo en tu entorno privado, actualiza la variable, vuelve a desplegar y revoca las sesiones.

## RLS y permisos

`schema.sql` habilita RLS y retira acceso a tablas/RPC de aplicación tanto de `anon` como de `authenticated`; tampoco se conceden RPC a PUBLIC. Solo `service_role` puede ejecutar operaciones de aplicación. No hay endpoint SQL genérico. El bucket es público únicamente para leer imágenes; las subidas pasan por validación del backend y se vuelven a codificar.

Las peticiones con la clave pública del proyecto no permiten leer URLs pendientes, datos de conexión, solicitudes pendientes ni sesiones. La API pública solo devuelve datos publicados y oculta el enlace si no tiene autorización y estado `ok`. El editor privado conserva la URL problemática para poder corregirla.

Una persona con la clave de servicio o acceso al SQL Editor tiene privilegios elevados: mantenlos privados. Deshabilitar el registro público es una defensa adicional, no el único control de permisos.

## Tareas programadas

`netlify.toml`:

- `automation-schedule`: `15 6,18 * * *`, UTC.
- `links-schedule`: `15 0,6,12,18 * * *`, UTC.

Las Scheduled Functions solo registran/despachan trabajo. El worker background recibe el ID y un secreto interno; registra en Postgres `queued`, `running`, `done` o `failed`. Los reintentos tienen reclamación transaccional, leases de diez minutos, bloqueo por tipo y máximo de tres reclamaciones de una misma tarea. El resultado se guarda, no depende de esperar una respuesta de navegador.

La revisión de enlaces solo selecciona entradas sin comprobar o vencidas desde hace más de 24 horas. Por defecto procesa hasta 20 por ejecución, con presupuesto temporal de unos cuatro minutos más la operación en curso. El límite absoluto de cada verificación HTTP es 12 segundos, incluyendo DNS, redirecciones y reintentos. Un catálogo mayor al caudal de los lotes puede acumular trabajo: no se promete que un catálogo ilimitado se revise entero cada día.

En `Administración → Tareas`, pulsa **Actualizar estado** para ver el resultado. Los botones manuales responden 202 **en cola**, no «completado». Si un intento queda fallido o abandonado por un problema del proveedor, revisa logs, configuración y cuota antes de volver a encolarlo. No se implementa una cola comercial con garantías de entrega exactamente una vez; el diseño evita ejecuciones simultáneas y duplicados de juegos, y limita consumo ante reintentos.

Las programadas funcionan en el deploy de producción, no automáticamente en previews/ramas. El panel de Netlify permite **Run now**. Para desarrollo, `npm start` sirve API/UI pero no ejecuta cron; `netlify dev` permite probar el comportamiento de las Functions con variables locales. No abras el worker desde un enlace público: exige `CRON_SECRET`.

Netlify documenta las Scheduled Functions y su ejecución solo en el sitio publicado en [1](https://docs.netlify.com/build/functions/scheduled-functions/), y Background Functions en planes credit-based incluido Free en [2](https://docs.netlify.com/build/functions/background-functions/). Las condiciones pueden cambiar; revisa la disponibilidad de tu cuenta, especialmente si usa un plan antiguo. El proyecto no habilita planes de pago.

## Gemini y YouTube

### Gemini

Crea una clave en Google AI Studio, selecciona un modelo realmente disponible con cuota gratuita y configura ambos valores. No confundas el acceso a la aplicación de chat con una cuota de API. El código usa `generateContent` por REST, `x-goog-api-key` y salida JSON; limita caracteres, salida y espera. No configura facturación ni añade métodos de pago.

Se envían solo campos editoriales permitidos del juego, nunca contraseña, cookie ni campos ocultos arbitrarios. La IA puede equivocarse: revisa datos y derechos antes de publicar. Un 429 o error devuelve una plantilla identificada sin reintento automático de Gemini. Modelo configurable para evitar fijar un modelo retirado o cambiar sin permiso a otro con condiciones distintas. Referencia de API: [3](https://ai.google.dev/api).

### YouTube

Habilita YouTube Data API v3 en tu proyecto de Google Cloud, crea una clave restringida a esa API y configura `YOUTUBE_API_KEY`. Se hacen como máximo una búsqueda y una consulta de estadísticas por intento con candidatos. Las visualizaciones se ponderan por antigüedad y se buscan coincidencias con títulos conocidos del registro. No se descargan vídeos ni se deduce de ellos una autorización de distribución.

### Fuentes y publicación

`services/sources.json` contiene tres candidatos iniciales. Para ampliarlo, añade objetos con `title`, `console`, `url`, `publisher` y `description` verificados. La consola debe coincidir con las del portal; utiliza exclusivamente fuentes legítimas. Es una lista editorial finita, no un rastreador de cualquier juego de Internet.

El interruptor general y la publicación automática están desactivados inicialmente. El máximo inicial es un intento/día UTC, configurable a dos. Se cuentan **intentos**, incluidos errores externos, para reducir consumo. Sin Gemini real o fuente accesible no hay publicación automática; queda borrador. Si no hay candidatos nuevos no se llama a Gemini.

## Imágenes y cuotas

Las imágenes iniciales se sirven desde Netlify, sin consumo de Storage de Supabase. Las nuevas se suben por el editor a `game-images`. Entrada máxima 3 MB y 24 megapíxeles; salida WebP hasta 1400×1400. No se almacenan archivos de juegos. No conviertas el bucket en un almacén general.

El gestor de imágenes muestra las 100 más recientes y permite borrar imágenes sin referencias. Para mayor volumen o inspección completa usa Supabase Storage. El estado y los metadatos se conservan en Postgres.

## Verificador y SSRF

Solo HTTP/HTTPS, sin credenciales de URL ni puertos arbitrarios. Bloquea IPv4/IPv6 privadas, loopback, link-local y rangos reservados, valida DNS y fija la IP en la conexión. Revisa cada destino de redirección antes de solicitarlo; rechaza HTTPS→HTTP. Un salto a otro dominio exige revisión/lista permitida exacta.

404/410 y destino inseguro desactivan. 403, timeout o errores temporales quedan pendientes, no son prueba de borrado. Un resultado antiguo no puede habilitar una URL editada mientras se verificaba: la actualización compara la URL original. Los juegos no se eliminan. Los avisos son internos en el panel, no correos/SMS.

## Publicidad

Desactivada de inicio. Solo usa zonas no intrusivas, sin falsos botones de descarga, popunders o redirecciones forzadas. Las ubicaciones se guardan en Supabase y la publicidad se aísla en iframe sin permiso para navegar la ventana principal. Algunos formatos del proveedor podrían no ser compatibles: comprueba tu tag real, consentimiento y normativa antes de activar. Sin claves/zona no aparece un anuncio simulado.

## Mantener coste cero

- Mantén los planes gratuitos y evita habilitar recargas o facturación si no quieres cargos.
- Empieza con un intento diario, borradores y publicación automática apagada.
- No ejecutes builds o revisiones manuales sin necesidad; las Functions, el tráfico y los builds consumen cuotas.
- Observa los paneles de uso y avisos de los proveedores. El código no evita que agotes límites ni garantiza disponibilidad indefinida.
- Supabase puede pausar proyectos gratuitos con baja actividad; revisa su panel y sus avisos. Su comportamiento está documentado en [4](https://supabase.com/docs/guides/platform/free-project-pausing). No se incluye un sistema de tráfico ficticio para evadir condiciones.
- Retención automática: sesiones vencidas; límites antiguos; tareas de más de 30 días; auditoría de más de 90; comprobaciones de más de 60; avisos leídos de más de 30. No elimina catálogo ni comentarios por antigüedad.

## Exportación y recuperación

```bash
# Desde terminal privada, con tus variables en .env:
npm run export
```

Genera JSON portable de tablas editoriales/comunidad y configuración en `backups/`, sin claves ni contraseñas de Auth. **No es un pg_dump completo**: no restaura por sí solo Auth, bucket ni políticas. Puede contener textos comunitarios y hashes de conexión, por lo que debes protegerlo. Copia Storage aparte.

Para backup/restore completo, utiliza las herramientas oficiales de exportación de Supabase/pg_dump y su documentación vigente. Conserva además esquema, seed, registro de fuentes y secretos cifrados. Ensaya restauración; no dependas de un backup gratuito administrado que tu plan no ofrezca.

## Diagnóstico rápido

- **«Pendiente de configuración» / 503:** verifica URL/clave de servicio, ejecuta el esquema, comprueba que el proyecto no está pausado y vuelve a desplegar tras cambiar variables.
- **Login rechazado:** correo confirmado, contraseña correcta, fila habilitada en `admin_users`, TOTP correcto/reloj sincronizado. No hay cuenta de ejemplo.
- **403 de origen:** `SITE_URL` debe coincidir exactamente con la URL publicada donde abres el sitio. Las previews no son tu URL de producción.
- **Tarea en cola indefinidamente:** comprueba las cuatro Functions, `SITE_URL`, `CRON_SECRET`, cuota y logs del worker. El 202 de Netlify no demuestra que la tarea acabó.
- **Plantilla sin IA:** comprueba clave, modelo, acceso a la API y cuota de Gemini. No se presenta como texto generado por IA.
- **Fuente inaccesible:** mira `link_checks`; no añadas un dominio de redirección sin revisarlo.
- **Imagen no carga:** revisa el bucket público y que el enlace proceda del mismo proyecto. Si usas un dominio Supabase personalizado, actualiza también la CSP de `netlify.toml`.

## Qué queda por validar en tu cuenta

Conexión real de Supabase Auth/PostgREST/Storage, recepción de anuncios, cuotas/modelo de Gemini, búsqueda real con tu clave YouTube, horarios y reintentos en Netlify publicado, HTTPS/cookies del dominio y rendimiento bajo tráfico real. Se han hecho pruebas locales y empaquetado, no un despliegue oculto en tus cuentas.
