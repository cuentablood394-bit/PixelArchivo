# Actualización Android + SEO · tu sitio existente

Este documento tiene prioridad sobre las instrucciones históricas de instalación incluidas en otros archivos del proyecto.

## Qué contiene

Proyecto completo de PixelArchivo conservando Netlify Functions, Supabase, frontend existente y tareas. Incluye el mensaje principal centrado en Android, la paginación del sitemap y el ajuste para no repetir la plataforma al final del título SEO cuando ya figura en el nombre.

El catálogo, sus imágenes subidas, administración y configuración editorial viven en tu Supabase existente: **no se incluyen exportaciones de datos ni credenciales** y no debes volver a importar las 80 fichas ni lotes anteriores.

## Antes de publicar

- Utiliza el MISMO sitio Netlify `pixelarchivo.netlify.app`, no crees otro proyecto por accidente.
- Conserva todas tus variables actuales de Netlify, claves y secretos de sesión/2FA. No reemplaces sus valores por los vacíos de `.env.example`. No ejecutes `npm run secrets` para esta actualización.
- **NO ejecutes SQL, migraciones, seed, reinicios ni importadores para esta actualización de código.** Las migraciones del catálogo existente ya se aplicaron anteriormente. Se conservan los archivos SQL solo como parte del proyecto.
- Guarda el deploy anterior para poder hacer rollback del código. Esta actualización no requiere restaurar la base de datos.
- El proyecto contiene también cambios locales anteriores que aún no estaban desplegados. Se conserva su estado actual; no se afirma que esta actualización haya pasado toda la suite de integración.

## Opción recomendada: repositorio ya conectado a Netlify

1. Descomprime el ZIP. Dentro está la carpeta `pixelarchivo/`.
2. Copia **el contenido** de esa carpeta en la raíz del proyecto que tu sitio Netlify construye. Deben quedar `package.json`, `netlify.toml`, `public/`, `lib/` y `netlify/` al mismo nivel. No anides una segunda carpeta si la base de construcción ya es la raíz.
3. Revisa y confirma los cambios en tu repositorio. No añadas `.env` ni archivos de credenciales.
4. Deja que Netlify construya el proyecto con su configuración existente:
   - Node: **22**
   - Comando: **npm run build**
   - Publicación: **public**
   - Functions: **netlify/functions**
5. Si tu flujo usa un ZIP de nombre fijo para importarlo automáticamente, revisa sus reglas primero: este archivo no activa ni modifica ese workflow. La copia manual al repositorio evita depender del nombre histórico.

## Alternativa desde tu ordenador: CLI autenticada

Necesitas Node 22, npm y tu sesión Netlify. Desde la carpeta `pixelarchivo/` descomprimida:

```bash
npm ci
npx netlify-cli login
npx netlify-cli link
npx netlify-cli deploy --build --prod
```

Al enlazar, selecciona el sitio EXISTENTE `pixelarchivo`. No crees uno nuevo ni cambies sus variables. Comprueba el sitio seleccionado antes del último comando. La CLI puede descargar dependencias y el despliegue consume los recursos de tu plan.

**No arrastres únicamente `public/` al panel como sitio estático.** La API, administración, SSR, sitemap y tareas requieren construir y desplegar también las Functions. Este ZIP es código fuente completo; no es un paquete de Functions precompiladas.

## Comprobación después del deploy

- Inicio: https://pixelarchivo.netlify.app/ — mensaje Android en interfaz y HTML recibido.
- Sitemap: https://pixelarchivo.netlify.app/sitemap.xml — debe contener todos los juegos publicados, no solo 1.000. La última auditoría tenía 1.146 públicos; el número puede cambiar.
- Ficha: https://pixelarchivo.netlify.app/juego/grid-autosport-android-android — contenido, imagen y enlaces presentes; título sin «Android · Android» duplicado.
- Probar búsqueda, filtros y paginación.
- Probar login del propietario, segundo factor y cierre de sesión. No divulgar códigos o secretos.
- Comprobar el deploy y los registros de Functions sin publicar datos privados.

## Pruebas realizadas antes de empaquetar

- `npm run build`: aprobado; comprueba sintaxis y genera el manifiesto local, no integra contra Supabase.
- `node scripts/test-sitemap-games.js`: **7 pruebas aprobadas** con servidor simulado, paginación y manejo de errores.
- `node scripts/test-catalog-identity.js`: **12 pruebas aprobadas**.

No se ejecutó instalación limpia de dependencias, suite completa, prueba de navegador, integración real del nuevo código, empaquetado real de Netlify Functions ni despliegue en producción en esta entrega. No se garantiza monetización ni una posición en buscadores.
