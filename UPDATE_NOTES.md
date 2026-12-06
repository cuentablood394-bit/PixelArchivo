# Actualización para despliegue — 6 diciembre 2026

- Vinculada la configuración del paquete al proyecto Supabase real de PixelArchivo: `https://qpjchibgkqncuyqhtcqx.supabase.co`.
- Incluida la clave pública `sb_publishable_...` en `.env.example` y documentada como opcional para Auth.
- Añadida `NETLIFY_VARIABLES.md` con los nombres exactos y el origen de cada variable.
- Actualizada `START_HERE.md`: la base de datos existente ya tiene el esquema, funciones privadas, bucket de imágenes y siete fichas públicas. No ejecutar de nuevo `schema.sql`/`seed.sql` en este proyecto.
- Añadidos al archivo de esquema los cinco índices de claves foráneas que también se aplicaron al proyecto Supabase.
- La clave secreta de servidor `SUPABASE_SERVICE_ROLE_KEY` se deja intencionalmente vacía y fuera del ZIP. Debe copiarse desde Supabase directamente a las variables privadas de Netlify.

## Verificación de esta actualización

- `npm run build`: correcto; comprobación sintáctica de 10 archivos JavaScript y manifiesto de 12 imágenes.
- No fue posible repetir `npm ci` / `npm run test:all` en este entorno: el acceso al registro de npm agotó el tiempo y el modo offline no tenía todos los paquetes en caché (`otplib` ausente). El informe de pruebas v2 original permanece incluido; no se afirma que la suite completa se haya vuelto a ejecutar después de esta actualización documental/configuración.
- No se ha desplegado en Netlify ni se ha creado el usuario administrador.
