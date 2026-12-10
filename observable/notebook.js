function _1(md){return(
md`# Visualizações Projeto Final
`
)}

function _raw(FileAttachment){return(
FileAttachment("pedidos_ufc_limpo.csv").csv({typed: true})
)}

function _isTrue(){return(
v => v === true || String(v).toLowerCase() === "true"
)}

function _dados(raw,isTrue){return(
raw.map(d => {
  const tipo = d.tipo_unidade === "Unidade acadêmica" || d.tipo_unidade === "Campus do interior"
    ? d.tipo_unidade
    : "Unidade Administrativa";
  return {
    ano: +d.ano,
    setor: d.setor,
    sigla: d.sigla_setor ?? d.setor,
    tipo,
    grupo: d.grupo,
    solucao: d.solucao,
    classe: d.classe,
    qtd: +d.qtd,
    preco: d.preco_total == null ? null : +d.preco_total,
    atipico: isTrue(d.qtd_atipica),
    duplicata: isTrue(d.possivel_duplicata),
    peso: 1                       // 1 pedido; o corte orçamentário simulado reduz este peso (ver filtrar)
  };
})
)}

function _anos(dados,d3){return(
Array.from(new Set(dados.map(d => d.ano))).sort(d3.ascending)
)}

function _tipos(){return(
["Unidade acadêmica", "Campus do interior", "Unidade Administrativa"]
)}

function _unidades(dados,d3){return(
Array.from(new Set(dados.map(d => d.setor))).sort(d3.ascending)
)}

function _grupos(dados,d3){return(
Array.from(new Set(dados.map(d => d.grupo))).sort(d3.ascending)
)}

function _corTipo(){return(
{"Unidade acadêmica": "#0072B2", "Campus do interior": "#E69F00", "Unidade Administrativa": "#009E73"}
)}

function _fmtInt(){return(
v => Math.round(v).toLocaleString("pt-BR")
)}

function _fmtBRL(){return(
v => {
  const a = Math.abs(v);
  if (a >= 1e6) return "R$ " + (v / 1e6).toLocaleString("pt-BR", {maximumFractionDigits: 1}) + " mi";
  if (a >= 1e4) return "R$ " + Math.round(v / 1e3).toLocaleString("pt-BR") + " mil";
  return "R$ " + Math.round(v).toLocaleString("pt-BR");
}
)}

function _cortar(){return(
(s, n) => s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s
)}

function _filtros(Inputs,anos,tipos,unidades,grupos){return(
Inputs.form({
  anos: Inputs.checkbox(anos, {label: "Anos", value: anos, format: a => String(a)}),
  tipo: Inputs.select(["Todos", ...tipos], {label: "Tipo de unidade"}),
  unidade: Inputs.select(["Todas", ...unidades], {label: "Unidade"}),
  grupo: Inputs.select(["Todos", ...grupos], {label: "Grupo"}),
  atipico: Inputs.toggle({label: "Ignorar o outlier", value: true}),
  // duplicata: Inputs.toggle({label: "Ignorar possíveis duplicatas", value: false})
})
)}

function _passaFiltros(filtros){return(
d => filtros.anos.includes(d.ano)
  && (filtros.tipo === "Todos" || d.tipo === filtros.tipo)
  && (filtros.unidade === "Todas" || d.setor === filtros.unidade)
  && (filtros.grupo === "Todos" || d.grupo === filtros.grupo)
  && !(filtros.atipico && d.atipico)
  && !(filtros.duplicata && d.duplicata)
)}

function _corte(Inputs){return(
Inputs.form({
  percentual: Inputs.range([0, 100], {label: "Corte sobre o valor pedido (%)", step: 1, value: 0}),
  criterio: Inputs.radio(["Proporcional"], {label: "Como distribuir o corte", value: "Proporcional"})
})
)}

function _cenarioCorte(dados,passaFiltros,corte,d3)
{
  // Simulação de corte orçamentário sobre o valor agregado dos pedidos que passam pelos filtros da página
  // (anos, tipo, unidade, grupo, atípico, duplicatas). A seleção por clique não entra na conta: ela só filtra a exibição.
  // `fator` é um Map pedido -> fração mantida (1 = intacto, 0 = cortado por inteiro); pedido fora do Map = intacto.
  const pct = corte.percentual / 100;
  const base = dados.filter(passaFiltros);
  const comValor = base.filter(d => d.preco > 0);
  const valorAntes = d3.sum(comValor, d => d.preco);
  const fator = new Map();
  if (pct > 0) {
    if (corte.criterio === "Proporcional") {
      for (const d of base) fator.set(d, 1 - pct);          // todos os pedidos perdem a mesma fração, com ou sem valor
    } else {
      // corta pedidos inteiros, do maior (ou do menor) valor para baixo, até somar o corte; o último pode ser cortado só em parte
      const grandesPrimeiro = corte.criterio === "Maiores pedidos primeiro";
      const ordem = comValor.slice().sort((a, b) => grandesPrimeiro ? d3.descending(a.preco, b.preco) : d3.ascending(a.preco, b.preco));
      let falta = valorAntes * pct;
      for (const d of ordem) {
        if (falta <= 0) break;
        const c = Math.min(d.preco, falta);
        fator.set(d, 1 - c / d.preco);
        falta -= c;
      }
    }
  }
  const f = d => fator.get(d) ?? 1;
  return {
    ativo: pct > 0,
    fator,
    antes: {valor: valorAntes, itens: d3.sum(base, d => d.qtd), pedidos: base.length},
    depois: {valor: d3.sum(comValor, d => d.preco * f(d)), itens: d3.sum(base, d => d.qtd * f(d)), pedidos: d3.sum(base, f)},
    zerados: base.filter(d => f(d) === 0).length,
    parciais: base.filter(d => f(d) > 0 && f(d) < 1).length
  };
}


function _resumoCorte(cenarioCorte,corte,html,fmtBRL,fmtInt)
{
  const {ativo, antes, depois, zerados, parciais} = cenarioCorte;
  const el = html`<div style="font:13px system-ui,sans-serif;max-width:760px;line-height:1.5"></div>`;
  const linha = (...partes) => { const p = document.createElement("div"); p.append(...partes); el.append(p); };
  const negrito = t => { const b = document.createElement("b"); b.textContent = t; return b; };
  const nota = t => { const p = document.createElement("div"); p.style.cssText = "opacity:.72;font-size:12px;margin-top:4px"; p.textContent = t; el.append(p); };
  if (!ativo) {
    linha(negrito("Sem corte simulado. "), `Valor pedido nos filtros atuais: ${fmtBRL(antes.valor)}. Aumente o percentual acima para simular um corte orçamentário em todas as visualizações.`);
    return el;
  }
  const proporcional = corte.criterio === "Proporcional";
  linha(negrito(`Corte simulado de ${corte.percentual}% (${corte.criterio.toLowerCase()})`));
  linha(negrito("Valor pedido: "), `${fmtBRL(antes.valor)} → ${fmtBRL(depois.valor)} (−${fmtBRL(antes.valor - depois.valor)})`);
  linha(negrito("Itens: "), `${fmtInt(antes.itens)} → ${fmtInt(depois.itens)} · `, negrito("Pedidos: "), `${fmtInt(antes.pedidos)} → ${fmtInt(depois.pedidos)}`);
  if (!proporcional)
    linha(negrito("Pedidos cortados: "), `${fmtInt(zerados)} por inteiro` + (parciais ? ` e ${fmtInt(parciais)} em parte` : "") + ".");
  return el;
}


function _selecao(html,cortar,Event)
{
  const el = html`<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font:13px system-ui,sans-serif;min-height:30px"></div>`;
  el.value = {unidade: null, item: null};
  const chip = (rotulo, texto) => {
    const s = document.createElement("span");
    s.style.cssText = "background:rgba(28,92,171,.12);border-radius:999px;padding:2px 10px";
    s.textContent = rotulo + ": " + texto;
    return s;
  };
  const render = () => {
    const {unidade, item} = el.value;
    el.replaceChildren();
    const t = document.createElement("b");
    t.textContent = "Seleção por clique:";
    el.append(t);
    if (!unidade && !item) {
      const n = document.createElement("span");
      n.style.opacity = 0.7;
      n.textContent = "nenhuma. Clique em uma barra, em um ponto ou em uma unidade do mapa.";
      el.append(n);
      return;
    }
    if (unidade) el.append(chip("Unidade", unidade));
    if (item) el.append(chip(item.dim, cortar(item.nome, 60)));
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "Limpar seleção";
    b.onclick = () => {
      el.value = {unidade: null, item: null};
      el.dispatchEvent(new Event("input", {bubbles: true}));
    };
    el.append(b);
  };
  el.addEventListener("input", render);
  render();
  return el;
}


function _atualizarSelecao($0,Event){return(
mudanca => {
  const el = $0;
  el.value = {...el.value, ...mudanca};
  el.dispatchEvent(new Event("input", {bubbles: true}));
}
)}

function _filtrar(passaFiltros,cenarioCorte,selecao){return(
(rows, {ignorarUnidade = false, ignorarItem = false, ignorarCorte = false} = {}) => {
  const {ativo, fator} = cenarioCorte;
  const ok = rows.filter(d => passaFiltros(d)
    && (ignorarUnidade || !selecao.unidade || d.setor === selecao.unidade)
    && (ignorarItem || !selecao.item || (selecao.item.dim === "Solução" ? d.solucao : d.classe) === selecao.item.nome));
  if (!ativo || ignorarCorte) return ok;
  // aplica o corte simulado: pedidos cortados por inteiro saem; os demais têm valor, itens e peso (contagem de pedidos) reduzidos
  return ok.flatMap(d => {
    const f = fator.get(d) ?? 1;
    return f === 1 ? [d] : f <= 0 ? [] : [{...d, qtd: d.qtd * f, preco: d.preco == null ? null : d.preco * f, peso: f}];
  });
}
)}

function _desenharLegenda(){return(
(svg, itens, x, y) => {
  let cx = x;
  for (const {nome, cor} of itens) {
    svg.append("rect").attr("x", cx).attr("y", y - 10).attr("width", 12).attr("height", 12).attr("rx", 2).attr("fill", cor);
    svg.append("text").attr("x", cx + 17).attr("y", y).attr("fill", "currentColor").text(nome);
    cx += 17 + nome.length * 6.6 + 18;
  }
}
)}

function _opBarras(Inputs){return(
Inputs.form({
  agrupar: Inputs.radio(["Solução", "Classe"], {label: "Agrupar por", value: "Solução"}),
  medida: Inputs.radio(["Pedidos", "Itens", "Valor (R$)"], {label: "Medida", value: "Pedidos"}),
  top: Inputs.range([5, 20], {label: "Quantos mostrar", step: 1, value: 10})
})
)}

function _graficoBarras(opBarras,filtrar,dados,selecao,fmtBRL,fmtInt,d3,width,atualizarSelecao,cortar,alturaGrafico,html)
{
  const {agrupar, medida, top} = opBarras;
  const COR_ATENDIDO = "#0072B2", COR_CORTE = "#E52207";
  const opcoes = {ignorarItem: !!(selecao.item && selecao.item.dim === agrupar)};
  // Com o corte simulado, o eixo não muda: cada barra tem o tamanho do total filtrado (sem corte) e mostra,
  // dentro dele, a parte atendida (azul) e a parcela cortada (laranja).
  const comCorte = filtrar(dados, opcoes);
  const semCorte = filtrar(dados, {...opcoes, ignorarCorte: true});
  const chave = agrupar === "Solução" ? d => d.solucao : d => d.classe;
  const peso = medida === "Pedidos" ? d => d.peso : medida === "Itens" ? d => d.qtd : d => d.preco ?? 0;
  const fmt = medida === "Valor (R$)" ? fmtBRL : fmtInt;
  const atendidoDe = d3.rollup(comCorte, v => d3.sum(v, peso), chave);
  const lista = d3.rollups(semCorte, v => d3.sum(v, peso), chave)
    .map(([nome, total]) => {
      const atendido = Math.min(total, atendidoDe.get(nome) ?? 0);
      return {nome, total, atendido, cortado: total - atendido};
    })
    .filter(d => d.total > 0)
    .sort((a, b) => d3.descending(a.total, b.total))
    .slice(0, top);
  const haCorte = lista.some(d => d.cortado > 1e-9);

  const w = width;
  const m = {t: 8, r: 84, b: 26, l: Math.min(280, Math.round(w * 0.42))};
  const h = Math.max(alturaGrafico, Math.max(1, lista.length) * 18 + m.t + m.b);   // mesma altura dos outros gráficos; as barras se distribuem nela
  const raiz = html`<div style="position:relative"></div>`;
  const svg = d3.create("svg")
    .attr("viewBox", [0, 0, w, h]).attr("width", w).attr("height", h)
    .style("max-width", "100%").style("font", "12px system-ui, sans-serif").style("display", "block");
  raiz.append(svg.node());

  if (!lista.length) {
    svg.append("text").attr("x", 10).attr("y", 30).attr("fill", "currentColor").text("Nenhum pedido com os filtros atuais.");
    return raiz;
  }

  const x = d3.scaleLinear([0, d3.max(lista, d => d.total)], [m.l, w - m.r]);
  const y = d3.scaleBand(lista.map(d => d.nome), [m.t, h - m.b]).padding(0.25);
  const sel = selecao.item && selecao.item.dim === agrupar ? selecao.item.nome : null;

  svg.append("g")
    .attr("transform", `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(fmt).tickSize(-(h - m.t - m.b)))
    .call(g => {
      g.select(".domain").remove();
      g.selectAll(".tick line").attr("stroke", "currentColor").attr("stroke-opacity", 0.12);
      g.selectAll("text").attr("fill", "currentColor").attr("fill-opacity", 0.7);
    });

  const tip = document.createElement("div");
  tip.style.cssText = "position:absolute;pointer-events:none;display:none;z-index:5;background:rgba(20,24,30,.94);color:#fff;border-radius:8px;padding:8px 12px;font:12px/1.5 system-ui,sans-serif;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.3)";
  raiz.append(tip);
  const linhaTip = (rotulo, valor, cor) => {
    const l = document.createElement("div");
    l.append(rotulo + ": ");
    const b = document.createElement("b"); b.textContent = valor; if (cor) b.style.color = cor;
    l.append(b);
    return l;
  };
  const mostrar = (e, d) => {
    tip.replaceChildren();
    const t = document.createElement("div");
    t.style.cssText = "font-weight:700;color:#9cc9ff;margin-bottom:2px";
    t.textContent = d.nome;
    tip.append(t, linhaTip("Total filtrado", fmt(d.total)));
    if (haCorte) {
      tip.append(linhaTip("Atendido", fmt(d.atendido), "#9cc9ff"),
        linhaTip(`Cortado (${Math.round(100 * d.cortado / d.total)}%)`, fmt(d.cortado), "#FF8A7A"));
    }
    tip.style.display = "block";
    const [px, py] = d3.pointer(e, raiz);
    tip.style.left = (px + 14) + "px";
    tip.style.top = (py + 14) + "px";
  };

  const barras = svg.append("g").selectAll("g").data(lista).join("g")
    .style("cursor", "pointer")
    .attr("opacity", d => sel && d.nome !== sel ? 0.4 : 1)
    .on("click", (e, d) => atualizarSelecao({item: sel === d.nome ? null : {dim: agrupar, nome: d.nome}}))
    .on("mousemove", mostrar)
    .on("mouseleave", () => { tip.style.display = "none"; });

  barras.append("rect")
    .attr("x", m.l).attr("y", d => y(d.nome))
    .attr("width", d => Math.max(d.atendido > 0 ? 1 : 0, x(d.atendido) - m.l)).attr("height", y.bandwidth())
    .attr("rx", 3).attr("fill", COR_ATENDIDO);
  barras.filter(d => d.cortado > 1e-9).append("rect")
    .attr("x", d => x(d.atendido)).attr("y", d => y(d.nome))
    .attr("width", d => Math.max(1, x(d.total) - x(d.atendido))).attr("height", y.bandwidth())
    .attr("rx", 3).attr("fill", COR_CORTE);
  barras.append("text")
    .attr("x", m.l - 8).attr("y", d => y(d.nome) + y.bandwidth() / 2).attr("dy", "0.35em")
    .attr("text-anchor", "end").attr("fill", "currentColor")
    .attr("font-weight", d => d.nome === sel ? 700 : 400)
    .text(d => cortar(d.nome, Math.floor(m.l / 6.4)));
  barras.append("text")
    .attr("x", d => x(d.total) + 6).attr("y", d => y(d.nome) + y.bandwidth() / 2).attr("dy", "0.35em")
    .attr("fill", "currentColor").attr("fill-opacity", 0.8).attr("font-weight", 600)
    .text(d => fmt(d.total));

  return raiz;
}


// Altura comum dos gráficos de barras, linhas e dispersão: 480 px, menos quando a tela é baixa, para a seção caber na janela.
function _alturaGrafico(Generators){return(
Generators.observe(notificar => {
  const medir = () => {
    const h = typeof innerHeight === "number" ? innerHeight : 1080;
    notificar(Math.round(Math.max(280, Math.min(480, h - (h <= 820 ? 440 : 503)))));
  };
  medir();
  addEventListener("resize", medir);
  return () => removeEventListener("resize", medir);
})
)}

function _dividirLinhas(Inputs){return(
Inputs.radio(["Nenhum", "Tipo de unidade", "Grupo"], {label: "Dividir as linhas por", value: "Nenhum"})
)}

function _graficoLinhas(filtrar,dados,anos,filtros,dividirLinhas,d3,corTipo,fmtBRL,fmtInt,width,desenharLegenda,alturaGrafico)
{
  const rows = filtrar(dados);
  const anosV = anos.filter(a => filtros.anos.includes(a));
  const chave = dividirLinhas === "Tipo de unidade" ? d => d.tipo : dividirLinhas === "Grupo" ? d => d.grupo : d => "Total";
  const series = Array.from(new Set(rows.map(chave))).sort(d3.ascending);
  const cor = dividirLinhas === "Tipo de unidade" ? (s => corTipo[s])
    : dividirLinhas === "Grupo" ? d3.scaleOrdinal(series, ["#D55E00", "#56B4E9", "#CC79A7"])
    : (s => "#0072B2");
  const paineis = [
    {titulo: "Valor pedido (R$)", valor: d => d.preco ?? 0, fmt: fmtBRL},
    {titulo: "Itens solicitados (quantidade)", valor: d => d.qtd, fmt: fmtInt}
  ];

  const w = width, gap = 56;
  const m = {t: 40, r: 24, b: 30, l: 78};
  const ph = Math.max(70, Math.round((alturaGrafico - m.t - m.b - (paineis.length - 1) * gap) / paineis.length));   // altura total = a dos outros gráficos
  const h = m.t + paineis.length * ph + (paineis.length - 1) * gap + m.b;
  const svg = d3.create("svg")
    .attr("viewBox", [0, 0, w, h]).attr("width", w).attr("height", h)
    .style("max-width", "100%").style("font", "12px system-ui, sans-serif");

  if (!anosV.length || !rows.length) {
    svg.append("text").attr("x", 10).attr("y", 30).attr("fill", "currentColor").text("Nenhum pedido com os filtros atuais.");
    return svg.node();
  }
  if (series.length > 1) desenharLegenda(svg, series.map(s => ({nome: s, cor: cor(s)})), m.l, 16);

  const x = d3.scalePoint(anosV, [m.l, w - m.r]).padding(0.3);
  paineis.forEach((p, i) => {
    const oy = m.t + i * (ph + gap);
    const dadosS = series.map(s => ({
      nome: s,
      pontos: anosV.map(a => ({ano: a, v: d3.sum(rows.filter(d => d.ano === a && chave(d) === s), p.valor)}))
    }));
    const vmax = d3.max(dadosS, s => d3.max(s.pontos, q => q.v)) || 1;
    const y = d3.scaleLinear([0, vmax * 1.1], [oy + ph, oy]).nice(4);

    svg.append("text").attr("x", m.l - 70).attr("y", oy - 14).attr("fill", "currentColor").attr("font-weight", 650).attr("font-size", 13).text(p.titulo);
    svg.append("g").selectAll("g").data(y.ticks(4)).join("g").each(function (t) {
      const g = d3.select(this);
      g.append("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(t)).attr("y2", y(t)).attr("stroke", "currentColor").attr("stroke-opacity", 0.12);
      g.append("text").attr("x", m.l - 8).attr("y", y(t)).attr("dy", "0.35em").attr("text-anchor", "end").attr("fill", "currentColor").attr("fill-opacity", 0.7).text(p.fmt(t));
    });
    svg.append("g").selectAll("text").data(anosV).join("text")
      .attr("x", a => x(a)).attr("y", oy + ph + 18).attr("text-anchor", "middle").attr("fill", "currentColor").attr("fill-opacity", 0.8).text(a => a);

    const linha = d3.line().x(q => x(q.ano)).y(q => y(q.v));
    for (const s of dadosS) {
      svg.append("path").datum(s.pontos).attr("d", linha).attr("fill", "none")
        .attr("stroke", cor(s.nome)).attr("stroke-width", 2.2).attr("stroke-linejoin", "round").attr("stroke-linecap", "round");
      svg.append("g").selectAll("circle").data(s.pontos).join("circle")
        .attr("cx", q => x(q.ano)).attr("cy", q => y(q.v)).attr("r", 4.5)
        .attr("fill", cor(s.nome)).attr("stroke", "white").attr("stroke-width", 1.5)
        .append("title").text(q => `${s.nome === "Total" ? "" : s.nome + "\n"}${q.ano}: ${p.fmt(q.v)}`);
    }
  });
  return svg.node();
}


function _opScatter(Inputs,unidades){return(
Inputs.form({
  y: Inputs.radio(["Valor pedido total", "Custo médio por item"], {label: "Custo (eixo Y)", value: "Valor pedido total"}),
  escala: Inputs.radio(["Logarítmica", "Linear"], {label: "Escala", value: "Logarítmica"}),
  destacar: Inputs.select(["—", ...unidades], {label: "Destacar unidade"})
})
)}

function _graficoDispersao(filtrar,dados,d3,opScatter,width,desenharLegenda,tipos,corTipo,fmtBRL,fmtInt,selecao,atualizarSelecao,html,alturaGrafico)
{
  const rows = filtrar(dados, {ignorarUnidade: true});
  const lista = d3.rollups(rows, v => ({
      pedidos: d3.sum(v, d => d.peso),
      itens: d3.sum(v, d => d.qtd),
      valor: d3.sum(v, d => d.preco ?? 0),
      itensComPreco: d3.sum(v.filter(d => d.preco != null), d => d.qtd),
      tipo: v[0].tipo,
      sigla: v[0].sigla
    }), d => d.setor)
    .map(([setor, a]) => ({setor, ...a, custo: a.itensComPreco ? a.valor / a.itensComPreco : null}));
  const campoY = opScatter.y === "Valor pedido total" ? "valor" : "custo";
  const log = opScatter.escala === "Logarítmica";
  const pts = lista.filter(d => d.itens > 0 && d[campoY] > 0);

  const w = width, h = alturaGrafico, m = {t: 40, r: 36, b: 52, l: 84};
  const svg = d3.create("svg")
    .attr("viewBox", [0, 0, w, h]).attr("width", w).attr("height", h)
    .style("max-width", "100%").style("font", "12px system-ui, sans-serif");

  if (!pts.length) {
    svg.append("text").attr("x", 10).attr("y", 30).attr("fill", "currentColor").text("Nenhuma unidade com valor e itens nos filtros atuais.");
    return svg.node();
  }
  desenharLegenda(svg, tipos.map(t => ({nome: t, cor: corTipo[t]})), m.l, 16);

  const [x0, x1] = d3.extent(pts, d => d.itens), [y0, y1] = d3.extent(pts, d => d[campoY]);
  const x = log ? d3.scaleLog([x0 * 0.6, x1 * 1.7], [m.l, w - m.r]) : d3.scaleLinear([0, x1 * 1.08], [m.l, w - m.r]);
  const y = log ? d3.scaleLog([y0 * 0.55, y1 * 1.8], [h - m.b, m.t]) : d3.scaleLinear([0, y1 * 1.08], [h - m.b, m.t]);
  const ticksLog = sc => {
    const [a, b] = sc.domain(), out = [];
    for (let p = Math.floor(Math.log10(a)); p <= Math.ceil(Math.log10(b)); p++)
      for (const k of [1, 2, 5]) { const v = k * 10 ** p; if (v >= a && v <= b) out.push(v); }
    return out;
  };
  const tx = log ? ticksLog(x) : x.ticks(6), ty = log ? ticksLog(y) : y.ticks(6);

  for (const t of ty) {
    svg.append("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(t)).attr("y2", y(t)).attr("stroke", "currentColor").attr("stroke-opacity", 0.12);
    svg.append("text").attr("x", m.l - 8).attr("y", y(t)).attr("dy", "0.35em").attr("text-anchor", "end").attr("fill", "currentColor").attr("fill-opacity", 0.7).text(fmtBRL(t));
  }
  for (const t of tx) {
    svg.append("line").attr("x1", x(t)).attr("x2", x(t)).attr("y1", m.t).attr("y2", h - m.b).attr("stroke", "currentColor").attr("stroke-opacity", 0.12);
    svg.append("text").attr("x", x(t)).attr("y", h - m.b + 16).attr("text-anchor", "middle").attr("fill", "currentColor").attr("fill-opacity", 0.7).text(fmtInt(t));
  }
  svg.append("text").attr("x", (m.l + w - m.r) / 2).attr("y", h - 10).attr("text-anchor", "middle").attr("fill", "currentColor")
    .text("Itens solicitados" + (log ? " (escala logarítmica)" : ""));
  svg.append("text").attr("x", 6).attr("y", m.t - 14).attr("fill", "currentColor")
    .text((campoY === "valor" ? "Valor pedido total" : "Custo médio por item") + (log ? " (escala logarítmica)" : ""));

  const dest = opScatter.destacar === "—" ? null : opScatter.destacar;
  const ativos = new Set([selecao.unidade, dest].filter(Boolean));
  const r = d3.scaleSqrt(d3.extent(pts, d => d.pedidos), [5, 13]);
  const ordenados = [...pts].sort((a, b) => d3.descending(a.pedidos, b.pedidos));

  svg.append("g").selectAll("circle").data(ordenados).join("circle")
    .attr("cx", d => x(d.itens)).attr("cy", d => y(d[campoY])).attr("r", d => r(d.pedidos))
    .attr("fill", d => corTipo[d.tipo])
    .attr("fill-opacity", d => ativos.size && !ativos.has(d.setor) ? 0.3 : 0.9)
    .attr("stroke", d => ativos.has(d.setor) ? "currentColor" : "white")
    .attr("stroke-width", d => ativos.has(d.setor) ? 2.5 : 1.5)
    .style("cursor", "pointer")
    .on("click", (e, d) => atualizarSelecao({unidade: selecao.unidade === d.setor ? null : d.setor}))
    .append("title").text(d =>
      `${d.setor}\nTipo: ${d.tipo}\nPedidos: ${fmtInt(d.pedidos)}\nItens: ${fmtInt(d.itens)}\n` +
      `Valor pedido: ${fmtBRL(d.valor)}\nCusto médio por item: ${d.custo ? fmtBRL(d.custo) : "–"}`);

  const rotulados = new Set([...pts].sort((a, b) => d3.descending(a[campoY], b[campoY])).slice(0, 3).map(d => d.setor));
  for (const d of pts) {
    if (!rotulados.has(d.setor) && !ativos.has(d.setor)) continue;
    const vira = x(d.itens) + r(d.pedidos) + 12 + d.sigla.length * 7 > w - m.r;
    svg.append("text")
      .attr("x", vira ? x(d.itens) - r(d.pedidos) - 4 : x(d.itens) + r(d.pedidos) + 4)
      .attr("text-anchor", vira ? "end" : "start")
      .attr("y", y(d[campoY])).attr("dy", "0.35em")
      .attr("fill", "currentColor").attr("font-weight", 650).attr("pointer-events", "none")
      .attr("paint-order", "stroke").attr("stroke", "white").attr("stroke-width", 3)
      .text(d.sigla);
  }

  return html`<div>${svg.node()}<div style="font:12px system-ui,sans-serif;opacity:.75;max-width:760px">Cada ponto é uma unidade. Tamanho: número de pedidos. Unidades sem valor ou sem itens ficam fora do gráfico. Clique em um ponto para filtrar os outros gráficos.</div></div>`;
}


function _graficoTreemap(filtrar,dados,tipos,corTipo,d3,width,fmtInt,selecao,atualizarSelecao,cortar,html)
{
  // Medida: itens solicitados (soma de `qtd`), a mesma do mapa e do gráfico de linhas. Segue os filtros da página e a
  // seleção de solução/classe. A unidade selecionada não restringe os dados: é só destacada (como na dispersão e no mapa),
  // para que o clique em uma unidade filtre os outros gráficos sem esvaziar este.
  const rows = filtrar(dados, {ignorarUnidade: true});
  const porUnidade = d3.rollups(rows, v => ({itens: d3.sum(v, d => d.qtd), pedidos: d3.sum(v, d => d.peso), tipo: v[0].tipo, sigla: v[0].sigla}), d => d.setor)
    .map(([setor, a]) => ({setor, ...a}))
    .filter(d => d.itens > 0);

  // altura limitada pela altura da janela, para o treemap caber na tela junto com a legenda e a explicação
  const w = width, h = Math.round(Math.min(520, Math.max(340, w * 0.52, 0) , Math.max(340, (typeof innerHeight === "number" ? innerHeight : 1080) - 555)));
  const svg = d3.create("svg")
    .attr("viewBox", [0, 0, w, h]).attr("width", w).attr("height", h)
    .style("max-width", "100%").style("font", "12px system-ui, sans-serif")
    .attr("role", "img").attr("aria-label", "Treemap de itens solicitados por unidade da UFC");

  if (!porUnidade.length) {
    svg.append("text").attr("x", 10).attr("y", 30).attr("fill", "currentColor").text("Nenhum item com os filtros atuais.");
    return svg.node();
  }

  const raiz = d3.hierarchy({
    children: tipos.map(t => ({nome: t, children: porUnidade.filter(d => d.tipo === t)})).filter(g => g.children.length)
  }).sum(d => d.itens).sort((a, b) => d3.descending(a.value, b.value));
  const CAB = 20;   // faixa com o nome do tipo de unidade
  d3.treemap().size([w, h]).tile(d3.treemapSquarify.ratio(1.2))
    .paddingOuter(0).paddingInner(2)
    .paddingTop(d => d.depth === 1 ? CAB : 0)
    .round(true)(raiz);

  const total = raiz.value;
  const pct = v => (100 * v / total).toLocaleString("pt-BR", {maximumFractionDigits: v / total < 0.01 ? 1 : 0}) + "%";
  const sel = selecao.unidade;
  const luz = c => { const {r, g, b} = d3.rgb(c); const f = u => { u /= 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const textoSobre = c => (1.05 / (luz(c) + 0.05)) >= ((luz(c) + 0.05) / 0.06) ? "#fff" : "#1b1f24";   // o de maior contraste

  // cabeçalhos de tipo
  for (const g of raiz.children) {
    const gw = g.x1 - g.x0;
    svg.append("rect").attr("x", g.x0).attr("y", g.y0).attr("width", gw).attr("height", CAB - 2).attr("rx", 3)
      .attr("fill", corTipo[g.data.nome]).attr("fill-opacity", 0.16);
    svg.append("text").attr("x", g.x0 + 6).attr("y", g.y0 + (CAB - 2) / 2).attr("dy", "0.35em")
      .attr("fill", "currentColor").attr("font-weight", 650)
      .text(() => {
        const cab = Math.max(0, Math.floor((gw - 12) / 6.4));
        // do mais completo ao mais curto, o primeiro que cabe na largura do grupo
        const opcoes = [`${g.data.nome} · ${fmtInt(g.value)} (${pct(g.value)})`, `${g.data.nome} · ${pct(g.value)}`, g.data.nome];
        return opcoes.find(o => o.length <= cab) ?? cortar(g.data.nome, cab);
      });
  }

  const folhas = svg.append("g").selectAll("g").data(raiz.leaves()).join("g")
    .attr("transform", d => `translate(${d.x0},${d.y0})`)
    .style("cursor", "pointer")
    .attr("tabindex", 0).attr("role", "button")
    .attr("aria-pressed", d => String(d.data.setor === sel))
    .attr("aria-label", d => `${d.data.setor}: ${fmtInt(d.value)} itens`)
    .attr("opacity", d => sel && d.data.setor !== sel ? 0.4 : 1);
  const alternar = d => atualizarSelecao({unidade: selecao.unidade === d.data.setor ? null : d.data.setor});
  folhas.on("click", (e, d) => alternar(d))
    .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(d); } });

  folhas.append("rect")
    .attr("width", d => Math.max(0, d.x1 - d.x0)).attr("height", d => Math.max(0, d.y1 - d.y0))
    .attr("rx", 3).attr("fill", d => corTipo[d.data.tipo])
    .attr("stroke", d => d.data.setor === sel ? "currentColor" : "white")
    .attr("stroke-width", d => d.data.setor === sel ? 2.5 : 1);

  folhas.each(function (d) {
    const g = d3.select(this), tw = d.x1 - d.x0, th = d.y1 - d.y0, cor = textoSobre(corTipo[d.data.tipo]);
    const maxCh = Math.floor((tw - 10) / 7.9);       // sigla em negrito e maiúsculas
    if (maxCh < 3 || th < 18) return;                          // não cabe nem a sigla
    g.append("text").attr("x", 5).attr("y", 14).attr("fill", cor).attr("font-weight", 700).attr("pointer-events", "none")
      .text(cortar(d.data.sigla, maxCh));
    const cabe = Math.floor((tw - 10) / 6.6);
    const valor = [`${fmtInt(d.value)} itens`, fmtInt(d.value)].find(t => t.length <= cabe);   // sem cortar a palavra no meio
    if (th >= 34 && valor)
      g.append("text").attr("x", 5).attr("y", 29).attr("fill", cor).attr("fill-opacity", 0.92).attr("pointer-events", "none")
        .text(valor);
    if (th >= 48 && tw >= 70)
      g.append("text").attr("x", 5).attr("y", 43).attr("fill", cor).attr("fill-opacity", 0.8).attr("pointer-events", "none")
        .text(pct(d.value));
  });

  folhas.append("title").text(d =>
    `${d.data.setor}\nTipo: ${d.data.tipo}\nItens: ${fmtInt(d.value)} (${pct(d.value)} do total filtrado)\nPedidos: ${fmtInt(d.data.pedidos)}`);

  const nota = sel && !porUnidade.some(d => d.setor === sel)
    ? ` A unidade selecionada (${sel}) não tem itens com os filtros atuais.` : "";
  return html`<div>${svg.node()}<div style="font:12px system-ui,sans-serif;opacity:.75;max-width:760px">Cada retângulo é uma unidade, com área proporcional aos itens solicitados (soma das quantidades) e cor pelo tipo de unidade. Segue os filtros e a seleção de solução ou classe dos outros gráficos. Clique em uma unidade para filtrar os demais gráficos por ela; clique de novo para remover.${nota}</div></div>`;
}


function _tituloMapa(md){return(
md`## Onde ficam as unidades da UFC
Cada marcador aponta o município de um campus ou unidade, e o número dentro dele diz quantas unidades há ali. A cor mostra quantos **itens** foram solicitados (soma das quantidades), seguindo os filtros e as seleções dos outros gráficos. **Clique em Fortaleza** para trocar para o mapa de bairros e ver em qual campus e bairro fica cada unidade da capital. Clicar em uma unidade do painel filtra os demais gráficos por ela.`
)}

function _geoMunicipios(FileAttachment){return(
FileAttachment("geojs-23-mun.json").json()
)}

function _geoBairros(FileAttachment){return(
FileAttachment("bairros.geojson").json()
)}

function _unidadesUFC(FileAttachment){return(
// Campi e unidades da UFC (geojsons/unidades_ufc.json). Cada unidade traz municipio_id (código IBGE,
// casa com geojs-23-mun.json), bairro (só Fortaleza, casa com bairros.geojson) e nome (casa com o setor dos pedidos).
FileAttachment("unidades_ufc.json").json().then(j => j.unidades)
)}

function _mapaUFC(d3,html,geoMunicipios,geoBairros,unidadesUFC,dados,corTipo,width,filtrar,fmtInt,estadoMapa,selecao,atualizarSelecao,filtros,cortar,corte)
{
  const FOR = "2304400", PIN = "#24292f", SEM_ITENS = "#d5d9e0", CINZA = "#8a8f98", SEM_BASE = "Fora da base de pedidos";
  const nomesMun = {"2306306": "Itapajé"}; // o geojson traz a grafia antiga "Itapagé"
  const titulo = s => s.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
  const cor = tipo => corTipo[tipo] ?? CINZA;
  const ordemTipo = ["Unidade Administrativa", "Unidade acadêmica", "Campus do interior", SEM_BASE];

  // d3-geo espera anéis em sentido horário; reverte os polígonos que chegam no sentido inverso.
  const corrigir = fc => ({
    type: "FeatureCollection",
    features: fc.features.map(f => d3.geoArea(f) > 2 * Math.PI
      ? {...f, geometry: {...f.geometry, coordinates: f.geometry.coordinates.map(r => r.slice().reverse())}}
      : f)
  });
  const mun = corrigir(geoMunicipios), bair = corrigir(geoBairros);

  const tipoDe = new Map(dados.map(d => [d.setor, d.tipo]));
  const unidades = unidadesUFC.map(x => ({...x, tipo: tipoDe.get(x.nome) ?? SEM_BASE}));
  const locais = unidades.filter(x => x.municipio_id);
  const semLocal = unidades.filter(x => !x.municipio_id);

  // Medida do mapa: itens solicitados (soma de `qtd`), a mesma do gráfico "Itens solicitados" das outras visualizações.
  // Já vem com os filtros da página (anos, tipo, grupo...) e com a seleção de solução/classe. A unidade selecionada
  // não restringe os dados: ela só é destacada, como no gráfico de dispersão, para manter o contexto das demais.
  const itens = d3.rollup(filtrar(dados, {ignorarUnidade: true}), v => d3.sum(v, d => d.qtd), d => d.setor);
  const itensDe = us => d3.sum(us, x => itens.get(x.nome) ?? 0);
  const txtItens = n => `${fmtInt(n)} ${n === 1 ? "item" : "itens"}`;
  const txtUnidades = n => `${n} ${n === 1 ? "unidade" : "unidades"}`;
  const unidadeSel = selecao.unidade;                                   // clique em qualquer gráfico ou no painel do mapa
  const contemSel = d => !!unidadeSel && d.us.some(x => x.nome === unidadeSel);
  const resumoFiltros = () => {
    const anos = [...filtros.anos].sort(d3.ascending);
    const faixa = anos.length > 2 && anos.every((a, i) => i === 0 || a === anos[i - 1] + 1) ? `${anos[0]}–${anos[anos.length - 1]}` : anos.join(", ");
    const f = [`anos ${anos.length ? faixa : "nenhum"}`];
    if (filtros.tipo !== "Todos") f.push(`tipo: ${filtros.tipo}`);
    if (filtros.unidade !== "Todas") f.push(`unidade: ${filtros.unidade}`);
    if (filtros.grupo !== "Todos") f.push(`grupo: ${filtros.grupo}`);
    if (filtros.atipico) f.push("sem o pedido atípico");
    if (filtros.duplicata) f.push("sem possíveis duplicatas");
    if (corte.percentual > 0) f.push(`corte simulado de ${corte.percentual}% (${corte.criterio.toLowerCase()})`);
    if (selecao.item) f.push(`${selecao.item.dim.toLowerCase()}: ${cortar(selecao.item.nome, 40)}`);
    return f.join(" · ");
  };

  // ---- geometria
  const duas = width >= 880;
  const W = Math.round(duas ? Math.min(620, Math.max(420, width * 0.5)) : Math.min(width, 620));
  const projecao = d3.geoMercator().fitWidth(W, mun);
  const caminho = d3.geoPath(projecao);
  const H = Math.ceil(caminho.bounds(mun)[1][1]) + 2;

  const munPorId = new Map(mun.features.map(f => [f.properties.id, f]));
  const bairroPorNome = new Map(bair.features.map(f => [f.properties.bairro, f]));
  const nomeMun = f => nomesMun[f.properties.id] ?? f.properties.name;

  const [[bx0, by0], [bx1, by1]] = caminho.bounds(munPorId.get(FOR));
  const kFor = 0.86 * Math.min(W / (bx1 - bx0), H / (by1 - by0));
  const cFor = [(bx0 + bx1) / 2, (by0 + by1) / 2];

  // ---- marcadores: um por município (nível Ceará) e um por bairro (nível Fortaleza)
  const pinsCeara = Array.from(d3.group(locais, x => x.municipio_id), ([id, us]) => {
    const [x, y] = caminho.centroid(munPorId.get(id));
    return {key: "m" + id, nome: nomeMun(munPorId.get(id)), x, y, us, nivel: 0, id, valor: itensDe(us)};
  });
  const pinsFor = Array.from(d3.group(locais.filter(x => x.municipio_id === FOR), x => x.bairro), ([b, us]) => {
    const [x, y] = caminho.centroid(bairroPorNome.get(b));
    // campus do bairro (o mais frequente entre as unidades); bairros sem campus, como o do Labomar, usam o nome do bairro
    const campus = d3.greatest(d3.rollups(us.filter(x => x.campus), v => v.length, x => x.campus), d => d[1])?.[0] ?? null;
    return {key: "b" + b, nome: campus ?? titulo(b), campus, bairro: titulo(b), x, y, us, nivel: 1, id: b, valor: itensDe(us)};
  });
  const todosPins = [...pinsCeara, ...pinsFor];
  const comUnidades = new Set(pinsCeara.map(p => p.id));
  const bairrosComUnidades = new Set(pinsFor.map(p => p.id));

  // escala de azul pela quantidade de itens solicitados. Raiz quadrada: ao lado de Fortaleza, os campi do interior
  // ficariam todos quase brancos numa escala linear. Cada nível (Ceará, bairros) tem a sua escala.
  const tom = t => d3.interpolateBlues(0.12 + 0.83 * t);
  const escalar = lista => {
    const max = d3.max(lista, q => q.valor) || 0;
    return {max, cor: v => v > 0 ? tom(Math.sqrt(v / max)) : SEM_ITENS};
  };
  const escalas = [escalar(pinsCeara), escalar(pinsFor)];
  const valorMun = new Map(pinsCeara.map(q => [q.id, q.valor]));
  const valorBairro = new Map(pinsFor.map(q => [q.id, q.valor]));

  // Rótulo de cada marcador: tenta à direita, à esquerda, abaixo e acima, e fica com a primeira posição que
  // não cobre outro marcador nem outro rótulo (calculado na posição final de cada nível). Sem espaço: só ao selecionar.
  const posicionarRotulos = (lista, T1) => {
    const tela = q => [T1.k * q.x + T1.x, T1.k * q.y + T1.y];
    const caixaPin = q => { const [x, y] = tela(q); return [x - 13, y - 35, x + 13, y]; };
    const cruza = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const colocados = [];
    for (const q of [...lista].sort((a, b) => d3.descending(a.valor, b.valor))) {
      const [x, y] = tela(q);
      const w = q.nome.length * 7 + 6;
      const candidatos = [
        {dx: 16, dy: -21, anchor: "start", box: [x + 16, y - 28, x + 16 + w, y - 14]},
        {dx: -16, dy: -21, anchor: "end", box: [x - 16 - w, y - 28, x - 16, y - 14]},
        {dx: 0, dy: 14, anchor: "middle", box: [x - w / 2, y + 7, x + w / 2, y + 21]},
        {dx: 0, dy: -45, anchor: "middle", box: [x - w / 2, y - 52, x + w / 2, y - 38]}
      ];
      q.lab = candidatos.find(c => c.box[0] >= 0 && c.box[2] <= W && c.box[1] >= 0 && c.box[3] <= H
        && !lista.some(o => o !== q && cruza(c.box, caixaPin(o)))
        && !colocados.some(b => cruza(c.box, b))) ?? null;
      if (q.lab) colocados.push(q.lab.box);
    }
  };
  posicionarRotulos(pinsCeara, {k: 1, x: 0, y: 0});
  posicionarRotulos(pinsFor, {k: kFor, x: W / 2 - kFor * cFor[0], y: H / 2 - kFor * cFor[1]});

  // ---- estado
  // O estado vive em `estadoMapa` para sobreviver quando um filtro refaz o mapa.
  let p = estadoMapa.nivel;         // 0 = mapa do Ceará, 1 = mapa de Fortaleza
  let alvo = estadoMapa.nivel;
  let selecionado = estadoMapa.selecionado;  // chave do marcador
  const T = () => {
    const k = Math.exp(Math.log(kFor) * p);
    const cx = W / 2 + (cFor[0] - W / 2) * p, cy = H / 2 + (cFor[1] - H / 2) * p;
    return {k, x: W / 2 - k * cx, y: H / 2 - k * cy};
  };
  const suave = t => Math.min(1, Math.max(0, t));

  // ---- estrutura HTML
  const uid = "ufcmapa" + Math.random().toString(36).slice(2, 8);
  const raiz = html`<div class="${uid}" style="font:13px system-ui,sans-serif;position:relative">
    <style>
      .${uid} button{font:inherit;cursor:pointer}
      .${uid} .nav{display:flex;gap:6px;align-items:center;min-height:28px;margin-bottom:6px}
      .${uid} .nav button{border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;border-radius:999px;padding:2px 10px}
      .${uid} .nav button[disabled]{cursor:default;border-color:transparent;font-weight:650}
      .${uid} .grade{display:grid;gap:16px;grid-template-columns:${duas ? W + "px minmax(280px,1fr)" : "1fr"}}
      .${uid} .mu{cursor:default;transition:fill-opacity .15s}
      .${uid} .mu.tem{cursor:pointer}
      .${uid} .mu.tem:hover{stroke-opacity:1;stroke-width:1.8px}
      .${uid} .ba.tem{cursor:pointer}
      .${uid} .ba.tem:hover{stroke-opacity:1;stroke-width:1.8px}
      .${uid} .pin{cursor:pointer;outline:none}
      .${uid} .pin:focus-visible .gota,.${uid} .pin:hover .gota{stroke:currentColor;stroke-width:2}
      .${uid} .painel{max-height:${duas ? H : 440}px;overflow:auto;padding-right:4px}
      .${uid} .painel h3{margin:0 0 4px;font-size:15px}
      .${uid} .painel ul{list-style:none;margin:6px 0 0;padding:0}
      .${uid} .painel li{padding:6px 0;border-top:1px solid rgba(128,128,128,.2)}
      .${uid} .painel li.btn{cursor:pointer;display:flex;justify-content:space-between;gap:8px}
      .${uid} .painel li.sel{cursor:pointer}
      .${uid} .painel li.sel:hover{background:rgba(28,92,171,.08)}
      .${uid} .painel li.sel.on{background:rgba(242,169,0,.2);box-shadow:inset 3px 0 0 #f2a900}
      .${uid} .painel li.btn:hover{background:rgba(28,92,171,.08)}
      .${uid} .dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px}
      .${uid} small{opacity:.72;display:block;margin-left:15px}
      .${uid} .tag{display:inline-block;margin-left:6px;padding:0 6px;border-radius:999px;border:1px solid rgba(128,128,128,.45);font-size:11px;opacity:.85}
      .${uid} .dica{opacity:.72;margin:6px 0 0}
      .${uid} .escala{margin-top:8px}
      .${uid} .escala .dica{max-width:360px;font-size:12px}
      .${uid} .legenda{display:flex;flex-wrap:wrap;gap:4px 14px;margin:8px 0 0;font-size:12px}
      .${uid} .tip{position:absolute;pointer-events:none;background:rgba(20,24,30,.92);color:#fff;border-radius:6px;padding:4px 8px;font-size:12px;display:none;z-index:5;white-space:nowrap}
    </style>
    <div class="nav"></div>
    <div class="grade"><div class="caixa" style="position:relative"></div><div class="painel" aria-live="polite"></div></div>
    <div class="rodape"></div>
    <div class="tip"></div>
  </div>`;
  const nav = raiz.querySelector(".nav"), caixa = raiz.querySelector(".caixa"),
        painel = raiz.querySelector(".painel"), rodape = raiz.querySelector(".rodape"), tip = raiz.querySelector(".tip");

  const svg = d3.create("svg")
    .attr("viewBox", [0, 0, W, H]).attr("width", W).attr("height", H)
    .style("max-width", "100%").style("height", "auto").style("display", "block").style("overflow", "hidden")
    .attr("role", "img").attr("aria-label", "Mapa do Ceará com as unidades da UFC");
  caixa.append(svg.node());
  const escalaEl = document.createElement("div");
  escalaEl.className = "escala";
  caixa.append(escalaEl);

  const gMapa = svg.append("g");
  const gMun = gMapa.append("g");
  const gBairros = gMapa.append("g").attr("opacity", 0).attr("pointer-events", "none");
  const gPins = svg.append("g");

  const borda = sel => sel.attr("stroke", "currentColor").style("vector-effect", "non-scaling-stroke");

  const caminhosMun = gMun.selectAll("path").data(mun.features).join("path")
    .attr("class", f => "mu" + (comUnidades.has(f.properties.id) ? " tem" : ""))
    .attr("d", caminho)
    .attr("fill", f => comUnidades.has(f.properties.id) ? escalas[0].cor(valorMun.get(f.properties.id)) : "currentColor")
    .attr("fill-opacity", f => comUnidades.has(f.properties.id) ? 1 : 0.06)
    .call(borda).attr("stroke-opacity", 0.3).attr("stroke-width", 0.6);

  const caminhosBairro = gBairros.selectAll("path").data(bair.features).join("path")
    .attr("class", f => "ba" + (bairrosComUnidades.has(f.properties.bairro) ? " tem" : ""))
    .attr("d", caminho)
    .attr("fill", f => bairrosComUnidades.has(f.properties.bairro) ? escalas[1].cor(valorBairro.get(f.properties.bairro)) : "currentColor")
    .attr("fill-opacity", f => bairrosComUnidades.has(f.properties.bairro) ? 1 : 0.05)
    .call(borda).attr("stroke-opacity", 0.4).attr("stroke-width", 0.6);

  // gota com a ponta em (0,0)
  const GOTA = "M0,0 C-3,-7 -12,-12 -12,-21 A12,12 0 1,1 12,-21 C12,-12 3,-7 0,0 Z";
  const pinsSel = gPins.selectAll("g.pin").data(todosPins, d => d.key).join("g")
    .attr("class", "pin").attr("tabindex", 0).attr("role", "button")
    .attr("aria-label", d => `${d.nome}: ${txtUnidades(d.us.length)}, ${txtItens(d.valor)}`);
  pinsSel.append("path").attr("class", "gota").attr("d", GOTA).attr("fill", PIN).attr("stroke", "white").attr("stroke-width", 1.5);
  pinsSel.append("circle").attr("cy", -21).attr("r", 8).attr("fill", "white").attr("pointer-events", "none");
  pinsSel.append("text").attr("y", -21).attr("dy", "0.35em").attr("text-anchor", "middle")
    .attr("fill", PIN).attr("font-weight", 700).attr("font-size", 11).attr("pointer-events", "none").text(d => d.us.length);
  pinsSel.append("text").attr("class", "rot").attr("dy", "0.35em")
    .attr("x", d => d.lab ? d.lab.dx : 16).attr("y", d => d.lab ? d.lab.dy : -21)
    .attr("text-anchor", d => d.lab ? d.lab.anchor : "start")
    .attr("fill", "currentColor").attr("font-weight", 650).attr("pointer-events", "none")
    .attr("paint-order", "stroke").attr("stroke", "white").attr("stroke-width", 3).attr("stroke-linejoin", "round")
    .text(d => d.nome);

  // ---- tooltip
  const mostrarTip = (evento, texto) => {
    const [x, y] = d3.pointer(evento, raiz);
    tip.textContent = texto;
    tip.style.display = "block";
    tip.style.left = (x + 12) + "px";
    tip.style.top = (y + 14) + "px";
  };
  const esconderTip = () => { tip.style.display = "none"; };

  // ---- painel lateral
  const chip = (tipo, texto) => {
    const s = document.createElement("span");
    const d = document.createElement("span");
    d.className = "dot"; d.style.background = cor(tipo);
    s.append(d, texto ?? tipo);
    return s;
  };
  const itemUnidade = x => {
    const li = document.createElement("li");
    if (x.tipo !== SEM_BASE) {
      const n = document.createElement("span");
      n.style.cssText = "float:right;font-weight:650;margin-left:8px";
      n.textContent = txtItens(itens.get(x.nome) ?? 0);
      li.append(n);
    }
    const b = document.createElement("b"); b.textContent = x.sigla;
    li.append(chip(x.tipo, ""), b, " · " + x.nome);
    if (x.tipo !== SEM_BASE) {   // unidades fora da base não têm o que filtrar
      const marcada = unidadeSel === x.nome;
      const alternar = () => atualizarSelecao({unidade: marcada ? null : x.nome});
      li.className = "sel"; li.tabIndex = 0; li.setAttribute("role", "button"); li.setAttribute("aria-pressed", String(marcada));
      li.title = marcada ? "Clique para remover o filtro por esta unidade" : "Clique para filtrar os outros gráficos por esta unidade";
      if (marcada) li.classList.add("on");
      li.onclick = alternar;
      li.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(); } };
    }
    if (x.localizacao === "estimada") {
      const t = document.createElement("span"); t.className = "tag"; t.textContent = "local aproximado";
      t.title = "O endereço exato não foi confirmado em fonte oficial da UFC; o local foi inferido de fontes indiretas.";
      li.append(t);
    }
    if (x.tipo === SEM_BASE) {
      const t = document.createElement("span"); t.className = "tag"; t.textContent = "fora da base de pedidos";
      li.append(t);
    }
    const s = document.createElement("small"); s.textContent = x.endereco;
    li.append(s);
    return li;
  };
  const linhaResumo = (q, onClick) => {
    const li = document.createElement("li");
    li.className = "btn"; li.tabIndex = 0; li.setAttribute("role", "button");
    const esq = document.createElement("div");
    const cubo = document.createElement("span");
    cubo.className = "dot"; cubo.style.borderRadius = "2px"; cubo.style.background = escalas[q.nivel].cor(q.valor);
    cubo.style.outline = "1px solid rgba(128,128,128,.4)";
    const sm = document.createElement("small"); sm.textContent = txtUnidades(q.us.length) + (q.campus ? ` · Bairro ${q.bairro}` : "");
    esq.append(cubo, q.nome, sm);
    const c = document.createElement("b"); c.textContent = txtItens(q.valor); c.style.whiteSpace = "nowrap";
    li.append(esq, c);
    li.onclick = onClick;
    li.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } };
    return li;
  };
  const legenda = () => {
    const l = document.createElement("div"); l.className = "legenda";
    const usados = new Set(locais.map(x => x.tipo));
    for (const t of ordemTipo) if (usados.has(t)) l.append(chip(t));
    return l;
  };

  const desenharPainel = () => {
    painel.replaceChildren();
    const pin = todosPins.find(q => q.key === selecionado);
    const h = document.createElement("h3");
    const ul = document.createElement("ul");
    if (pin) {
      // em Fortaleza o título é o campus ("Campus do Pici"); sem campus, o bairro ("Bairro Meireles")
      h.textContent = pin.nivel === 1 ? (pin.campus ?? "Bairro " + pin.bairro) : pin.nome;
      const sub = document.createElement("div");
      sub.style.opacity = 0.75;
      sub.textContent = `${txtUnidades(pin.us.length)} · ${txtItens(pin.valor)}`
        + (pin.nivel === 1 ? (pin.campus ? ` · Bairro ${pin.bairro}, Fortaleza` : " · Fortaleza") : "");
      const voltar = document.createElement("button");
      voltar.type = "button"; voltar.textContent = "← ver todos";
      voltar.style.cssText = "margin-top:6px;border:0;background:none;color:inherit;text-decoration:underline;padding:0";
      voltar.onclick = () => selecionar(null);
      const ord = [...pin.us].sort((a, b) => d3.descending(itens.get(a.nome) ?? 0, itens.get(b.nome) ?? 0) || d3.ascending(a.sigla, b.sigla));
      for (const x of ord) ul.append(itemUnidade(x));
      const dica = document.createElement("p"); dica.className = "dica";
      dica.textContent = "Clique em uma unidade para filtrar os outros gráficos por ela.";
      painel.append(h, sub, voltar, ul, dica, legenda());
      return;
    }
    const lista = alvo === 1 ? pinsFor : pinsCeara;
    h.textContent = alvo === 1 ? "Fortaleza, por campus" : "Ceará, por município";
    const total = lista.reduce((s, q) => s + q.us.length, 0);
    const sub = document.createElement("div");
    sub.style.opacity = 0.75;
    sub.textContent = `${txtUnidades(total)} em ${lista.length} ${alvo === 1 ? "locais" : "municípios"} · ${txtItens(d3.sum(lista, q => q.valor))}`;
    for (const q of [...lista].sort((a, b) => d3.descending(a.valor, b.valor) || d3.descending(a.us.length, b.us.length) || d3.ascending(a.nome, b.nome)))
      ul.append(linhaResumo(q, () => q.id === FOR && q.nivel === 0 ? ir(1) : selecionar(q.key)));
    const dica = document.createElement("p"); dica.className = "dica";
    dica.textContent = alvo === 1
      ? "Clique em um marcador ou em uma área destacada para listar as unidades."
      : "Clique em um marcador para listar as unidades. Clique em Fortaleza para ver os campi da capital.";
    painel.append(h, sub, ul, dica, legenda());
  };

  // ---- legenda da escala de cores
  const desenharEscala = () => {
    escalaEl.replaceChildren();
    const {max} = escalas[alvo];
    const w = Math.min(W, 360), x0 = 6, bw = w - 12, h = 74;
    const s = d3.create("svg").attr("viewBox", [0, 0, w, h]).attr("width", w).attr("height", h)
      .style("max-width", "100%").style("height", "auto").style("display", "block").style("font", "11px system-ui, sans-serif")
      .attr("role", "img").attr("aria-label", "Legenda: quanto mais escuro o azul, mais itens solicitados");
    s.append("text").attr("x", x0).attr("y", 11).attr("fill", "currentColor").attr("font-weight", 650)
      .text(`Itens solicitados por ${alvo === 1 ? "campus" : "município"}`);

    if (max > 0) {
      const gid = uid + "g" + alvo;
      const grad = s.append("defs").append("linearGradient").attr("id", gid);
      for (let i = 0; i <= 10; i++) grad.append("stop").attr("offset", i * 10 + "%").attr("stop-color", tom(i / 10));
      s.append("rect").attr("x", x0).attr("y", 18).attr("width", bw).attr("height", 12).attr("rx", 2)
        .attr("fill", `url(#${gid})`).attr("stroke", "currentColor").attr("stroke-opacity", 0.3);
      // posições igualmente espaçadas na barra; como a escala é raiz quadrada, o valor em t é max * t²
      const rotulos = [0, 0.25, 0.5, 0.75, 1].map(t => ({t, v: Math.round(max * t * t)}))
        .filter((d, i, a) => i === 0 || d.v !== a[i - 1].v);
      for (const {t, v} of rotulos) {
        const x = x0 + bw * t;
        s.append("line").attr("x1", x).attr("x2", x).attr("y1", 30).attr("y2", 35).attr("stroke", "currentColor").attr("stroke-opacity", 0.5);
        s.append("text").attr("x", x).attr("y", 46).attr("fill", "currentColor").attr("fill-opacity", 0.8)
          .attr("text-anchor", t === 0 ? "start" : t === 1 ? "end" : "middle").text(fmtInt(v));
      }
    } else {
      s.append("text").attr("x", x0).attr("y", 30).attr("fill", "currentColor").attr("fill-opacity", 0.8)
        .text("Nenhum item com os filtros atuais.");
    }
    s.append("rect").attr("x", x0).attr("y", 54).attr("width", 12).attr("height", 12).attr("rx", 2)
      .attr("fill", SEM_ITENS).attr("stroke", "currentColor").attr("stroke-opacity", 0.3);
    s.append("text").attr("x", x0 + 17).attr("y", 64).attr("fill", "currentColor").text("sem itens (ou fora da base de pedidos)");
    escalaEl.append(s.node());

    const medida = document.createElement("div"); medida.className = "dica";
    const m1 = document.createElement("b"); m1.textContent = "Medida: ";
    const m2 = document.createElement("b"); m2.textContent = " Filtros ativos: ";
    medida.append(m1, "itens solicitados (soma das quantidades pedidas).", document.createElement("br"), m2, resumoFiltros() + ".");
    if (unidadeSel) {
      medida.append(document.createElement("br"));
      const m3 = document.createElement("b"); m3.textContent = "Unidade em destaque: ";
      medida.append(m3, unidadeSel + " (anel âmbar no marcador).");
    }
  };

  const desenharNav = () => {
    nav.replaceChildren();
    const a = document.createElement("button");
    a.type = "button"; a.textContent = "Ceará"; a.disabled = alvo === 0;
    a.onclick = () => ir(0);
    nav.append(a);
    const med = document.createElement("span");
    med.style.cssText = "margin-left:auto;opacity:.75;font-size:12px";
    med.textContent = "Cor: itens solicitados";
    if (alvo === 1) {
      const sep = document.createElement("span"); sep.textContent = "›"; sep.style.opacity = 0.6;
      const b = document.createElement("button"); b.type = "button"; b.textContent = "Fortaleza"; b.disabled = true;
      nav.append(sep, b);
    }
    nav.append(med);
  };

  // ---- rodapé: unidades sem local e fontes
  {
    const nota = document.createElement("div");
    nota.className = "dica";
    nota.style.maxWidth = "760px";
    const doDataset = locais.filter(x => x.tipo !== SEM_BASE).length;
    nota.append(`${locais.length} unidades no mapa (${doDataset} delas com pedidos na base). `);
    rodape.append(nota);
  }

  // ---- ações
  const aplicar = () => {
    const t = T();
    gMapa.attr("transform", `translate(${t.x},${t.y}) scale(${t.k})`);
    const q = suave(p);
    gBairros.attr("opacity", suave(q * 1.4 - 0.2));
    caminhosMun.attr("opacity", f => f.properties.id === FOR ? 1 - q : 1 - 0.7 * q);
    gBairros.attr("pointer-events", alvo === 1 ? "auto" : "none");
    pinsSel.attr("transform", d => `translate(${t.k * d.x + t.x},${t.k * d.y + t.y})`)
      .attr("opacity", d => d.nivel === 0 ? suave(1 - 2 * q) : suave(2 * q - 1))
      .style("display", d => (d.nivel === 0 ? q < 0.5 : q > 0.5) ? null : "none")
      .style("pointer-events", d => d.nivel === alvo ? "auto" : "none");
    pinsSel.select(".rot").style("display", d => d.lab || d.key === selecionado ? null : "none");
    pinsSel.select(".gota").attr("transform", d => d.key === selecionado ? "scale(1.18)" : null)
      .attr("stroke", d => contemSel(d) ? "#f2a900" : "white").attr("stroke-width", d => contemSel(d) ? 3.5 : 1.5);
    pinsSel.filter(d => d.key === selecionado).raise();
  };

  const selecionar = chave => {
    selecionado = chave;
    estadoMapa.selecionado = chave;
    desenharPainel();
    aplicar();
  };

  const ir = destino => {
    if (destino === alvo && p === destino) return;
    alvo = destino;
    selecionado = null;
    estadoMapa.nivel = destino;
    estadoMapa.selecionado = null;
    esconderTip();
    desenharNav();
    desenharEscala();
    desenharPainel();
    const p0 = p;
    svg.interrupt().transition().duration(900).ease(d3.easeCubicInOut)
      .tween("zoom", () => t => { p = p0 + (destino - p0) * t; aplicar(); });
  };

  pinsSel
    .on("click", (e, d) => d.nivel === 0 && d.id === FOR ? ir(1) : selecionar(d.key === selecionado ? null : d.key))
    .on("keydown", (e, d) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); d.nivel === 0 && d.id === FOR ? ir(1) : selecionar(d.key); }
    })
    .on("mousemove", (e, d) => mostrarTip(e, `${d.nome}: ${txtUnidades(d.us.length)} · ${txtItens(d.valor)}`))
    .on("mouseleave", esconderTip)
    .on("mouseenter", function () { d3.select(this).raise(); });

  caminhosMun
    .on("click", (e, f) => {
      if (alvo !== 0 || !comUnidades.has(f.properties.id)) return;
      f.properties.id === FOR ? ir(1) : selecionar("m" + f.properties.id);
    })
    .on("mousemove", (e, f) => {
      // sem tooltip em município sem unidade ou campus
      if (alvo !== 0 || !comUnidades.has(f.properties.id)) return esconderTip();
      mostrarTip(e, `${nomeMun(f)}: ${txtItens(valorMun.get(f.properties.id))}` + (f.properties.id === FOR ? " (clique para ver os campi)" : ""));
    })
    .on("mouseleave", esconderTip);

  caminhosBairro
    .on("click", (e, f) => { if (bairrosComUnidades.has(f.properties.bairro)) selecionar("b" + f.properties.bairro); })
    .on("mousemove", (e, f) => {
      // sem tooltip em bairro sem unidade ou campus
      const pin = pinsFor.find(q => q.id === f.properties.bairro);
      if (!pin) return esconderTip();
      mostrarTip(e, `${pin.campus ? `${pin.campus} (bairro ${pin.bairro})` : pin.nome}: ${txtUnidades(pin.us.length)} · ${txtItens(pin.valor)}`);
    })
    .on("mouseleave", esconderTip);

  raiz.addEventListener("keydown", e => { if (e.key === "Escape" && alvo === 1) ir(0); });

  desenharNav();
  desenharEscala();
  desenharPainel();
  aplicar();
  const rolagem = estadoMapa.rolagem ?? 0;
  painel.addEventListener("scroll", () => { estadoMapa.rolagem = painel.scrollTop; });
  if (rolagem) requestAnimationFrame(() => { painel.scrollTop = rolagem; });
  return raiz;
}


export default function define(runtime, observer) {
  const main = runtime.module();
  const fileAttachments = new Map([
    ["pedidos_ufc_limpo.csv", {url: new URL("../dados/pedidos_ufc_limpo.csv", import.meta.url).href, mimeType: "text/csv"}],
    ["geojs-23-mun.json", {url: new URL("../geojsons/geojs-23-mun.json", import.meta.url).href, mimeType: "application/json"}],
    ["bairros.geojson", {url: new URL("../geojsons/bairros.geojson", import.meta.url).href, mimeType: "application/geo+json"}],
    ["unidades_ufc.json", {url: new URL("../geojsons/unidades_ufc.json", import.meta.url).href, mimeType: "application/json"}]
  ]);
  main.builtin("FileAttachment", runtime.fileAttachments(name => fileAttachments.get(name)));
  main.variable(observer()).define(["md"], _1);
  main.variable(observer("raw")).define("raw", ["FileAttachment"], _raw);
  main.variable(observer("isTrue")).define("isTrue", _isTrue);
  main.variable(observer("dados")).define("dados", ["raw","isTrue"], _dados);
  main.variable(observer("anos")).define("anos", ["dados","d3"], _anos);
  main.variable(observer("tipos")).define("tipos", _tipos);
  main.variable(observer("unidades")).define("unidades", ["dados","d3"], _unidades);
  main.variable(observer("grupos")).define("grupos", ["dados","d3"], _grupos);
  main.variable(observer("corTipo")).define("corTipo", _corTipo);
  main.variable(observer("fmtInt")).define("fmtInt", _fmtInt);
  main.variable(observer("fmtBRL")).define("fmtBRL", _fmtBRL);
  main.variable(observer("cortar")).define("cortar", _cortar);
  main.variable(observer("viewof filtros")).define("viewof filtros", ["Inputs","anos","tipos","unidades","grupos"], _filtros);
  main.variable(observer("filtros")).define("filtros", ["Generators", "viewof filtros"], (G, _) => G.input(_));
  main.variable(observer("passaFiltros")).define("passaFiltros", ["filtros"], _passaFiltros);
  main.variable(observer("viewof corte")).define("viewof corte", ["Inputs"], _corte);
  main.variable(observer("corte")).define("corte", ["Generators", "viewof corte"], (G, _) => G.input(_));
  main.variable(observer("cenarioCorte")).define("cenarioCorte", ["dados","passaFiltros","corte","d3"], _cenarioCorte);
  main.variable(observer("resumoCorte")).define("resumoCorte", ["cenarioCorte","corte","html","fmtBRL","fmtInt"], _resumoCorte);
  main.variable(observer("viewof selecao")).define("viewof selecao", ["html","cortar","Event"], _selecao);
  main.variable(observer("selecao")).define("selecao", ["Generators", "viewof selecao"], (G, _) => G.input(_));
  main.variable(observer("atualizarSelecao")).define("atualizarSelecao", ["viewof selecao","Event"], _atualizarSelecao);
  main.variable(observer("filtrar")).define("filtrar", ["passaFiltros","cenarioCorte","selecao"], _filtrar);
  main.variable(observer("desenharLegenda")).define("desenharLegenda", _desenharLegenda);
  main.variable(observer("viewof opBarras")).define("viewof opBarras", ["Inputs"], _opBarras);
  main.variable(observer("opBarras")).define("opBarras", ["Generators", "viewof opBarras"], (G, _) => G.input(_));
  main.variable(observer("graficoBarras")).define("graficoBarras", ["opBarras","filtrar","dados","selecao","fmtBRL","fmtInt","d3","width","atualizarSelecao","cortar","alturaGrafico","html"], _graficoBarras);
  main.variable(observer("viewof dividirLinhas")).define("viewof dividirLinhas", ["Inputs"], _dividirLinhas);
  main.variable(observer("alturaGrafico")).define("alturaGrafico", ["Generators"], _alturaGrafico);
  main.variable(observer("dividirLinhas")).define("dividirLinhas", ["Generators", "viewof dividirLinhas"], (G, _) => G.input(_));
  main.variable(observer("graficoLinhas")).define("graficoLinhas", ["filtrar","dados","anos","filtros","dividirLinhas","d3","corTipo","fmtBRL","fmtInt","width","desenharLegenda","alturaGrafico"], _graficoLinhas);
  main.variable(observer("viewof opScatter")).define("viewof opScatter", ["Inputs","unidades"], _opScatter);
  main.variable(observer("opScatter")).define("opScatter", ["Generators", "viewof opScatter"], (G, _) => G.input(_));
  main.variable(observer("graficoDispersao")).define("graficoDispersao", ["filtrar","dados","d3","opScatter","width","desenharLegenda","tipos","corTipo","fmtBRL","fmtInt","selecao","atualizarSelecao","html","alturaGrafico"], _graficoDispersao);
  main.variable(observer("graficoTreemap")).define("graficoTreemap", ["filtrar","dados","tipos","corTipo","d3","width","fmtInt","selecao","atualizarSelecao","cortar","html"], _graficoTreemap);
  main.variable(observer()).define(["md"], _tituloMapa);
  main.variable().define("geoMunicipios", ["FileAttachment"], _geoMunicipios);
  main.variable().define("geoBairros", ["FileAttachment"], _geoBairros);
  main.variable().define("unidadesUFC", ["FileAttachment"], _unidadesUFC);
  main.variable().define("estadoMapa", () => ({nivel: 0, selecionado: null}));
  main.variable(observer("mapaUFC")).define("mapaUFC", ["d3","html","geoMunicipios","geoBairros","unidadesUFC","dados","corTipo","width","filtrar","fmtInt","estadoMapa","selecao","atualizarSelecao","filtros","cortar","corte"], _mapaUFC);
  return main;
}
