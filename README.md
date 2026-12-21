# jujuy.dev

Sitio oficial de [jujuy.dev](https://jujuy.dev.ar): IA de frontera, automatizaciones y agentes aplicados a la economía real de Jujuy.

## Ver el sitio

```bash
npm install
npm run dev
```

Para generar los estáticos listos para Nginx, Caddy o GitHub Pages:

```bash
npm run build
```

El resultado queda en `dist/`. Ahí se conservan `CNAME`, `robots.txt`, `sitemap.xml`, `google6cc4106bb6d33175.html`, `404.html` y las rutas `/comunidad/`, `/eventos/`, `/proyectos/`, `/oportunidades/`, `/recursos/`, `/faq/` y `/codigo-de-conducta/`.

En el VPS, el document root tiene que apuntar a `dist/` después del build.

## Contenido

| Qué | Dónde |
| --- | --- |
| Home | `index.html` |
| Escena del hero | `src/hero.js` (WebGPU con fallback a WebGL) |
| Eventos | `assets/calendario.js` y el calendario de [Luma](https://luma.com/jujuydev) |
| Proyectos, oportunidades y recursos | cada `index.html` de esas carpetas |
| Fotos nuevas | `public/assets/fotos/` |

## Publicación

Este rediseño se revisa en un pull request antes de migrarlo al VPS. El dominio `jujuy.dev.ar` sigue definido en `CNAME`.
