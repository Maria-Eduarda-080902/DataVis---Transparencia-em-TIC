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

const erro = (quem, e) => { if (errosEl) errosEl.textContent += `[${quem}] ${e && e.stack || e}\n`; console.error(quem, e); };
window.addEventListener("error", e => erro("janela", e.error ?? e.message));
window.addEventListener("unhandledrejection", e => erro("promessa", e.reason));

// ---------- endereço do notebook ----------
const slug = CONFIG.notebook.trim().replace(/^https?:\/\/observablehq\.com\//, "").replace(/^\/+/, "");

// ---------- carrega o notebook ----------
const urlNotebook = CONFIG.carregarDoObservable && slug
  ? `https://api.observablehq.com/${slug}.js?v=4`
  : new URL("../observable/notebook.js?v=12", import.meta.url).href;
const {default: define} = await import(urlNotebook);

const destinos = new Map([...document.querySelectorAll("[data-celula]")].map(el => [el.dataset.celula, el]));
const estados = new Map();
const relatar = () => {
  if (!estadoEl) return;
  const v = [...estados.values()], n = k => v.filter(x => x === k).length;
  estadoEl.textContent = `${v.length} células · ${n("ok")} ok` + (n("pendente") ? ` · ${n("pendente")} carregando` : "") + (n("erro") ? ` · ${n("erro")} com erro` : "");
  estadoEl.classList.toggle("erro", n("erro") > 0);
};

let anonimas = 0;
const runtime = new Runtime();

// Anexos do notebook: se o notebook publicado não trouxer algum arquivo (o Observable só exporta os anexos
// que já estavam salvos na versão publicada), usa a cópia que está neste repositório.
const ANEXOS_LOCAIS = new Map([
  ["pedidos_ufc_limpo.csv", {url: new URL("../dados/pedidos_ufc_limpo.csv", import.meta.url).href, mimeType: "text/csv"}],
  ["geojs-23-mun.json", {url: new URL("../geojsons/geojs-23-mun.json", import.meta.url).href, mimeType: "application/json"}],
  ["bairros.geojson", {url: new URL("../geojsons/bairros.geojson", import.meta.url).href, mimeType: "application/geo+json"}],
  ["unidades_ufc.json", {url: new URL("../geojsons/unidades_ufc.json", import.meta.url).href, mimeType: "application/json"}]
]);
const defineComAnexos = (rt, observer) => define(new Proxy(rt, {
  get(alvo, prop) {
    if (prop === "fileAttachments") return resolver => alvo.fileAttachments(nome => resolver(nome) ?? ANEXOS_LOCAIS.get(nome));
    const v = alvo[prop];
    return typeof v === "function" ? v.bind(alvo) : v;
  }
}), observer);

const main = runtime.module(defineComAnexos, nome => {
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
const larguraDe = seletor => Generators => Generators.observe(notificar => {
  const ref = document.querySelector(seletor);
  let ultimo = null;
  const medir = () => {
    const w = Math.max(280, Math.floor(ref.getBoundingClientRect().width));
    if (w !== ultimo) notificar(ultimo = w);
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(medir));
  ro.observe(ref);
  medir();
  return () => ro.disconnect();
});
main.define("width", ["Generators"], larguraDe(".largura-ref"));

// Os gráficos dividem o cartão com a explicação ao lado: recebem a largura da coluna do gráfico
// (`larguraLado`) no lugar de `width`; o mapa (painel próprio) e o treemap (explicação abaixo) usam a largura total do cartão.
// As legendas de cores que o notebook desenha no topo dos gráficos (dispersão e linhas divididas) saem do SVG:
// elas passam a ser legendas em HTML, sempre abaixo do gráfico (ver "legendas de cores" mais adiante).
main.redefine("desenharLegenda", [], () => () => {});

main.define("larguraLado", ["Generators"], larguraDe(".largura-ref-lado"));
for (const celula of ["graficoBarras", "graficoLinhas", "graficoDispersao"]) {
  const v = main._scope?.get(celula);                       // lê a definição original da célula e troca só a entrada `width`
  if (!v?._inputs) { erro("página", `não foi possível ajustar a largura de ${celula}`); continue; }
  main.redefine(celula, v._inputs.map(i => i._name === "width" ? "larguraLado" : i._name), v._definition);
}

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
      cenario: cenarioCorte, corte, fmtBRL, fmtInt, filtrosAtivos, filtros, anos, totalRegistros: dados.length,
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
  $("kpi-valor-cartao").classList.toggle("ativo", ativo);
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

  // botão "Limpar filtros", chips dos filtros ativos e selo do simulador
  $("limpar-filtros").disabled = !r.filtrosAtivos;
  desenharChips(r);
  $("corte-selo").textContent = `${corte.percentual}%`;
  $("corte-selo").classList.toggle("ativo", ativo);

  // chip do cabeçalho
  const chip = $("chip-cenario");
  chip.classList.toggle("ativo", ativo);
  texto("chip-texto", (ativo ? `Corte de ${corte.percentual}%: −${fmtBRL(reducao)}` : "Sem corte")
    + (r.filtrosAtivos ? ` · ${r.filtrosAtivos} filtro${r.filtrosAtivos > 1 ? "s" : ""}` : ""));

  // resumo da fonte
}

// ---------- legendas de cores ----------
// Todas as legendas ficam abaixo do gráfico, em HTML (o notebook não desenha mais legendas no topo do SVG).
// O mapa mantém a escala de cores que ele já desenha embaixo do mapa.
// As cores dos tipos de unidade vêm do próprio notebook (corTipo), então nunca saem de sincronia.
const COR_BARRAS = "#0072B2", COR_LINHA_TOTAL = "#0072B2", COR_CORTE = "#E52207";   // fixas no código dos gráficos do notebook

main.variable({
  fulfilled: desenharLegendas,
  rejected: e => erro("legendas", e)
}).define("legendasPagina", ["tipos", "corTipo", "opBarras", "dividirLinhas", "selecao", "dados", "filtrar", "d3", "corte"],
  (tipos, corTipo, opBarras, dividirLinhas, selecao, dados, filtrar, d3, corte) => ({tipos, corTipo, opBarras, dividirLinhas, selecao, dados, filtrar, d3, corte}));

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

function desenharLegendas({tipos, corTipo, opBarras, dividirLinhas, selecao, dados, filtrar, d3, corte}) {
  const foraDaSelecao = ["Esmaecido: fora da seleção atual"];
  const medida = {"Pedidos": "número de pedidos", "Itens": "quantidade de itens", "Valor (R$)": "valor em reais"}[opBarras.medida] ?? opBarras.medida;

  preencherLegenda("legenda-barras", [
    corte.percentual > 0
      ? [{classe: "quadrado", "--cor": COR_BARRAS}, `Atendido (a barra inteira é o total filtrado, em ${medida}, antes do corte)`]
      : [{classe: "quadrado", "--cor": COR_BARRAS}, `Cada barra: ${opBarras.agrupar === "Classe" ? "uma classe" : "uma solução"}, com comprimento = ${medida}`],
    ...(corte.percentual > 0 ? [[{classe: "quadrado", "--cor": COR_CORTE}, "Parcela cortada"]] : []),
    ...(selecao.item ? [[{classe: "quadrado", "--cor": COR_BARRAS, opacity: ".4"}, ...foraDaSelecao]] : [])
  ]);

  // linhas: o total ou, com a divisão ativa, uma entrada por série (mesmas cores e ordem do gráfico)
  const chaveLinha = dividirLinhas === "Tipo de unidade" ? d => d.tipo : dividirLinhas === "Grupo" ? d => d.grupo : () => "Total";
  const series = Array.from(new Set(filtrar(dados).map(chaveLinha))).sort(d3.ascending);
  const coresGrupo = ["#D55E00", "#56B4E9", "#CC79A7"];      // mesma lista do gráfico de linhas, na ordem das séries
  preencherLegenda("legenda-linhas", dividirLinhas === "Nenhum"
    ? [[{classe: "linha", "--cor": COR_LINHA_TOTAL}, "Total de todas as unidades nos filtros atuais"]]
    : series.map((s, i) => [{classe: "linha", "--cor": dividirLinhas === "Tipo de unidade" ? corTipo[s] : coresGrupo[i % coresGrupo.length]}, s]));

  preencherLegenda("legenda-dispersao", [
    ...tipos.map(t => [{classe: "circulo", "--d": "12px", "--cor": corTipo[t]}, t]),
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

// ---------- filtros: controles do notebook, chips dos filtros ativos e "Limpar filtros" ----------
// Os controles continuam sendo as células do Observable (viewof filtros); aqui só se lê e se escreve neles,
// disparando "input" como se a pessoa tivesse mexido, o que mantém o notebook inteiro sincronizado.
const disparar = el => el.dispatchEvent(new Event("input", {bubbles: true}));
function controlesFiltros() {
  const form = destinos.get("viewof filtros");
  if (!form) return null;
  // anos: caixas do grupo de seleção múltipla; liga/desliga: o 1º é o pedido atípico, o 2º (se existir) as duplicatas
  const anos = [...form.querySelectorAll('form[class*="-checkbox"] input[type=checkbox]')];
  const [atipico, duplicata] = form.querySelectorAll('form[class*="-toggle"] input[type=checkbox]');
  const [tipo, unidade, grupo] = form.querySelectorAll("select");
  return {form, anos, atipico, duplicata, tipo, unidade, grupo};
}
const marcar = (el, valor) => { if (el && el.checked !== valor) { el.checked = valor; disparar(el); } };
const zerar = sel => { if (sel && sel.selectedIndex !== 0) { sel.selectedIndex = 0; disparar(sel); } };
const todosOsAnos = () => controlesFiltros()?.anos.forEach(el => marcar(el, true));

function limparFiltros() {
  const c = controlesFiltros();
  if (!c) return;
  todosOsAnos();
  marcar(c.atipico, true);         // valores iniciais do notebook: ignorar o pedido atípico ligado...
  marcar(c.duplicata, false);      // ...e duplicatas desligado
  [c.tipo, c.unidade, c.grupo].forEach(zerar);
}
$("limpar-filtros").addEventListener("click", limparFiltros);

function desenharChips({filtros, anos}) {
  const c = controlesFiltros(), lista = $("fa-chips");
  const anosSel = [...filtros.anos].sort((a, b) => a - b), itens = [];
  if (anosSel.length !== anos.length) itens.push([`${anosSel.length > 1 ? "Anos" : "Ano"}: ${faixa(anosSel)}`, todosOsAnos]);
  if (filtros.tipo !== "Todos") itens.push([`Tipo: ${filtros.tipo}`, () => zerar(c?.tipo)]);
  if (filtros.unidade !== "Todas") itens.push([`Unidade: ${filtros.unidade}`, () => zerar(c?.unidade)]);
  if (filtros.grupo !== "Todos") itens.push([`Grupo: ${filtros.grupo}`, () => zerar(c?.grupo)]);
  if (!filtros.atipico) itens.push(["Pedido atípico incluído", () => marcar(c?.atipico, true)]);
  if (filtros.duplicata) itens.push(["Sem possíveis duplicatas", () => marcar(c?.duplicata, false)]);

  lista.replaceChildren(...(itens.length ? itens.map(([texto, remover]) => {
    const li = document.createElement("li"), b = document.createElement("button");
    li.className = "fa-chip";
    li.append(document.createTextNode(texto));
    b.type = "button";
    b.textContent = "×";
    b.setAttribute("aria-label", `Remover filtro: ${texto}`);
    b.addEventListener("click", remover);
    li.append(b);
    return li;
  }) : [Object.assign(document.createElement("li"), {className: "fa-vazio", textContent: "nenhum"})]));
}

// Controles estilizados: o tipo de unidade vira um controle segmentado (a lista original continua por baixo, oculta) e
// os anos ganham o botão "Todos". Feito uma vez, quando as células do notebook terminam de aparecer.
const TIPO_CURTO = {"Todos": "Todos", "Unidade acadêmica": "Acadêmica", "Campus do interior": "Interior", "Unidade Administrativa": "Administrativa"};
function prepararFiltros() {
  const c = controlesFiltros();
  if (!c || !c.tipo || !c.anos.length) return false;
  if (c.form.dataset.pronto) return true;
  c.form.dataset.pronto = "1";

  const seg = document.createElement("div");
  seg.className = "seg";
  seg.setAttribute("role", "group");
  seg.setAttribute("aria-label", "Tipo de unidade");
  [...c.tipo.options].forEach((op, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = TIPO_CURTO[op.textContent.trim()] ?? op.textContent.trim();
    b.addEventListener("click", () => { c.tipo.selectedIndex = i; disparar(c.tipo); });
    seg.append(b);
  });
  c.tipo.classList.add("select-oculto");
  c.tipo.after(seg);
  const sincronizar = () => [...seg.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === c.tipo.selectedIndex)));
  c.form.addEventListener("input", sincronizar);
  sincronizar();

  const todos = document.createElement("button");
  todos.type = "button";
  todos.className = "todos-btn";
  todos.textContent = "Todos";
  todos.addEventListener("click", todosOsAnos);
  c.anos[0].closest("label").parentElement.prepend(todos);
  const marcarTodos = () => todos.classList.toggle("ativo", c.anos.every(el => el.checked));
  c.form.addEventListener("input", marcarTodos);
  marcarTodos();
  return true;
}
(function esperar() { if (!prepararFiltros()) setTimeout(esperar, 200); })();

// ---------- menu lateral: botão "Limpar filtros e corte" ----------
// (abrir e fechar o menu fica em gaveta.js, que funciona mesmo antes de o notebook terminar de carregar)
$("gaveta-limpar")?.addEventListener("click", () => { limparFiltros(); aplicarCorte(0); });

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
