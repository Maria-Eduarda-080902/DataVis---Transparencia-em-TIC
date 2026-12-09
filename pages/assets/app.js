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

// Barras, linhas e dispersão dividem a linha com a caixa de explicação: recebem a largura do cartão ao lado
// (`larguraLado`) no lugar de `width`. Mapa e treemap, com a explicação abaixo, continuam com a largura total.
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

  // botão "Limpar filtros", chips dos filtros ativos e selo do simulador
  $("limpar-filtros").disabled = !r.filtrosAtivos;
  desenharChips(r);
  $("corte-selo").textContent = `${corte.percentual}%`;
  $("corte-selo").classList.toggle("ativo", ativo);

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
// Todas as legendas ficam abaixo do gráfico, em HTML (o notebook não desenha mais legendas no topo do SVG).
// O mapa mantém a escala de cores que ele já desenha embaixo do mapa.
// As cores dos tipos de unidade vêm do próprio notebook (corTipo), então nunca saem de sincronia.
const COR_BARRAS = "#0072B2", COR_LINHA_TOTAL = "#0072B2";   // fixas no código dos gráficos do notebook

main.variable({
  fulfilled: desenharLegendas,
  rejected: e => erro("legendas", e)
}).define("legendasPagina", ["tipos", "corTipo", "opBarras", "dividirLinhas", "selecao", "dados", "filtrar", "d3"],
  (tipos, corTipo, opBarras, dividirLinhas, selecao, dados, filtrar, d3) => ({tipos, corTipo, opBarras, dividirLinhas, selecao, dados, filtrar, d3}));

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

function desenharLegendas({tipos, corTipo, opBarras, dividirLinhas, selecao, dados, filtrar, d3}) {
  const foraDaSelecao = ["Esmaecido: fora da seleção atual"];
  const medida = {"Pedidos": "número de pedidos", "Itens": "quantidade de itens", "Valor (R$)": "valor em reais"}[opBarras.medida] ?? opBarras.medida;

  preencherLegenda("legenda-barras", [
    [{classe: "quadrado", "--cor": COR_BARRAS}, `Cada barra: ${opBarras.agrupar === "Classe" ? "uma classe" : "uma solução"}, com comprimento = ${medida}`],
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

// ---------- cartões de explicação (barras, linhas e dispersão) ----------
// O texto é gerado a partir dos mesmos dados e filtros que desenham cada gráfico, então acompanha o que está na tela.
// Partes do texto: string = texto; {b: "..."} = negrito; {chip: "..."} = etiqueta (a métrica ativa).
main.variable({
  fulfilled: desenharExplicacoes,
  rejected: e => erro("explicações", e)
}).define("explicacoesPagina",
  ["dados", "filtrar", "filtros", "anos", "opBarras", "dividirLinhas", "opScatter", "selecao", "cenarioCorte", "corte", "fmtBRL", "fmtInt", "d3", "unidadesUFC"],
  (dados, filtrar, filtros, anos, opBarras, dividirLinhas, opScatter, selecao, cenarioCorte, corte, fmtBRL, fmtInt, d3, unidadesUFC) =>
    ({dados, filtrar, filtros, anos, opBarras, dividirLinhas, opScatter, selecao, cenarioCorte, corte, fmtBRL, fmtInt, d3, unidadesUFC}));

function noTexto(partes) {
  return partes.flat(Infinity).map((p, i) => {
    if (p == null || p === false) return document.createTextNode("");
    if (typeof p !== "object") return document.createTextNode(i === 0 ? String(p).trimStart() : String(p));
    const e = document.createElement(p.chip != null ? "span" : "strong");
    if (p.chip != null) e.className = "expl-chip";
    e.textContent = p.chip ?? p.b;
    return e;
  });
}
function escrever(id, chave, partes) {
  document.querySelector(`#expl-${id} [data-expl="${chave}"]`).replaceChildren(...noTexto(partes));
}
const porcento = (v, total, casas = 0) => total > 0 ? `${(100 * v / total).toLocaleString("pt-BR", {maximumFractionDigits: casas})}%` : "—";
const variacao = (de, para) => de > 0 ? `${para >= de ? "+" : "−"}${(100 * Math.abs(para - de) / de).toLocaleString("pt-BR", {maximumFractionDigits: 0})}%` : "";

// frases curtas que se repetem nas notas metodológicas
function notasComuns({rows, filtros, cenarioCorte, corte, fmtInt}, {valor = true} = {}) {
  const semValor = valor ? rows.filter(d => d.preco == null).length : 0;
  return [
    semValor ? ` ${fmtInt(semValor)} de ${fmtInt(rows.length)} solicitações sem valor ficam fora das métricas em R$ (não contam como custo zero).` : "",
    filtros.atipico ? " Pedido atípico excluído." : " Pedido atípico incluído.",
    cenarioCorte.ativo ? ` Corte simulado de ${corte.percentual}% aplicado.` : ""
  ];
}

function explicarBarras(c) {
  const {dados, filtrar, opBarras, selecao, fmtBRL, fmtInt, d3} = c;
  const {agrupar, medida, top} = opBarras;
  const rows = filtrar(dados, {ignorarItem: !!(selecao.item && selecao.item.dim === agrupar)});
  const chave = agrupar === "Solução" ? d => d.solucao : d => d.classe;
  const peso = {"Pedidos": d => d.peso, "Itens": d => d.qtd, "Valor (R$)": d => d.preco ?? 0};
  const fmt = {"Pedidos": fmtInt, "Itens": fmtInt, "Valor (R$)": fmtBRL};
  const unidade = {"Pedidos": " pedidos", "Itens": " itens", "Valor (R$)": ""};
  const ranking = m => d3.rollups(rows, v => d3.sum(v, peso[m]), chave).map(([nome, valor]) => ({nome, valor}))
    .filter(d => d.valor > 0).sort((a, b) => d3.descending(a.valor, b.valor));

  escrever("barras", "ler", [`Ordena as ${agrupar === "Solução" ? "soluções" : "classes"} da maior para a menor por `, {chip: medida}, `, mostrando as ${top} primeiras. `, {b: "Clique numa barra"}, " para filtrar os outros gráficos."]);

  const ativa = ranking(medida), total = d3.sum(ativa, d => d.valor);
  if (!ativa.length) {
    escrever("barras", "interp", ["Nenhum pedido com os filtros atuais."]);
  } else {
    const [lider] = ativa, lp = ranking("Pedidos")[0], lv = ranking("Valor (R$)")[0];
    escrever("barras", "interp", [
      [{b: lider.nome}, ` lidera: ${fmt[medida](lider.valor)}${unidade[medida]} (${porcento(lider.valor, total)}). `],
      lp && lv && lp.nome !== lv.nome
        ? ["Frequência e impacto divergem: ", medida === "Pedidos" ? [`em valor, pesa mais `, {b: lv.nome}, ` (${fmtBRL(lv.valor)}).`]
          : medida === "Valor (R$)" ? [`em pedidos, lidera `, {b: lp.nome}, ` (${fmtInt(lp.valor)}).`]
          : [`${lp.nome} lidera em pedidos e `, {b: lv.nome}, ` em valor (${fmtBRL(lv.valor)}).`]]
        : []
    ]);
  }
  escrever("barras", "nota", [notasComuns({...c, rows})]);
}

function explicarLinhas(c) {
  const {dados, filtrar, filtros, anos, dividirLinhas, fmtBRL, fmtInt, d3} = c;
  const rows = filtrar(dados), anosV = anos.filter(a => filtros.anos.includes(a)).sort((x, y) => x - y);
  const chave = dividirLinhas === "Tipo de unidade" ? d => d.tipo : dividirLinhas === "Grupo" ? d => d.grupo : () => "Total";

  escrever("linhas", "ler", ["Mostra, por ano, o ", {b: "valor pedido"}, " e a ", {b: "quantidade de itens"}, ". ",
    dividirLinhas === "Nenhum" ? "A linha soma todas as unidades." : `Uma linha por ${dividirLinhas === "Grupo" ? "grupo" : "tipo de unidade"}.`]);

  const porAno = anosV.map(a => ({ano: a, valor: d3.sum(rows.filter(d => d.ano === a), d => d.preco ?? 0), itens: d3.sum(rows.filter(d => d.ano === a), d => d.qtd)}));
  if (!rows.length || !porAno.length) {
    escrever("linhas", "interp", ["Nenhum pedido com os filtros atuais."]);
  } else {
    const p0 = porAno[0], p1 = porAno.at(-1), partes = [];
    if (porAno.length > 1) {
      partes.push([{b: "Valor"}, `: ${fmtBRL(p0.valor)} (${p0.ano}) → ${fmtBRL(p1.valor)} (${p1.ano}), ${variacao(p0.valor, p1.valor)}. `, {b: "Itens"}, `: ${variacao(p0.itens, p1.itens)}. `]);
      const gv = p0.valor > 0 ? p1.valor / p0.valor : null, gi = p0.itens > 0 ? p1.itens / p0.itens : null;
      if (gv && gi && Math.abs(gv - gi) > 0.15) partes.push(gv > gi ? "O valor cresce mais que os itens: mix mais caro. " : "Os itens crescem mais que o valor: mix mais barato. ");
    } else {
      partes.push([`Em ${p0.ano}: ${fmtBRL(p0.valor)} em ${fmtInt(p0.itens)} itens. `]);
    }
    if (dividirLinhas !== "Nenhum") {
      const por = d3.rollups(rows.filter(d => d.ano === p1.ano), v => d3.sum(v, d => d.preco ?? 0), chave).sort((x, y) => d3.descending(x[1], y[1]));
      if (por.length && p1.valor > 0) partes.push([`Em ${p1.ano}, `, {b: por[0][0]}, ` = ${porcento(por[0][1], p1.valor)} do valor.`]);
    }
    escrever("linhas", "interp", partes);
  }
  escrever("linhas", "nota", [`Cada ponto soma o ano; os anos seguem o filtro do painel.`, notasComuns({...c, rows})]);
}

function explicarDispersao(c) {
  const {dados, filtrar, opScatter, fmtBRL, fmtInt, d3} = c;
  const rows = filtrar(dados, {ignorarUnidade: true});
  const lista = d3.rollups(rows, v => ({
    pedidos: d3.sum(v, d => d.peso), itens: d3.sum(v, d => d.qtd), valor: d3.sum(v, d => d.preco ?? 0),
    itensComPreco: d3.sum(v.filter(d => d.preco != null), d => d.qtd), tipo: v[0].tipo
  }), d => d.setor).map(([setor, a]) => ({setor, ...a, custo: a.itensComPreco ? a.valor / a.itensComPreco : null}));
  const custoMedio = opScatter.y !== "Valor pedido total", campoY = custoMedio ? "custo" : "valor";
  const pts = lista.filter(d => d.itens > 0 && d[campoY] > 0);

  escrever("dispersao", "ler", ["Cada ponto é uma unidade: ", {b: "itens"}, " na horizontal e ", {chip: opScatter.y}, " na vertical. ",
    {b: "Tamanho"}, " = pedidos; ", {b: "cor"}, " = tipo. ", {b: "Clique"}, " para selecionar."]);

  if (!pts.length) {
    escrever("dispersao", "interp", ["Nenhuma unidade com valor e itens nos filtros atuais."]);
  } else {
    const maisItens = d3.greatest(pts, d => d.itens), maisY = d3.greatest(pts, d => d[campoY]);
    const totalValor = d3.sum(pts, d => d.valor), porTipo = d3.rollups(pts, v => d3.sum(v, d => d.valor), d => d.tipo).sort((x, y) => d3.descending(x[1], y[1]));
    escrever("dispersao", "interp", [
      maisItens.setor === maisY.setor
        ? [{b: maisItens.setor}, ` lidera em itens (${fmtInt(maisItens.itens)}) e em ${custoMedio ? "custo médio" : "valor"} (${fmtBRL(maisY[campoY])}). `]
        : [{b: maisItens.setor}, ` pede mais itens (${fmtInt(maisItens.itens)}); `, {b: maisY.setor}, ` tem ${custoMedio ? "o maior custo médio" : "o maior valor"} (${fmtBRL(maisY[campoY])}). `],
      !custoMedio && porTipo.length ? [`${porTipo[0][0]}: ${porcento(porTipo[0][1], totalValor)} do valor.`] : []
    ]);
  }
  const fora = lista.length - pts.length;
  escrever("dispersao", "nota", [
    `${fmtInt(pts.length)} de ${fmtInt(lista.length)} unidades no gráfico${fora ? " (as demais não têm valor ou itens)" : ""}.`,
    custoMedio ? " Custo médio usa só itens com preço." : "",
    notasComuns({...c, rows})
  ]);
}

function explicarTreemap(c) {
  const {dados, filtrar, filtros, anos, fmtInt, d3} = c;
  const rows = filtrar(dados, {ignorarUnidade: true});
  const porUnidade = d3.rollups(rows, v => d3.sum(v, d => d.qtd), d => d.setor).map(([setor, itens]) => ({setor, itens})).filter(d => d.itens > 0);
  const sigla = new Map(rows.map(d => [d.setor, d.sigla]));
  const total = d3.sum(porUnidade, d => d.itens);

  escrever("treemap", "ler", ["Cada bloco é uma ", {b: "unidade"}, "; a ", {b: "área"}, " é proporcional aos itens solicitados e os blocos se agrupam por ", {b: "tipo de unidade"}, ". ", {b: "Clique"}, " em um bloco para selecioná-lo."]);

  if (!porUnidade.length) {
    escrever("treemap", "interp", ["Nenhum item com os filtros atuais."]);
  } else {
    const porTipo = d3.rollups(rows, v => d3.sum(v, d => d.qtd), d => d.tipo).sort((x, y) => d3.descending(x[1], y[1]));
    const maior = d3.greatest(porUnidade, d => d.itens), anosV = anos.filter(a => filtros.anos.includes(a)).sort((x, y) => x - y);
    const volume = a => d3.sum(rows.filter(d => d.ano === a), d => d.qtd), tiposItem = a => new Set(rows.filter(d => d.ano === a).map(d => d.solucao)).size;
    const partes = [[{b: porTipo[0][0]}, `: ${porcento(porTipo[0][1], total)} dos itens. `, {b: sigla.get(maior.setor) ?? maior.setor}, ` é a maior unidade (${porcento(maior.itens, total)}). `]];
    if (anosV.length > 1) {
      const a0 = anosV[0], a1 = anosV.at(-1);
      partes.push([{b: "Volume"}, `: ${fmtInt(volume(a0))} itens (${a0}) → ${fmtInt(volume(a1))} (${a1}). `, {b: "Diversidade"}, `: ${fmtInt(tiposItem(a0))} → ${fmtInt(tiposItem(a1))} tipos de item.`]);
    }
    escrever("treemap", "interp", partes);
  }
  escrever("treemap", "nota", [`${fmtInt(porUnidade.length)} unidades com itens nos filtros; as demais não aparecem. "Tipo de item" = solução pedida.`, notasComuns({...c, rows}, {valor: false})]);
}

function explicarMapa(c) {
  const {dados, filtrar, unidadesUFC, fmtInt, d3} = c;
  const itens = d3.rollup(filtrar(dados, {ignorarUnidade: true}), v => d3.sum(v, d => d.qtd), d => d.setor);
  const tipoDe = new Map(dados.map(d => [d.setor, d.tipo]));
  const locais = unidadesUFC.filter(x => x.municipio_id), semLocal = unidadesUFC.length - locais.length;
  const porMun = d3.rollups(locais, us => ({unidades: us.length, itens: d3.sum(us, x => itens.get(x.nome) ?? 0)}), x => x.municipio)
    .map(([nome, a]) => ({nome, ...a})).sort((x, y) => d3.descending(x.itens, y.itens));
  const total = d3.sum(porMun, d => d.itens), fortaleza = porMun.find(m => m.nome === "Fortaleza");

  escrever("mapa", "ler", ["Cada ", {b: "marcador"}, " é um município com campus ou unidade da UFC; o número é a quantidade de unidades. Quanto mais ", {b: "escuro o azul"}, ", mais itens solicitados. ", {b: "Clique em Fortaleza"}, " para ver os bairros."]);

  if (!porMun.length || !total) {
    escrever("mapa", "interp", ["Nenhum item com os filtros atuais."]);
  } else {
    const interior = porMun.filter(m => m.nome !== "Fortaleza"), lider = interior[0];
    const tipos = d3.rollups(locais, v => v.length, x => tipoDe.get(x.nome) ?? "sem pedidos");
    const n = nome => tipos.find(t => t[0] === nome)?.[1] ?? 0;
    escrever("mapa", "interp", [
      fortaleza ? [{b: "Fortaleza"}, ` concentra ${fmtInt(fortaleza.unidades)} das ${fmtInt(locais.length)} unidades e ${porcento(fortaleza.itens, total)} dos itens. `] : [],
      interior.length ? [`O interior (${fmtInt(interior.length)} municípios) soma ${porcento(d3.sum(interior, m => m.itens), total)}; `, {b: lider.nome}, ` lidera, com ${fmtInt(lider.itens)} itens. `] : [],
      `Por tipo: ${fmtInt(n("Unidade acadêmica"))} acadêmicas, ${fmtInt(n("Campus do interior"))} campi do interior e ${fmtInt(n("Unidade Administrativa"))} administrativas${n("sem pedidos") ? ` (${fmtInt(n("sem pedidos"))} sem pedidos na base)` : ""}.`
    ]);
  }
  escrever("mapa", "nota", [`Os marcadores ficam no centro do município ou do bairro, não no endereço exato.${semLocal ? ` ${fmtInt(semLocal)} unidades sem local confirmado ficam fora do mapa.` : ""}`, notasComuns({...c, rows: []}, {valor: false})]);
}

function desenharExplicacoes(c) {
  for (const f of [explicarBarras, explicarLinhas, explicarDispersao, explicarTreemap, explicarMapa]) {
    try { f(c); } catch (e) { erro(f.name, e); }
  }
  const periodo = `PAC ${faixa([...c.filtros.anos].sort((x, y) => x - y))}`;
  for (const el of document.querySelectorAll('[data-expl="periodo"]')) el.textContent = periodo;
}

// ---------- filtros: controles do notebook, chips dos filtros ativos e "Limpar filtros" ----------
// Os controles continuam sendo as células do Observable (viewof filtros); aqui só se lê e se escreve neles,
// disparando "input" como se a pessoa tivesse mexido, o que mantém o notebook inteiro sincronizado.
const disparar = el => el.dispatchEvent(new Event("input", {bubbles: true}));
function controlesFiltros() {
  const form = destinos.get("viewof filtros");
  if (!form) return null;
  const caixas = [...form.querySelectorAll("input[type=checkbox]")];
  // as duas últimas caixas são os toggles (atípico, duplicata); as anteriores são os anos
  const [atipico, duplicata] = caixas.slice(-2);
  const [tipo, unidade, grupo] = form.querySelectorAll("select");
  return {form, anos: caixas.slice(0, -2), atipico, duplicata, tipo, unidade, grupo};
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
