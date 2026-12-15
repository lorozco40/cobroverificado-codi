# Video de demostración de la portada

`public/video/demo.webm` se graba sobre la app real en modo demo, con subtítulos. Para regenerarlo:

1. En una carpeta aparte: `npm i playwright@1.60` (usa el Chromium de Playwright).
2. Levanta la app en modo demo con base de datos nueva y `npm run seed`, en el puerto 3344 (`DEMO_PUBLIC=1 DEMO_SIMULATION=1`).
3. `node grabar.js http://localhost:3344 out` y copia el `.webm` de `out/` a `public/video/demo.webm`.
   MP4 (fuente principal): `ffmpeg -i demo.webm -c:v libx264 -preset slow -crf 26 -pix_fmt yuv420p -movflags +faststart -an demo.mp4` (ffmpeg portátil: `pip install --target <carpeta> imageio-ffmpeg`).
4. Portada: `node poster.js http://localhost:3344/static/video/demo.webm public/video/demo-poster.jpg` (cuadro del segundo 47, sello verificado).
