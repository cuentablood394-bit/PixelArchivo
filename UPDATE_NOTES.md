# Actualización para despliegue — 6 diciembre 2026

- Se retiraron valores específicos de configuración del repositorio para evitar que Netlify Secrets Scanning los interprete como secretos.
- La URL de Supabase y las claves del proyecto deben configurarse directamente en las variables privadas de Netlify.
- Incluida `NETLIFY_VARIABLES.md` con los nombres y el origen de cada variable.
- La base de datos existente ya tiene el esquema, funciones privadas, bucket de imágenes y siete fichas públicas. No ejecutar de nuevo `schema.sql`/`seed.sql` en este proyecto.
- La clave secreta de servidor `SUPABASE_SERVICE_ROLE_KEY` no se incluye en el repositorio.

## Verificación

- La actualización corrige las apariciones de la URL de Supabase en los archivos señalados por Netlify.
- Se debe ejecutar un nuevo deploy para confirmar que Secrets Scanning pasa.
- No se afirma que la suite completa se haya vuelto a ejecutar.
