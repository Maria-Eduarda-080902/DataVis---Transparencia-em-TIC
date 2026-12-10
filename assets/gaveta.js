// Menu lateral de filtros e simulação de corte.
// Script independente do notebook: o menu abre e fecha mesmo enquanto os dados ainda carregam.
// Abre pelo chip do cabeçalho, pelo botão do início ([data-abre-gaveta]) ou pela tecla F; fecha com o X ou Esc.
(function () {
  const gaveta = document.getElementById("gaveta");
  const fechar = document.getElementById("gaveta-fechar");
  const abridores = Array.from(document.querySelectorAll("[data-abre-gaveta]"));
  if (!gaveta) return;
  let quemAbriu = null;

  const aberta = () => gaveta.classList.contains("aberta");
  function abrir(sim, origem) {
    if (sim === aberta()) return;
    gaveta.classList.toggle("aberta", sim);
    gaveta.inert = !sim;
    gaveta.setAttribute("aria-hidden", String(!sim));
    abridores.forEach(b => b.setAttribute("aria-expanded", String(sim)));
    if (sim) { quemAbriu = origem || document.activeElement; fechar && fechar.focus({preventScroll: true}); }
    else if (quemAbriu && quemAbriu.focus) quemAbriu.focus({preventScroll: true});
  }

  abridores.forEach(b => b.addEventListener("click", () => abrir(!aberta(), b)));
  fechar && fechar.addEventListener("click", () => abrir(false));
  document.addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest("input, select, textarea, [contenteditable]")) return;
    if (e.key === "f" || e.key === "F") { e.preventDefault(); abrir(!aberta()); }
    else if (e.key === "Escape" && aberta()) abrir(false);
  });
})();
