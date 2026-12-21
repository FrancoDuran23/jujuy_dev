(function () {
  const root = document.querySelector("[data-tren-gallery]");
  if (!root) return;
  const more = root.querySelector("[data-tren-more]");
  const extra = root.querySelector("[data-tren-extra]");
  if (more && extra) {
    more.addEventListener("click", () => {
      const open = extra.hasAttribute("hidden");
      extra.toggleAttribute("hidden", !open);
      more.textContent = open ? "Ver menos fotos" : "Ver más fotos";
      more.setAttribute("aria-expanded", String(open));
    });
  }

  const lightbox = document.querySelector("[data-tren-lightbox]");
  if (!lightbox) return;
  const image = lightbox.querySelector("img");
  const close = () => {
    lightbox.hidden = true;
    image.removeAttribute("src");
  };
  root.querySelectorAll("button[data-full]").forEach((button) => {
    button.addEventListener("click", () => {
      image.src = button.getAttribute("data-full");
      image.alt = button.querySelector("img") ? button.querySelector("img").alt : "";
      lightbox.hidden = false;
    });
  });
  lightbox.addEventListener("click", (event) => {
    if (event.target === lightbox || event.target.hasAttribute("data-close")) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !lightbox.hidden) close();
  });
})();
