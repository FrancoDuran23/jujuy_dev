#!/usr/bin/env python3
"""Rewrite shared chrome and positioning copy on inner pages."""

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]

NAV = """  <header class="nav">
    <div class="nav__bar">
      <a class="brand" href="/" aria-label="jujuy.dev — inicio">
        <img src="/assets/brand/logo-mark-on-dark.png" alt="" width="42" height="29">
        <span>jujuy.dev</span>
      </a>
      <button class="nav__toggle" type="button" aria-expanded="false" aria-controls="nav-links">Menú</button>
      <nav aria-label="Principal">
        <ul class="nav__links" id="nav-links">
          <li><a href="/#verticales">Verticales</a></li>
          <li><a href="/#tren-solar">Tren Solar</a></li>
          <li><a href="/eventos/">Eventos</a></li>
          <li><a href="/proyectos/">Proyectos</a></li>
          <li><a href="/oportunidades/">Oportunidades</a></li>
          <li><a href="/recursos/">Recursos</a></li>
          <li><a href="/#equipo">Equipo</a></li>
        </ul>
      </nav>
      <a class="btn btn--primary" href="https://chat.whatsapp.com/Bj1KKgjcLue2FOVuX8osmq" target="_blank" rel="noopener">Sumate</a>
    </div>
  </header>"""

FOOTER = """  <footer class="footer">
    <div class="wrap footer__grid">
      <div>
        <a class="brand" href="/" aria-label="jujuy.dev — inicio">
          <img src="/assets/brand/logo-mark-on-dark.png" alt="" width="42" height="29">
          <span>jujuy.dev</span>
        </a>
        <p class="muted">IA de frontera, automatizaciones y agentes para la economía real de Jujuy.</p>
      </div>
      <nav class="footer__cols" aria-label="Pie de página">
        <div>
          <h2>Red</h2>
          <ul>
            <li><a href="/eventos/">Eventos</a></li>
            <li><a href="/comunidad/">Canales</a></li>
            <li><a href="/#equipo">Equipo</a></li>
            <li><a href="/faq/">Preguntas</a></li>
          </ul>
        </div>
        <div>
          <h2>Trabajo</h2>
          <ul>
            <li><a href="/proyectos/">Proyectos</a></li>
            <li><a href="/oportunidades/">Oportunidades</a></li>
            <li><a href="/recursos/">Recursos</a></li>
          </ul>
        </div>
        <div>
          <h2>Contacto</h2>
          <ul>
            <li><a href="mailto:jujuydev@gmail.com">jujuydev@gmail.com</a></li>
            <li><a href="https://luma.com/jujuydev">Luma</a></li>
          </ul>
        </div>
        <div>
          <h2>Legal</h2>
          <ul>
            <li><a href="/codigo-de-conducta/">Normas de convivencia</a></li>
            <li><a href="https://github.com/FrancoDuran23/jujuy_dev/blob/main/LICENSE">Licencia MIT</a></li>
          </ul>
        </div>
      </nav>
    </div>
    <div class="wrap footer__bar">
      <span>© <span data-year>2026</span> jujuy.dev · Jujuy, Argentina</span>
      <span>Hecho en Jujuy</span>
    </div>
  </footer>"""

REPLACEMENTS = [
    ("Código con altura,<br>desde el norte argentino.", "IA de frontera para la economía real de Jujuy."),
    ("Código con altura, desde el norte argentino.", "IA de frontera para la economía real de Jujuy."),
    ("comunidad de programadores y tecnología", "red de IA de frontera y automatización"),
    ("comunidad de programadores, desarrolladores y emprendedores tech", "red de IA de frontera, automatizaciones y agentes"),
    ("comunidad de programadores, desarrolladoras y emprendedores tech", "red de IA de frontera, automatizaciones y agentes"),
    ("comunidad de programadores", "red de IA aplicada"),
    ("Comunidad de desarrolladores de Jujuy", "IA de frontera en Jujuy"),
    ("comunidad tech", "red de IA aplicada"),
    ("Comunidad tech", "Red de IA aplicada"),
    ("programadores, diseñadores, gente de producto", "empresas, profesionales y equipos de Jujuy"),
    ("¿Hay comunidades de programadores en Jujuy?", "¿Cómo se suma alguien de Jujuy?"),
    ("¿Necesito saber programar para ir?", "¿Hace falta un perfil técnico para ir?"),
    ("¿Tengo que saber programar para venir?", "¿Hace falta un perfil técnico para venir?"),
    ("Código de conducta", "Normas de convivencia"),
    ("código de conducta", "normas de convivencia"),
    (">Código<", ">Repositorio<"),
    ("sin tocar código", "sin editar archivos"),
    ("link al código", "link al repositorio"),
    ("no hay que tocar ningún código", "no hay que editar ningún archivo"),
    ("Unite a la comunidad", "Sumate"),
    ("assets/brand/jujuydev-logo.webp", "/assets/brand/logo-mark-on-dark.png"),
    ("assets/brand/jujuydev-logo-white.webp", "/assets/brand/logo-mark-on-dark.png"),
    ("../assets/", "/assets/"),
    ("../../assets/", "/assets/"),
]


def rewrite(path: Path) -> None:
    html = path.read_text()
    html = re.sub(r'\s*<link rel="stylesheet"[^>]*>', "", html)
    html = re.sub(r'\s*<link rel="preconnect"[^>]*>', "", html)
    html = re.sub(r'\s*<link href="https://fonts.googleapis.com[^>]*>', "", html)
    html = re.sub(r'<script src="[^"]*jd-nav\.js[^"]*" defer></script>', "", html)
    html = re.sub(r'<script src="[^"]*calendario\.js[^"]*" defer></script>', '<script src="/assets/calendario.js" defer></script>', html)
    html = re.sub(r'<script src="[^"]*filtros\.js[^"]*" defer></script>', '<script src="/assets/filtros.js" defer></script>', html)
    html = re.sub(r'<script src="[^"]*proyectos\.js[^"]*" defer></script>', '<script src="/assets/proyectos.js" defer></script>', html)
    if 'src="/src/main.js"' not in html:
        html = html.replace("</head>", '  <link rel="icon" href="/assets/brand/logo-mark-on-dark.png" type="image/png">\n  <script type="module" src="/src/main.js"></script>\n</head>')
    html = re.sub(r"<body([^>]*)>", r'<body class="page"\1>', html, count=1)
    html = re.sub(r"<header class=\"(?:jd-nav|jd-nav jd-nav--page)[\s\S]*?</header>", NAV, html, count=1)
    html = re.sub(r"<footer class=\"jd-footer\">[\s\S]*?</footer>", FOOTER, html, count=1)
    for old, new in REPLACEMENTS:
        html = html.replace(old, new)
    html = html.replace("Daniel Palermo", "")
    path.write_text(html)
    print("updated", path.relative_to(ROOT))


def main() -> None:
    pages = [
        ROOT / "comunidad/index.html",
        ROOT / "eventos/index.html",
        ROOT / "eventos/cabildo-tech-jujuy/index.html",
        ROOT / "eventos/meet-up-tech/index.html",
        ROOT / "eventos/meetup-01-primer-encuentro/index.html",
        ROOT / "proyectos/index.html",
        ROOT / "oportunidades/index.html",
        ROOT / "recursos/index.html",
        ROOT / "faq/index.html",
        ROOT / "codigo-de-conducta/index.html",
    ]
    for page in pages:
        rewrite(page)


if __name__ == "__main__":
    main()
