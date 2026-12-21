import "./site.css";
import { mountHero } from "./hero.js";

document.documentElement.classList.add("js");

function setupNav() {
  document.querySelectorAll(".nav").forEach((nav) => {
    const toggle = nav.querySelector(".nav__toggle");
    if (!toggle) return;
    const setOpen = (open) => {
      nav.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = open ? "Cerrar" : "Menú";
    };
    toggle.addEventListener("click", () => setOpen(!nav.classList.contains("is-open")));
    nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => setOpen(false)));
  });
}

function setupYear() {
  document.querySelectorAll("[data-year]").forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });
}

function setupReveal() {
  const nodes = document.querySelectorAll("[data-reveal]");
  if (!nodes.length) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
    nodes.forEach((node) => node.classList.add("is-in"));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.16 }
  );
  nodes.forEach((node) => observer.observe(node));
}

setupNav();
setupYear();
setupReveal();

const canvas = document.querySelector("#hero-canvas");
if (canvas) {
  mountHero(canvas).catch((error) => {
    console.error("No se pudo iniciar la escena del hero.", error);
    canvas.dataset.ready = "fallback";
  });
}
