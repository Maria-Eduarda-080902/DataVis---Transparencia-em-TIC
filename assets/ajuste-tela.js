// Cada seção cabe na altura da tela: se, depois do layout, uma seção passar da altura visível,
// o desenho do gráfico (SVG com viewBox) é reduzido na proporção, até um mínimo legível.
// Roda de novo ao redimensionar a janela e sempre que um gráfico é redesenhado (filtros, corte).
(() => {
  const MINIMO = 0.6;                       // o gráfico nunca fica abaixo de 60% do tamanho natural
  const topo = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--topo")) || 88;
  let agendado = false;

  const ajustar = () => {
    agendado = false;
    const disponivel = window.innerHeight - topo();
    for (const secao of document.querySelectorAll(".secao-tela")) {
      const svg = secao.id === "mapa" ? null : secao.querySelector(".grafico svg");   // o mapa tem regra própria em CSS
      if (!svg) continue;
      svg.style.removeProperty("height");
      svg.style.removeProperty("width");
      const natural = svg.getBoundingClientRect().height;
      let alvo = natural;
      for (let i = 0; i < 6; i++) {                       // a explicação ao lado também pode ditar a altura: repete até caber
        const sobra = secao.getBoundingClientRect().height - disponivel;
        if (sobra <= 0.5 || alvo <= natural * MINIMO) break;
        alvo = Math.max(natural * MINIMO, alvo - sobra);
        svg.style.setProperty("height", alvo + "px", "important");
        svg.style.setProperty("width", "auto", "important");
      }
    }
  };
  const agendar = () => { if (!agendado) { agendado = true; requestAnimationFrame(ajustar); } };

  window.addEventListener("resize", agendar);
  const olhar = () => document.querySelectorAll(".secao-tela .grafico").forEach(g => {
    if (!g._ajuste) { g._ajuste = true; new MutationObserver(agendar).observe(g, { childList: true }); }
  });
  new MutationObserver(() => { olhar(); agendar(); }).observe(document.querySelector("main") || document.body, { childList: true, subtree: true });
  olhar(); agendar();
})();
