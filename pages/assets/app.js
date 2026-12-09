// Embute o notebook do Observable na página com o runtime oficial (@observablehq/runtime).
// Todas as células rodam em um único runtime, então filtros, corte simulado e seleção por clique
// continuam ligados a todos os gráficos, como no notebook.
//
// Cada <div data-celula="nome"> do index.html recebe a célula com aquele nome:
//   "viewof x" = controle (filtros, opções); "x" = visualização; "#mapaIntro" = texto markdown sem nome.
// Células que não estão no HTML (dados e funções auxiliares) rodam normalmente, sem aparecer.
import {Runtime, Inspector} from "https://cdn.jsdelivr.net/npm/@observablehq/runtime@5.9.9/dist/runtime.js";
import {CONFIG} from "./config.js";

const ANONIMAS = ["#titulo", "#mapaIntro"];      // células markdown sem nome, na ordem em que aparecem no notebook
const $ = id => document.getElementById(id);
const estadoEl = $("estado"), errosEl = $("erros");

const erro = (quem, e) => { errosEl.textContent += `[${quem}] ${e && e.stack || e}\n`; console.error(quem, e); };
window.addEventListener("error", e => erro("janela", e.error ?? e.message));
window.addEventListener("unhandledrejection", e => erro("promessa", e.reason));

// ---------- links para o Observable ----------
const slug = CONFIG.notebook.trim().replace(/^https?:\/\/observablehq\.com\//, "").replace(/^\/+/, "");
if (slug) {
  const base = `https://observablehq.com/${slug}`;
  for (const a of document.querySelectorAll("[data-celula-link]")) { a.href = `${base}#${a.dataset.celulaLink}`; a.hidden = false; }
  $("fonte-observable").hidden = false;
  $("fonte-observable").querySelector("a").href = base;
}

// ---------- carrega o notebook ----------
const urlNotebook = CONFIG.carregarDoObservable && slug
  ? `https://api.observablehq.com/${slug}.js?v=4`
  : new URL("../observable/notebook.js", import.meta.url).href;
const {default: define} = await import(urlNotebook);

const destinos = new Map([...document.querySelectorAll("[data-celula]")].map(el => [el.dataset.celula, el]));
const estados = new Map();
const relatar = () => {
  const v = [...estados.values()], n = k => v.filter(x => x === k).length;
  estadoEl.textContent = `${v.length} células · ${n("ok")} ok` + (n("pendente") ? ` · ${n("pendente")} carregando` : "") + (n("erro") ? ` · ${n("erro")} com erro` : "");
  estadoEl.classList.toggle("erro", n("erro") > 0);
};

let anonimas = 0;
const runtime = new Runtime();
const main = runtime.module(define, nome => {
  const chave = nome ?? ANONIMAS[anonimas++] ?? "(sem nome)";
  const alvo = destinos.get(chave);
  const insp = alvo ? new Inspector(alvo) : null;
  estados.set(chave, "pendente");
  return {
    pending: () => { estados.set(chave, "pendente"); relatar(); insp?.pending(); },
    fulfilled: valor => { estados.set(chave, "ok"); relatar(); insp?.fulfilled(valor, nome); },
    rejected: e => { estados.set(chave, "erro"); relatar(); insp?.rejected(e, nome); erro(chave, e); }
  };
});
relatar();

// Os gráficos usam `width` (no Observable, a largura do notebook). Aqui, é a largura útil dos cartões.
main.define("width", ["Generators"], Generators => Generators.observe(notificar => {
  const ref = document.querySelector(".largura-ref");
  let ultimo = null;
  const medir = () => {
    const w = Math.max(280, Math.floor(ref.getBoundingClientRect().width));
    if (w !== ultimo) notificar(ultimo = w);
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(medir));
  ro.observe(ref);
  medir();
  return () => ro.disconnect();
}));

// ---------- indicadores do topo, medidor do corte e chip do cabeçalho ----------
// Uma célula extra, definida só nesta página, que reage aos filtros e ao corte do notebook.
main.variable({
  fulfilled: desenharIndicadores,
  rejected: e => erro("indicadores", e)
}).define("indicadoresPagina",
  ["dados", "passaFiltros", "cenarioCorte", "corte", "filtros", "anos", "fmtBRL", "fmtInt"],
  (dados, passaFiltros, cenarioCorte, corte, filtros, anos, fmtBRL, fmtInt) => {
    const base = dados.filter(passaFiltros);
    const porTipo = new Map();
    for (const d of base) (porTipo.get(d.tipo) ?? porTipo.set(d.tipo, new Set()).get(d.tipo)).add(d.setor);
    const anosSel = [...filtros.anos].sort((a, b) => a - b);
    const filtrosAtivos =
      (anosSel.length !== anos.length) + (filtros.tipo !== "Todos") + (filtros.unidade !== "Todas")
      + (filtros.grupo !== "Todos") + (!filtros.atipico) + (!!filtros.duplicata);
    return {
      cenario: cenarioCorte, corte, fmtBRL, fmtInt, filtrosAtivos, totalRegistros: dados.length,
      unidades: new Set(base.map(d => d.setor)).size,
      porTipo: Object.fromEntries([...porTipo].map(([t, s]) => [t, s.size])),
      periodo: faixa(anosSel), periodoBase: faixa(anos)
    };
  });

function faixa(lista) {
  if (!lista.length) return "nenhum ano";
  const seguidos = lista.every((a, i) => i === 0 || a === lista[i - 1] + 1);
  return seguidos && lista.length > 1 ? `${lista[0]}–${lista[lista.length - 1]}` : lista.join(", ");
}

function desenharIndicadores(r) {
  const {cenario: {ativo, antes, depois}, corte, fmtBRL, fmtInt} = r;
  const reducao = antes.valor - depois.valor;
  const texto = (id, t) => { $(id).textContent = t; };

  texto("kpi-valor", fmtBRL(depois.valor));
  $("kpi-valor-tag").hidden = !ativo;
  texto("kpi-valor-sub", ativo ? `Antes do corte: ${fmtBRL(antes.valor)}` : "Valor pedido nos filtros atuais");

  texto("kpi-unidades", `${fmtInt(r.unidades)} ${r.unidades === 1 ? "unidade" : "unidades"}`);
  const t = r.porTipo, partes = [];
  if (t["Unidade acadêmica"]) partes.push(`${t["Unidade acadêmica"]} acadêmicas`);
  if (t["Campus do interior"]) partes.push(`${t["Campus do interior"]} campi do interior`);
  if (t["Unidade Administrativa"]) partes.push(`${t["Unidade Administrativa"]} administrativas`);
  texto("kpi-unidades-sub", partes.join(" · ") || "Nenhuma com os filtros atuais");

  texto("kpi-demanda", fmtBRL(antes.valor));
  texto("kpi-demanda-sub", `${r.periodo} · ${fmtInt(antes.pedidos)} pedidos · ${fmtInt(antes.itens)} itens`);

  texto("kpi-corte", `${corte.percentual}%`);
  texto("kpi-corte-sub", ativo ? `Redução de ${fmtBRL(reducao)} no orçamento` : "Nenhum corte simulado");
  $("kpi-corte-cartao").classList.toggle("ativo", ativo);

  // medidor antes × depois
  texto("medidor-antes", fmtBRL(antes.valor));
  texto("medidor-depois", fmtBRL(depois.valor));
  $("medidor-barra").style.width = `${antes.valor > 0 ? (100 * depois.valor / antes.valor) : 0}%`;

  // atalhos de percentual
  for (const b of document.querySelectorAll("[data-corte]"))
    b.setAttribute("aria-pressed", String(+b.dataset.corte === corte.percentual));

  // contador de filtros
  const c = $("contador-filtros");
  c.hidden = !r.filtrosAtivos;
  c.textContent = `${r.filtrosAtivos} ativo${r.filtrosAtivos > 1 ? "s" : ""}`;

  // chip do cabeçalho
  const chip = $("chip-cenario");
  chip.classList.toggle("ativo", ativo);
  const resumo = (ativo ? `Corte de ${corte.percentual}%: −${fmtBRL(reducao)}` : "Sem corte")
    + (r.filtrosAtivos ? ` · ${r.filtrosAtivos} filtro${r.filtrosAtivos > 1 ? "s" : ""}` : "");
  texto("chip-texto", resumo);
  // resumo na barra do painel (visível mesmo com o painel recolhido)
  texto("painel-resumo", resumo);
  $("painel").classList.toggle("com-corte", ativo);

  // resumo da fonte
  texto("fonte-periodo", r.periodoBase);
  texto("fonte-registros", fmtInt(r.totalRegistros));
}

// ---------- legendas de cores ----------
// Os gráficos do notebook já trazem legenda própria quando há várias cores (dispersão, linhas divididas, mapa).
// Aqui entram as que faltavam: barras, linhas com série única, tamanho dos pontos e treemap.
// As cores dos tipos de unidade vêm do próprio notebook (corTipo), então nunca saem de sincronia.
const COR_BARRAS = "#2a78d6", COR_LINHA_TOTAL = "#1c5cab";   // fixas no código dos gráficos do notebook

main.variable({
  fulfilled: desenharLegendas,
  rejected: e => erro("legendas", e)
}).define("legendasPagina", ["tipos", "corTipo", "opBarras", "dividirLinhas", "selecao"],
  (tipos, corTipo, opBarras, dividirLinhas, selecao) => ({tipos, corTipo, opBarras, dividirLinhas, selecao}));

function itemLegenda(marca, rotulo) {
  const li = document.createElement("li");
  const m = document.createElement("span");
  m.className = "leg-marca";
  m.setAttribute("aria-hidden", "true");
  Object.entries(marca).forEach(([k, v]) => (k === "classe" ? m.classList.add(...v.split(" ")) : m.style.setProperty(k, v)));
  li.append(m, document.createTextNode(rotulo));
  return li;
}

function preencherLegenda(id, itens) {
  const ul = $(id);
  ul.replaceChildren(...itens.map(([marca, rotulo]) => itemLegenda(marca, rotulo)));
  ul.hidden = !itens.length;
}

function desenharLegendas({tipos, corTipo, opBarras, dividirLinhas, selecao}) {
  const foraDaSelecao = ["Esmaecido: fora da seleção atual"];
  const medida = {"Pedidos": "número de pedidos", "Itens": "quantidade de itens", "Valor (R$)": "valor em reais"}[opBarras.medida] ?? opBarras.medida;

  preencherLegenda("legenda-barras", [
    [{classe: "quadrado", "--cor": COR_BARRAS}, `Cada barra: ${opBarras.agrupar === "Classe" ? "uma classe" : "uma solução"}, com comprimento = ${medida}`],
    ...(selecao.item ? [[{classe: "quadrado", "--cor": COR_BARRAS, opacity: ".4"}, ...foraDaSelecao]] : [])
  ]);

  // com a divisão ativa, o gráfico já desenha a legenda das séries
  preencherLegenda("legenda-linhas", dividirLinhas === "Nenhum"
    ? [[{classe: "linha", "--cor": COR_LINHA_TOTAL}, "Total de todas as unidades nos filtros atuais"]] : []);

  preencherLegenda("legenda-dispersao", [
    [{classe: "circulo", "--d": "8px"}, "Poucos pedidos"],
    [{classe: "circulo", "--d": "16px"}, "Muitos pedidos (tamanho = número de pedidos)"],
    ...(selecao.unidade ? [[{classe: "circulo", "--d": "12px", opacity: ".3"}, ...foraDaSelecao]] : [])
  ]);

  preencherLegenda("legenda-treemap", [
    ...tipos.map(t => [{classe: "quadrado", "--cor": corTipo[t]}, t]),
    ...(selecao.unidade ? [
      [{classe: "quadrado contorno", "--cor": "#fff"}, "Contorno escuro: unidade selecionada"],
      [{classe: "quadrado", "--cor": "#888", opacity: ".4"}, ...foraDaSelecao]
    ] : [])
  ]);
}

// ---------- painel de controle: expande e recolhe ----------
const painelToggle = $("painel-toggle"), painelCorpo = $("painel-corpo");
function abrirPainel(abrir) {
  painelToggle.setAttribute("aria-expanded", String(abrir));
  painelCorpo.hidden = !abrir;
}
painelToggle.addEventListener("click", () => abrirPainel(painelToggle.getAttribute("aria-expanded") !== "true"));
// o chip do cabeçalho e o item "Filtros e corte" do menu levam ao painel e já o abrem
for (const a of document.querySelectorAll('a[href="#painel"]')) a.addEventListener("click", () => abrirPainel(true));

// Botões de percentual pronto: movem o controle deslizante do notebook, como se a pessoa o arrastasse.
function aplicarCorte(p) {
  const range = destinos.get("viewof corte")?.querySelector("input[type=range]");
  if (!range) return false;
  range.value = p;
  range.dispatchEvent(new Event("input", {bubbles: true}));
  return true;
}
for (const b of document.querySelectorAll("[data-corte]")) b.addEventListener("click", () => aplicarCorte(b.dataset.corte));

// Link compartilhável: ?corte=25 abre a página já com o corte simulado de 25%.
const corteInicial = Number(new URLSearchParams(location.search).get("corte"));
if (corteInicial > 0 && corteInicial <= 100) {
  const tentar = () => aplicarCorte(corteInicial) || setTimeout(tentar, 200);
  tentar();
}

// Avisa se alguma célula pedida no HTML não existe no notebook (nome errado ou célula removida).
setTimeout(() => {
  for (const c of destinos.keys()) if (!estados.has(c)) erro("página", `célula "${c}" não existe no notebook`);
}, 4000);
