# PixelArchivo 3

Directorio editorial multiplataforma de juegos, ports, homebrew, recompilaciones, fan games y emulación. **Ampliación del proyecto existente**, no sustitución de arquitectura.

- Netlify + Express Functions + Supabase; frontend JavaScript sin framework.
- 30 plataformas, fichas N:M, emuladores reutilizables, directorios por plataforma y guías SSR.
- Editor privado con Auth, 2FA, sesiones, CSRF y auditoría; comunidad sin registro.
- Manual publica inmediatamente sin HTTP; descubrimiento automatizado conservador con Gemini opcional.
- Solo información, imágenes optimizadas y enlaces externos. No aloja ROM, ISO, APK ni juegos.

**Tu base ya existe:** sigue `START_HERE.md`. Ejecuta solo migraciones 003 y 004, no reinicies con schema/seed.

```sh
# Node 22
npm ci
npm run build
npm test
# Chromium local, primera vez si no está instalado:
npx playwright install --with-deps chromium
npm run test:browser
```

`npm start` es para desarrollo local con tus variables privadas; producción funciona con Netlify Functions, no un proceso permanente. El build no conecta a Supabase ni publica secretos.

Documentación:
- `START_HERE.md`: actualización breve sobre tu base.
- `DEPLOY.md`: despliegue, arquitectura, flujos, seguridad, costes y límites.
- `NETLIFY_VARIABLES.md`: variables exactas, origen y alcance.
- `TEST_REPORT.md`: evidencia actual separada de pruebas históricas/cloud pendientes.
- `UPDATE_NOTES.md`: cambios respecto al ZIP recibido.
- `ASSETS.md` y `public/creditos.html`: procedencia de las imágenes conservadas.

Las fuentes independientes no son versiones oficiales del titular. Accesibilidad HTTP no demuestra licencia, integridad ni compatibilidad. Consulta los créditos y las condiciones de cada proyecto.
