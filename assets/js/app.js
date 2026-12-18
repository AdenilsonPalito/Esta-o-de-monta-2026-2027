/* Aplicação: estado dos filtros, cartões, gráficos, tabelas e atualização automática. */
(function (G) {
  'use strict';
  const U = G.U, M = G.Modelo, GR = G.Graficos, V = G.Validacao;
  const $ = s => document.querySelector(s);
  const ETQ = GR.ETQ;
  const CHAVE_ESTADO = 'jatoba-iatf-2627-estado';
  const DIMS = ['nucleo', 'retiro', 'categoria', 'etapa', 'mes', 'situacao', 'estacao', 'lote', 'dia', 'diag'];
  const ROTULO_DIM = { nucleo: 'Fazenda (núcleo)', retiro: 'Retiro', categoria: 'Categoria', etapa: 'Etapa IATF', mes: 'Mês do D0', situacao: 'Situação do lote', estacao: 'Estação de monta', lote: 'Lote', dia: 'Data do D0', diag: 'Diagnóstico' };

  // ------------------------------------------------------------------------------------------
  // Estado
  // ------------------------------------------------------------------------------------------
  const estado = { setor: 'Consolidado', f: {}, dataIni: '', dataFim: '', local: { 'g-cat-taxa': 1, 'g-desvio': 1, 'g-nucleo': 'nucleo' }, tabEtapa: 1, buscaLote: '', ordLote: { col: null, asc: true }, soDiverg: false };
  DIMS.forEach(d => { estado.f[d] = new Set(); });
  function salvarEstado() {
    try {
      const o = { setor: estado.setor, dataIni: estado.dataIni, dataFim: estado.dataFim, local: estado.local, tabEtapa: estado.tabEtapa, f: {} };
      DIMS.forEach(d => { o.f[d] = Array.from(estado.f[d]); });
      localStorage.setItem(CHAVE_ESTADO, JSON.stringify(o));
    } catch (e) { /* navegador sem armazenamento local */ }
  }
  function restaurarEstado() {
    try {
      const o = JSON.parse(localStorage.getItem(CHAVE_ESTADO) || 'null');
      if (!o) return;
      if (['Consolidado', 'Itaquirai', 'Paranhos'].includes(o.setor)) estado.setor = o.setor;
      estado.dataIni = o.dataIni || ''; estado.dataFim = o.dataFim || '';
      Object.assign(estado.local, o.local || {}); estado.tabEtapa = o.tabEtapa || 1;
      DIMS.forEach(d => { estado.f[d] = new Set((o.f && o.f[d]) || []); });
    } catch (e) { /* ignora */ }
  }

  let ds = null;            // conjunto de dados carregado
  let validacao = null;
  const charts = {};

  // ------------------------------------------------------------------------------------------
  // Filtros
  // ------------------------------------------------------------------------------------------
  const estacaoDe = r => (r.data ? (r.data.getMonth() >= 6 ? `${r.data.getFullYear()}/${r.data.getFullYear() + 1}` : `${r.data.getFullYear() - 1}/${r.data.getFullYear()}`) : '(sem data)');
  const valorDim = (r, d) => (d === 'estacao' ? estacaoDe(r) : d === 'dia' ? U.fmtData(r.data) : r[d]);
  const ROT_DIAG = { pendente: 'Lotes com diagnóstico pendente', diagnosticado: 'Lotes com diagnóstico realizado' };
  /** Filtro "diag" (clique na rosca): lotes com DG pendente / com DG realizado nas etapas selecionadas. */
  function passaDiag(r, sel) {
    const es = r.etapas.filter(e => estado.f.etapa.size === 0 || estado.f.etapa.has(e.k));
    return (sel.has('pendente') && es.some(e => e.ia != null && e.dg == null)) || (sel.has('diagnosticado') && es.some(e => e.dg != null));
  }
  function regsSetor(setor) { return !ds ? [] : setor === 'Consolidado' ? ds.registros : (ds.setores[setor] || []); }
  /** Registros do setor atual aplicando todos os filtros, exceto a dimensão `exceto` (para o gráfico que a controla). */
  function regs(exceto, setor) {
    let rs = regsSetor(setor || estado.setor);
    for (const d of DIMS) {
      if (d === exceto || d === 'etapa' || estado.f[d].size === 0) continue;
      if (d === 'diag') { rs = rs.filter(r => passaDiag(r, estado.f.diag)); continue; }
      rs = rs.filter(r => estado.f[d].has(valorDim(r, d)));
    }
    if (estado.dataIni) { const di = new Date(estado.dataIni + 'T00:00:00'); rs = rs.filter(r => r.data && r.data >= di); }
    if (estado.dataFim) { const df = new Date(estado.dataFim + 'T00:00:00'); rs = rs.filter(r => r.data && r.data <= df); }
    return rs;
  }
  function temFiltroAbaixoSetor() {
    return ['nucleo', 'retiro', 'categoria', 'situacao', 'lote', 'dia', 'diag'].some(d => estado.f[d].size > 0) || estado.dataIni || estado.dataFim;
  }
  function alternar(dim, valor, ev) {
    const s = estado.f[dim];
    const multi = ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey);
    if (multi) { s.has(valor) ? s.delete(valor) : s.add(valor); }
    else if (s.size === 1 && s.has(valor)) s.clear();
    else { s.clear(); s.add(valor); }
    aoMudarFiltros();
  }
  function definirSetor(s) { estado.setor = s; aoMudarFiltros(); }
  function limparFiltros() {
    DIMS.forEach(d => estado.f[d].clear()); estado.dataIni = ''; estado.dataFim = ''; estado.setor = 'Consolidado';
    aoMudarFiltros();
  }
  function aoMudarFiltros() { salvarEstado(); renderizar(); }

  // ------------------------------------------------------------------------------------------
  // Metas e previsto (sempre do arquivo do setor selecionado – sem estimativas)
  // ------------------------------------------------------------------------------------------
  const inputAtual = () => (ds ? ds.input[estado.setor] : null);
  function metaCat(k, cat) { return M.metaCategoria(inputAtual(), k, U.norm(cat)); }
  function metaEtapa(k) {
    const c = estado.f.categoria;
    if (c.size > 1) return null;
    if (c.size === 1) return metaCat(k, Array.from(c)[0]);
    const b = inputAtual() && inputAtual().etapas[k];
    return b && b.total ? b.total.meta : null;
  }
  function metaGeral() {
    if (estado.f.categoria.size > 0) return null;
    const g = inputAtual() && inputAtual().geral;
    return g ? g.meta : null;
  }
  function metaContexto() {
    const e = estado.f.etapa;
    if (e.size === 1) return { valor: metaEtapa(Array.from(e)[0]), desc: `Meta da ${Array.from(e)[0]}ª IATF` + (estado.f.categoria.size === 1 ? ' – ' + Array.from(estado.f.categoria)[0] : '') };
    if (e.size === 0 || e.size === 4) return { valor: metaGeral(), desc: 'Meta geral da estação (INPUT – GERAL)' };
    return { valor: null, desc: 'Sem meta definida para a combinação de etapas selecionada' };
  }
  function previstoMeses() {
    if (temFiltroAbaixoSetor()) return null;
    const p = inputAtual() && inputAtual().previsto.meses;
    return p && p.length ? p : null;
  }
  function previstoTotal() {
    const p = previstoMeses(); if (!p) return null;
    if (estado.f.mes.size) return U.soma(p.filter(x => estado.f.mes.has(x.mes)), x => U.num(x.valor));
    return inputAtual().previsto.total;
  }
  function prenhezPrevista() { if (temFiltroAbaixoSetor()) return null; const p = inputAtual() && inputAtual().prenhezPrevista; return p && Object.keys(p).length ? p : null; }
  function mesesEixo() {
    const p = inputAtual() ? inputAtual().previsto.meses.map(x => x.mes) : [];
    const dados = U.unicos(regsSetor(estado.setor).filter(r => r.data).sort((a, b) => a.mesOrdem - b.mesOrdem).map(r => r.mes));
    const ord = m => { const i = U.MESES.indexOf(m); return i < 6 ? i + 12 : i; };   // estação de jul a jun
    const todos = U.unicos(p.concat(dados)).sort((a, b) => ord(a) - ord(b));
    // Remove meses iniciais sem previsto e sem dados (ex.: Agosto)
    return todos.filter(m => dados.includes(m) || ((p.length && (inputAtual().previsto.meses.find(x => x.mes === m) || {}).valor)));
  }
  function categorias(rs) {
    const ordem = [];
    const inp = inputAtual();
    if (inp && inp.etapas[1]) inp.etapas[1].categorias.forEach(c => ordem.push(c.key));
    return U.unicos(rs.map(r => r.categoria)).sort((a, b) => {
      const ia = ordem.indexOf(U.norm(a)), ib = ordem.indexOf(U.norm(b));
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
  }

  const ctx = {
    get setor() { return estado.setor; },
    regs, regsSetor: s => regs(null, s), sel: d => estado.f[d] || new Set(), alternar, definirSetor,
    meta: metaEtapa, metaGeral, metaCat, previstoMeses, prenhezPrevista, mesesEixo, categorias,
    etapaLocal: id => { const e = estado.f.etapa; return e.size === 1 ? Array.from(e)[0] : estado.local[id]; },
    nivelLocal: id => estado.local[id] || 'nucleo'
  };

  // ------------------------------------------------------------------------------------------
  // Cartões executivos
  // ------------------------------------------------------------------------------------------
  function cartao(id, rotulo, valor, sub, classe, dica) {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = 'kpi ' + (classe || '');
    el.title = dica || '';
    el.innerHTML = `<div class="kpi-rot">${rotulo}</div><div class="kpi-val">${valor}</div><div class="kpi-sub">${sub || '&nbsp;'}</div>`;
  }
  function renderCartoes() {
    const rs = regs();
    const ag = M.agregar(rs, estado.f.etapa);
    const t = ag.tot;
    const prev = previstoTotal();
    const semFiltroEtapa = estado.f.etapa.size === 0;
    const etapasTxt = semFiltroEtapa ? 'todas as IATFs' : Array.from(estado.f.etapa).sort().map(k => k + 'ª').join(', ') + ' IATF';
    cartao('k-plan', 'Fêmeas planejadas', prev == null ? '—' : U.int(prev), prev == null ? 'não disponível para o filtro (previsto existe só por setor/mês)' : 'previsto de entrada (D0) – INPUT', '', 'Origem: INPUT – linha "Previsto" de Entrada na estação (D0).');
    const exec = U.div(ag.entrada, prev);
    cartao('k-entr', 'Fêmeas na estação (D0)', U.int(ag.entrada), prev == null ? 'fêmeas distintas protocoladas na 1ª IATF' : `<b>${U.pct(exec)}</b> do planejamento executado`, '', 'Soma de QT D01 (BDD). Cada fêmea é contada uma única vez, na entrada da estação.');
    cartao('k-ins', 'Inseminações realizadas', U.int(t.ia), `${etapasTxt}${semFiltroEtapa ? ` · 1ª IATF: ${U.int(ag.porEtapa[1].ia)} fêmeas` : ''}`, '', 'Soma de QT IA das etapas selecionadas (serviços de IATF). Uma fêmea ressincronizada conta um serviço por IATF.');
    cartao('k-dg', 'Diagnósticos realizados', U.int(t.dg), `${etapasTxt}`, '', 'Soma de QT DG (BDD).');
    cartao('k-pren', 'Fêmeas prenhes', U.int(t.p), `acumulado · ${etapasTxt}`, 'destaque', 'Soma de PRENHAS (BDD). Uma fêmea prenhe em uma IATF não volta a ser inseminada, portanto a soma das etapas não duplica animais.');
    cartao('k-vaz', 'Fêmeas vazias', U.int(t.vaz), 'diagnosticadas − prenhes', '', 'QT DG − PRENHAS das etapas selecionadas.');
    cartao('k-pend', 'Diagnósticos pendentes', U.int(t.pend), t.lotesPend ? `${t.lotesPend} lote(s) inseminados aguardando DG` : 'nenhum lote aguardando DG', t.pend ? 'pendente' : '', 'Fêmeas inseminadas (QT IA) em lotes que ainda não têm QT DG lançado.');
    const mc = metaContexto();
    const tx = t.dg > 0 ? t.taxa : null;
    cartao('k-taxa', 'Taxa de prenhez', tx == null ? 'Aguardando DG' : U.pct(tx), tx == null ? 'sem diagnóstico realizado' : `${U.int(t.p)} prenhes ÷ ${U.int(t.dg)} diagnosticadas`, 'destaque ' + (tx == null ? 'nd' : ''), 'Prenhas ÷ Diagnosticadas (P/IATF), mesma fórmula do INPUT.');
    cartao('k-meta', 'Meta de prenhez', mc.valor == null ? '—' : U.pct(mc.valor), mc.desc, '', 'Metas digitadas na aba INPUT do arquivo do setor selecionado.');
    let dClasse = '', dVal = '—', dSub = 'sem meta ou sem diagnóstico';
    if (tx != null && mc.valor != null) {
      const d = tx - mc.valor; dVal = U.pp(d); dClasse = d >= 0 ? 'bom' : 'ruim';
      dSub = `Atingimento da meta: <b>${U.pct(tx / mc.valor)}</b> ${d >= 0 ? '✔ meta atingida' : '✖ abaixo da meta'}`;
    }
    cartao('k-desv', 'Desvio realizado x meta', dVal, dSub, dClasse, 'Taxa de prenhez − meta, em pontos percentuais. Atingimento = realizado ÷ meta (mesma lógica do INPUT, coluna "PREV REALIZADO").');
  }

  // ------------------------------------------------------------------------------------------
  // Gráficos
  // ------------------------------------------------------------------------------------------
  function renderGraficos() {
    GR.GRAFICOS.forEach(g => {
      const el = document.querySelector(`[data-grafico="${g.id}"] .grafico`);
      if (!el) return;
      let ch = charts[g.id];
      if (!ch) {
        ch = charts[g.id] = echarts.init(el, null, { renderer: 'canvas' });
        ch.on('click', p => { if (g.clique) g.clique(p, ctx, p.event && p.event.event); });
        // Clique em área vazia: limpa a seleção da dimensão do gráfico
        ch.getZr().on('click', e => { if (!e.target && g.dimensao && estado.f[g.dimensao] && estado.f[g.dimensao].size) { estado.f[g.dimensao].clear(); aoMudarFiltros(); } });
      }
      try { ch.setOption(g.opcao(ctx), true); }
      catch (e) { console.error(g.id, e); ch.setOption({ title: { text: 'Erro ao montar o gráfico: ' + e.message, left: 'center', top: 'middle', textStyle: { fontSize: 12, color: '#C62828' } } }, true); }
    });
    // seletores locais
    document.querySelectorAll('[data-sel-etapa]').forEach(sel => {
      const id = sel.getAttribute('data-sel-etapa');
      sel.value = String(ctx.etapaLocal(id));
      sel.disabled = estado.f.etapa.size === 1;
      sel.title = sel.disabled ? 'Definido pelo filtro "Etapa IATF"' : '';
    });
    document.querySelectorAll('[data-sel-nivel]').forEach(sel => { sel.value = ctx.nivelLocal(sel.getAttribute('data-sel-nivel')); });
  }

  // ------------------------------------------------------------------------------------------
  // Quadro por etapa (modelo da aba "Quadro IATF – 2026")
  // ------------------------------------------------------------------------------------------
  function renderQuadro() {
    const k = estado.tabEtapa;
    document.querySelectorAll('#tabs-etapa button').forEach(b => b.classList.toggle('ativo', +b.dataset.k === k));
    const rs = regs('categoria');
    const cats = categorias(rs);
    const sel = estado.f.categoria;
    let html = '<table class="tab"><thead><tr><th>Categoria</th><th class="num">Insem.</th><th class="num">Diagn.</th><th class="num">Prenhes</th><th class="num">Vazias</th><th class="num" title="Aguardando diagnóstico">Aguard. DG</th><th class="num">Meta</th><th class="num">P/IATF</th><th class="num">Desvio</th><th>Situação</th></tr></thead><tbody>';
    const linha = (nome, a, meta, total) => {
      const tx = a.dg > 0 ? a.taxa : null;
      const d = tx != null && meta != null ? tx - meta : null;
      const st = tx == null ? (a.ia ? '<span class="tag pend">Aguardando DG</span>' : '<span class="tag nd">Sem IA</span>')
        : d == null ? '' : d >= 0 ? '<span class="tag ok">✔ Atingida</span>' : '<span class="tag ruim">✖ Abaixo</span>';
      const cls = (total ? 'total' : '') + (!total && sel.size && !sel.has(nome) ? ' apagada' : '') + (!total && sel.has(nome) ? ' selecionada' : '');
      return `<tr class="${cls}" ${total ? '' : `data-cat="${U.esc(nome)}"`}><td>${U.esc(nome)}</td><td class="num">${U.int(a.ia)}</td><td class="num">${U.int(a.dg)}</td><td class="num">${U.int(a.p)}</td><td class="num">${U.int(a.vaz)}</td><td class="num">${U.int(a.pend)}</td><td class="num">${U.pct(meta)}</td><td class="num"><b>${tx == null ? '—' : U.pct(tx)}</b></td><td class="num ${d == null ? '' : d >= 0 ? 'pos' : 'neg'}">${U.pp(d)}</td><td>${st}</td></tr>`;
    };
    cats.forEach(c => { html += linha(c, M.agregar(rs.filter(r => r.categoria === c)).porEtapa[k], metaCat(k, c)); });
    const tot = M.agregar(estado.f.categoria.size ? rs.filter(r => sel.has(r.categoria)) : rs).porEtapa[k];
    html += linha(estado.f.categoria.size ? 'TOTAL (seleção)' : 'TOTAL', tot, metaEtapa(k), true);
    html += '</tbody></table>';
    $('#quadro-etapa').innerHTML = html;
    $('#quadro-etapa').querySelectorAll('tr[data-cat]').forEach(tr => tr.addEventListener('click', ev => alternar('categoria', tr.dataset.cat, ev)));
  }

  // ------------------------------------------------------------------------------------------
  // Tabela de lotes
  // ------------------------------------------------------------------------------------------
  const COLS_LOTE = [
    { k: 'setor', t: 'Setor' }, { k: 'lote', t: 'Lote' }, { k: 'categoria', t: 'Categoria' }, { k: 'retiro', t: 'Retiro' },
    { k: 'data', t: 'Data D0', f: r => U.fmtData(r.data), v: r => (r.data ? r.data.getTime() : 0) }
  ];
  [1, 2, 3, 4].forEach(k => {
    COLS_LOTE.push({ k: 'd0' + k, t: `D0 ${k}`, v: r => r.etapas[k - 1].d0, f: r => celEtapa(r, k, 'd0'), e: k });
    COLS_LOTE.push({ k: 'ia' + k, t: `IA ${k}`, v: r => r.etapas[k - 1].ia, f: r => celEtapa(r, k, 'ia'), e: k });
    COLS_LOTE.push({ k: 'dg' + k, t: `DG ${k}`, v: r => r.etapas[k - 1].dg, f: r => celEtapa(r, k, 'dg'), e: k });
    COLS_LOTE.push({ k: 'p' + k, t: `Prenhes ${k}`, v: r => r.etapas[k - 1].p, f: r => celEtapa(r, k, 'p'), e: k });
    COLS_LOTE.push({ k: 'tx' + k, t: `% ${k}`, v: r => (r.etapas[k - 1].dg ? r.etapas[k - 1].p / r.etapas[k - 1].dg : -1), f: r => (r.etapas[k - 1].dg ? U.pct(U.num(r.etapas[k - 1].p) / r.etapas[k - 1].dg) : '—'), e: k });
  });
  COLS_LOTE.push({ k: 'situacao', t: 'Situação' });
  function celEtapa(r, k, f) {
    const e = r.etapas[k - 1];
    if (e[f] != null) return U.int(e[f]);
    if (f === 'ia' && e.repasse) return '<span class="tag nd">repasse</span>';
    return '';
  }
  function renderLotes() {
    let rs = regs().slice();
    const b = U.norm(estado.buscaLote);
    if (b) rs = rs.filter(r => U.norm(r.lote + ' ' + r.categoria + ' ' + r.retiro).includes(b));
    const o = estado.ordLote;
    if (o.col) {
      const c = COLS_LOTE.find(x => x.k === o.col);
      const val = c.v || (r => r[c.k]);
      rs.sort((a, z) => { const x = val(a), y = val(z); const r = (x == null ? -Infinity : x) > (y == null ? -Infinity : y) ? 1 : (x == null ? -Infinity : x) < (y == null ? -Infinity : y) ? -1 : 0; return o.asc ? r : -r; });
    }
    const vis = estado.f.etapa.size ? COLS_LOTE.filter(c => !c.e || estado.f.etapa.has(c.e)) : COLS_LOTE;
    let h = '<table class="tab tab-lotes"><thead><tr>' + vis.map(c => `<th data-col="${c.k}" class="${c.e ? 'num e' + c.e : ''}">${c.t}${o.col === c.k ? (o.asc ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr></thead><tbody>';
    h += rs.map(r => `<tr data-lote="${U.esc(r.lote)}" class="${estado.f.lote.has(r.lote) ? 'selecionada' : ''}" title="Linha ${r.linha} da aba BDD (${r.setor === 'Paranhos' ? 'arquivo Jatoba' : 'arquivo ' + r.setor})">` +
      vis.map(c => `<td class="${c.e ? 'num e' + c.e : ''}">${c.f ? c.f(r) : U.esc(r[c.k])}</td>`).join('') + '</tr>').join('');
    // total
    const ag = M.agregar(rs);
    h += '<tr class="total">' + vis.map(c => {
      if (c.k === 'lote') return `<td>${rs.length} lote(s)</td>`;
      if (!c.e) return '<td></td>';
      const a = ag.porEtapa[c.e]; const m = { d0: a.prot, ia: a.ia, dg: a.dg, p: a.p }[c.k.replace(/\d/, '')];
      return `<td class="num">${c.k.startsWith('tx') ? U.pct(a.taxa) : U.int(m)}</td>`;
    }).join('') + '</tr>';
    h += '</tbody></table>';
    $('#tabela-lotes').innerHTML = h;
    $('#qtd-lotes').textContent = `${rs.length} lote(s)`;
    $('#tabela-lotes').querySelectorAll('th[data-col]').forEach(th => th.addEventListener('click', () => {
      const c = th.dataset.col; if (estado.ordLote.col === c) estado.ordLote.asc = !estado.ordLote.asc; else { estado.ordLote.col = c; estado.ordLote.asc = false; }
      renderLotes();
    }));
    $('#tabela-lotes').querySelectorAll('tr[data-lote]').forEach(tr => tr.addEventListener('click', ev => alternar('lote', tr.dataset.lote, ev)));
  }

  // ------------------------------------------------------------------------------------------
  // Validação e situação dos arquivos
  // ------------------------------------------------------------------------------------------
  function renderValidacao() {
    if (!validacao) return;
    const r = validacao.resumo;
    $('#val-resumo').innerHTML = `<span class="tag ok">${r.ok} OK</span> <span class="tag ${r.div ? 'ruim' : 'ok'}">${r.div} divergente(s)</span> <span class="tag ${r.aten ? 'pend' : 'ok'}">${r.aten} ponto(s) de atenção</span> <span class="muted">de ${r.total} conferências</span>`;
    const st = $('#status-validacao');
    st.className = 'chip ' + (r.div ? 'ruim' : r.aten ? 'pend' : 'ok');
    st.textContent = r.div ? `Validação: ${r.div} divergência(s)` : r.aten ? `Validação OK · ${r.aten} atenção` : 'Validação: 100% OK';
    const fmt = (v, t) => (v == null ? '—' : t === 'pct' ? U.pct(v) + `<span class="muted"> (${(v * 100).toFixed(4).replace('.', ',')})</span>` : U.int(v));
    const linhas = validacao.linhas.filter(l => !estado.soDiverg || l.status !== 'OK');
    let h = '<table class="tab tab-val"><thead><tr><th>Setor</th><th>Grupo</th><th>Indicador</th><th>Ref. Excel</th><th>Valor no Excel</th><th>Valor no Dashboard</th><th>Diferença</th><th>Status</th><th>Observação</th></tr></thead><tbody>';
    h += linhas.map(l => `<tr><td>${l.setor}</td><td>${U.esc(l.grupo)}</td><td>${U.esc(l.indicador)}</td><td class="muted">${U.esc(l.ref)}</td><td class="num">${fmt(l.excel, l.tipo)}</td><td class="num">${fmt(l.dash, l.tipo)}</td><td class="num">${l.dif == null ? '—' : l.tipo === 'pct' ? U.pp(l.dif) : U.int(l.dif)}</td><td><span class="tag ${l.status === 'OK' ? 'ok' : l.status === 'Atenção' ? 'pend' : 'ruim'}">${l.status}</span></td><td class="obs">${U.esc(l.obs)}</td></tr>`).join('');
    h += '</tbody></table>';
    $('#tabela-validacao').innerHTML = h;
  }
  function renderArquivos() {
    const raw = ds.raw;
    let h = '<table class="tab"><thead><tr><th>Setor</th><th>Arquivo</th><th>Salvo no Excel em</th><th>Lido em</th><th>Lotes</th><th>Situação</th></tr></thead><tbody>';
    ['Consolidado', 'Itaquirai', 'Paranhos'].forEach(k => {
      const a = raw.arquivos[k] || {};
      const n = k === 'Consolidado' ? ds.registrosArquivoConsolidado.length : (ds.setores[k] || []).length;
      const st = a.ok && !a.desatualizado ? '<span class="tag ok">Atualizado</span>' : `<span class="tag ruim">Falha na leitura – exibindo últimos dados válidos</span><div class="obs">${U.esc(a.erro || '')}</div>`;
      h += `<tr><td>${k}</td><td class="obs">${U.esc(a.caminho || '')}</td><td>${U.fmtDataHora(a.modificadoEm)}</td><td>${U.fmtDataHora(a.lidoEm)}</td><td class="num">${n}</td><td>${st}</td></tr>`;
    });
    h += '</tbody></table>';
    const modo = { excel: 'fórmulas recalculadas pelo Microsoft Excel', xml: 'valores salvos no arquivo (sem recálculo pelo Excel)', misto: 'recálculo parcial pelo Excel' }[raw.modoLeitura] || raw.modoLeitura;
    h += `<p class="muted">Modo de leitura: ${modo}${raw.avisoRecalculo ? ' – ' + U.esc(raw.avisoRecalculo) : ''}. Duração da leitura: ${raw.duracaoMs || 0} ms.</p>`;
    if (ds.avisos.length) h += '<p><b>Observações da base:</b></p><ul class="obs">' + ds.avisos.map(a => `<li>${a.setor}${a.linha ? ' – linha ' + a.linha : ''}: ${U.esc(a.msg)}</li>`).join('') + '</ul>';
    $('#painel-arquivos').innerHTML = h;
  }

  // ------------------------------------------------------------------------------------------
  // Barra de filtros (listas de seleção múltipla)
  // ------------------------------------------------------------------------------------------
  function opcoes(dim) {
    const rs = regs(dim);
    if (dim === 'etapa') return [1, 2, 3, 4].map(k => ({ v: k, t: ETQ[k - 1], n: M.agregar(rs).porEtapa[k].ia }));
    const base = regsSetor(estado.setor);
    let vals = U.unicos(base.map(r => valorDim(r, dim)));
    if (dim === 'mes') vals.sort((a, b) => (base.find(r => r.mes === a) || {}).mesOrdem - (base.find(r => r.mes === b) || {}).mesOrdem);
    else if (dim === 'categoria') vals = categorias(base);
    else vals.sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));
    return vals.map(v => ({ v, t: v, n: rs.filter(r => valorDim(r, dim) === v).length }));
  }
  function renderFiltros() {
    document.querySelectorAll('.setor-tab').forEach(b => b.classList.toggle('ativo', b.dataset.setor === estado.setor));
    document.querySelectorAll('.ms').forEach(ms => {
      const dim = ms.dataset.dim, s = estado.f[dim];
      const ops = opcoes(dim);
      const lbl = s.size === 0 ? 'Todos' : s.size === 1 ? String((ops.find(o => o.v === Array.from(s)[0]) || { t: Array.from(s)[0] }).t) : `${s.size} selecionados`;
      ms.querySelector('.ms-btn span').textContent = lbl;
      ms.classList.toggle('ativo', s.size > 0);
      const lista = ms.querySelector('.ms-lista');
      lista.innerHTML = ops.map(o => `<label class="${o.n ? '' : 'vazio'}"><input type="checkbox" value="${U.esc(o.v)}" ${s.has(o.v) ? 'checked' : ''}> <span>${U.esc(o.t)}</span><em>${dim === 'etapa' ? U.int(o.n) + ' IA' : o.n + ' lote(s)'}</em></label>`).join('') || '<div class="muted">Sem opções</div>';
      lista.querySelectorAll('input').forEach(inp => inp.addEventListener('change', () => {
        const v = dim === 'etapa' ? +inp.value : inp.value;
        inp.checked ? s.add(v) : s.delete(v);
        aoMudarFiltros();
      }));
    });
    $('#f-data-ini').value = estado.dataIni; $('#f-data-fim').value = estado.dataFim;
    // chips de filtros ativos
    const chips = [];
    if (estado.setor !== 'Consolidado') chips.push({ d: 'setor', t: `Setor: ${estado.setor}` });
    DIMS.forEach(d => estado.f[d].forEach(v => chips.push({ d, v, t: `${ROTULO_DIM[d]}: ${d === 'etapa' ? ETQ[v - 1] : d === 'diag' ? ROT_DIAG[v] : v}` })));
    if (estado.dataIni) chips.push({ d: 'dataIni', t: `D0 a partir de ${U.fmtData(new Date(estado.dataIni + 'T00:00:00'))}` });
    if (estado.dataFim) chips.push({ d: 'dataFim', t: `D0 até ${U.fmtData(new Date(estado.dataFim + 'T00:00:00'))}` });
    $('#chips').innerHTML = chips.length ? chips.map((c, i) => `<button class="chip-f" data-i="${i}" title="Remover filtro">${U.esc(c.t)} ✕</button>`).join('') : '<span class="muted">Nenhum filtro aplicado – clique nas barras, colunas, fatias e linhas das tabelas para filtrar (Ctrl+clique seleciona vários).</span>';
    $('#chips').querySelectorAll('.chip-f').forEach(b => b.addEventListener('click', () => {
      const c = chips[+b.dataset.i];
      if (c.d === 'setor') estado.setor = 'Consolidado'; else if (c.d === 'dataIni') estado.dataIni = ''; else if (c.d === 'dataFim') estado.dataFim = ''; else estado.f[c.d].delete(c.v);
      aoMudarFiltros();
    }));
    $('#titulo-setor').textContent = estado.setor === 'Consolidado' ? 'Consolidado (Itaquirai + Paranhos)' : estado.setor;
  }

  // ------------------------------------------------------------------------------------------
  // Renderização geral
  // ------------------------------------------------------------------------------------------
  function renderizar() {
    if (!ds) return;
    renderFiltros(); renderCartoes(); renderGraficos(); renderQuadro(); renderLotes();
  }

  // ------------------------------------------------------------------------------------------
  // Carga e atualização dos dados
  // ------------------------------------------------------------------------------------------
  const modoServidor = /^https?:$/.test(location.protocol);
  let versaoAtual = null, geradoAtual = null, carregando = false;

  function mostrarAviso(msg, tipo) {
    const el = $('#aviso');
    if (!msg) { el.hidden = true; return; }
    el.hidden = false; el.className = 'aviso ' + (tipo || ''); el.innerHTML = msg;
  }
  function carregarDados(forcar) {
    return new Promise(resolve => {
      if (carregando) return resolve(false);
      carregando = true;
      const anterior = window.IATF_DATA;
      window.IATF_DATA = undefined;
      const s = document.createElement('script');
      s.src = 'dados/data.js?t=' + Date.now();
      s.onload = () => {
        carregando = false; s.remove();
        const raw = window.IATF_DATA;
        if (!raw || !raw.arquivos) { window.IATF_DATA = anterior; mostrarAviso('O arquivo de dados está incompleto. Mantidos os últimos dados válidos.', 'ruim'); return resolve(false); }
        aplicarDados(raw, forcar);
        resolve(true);
      };
      s.onerror = () => {
        carregando = false; s.remove(); window.IATF_DATA = anterior;
        if (!ds) mostrarAviso('Dados ainda não gerados. Execute <b>Iniciar_Dashboard.bat</b> (ou <b>Atualizar.bat</b>) para ler os arquivos Excel.', 'ruim');
        else mostrarAviso('Falha temporária ao ler os dados. Mantidos os últimos dados válidos.', 'pend');
        resolve(false);
      };
      document.head.appendChild(s);
    });
  }
  function aplicarDados(raw, forcar) {
    const mudou = raw.versao !== versaoAtual || raw.geradoEm !== geradoAtual;
    if (!mudou && !forcar && ds) return;
    try {
      const novo = M.carregar(raw);
      if (!novo.registros.length && ds) throw new Error('Nenhum lote encontrado nas BDDs.');
      ds = novo; validacao = V.validar(ds);
      versaoAtual = raw.versao; geradoAtual = raw.geradoEm;
      // remove seleções que deixaram de existir (preserva as demais)
      DIMS.forEach(d => { if (d === 'etapa' || d === 'diag') return; const vals = new Set(regsSetor(estado.setor).map(r => valorDim(r, d))); estado.f[d].forEach(v => { if (!vals.has(v)) estado.f[d].delete(v); }); });
      const dt = new Date(raw.geradoEm);
      $('#atualizado').textContent = isNaN(dt) ? '—' : dt.toLocaleTimeString('pt-BR');
      $('#atualizado-txt').title = 'Última atualização bem-sucedida dos dados: ' + U.fmtDataHora(raw.geradoEm);
      $('#chip-data').textContent = 'Atualizado em ' + U.fmtDataHora(raw.geradoEm);
      const falhas = ['Consolidado', 'Itaquirai', 'Paranhos'].filter(k => !raw.arquivos[k] || !raw.arquivos[k].ok || raw.arquivos[k].desatualizado);
      $('#ponto-status').className = 'ponto-status' + (ds.erros.length || falhas.length ? ' pend' : '');
      if (ds.erros.length || falhas.length) mostrarAviso('<b>Atenção na última atualização:</b> ' + ds.erros.map(U.esc).join(' · ') + ' <a href="#sec-arquivos">ver detalhes</a>', 'pend');
      else mostrarAviso(null);
      renderValidacao(); renderArquivos(); renderizar();
    } catch (e) {
      console.error(e);
      mostrarAviso('Erro ao processar os dados (' + U.esc(e.message) + '). Mantidos os últimos dados válidos.', 'ruim');
    }
  }
  async function botaoAtualizar() {
    const b = $('#btn-atualizar'); b.disabled = true; b.classList.add('girando');
    $('#status-servidor').textContent = 'Atualizando…';
    try {
      if (modoServidor) {
        const r = await fetch('api/atualizar', { method: 'POST', cache: 'no-store' });
        const st = await r.json();
        if (!st.ok && st.erros) mostrarAviso('<b>Atualização com erro:</b> ' + st.erros.map(U.esc).join(' · ') + ' – mantidos os últimos dados válidos.', 'ruim');
      }
      await carregarDados(true);
      if (!modoServidor) mostrarAviso('Dashboard aberto diretamente do arquivo: os dados foram recarregados do último arquivo gerado. Para ler o Excel novamente, use <b>Iniciar_Dashboard.bat</b> (atualização automática) ou <b>Atualizar.bat</b>.', 'pend');
    } catch (e) {
      mostrarAviso('Não foi possível atualizar: ' + U.esc(e.message) + '. Verifique se a janela do <b>Iniciar_Dashboard.bat</b> está aberta.', 'ruim');
    } finally { b.disabled = false; b.classList.remove('girando'); atualizarStatusServidor(); }
  }
  let ultimoStatus = null;
  async function atualizarStatusServidor() {
    const el = $('#status-servidor');
    if (!modoServidor) { el.textContent = 'Modo arquivo'; el.title = 'Aberto direto do arquivo: não lê o Excel sozinho. Use Iniciar_Dashboard.bat.'; el.className = 'chip pend'; return; }
    try {
      const r = await fetch('api/status', { cache: 'no-store' });
      const st = await r.json(); ultimoStatus = st;
      el.className = 'chip ok';
      el.textContent = 'Atualização automática ativa'; el.title = st.ultimaVerificacao ? 'Última verificação dos arquivos: ' + U.fmtDataHora(st.ultimaVerificacao) : '';
      if (st.ultimoStatus && (st.ultimoStatus.versao !== versaoAtual || st.ultimoStatus.geradoEm !== geradoAtual)) carregarDados();
    } catch (e) {
      el.className = 'chip ruim'; el.textContent = 'Monitor parado – execute Iniciar_Dashboard.bat';
    }
  }

  // ------------------------------------------------------------------------------------------
  // Inicialização
  // ------------------------------------------------------------------------------------------
  function ligarEventos() {
    document.querySelectorAll('.setor-tab').forEach(b => b.addEventListener('click', () => definirSetor(b.dataset.setor)));
    $('#btn-limpar').addEventListener('click', limparFiltros);
    $('#btn-atualizar').addEventListener('click', botaoAtualizar);
    $('#f-data-ini').addEventListener('change', e => { estado.dataIni = e.target.value; aoMudarFiltros(); });
    $('#f-data-fim').addEventListener('change', e => { estado.dataFim = e.target.value; aoMudarFiltros(); });
    document.querySelectorAll('.ms').forEach(ms => {
      ms.querySelector('.ms-btn').addEventListener('click', e => { e.stopPropagation(); const aberto = ms.classList.contains('aberto'); document.querySelectorAll('.ms.aberto').forEach(x => x.classList.remove('aberto')); if (!aberto) ms.classList.add('aberto'); });
      ms.querySelector('.ms-lista').addEventListener('click', e => e.stopPropagation());
      ms.querySelector('.ms-limpar').addEventListener('click', e => { e.stopPropagation(); estado.f[ms.dataset.dim].clear(); aoMudarFiltros(); });
    });
    document.addEventListener('click', () => document.querySelectorAll('.ms.aberto').forEach(x => x.classList.remove('aberto')));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.ms.aberto').forEach(x => x.classList.remove('aberto')); });
    document.querySelectorAll('#tabs-etapa button').forEach(b => b.addEventListener('click', () => { estado.tabEtapa = +b.dataset.k; salvarEstado(); renderQuadro(); }));
    document.querySelectorAll('[data-sel-etapa]').forEach(sel => sel.addEventListener('change', () => { estado.local[sel.getAttribute('data-sel-etapa')] = sel.value === '' ? null : +sel.value; salvarEstado(); renderGraficos(); }));
    document.querySelectorAll('[data-sel-nivel]').forEach(sel => sel.addEventListener('change', () => { estado.local[sel.getAttribute('data-sel-nivel')] = sel.value; salvarEstado(); renderGraficos(); }));
    $('#busca-lote').addEventListener('input', e => { estado.buscaLote = e.target.value; renderLotes(); });
    $('#so-diverg').addEventListener('change', e => { estado.soDiverg = e.target.checked; renderValidacao(); });
    $('#btn-csv').addEventListener('click', () => {
      if (!validacao) return;
      const blob = new Blob([V.csv(validacao)], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'Validacao_Dashboard_x_Excel_' + (geradoAtual || '').replace(/[:T]/g, '-').slice(0, 16) + '.csv';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    });
    $('#btn-imprimir').addEventListener('click', () => window.print());
    const mostrarInfo = (abrir) => {
      const box = $('#info-extra'), bt = $('#btn-info');
      box.hidden = !abrir; bt.setAttribute('aria-expanded', String(abrir));
      bt.textContent = (abrir ? '▾ Ocultar' : '▸ Mostrar') + ' arquivos de origem e metodologia';
    };
    $('#btn-info').addEventListener('click', () => mostrarInfo($('#info-extra').hidden));
    document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href="#sec-arquivos"]'); if (a) { mostrarInfo(true); } });
    let t = null;
    window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => Object.values(charts).forEach(c => c.resize()), 150); });
    window.addEventListener('beforeprint', () => Object.values(charts).forEach(c => c.resize()));
  }

  function iniciar() {
    restaurarEstado();
    ligarEventos();
    if (window.IATF_DATA) aplicarDados(window.IATF_DATA, true);
    else carregarDados(true);
    atualizarStatusServidor();
    setInterval(atualizarStatusServidor, 5000);              // modo servidor: verifica nova versão a cada 5 s
    if (!modoServidor) setInterval(() => carregarDados(), 30000);   // modo arquivo: relê data.js a cada 30 s
  }
  G.Dashboard = { iniciar, estado, ctx, get ds() { return ds; }, get validacao() { return validacao; } };
  document.addEventListener('DOMContentLoaded', iniciar);
})(window);
