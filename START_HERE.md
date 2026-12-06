# PixelArchivo 3 — actualizar tu proyecto

Esta entrega amplía el ZIP que compartiste; conserva Express, JavaScript sin framework, Netlify Functions, Supabase, comunidad, imágenes e identidad visual. No contiene claves privadas ni cambia las variables que ya tienes en Netlify.

## Tu base ya existe: NO la reinicies

1. Haz una copia de seguridad de Postgres y Storage.
2. En Supabase → SQL Editor ejecuta, en este orden:
   - `supabase/migrations/003_directory.sql`
   - `supabase/migrations/004_editorial_seed.sql`
3. **No ejecutes otra vez `schema.sql` ni `seed.sql` en tu proyecto existente.** Los dos archivos nuevos son repetibles y no borran tus siete fichas, comentarios, ajustes o propietario. El segundo añade datos editoriales con `ON CONFLICT DO NOTHING`, sin sobrescribir lo que edites.
4. Sustituye los archivos del repositorio por el contenido de `pixelarchivo/`. El ZIP se llama `PixelArchivo-Netlify-Ready-Supabase.zip`, compatible con el workflow de importación que ya tenías. No anides otra carpeta si Netlify toma la raíz del repositorio.
5. Mantén tus variables actuales; revisa `NETLIFY_VARIABLES.md`. No crees contraseñas o secretos nuevos si ya funcionan.
6. Despliega mediante Git conectado a Netlify, con build `npm run build`, publish `public`, functions `netlify/functions`, Node 22. **Arrastrar solo `public/` no despliega el backend.**
7. Comprueba `/api/health`, `/consolas`, `/consola/android`, `/emuladores`, `/guias` y entra directamente a `/admin`. No hay enlace público a administración.

## Comportamientos importantes

- **Manual:** crear o guardar una ficha publica inmediatamente, conserva la URL y no hace HTTP. Queda fuera de las revisiones diarias. Para retirarla usa **Archivar**, no Guardar como borrador.
- **Automático:** desactivado por defecto; conserva ajustes existentes. Activa la automatización y el permiso global de publicación, y revisa/activa el permiso por fuente. Ninguna fuente inicial tiene autopublicación activada. No se publican candidatos sin evidencia de identidad y plataforma de ejecución.
- **Gemini opcional:** no necesitas una clave para catalogar ni descubrir. Si falta o falla, se conserva texto factual y enlace. Las claves habilitan integraciones; no garantizan cuotas.
- **Enlaces:** tres revisiones diarias consecutivas 404/410 de todas las fuentes archivan sin borrar. 403, 451, timeout y 5xx no retiran fichas. Hay restauración privada.
- **Monetag:** Vignette 12438831 e In-Page Push 12438826, con interruptores de formato y ubicación. No son banners. La zona 12438820 del service worker es distinta. No se han confirmado impresiones ni ingresos.

## Pruebas de esta entrega

`npm ci && npm run build && npm run test:all` con Node 22: **128 comprobaciones/grupos correctos, 0 fallidos**. Incluye 22 grupos de aceptación nuevos y 24 recorridos Chromium. Las pruebas usan PostgreSQL local PGlite y dobles declarados de Auth/Storage/proveedores; no equivalen a desplegar en tus cuentas. Consulta `TEST_REPORT.md` y `reports/*-v3.json`.

No se ha desplegado esta actualización en tu Supabase/Netlify ni usado tus claves. Mira `DEPLOY.md` para instalación limpia, costes, límites y comprobaciones de producción.
