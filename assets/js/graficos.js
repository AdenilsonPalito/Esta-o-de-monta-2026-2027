/* Definição dos gráficos (ECharts). Cada gráfico é um módulo independente:
   { id, titulo, dimensao (filtro acionado pelo clique), opcao(ctx) -> opção do ECharts, clique(params, ctx) }.
   Para incluir um novo gráfico: acrescente um objeto em GRAFICOS e um <div data-grafico="id"> no index.html. */
(function (G) {
  'use strict';
  const U = G.U, M = G.Modelo;

  const COR = {
    escuro: '#17369E', claro: '#2462FF', claro2: '#7FA2FF', cinza: '#9AA5B8', cinzaEsc: '#5B6478',
    verde: '#15803D', vermelho: '#C62828', ambar: '#B45309', grade: '#E6EAF2', texto: '#1F2937', textoSec: '#5B6478'
  };
  const FONTE = '"Segoe UI", "Inter", Roboto, Arial, sans-serif';
  const ETQ = ['1ª IATF', '2ª IATF', '3ª IATF', '4ª IATF'];

  function base(extra) {
    return Object.assign({
      textStyle: { fontFamily: FONTE, color: COR.texto },
      animationDuration: 300,
      grid: { left: 12, right: 16, top: 40, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, backgroundColor: '#fff', borderColor: '#D5DBE7', textStyle: { color: COR.texto, fontSize: 12 } },
      legend: { top: 4, left: 'center', itemWidth: 12, itemHeight: 10, textStyle: { color: COR.textoSec, fontSize: 11 } }
    }, extra || {});
  }
  const eixoCat = (dados, extra) => Object.assign({ type: 'category', data: dados, axisTick: { show: false }, axisLine: { lineStyle: { color: '#C9D0DD' } }, axisLabel: { color: COR.textoSec, fontSize: 11, interval: 0 } }, extra || {});
  const eixoVal = (extra) => Object.assign({ type: 'value', splitLine: { lineStyle: { color: COR.grade } }, axisLabel: { color: COR.textoSec, fontSize: 10 } }, extra || {});
  const eixoPct = (extra) => eixoVal(Object.assign({ max: v => Math.min(1, Math.max(0.1, Math.ceil((v.max + 0.08) * 10) / 10)), min: 0, axisLabel: { color: COR.textoSec, fontSize: 10, formatter: v => U.pct(v, 0) } }, extra || {}));
  const barra = (nome, dados, cor, extra) => Object.assign({
    name: nome, type: 'bar', data: dados, barMaxWidth: 46, barGap: '12%',
    itemStyle: { color: cor, borderRadius: [4, 4, 0, 0] },
    label: { show: true, position: 'top', fontSize: 11, color: COR.texto, formatter: p => (p.value == null ? '' : U.int(p.value)) }
  }, extra || {});
  const marcadorMeta = (dados, nome) => ({
    name: nome || 'Meta', type: 'scatter', data: dados, symbol: 'rect', symbolSize: [30, 3], z: 5,
    itemStyle: { color: COR.ambar }, label: { show: true, position: 'top', distance: 2, fontSize: 10, color: COR.ambar, formatter: p => (p.value == null ? '' : U.pct(p.value)) },
    tooltip: { valueFormatter: v => U.pct(v) }
  });
  /** Esmaece itens não selecionados quando existe seleção na dimensão do gráfico. */
  const realce = (valor, conjunto, cor) => ({ value: valor, itemStyle: { color: cor, opacity: (!conjunto || conjunto.size === 0 || conjunto.has(valor && valor.chave)) ? 1 : 0.3 } });
  function aplicarRealce(dados, chaves, sel, cor) {
    return dados.map((v, i) => ({ value: v, chave: chaves[i], itemStyle: { color: cor, opacity: (!sel || sel.size === 0 || sel.has(chaves[i])) ? 1 : 0.28 } }));
  }
  const semDados = (msg) => ({ title: { text: msg || 'Sem dados para os filtros selecionados', left: 'center', top: 'middle', textStyle: { color: COR.textoSec, fontSize: 13, fontWeight: 'normal' } } });

  function tooltipEtapa(ag) {
    return params => {
      const k = params[0].dataIndex + 1, a = ag.porEtapa[k];
      return `<b>${ETQ[k - 1]}</b><br>Protocoladas (D0): ${U.int(a.prot)}<br>Inseminadas: ${U.int(a.ia)}<br>Diagnosticadas: ${U.int(a.dg)}<br>` +
        `Prenhes: ${U.int(a.p)}<br>Vazias: ${U.int(a.vaz)}<br>Aguardando DG: ${U.int(a.pend)} (${a.lotesPend} lote(s))<br>Taxa de prenhez: <b>${a.dg ? U.pct(a.taxa) : 'aguardando diagnóstico'}</b>`;
    };
  }

  const GRAFICOS = [
    {
      id: 'g-acum-d0', titulo: 'Acumulado de matrizes na estação – previsto x realizado', dimensao: 'mes',
      opcao(ctx) {
        const meses = ctx.mesesEixo();
        const regs = ctx.regs('mes');
        const real = meses.map(m => U.soma(regs.filter(r => r.mes === m), r => U.num(r.etapas[0].d0)));
        let a = 0; const realAc = real.map(v => (a += v));
        const prev = ctx.previstoMeses(); let b = 0;
        const prevAc = prev ? meses.map(m => (b += U.num((prev.find(x => x.mes === m) || {}).valor))) : null;
        const series = [];
        if (prevAc) series.push({ name: 'Previsto acumulado', type: 'line', data: prevAc, symbolSize: 8, lineStyle: { width: 2, type: 'dashed', color: COR.cinzaEsc }, itemStyle: { color: COR.cinzaEsc }, label: { show: true, position: 'top', fontSize: 10, color: COR.textoSec, formatter: p => U.int(p.value) } });
        series.push({ name: 'Realizado acumulado', type: 'line', data: realAc, symbolSize: 9, lineStyle: { width: 3, color: COR.escuro }, itemStyle: { color: COR.escuro }, label: { show: true, position: 'bottom', fontSize: 11, fontWeight: 'bold', color: COR.escuro, formatter: p => U.int(p.value) } });
        return base({
          tooltip: { trigger: 'axis', confine: true, formatter: ps => `<b>${ps[0].axisValue}</b><br>` + ps.map(p => `${p.marker}${p.seriesName}: <b>${U.int(p.value)}</b>`).join('<br>') + (prevAc ? `<br>Execução acumulada: <b>${U.pct(U.div(realAc[ps[0].dataIndex], prevAc[ps[0].dataIndex]))}</b>` : '') },
          xAxis: eixoCat(meses, { boundaryGap: true }), yAxis: eixoVal(), series
        });
      },
      clique(p, ctx) { ctx.alternar('mes', p.name); }
    },
    {
      id: 'g-mes', titulo: 'Planejado x realizado – entrada de matrizes por mês (D0)', dimensao: 'mes',
      opcao(ctx) {
        const meses = ctx.mesesEixo();
        const regs = ctx.regs('mes');
        const real = meses.map(m => U.soma(regs.filter(r => r.mes === m), r => U.num(r.etapas[0].d0)));
        const prev = ctx.previstoMeses();
        const pv = prev ? meses.map(m => { const x = prev.find(y => y.mes === m); return x ? x.valor : null; }) : null;
        const sel = ctx.sel('mes');
        const series = [];
        if (pv) series.push(barra('Previsto', aplicarRealce(pv, meses, sel, COR.cinza), COR.cinza));
        series.push(barra('Realizado', aplicarRealce(real, meses, sel, COR.escuro), COR.escuro, {
          label: { show: true, position: 'top', fontSize: 11, fontWeight: 'bold', color: COR.texto, formatter: p => U.int(p.value) + (pv && pv[p.dataIndex] ? `\n${U.pct(U.div(p.value, pv[p.dataIndex]), 0)}` : '') }
        }));
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: ps => `<b>${ps[0].axisValue}</b><br>` + ps.map(p => `${p.marker}${p.seriesName}: <b>${U.int(p.value)}</b>`).join('<br>') + (pv ? `<br>Execução: <b>${U.pct(U.div(real[ps[0].dataIndex], pv[ps[0].dataIndex]))}</b>` : '') },
          grid: { left: 12, right: 16, top: 48, bottom: 8, containLabel: true },
          xAxis: eixoCat(meses), yAxis: eixoVal(), series
        });
      },
      clique(p, ctx) { ctx.alternar('mes', p.name); }
    },
    {
      id: 'g-etapa', titulo: 'Resultados por etapa de IATF – quantidades', dimensao: 'etapa',
      opcao(ctx) {
        const ag = M.agregar(ctx.regs('etapa'));
        const sel = ctx.sel('etapa'); const ch = [1, 2, 3, 4];
        const d = f => aplicarRealce(ch.map(k => ag.porEtapa[k][f]), ch, sel, null);
        const pinta = (arr, cor) => arr.map(x => Object.assign(x, { itemStyle: Object.assign(x.itemStyle, { color: cor }) }));
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: tooltipEtapa(ag) },
          xAxis: eixoCat(ETQ), yAxis: eixoVal(),
          series: [
            barra('Inseminadas', pinta(d('ia'), COR.escuro), COR.escuro),
            barra('Diagnosticadas', pinta(d('dg'), COR.claro), COR.claro),
            barra('Prenhes', pinta(d('p'), COR.verde), COR.verde),
            barra('Vazias', pinta(d('vaz'), COR.cinza), COR.cinza)
          ]
        });
      },
      clique(p, ctx) { ctx.alternar('etapa', p.dataIndex + 1); }
    },
    {
      id: 'g-taxa-etapa', titulo: 'Taxa de prenhez por IATF x meta', dimensao: 'etapa',
      opcao(ctx) {
        const ag = M.agregar(ctx.regs('etapa'));
        const sel = ctx.sel('etapa');
        const cats = ETQ.concat(['Geral']);
        const taxas = [1, 2, 3, 4].map(k => ag.porEtapa[k].taxa);
        const agG = M.agregar(ctx.regs('etapa'));
        taxas.push(agG.tot.taxa);
        const metas = [1, 2, 3, 4].map(k => ctx.meta(k)).concat([ctx.metaGeral(true)]);
        const dados = taxas.map((v, i) => ({ value: v, itemStyle: { color: i === 4 ? COR.claro : COR.escuro, opacity: (sel.size === 0 || i === 4 || sel.has(i + 1)) ? 1 : 0.28, borderRadius: [4, 4, 0, 0] } }));
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: ps => {
            const i = ps[0].dataIndex, k = i + 1; const a = i < 4 ? ag.porEtapa[k] : agG.tot; const m = metas[i];
            return `<b>${cats[i]}</b><br>Prenhes / Diagnosticadas: ${U.int(a.p)} / ${U.int(a.dg)}<br>Taxa de prenhez: <b>${a.dg ? U.pct(a.taxa) : 'aguardando diagnóstico'}</b><br>Meta: ${U.pct(m)}<br>Desvio: ${a.dg && m != null ? U.pp(a.taxa - m) : '—'}`;
          } },
          xAxis: eixoCat(cats), yAxis: eixoPct(),
          series: [
            { name: 'Taxa de prenhez', type: 'bar', data: dados, barMaxWidth: 54, itemStyle: { color: COR.escuro }, label: { show: true, position: 'insideTop', color: '#fff', fontWeight: 'bold', fontSize: 12, formatter: p => (p.value == null ? 'Aguardando DG' : U.pct(p.value)) } },
            marcadorMeta(metas)
          ]
        });
      },
      clique(p, ctx) { if (p.dataIndex < 4) ctx.alternar('etapa', p.dataIndex + 1); }
    },
    {
      id: 'g-cat-taxa', titulo: 'Taxa de prenhez por categoria x meta', dimensao: 'categoria', seletorEtapa: true,
      opcao(ctx) {
        const k = ctx.etapaLocal('g-cat-taxa');
        const regs = ctx.regs('categoria');
        const cats = ctx.categorias(regs);
        const sel = ctx.sel('categoria');
        const ags = cats.map(c => M.agregar(regs.filter(r => r.categoria === c), k ? new Set([k]) : null));
        const taxas = ags.map(a => a.tot.taxa);
        if (!cats.length) return semDados();
        const metas = cats.map(c => (k ? ctx.metaCat(k, c) : null));
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: ps => {
            const i = ps[0].dataIndex, a = ags[i].tot;
            return `<b>${cats[i]}</b> – ${k ? ETQ[k - 1] : 'todas as IATFs'}<br>Inseminadas: ${U.int(a.ia)}<br>Diagnosticadas: ${U.int(a.dg)}<br>Prenhes: ${U.int(a.p)}<br>Vazias: ${U.int(a.vaz)}<br>Aguardando DG: ${U.int(a.pend)}<br>Taxa: <b>${a.dg ? U.pct(a.taxa) : 'aguardando diagnóstico'}</b><br>Meta: ${U.pct(metas[i])}<br>Desvio: ${a.dg && metas[i] != null ? U.pp(a.taxa - metas[i]) : '—'}`;
          } },
          grid: { left: 12, right: 16, top: 40, bottom: 8, containLabel: true },
          xAxis: eixoCat(cats, { axisLabel: { color: COR.textoSec, fontSize: 10, interval: 0, rotate: cats.length > 6 ? 28 : 0 } }), yAxis: eixoPct(),
          series: [
            { name: 'Taxa de prenhez', type: 'bar', barMaxWidth: 44, itemStyle: { color: COR.escuro }, data: taxas.map((v, i) => ({ value: v, itemStyle: { color: COR.escuro, borderRadius: [4, 4, 0, 0], opacity: (sel.size === 0 || sel.has(cats[i])) ? 1 : 0.28 } })),
              label: { show: true, position: 'insideTop', color: '#fff', fontSize: 11, fontWeight: 'bold', formatter: p => (p.value == null ? '' : U.pct(p.value)) } },
            marcadorMeta(metas, k ? 'Meta da categoria' : 'Meta (selecione uma IATF)')
          ]
        });
      },
      clique(p, ctx, ev) { if (p.componentType === 'series') ctx.alternar('categoria', p.name, ev); }
    },
    {
      id: 'g-cat-dist', titulo: 'Prenhes, vazias e aguardando diagnóstico por categoria', dimensao: 'categoria',
      opcao(ctx) {
        const regs = ctx.regs('categoria');
        const cats = ctx.categorias(regs).slice().reverse();
        if (!cats.length) return semDados();
        const sel = ctx.sel('categoria');
        const ags = cats.map(c => M.agregar(regs.filter(r => r.categoria === c), ctx.sel('etapa')));
        const op = i => (sel.size === 0 || sel.has(cats[i])) ? 1 : 0.28;
        const serie = (nome, f, cor, txt) => ({ name: nome, type: 'bar', stack: 't', barMaxWidth: 26, itemStyle: { color: cor },
          data: ags.map((a, i) => ({ value: a.tot[f], itemStyle: { color: cor, opacity: op(i), borderColor: '#fff', borderWidth: 1 } })),
          label: { show: true, color: txt || '#fff', fontSize: 10, formatter: p => (p.value >= 25 ? U.int(p.value) : '') } });
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: ps => {
            const a = ags[ps[0].dataIndex].tot;
            return `<b>${cats[ps[0].dataIndex]}</b><br>Prenhes: ${U.int(a.p)} (${U.pct(U.div(a.p, a.dg))} dos diagnosticados)<br>Vazias: ${U.int(a.vaz)}<br>Aguardando DG: ${U.int(a.pend)}<br>Inseminações: ${U.int(a.ia)}`;
          } },
          grid: { left: 12, right: 30, top: 34, bottom: 4, containLabel: true },
          yAxis: eixoCat(cats, { axisLabel: { color: COR.textoSec, fontSize: 11 } }), xAxis: eixoVal(),
          series: [serie('Prenhes', 'p', COR.escuro), serie('Vazias', 'vaz', COR.cinza, '#1F2937'), serie('Aguardando DG', 'pend', COR.claro2, '#1F2937')]
        });
      },
      clique(p, ctx, ev) { ctx.alternar('categoria', p.name, ev); }
    },
    {
      id: 'g-donut', titulo: 'Distribuição dos animais inseminados', dimensao: 'diag',
      opcao(ctx) {
        const ag = M.agregar(ctx.regs('diag'), ctx.sel('etapa'));
        const t = ag.tot;
        const perda = Math.max(0, t.perdaIaDg);
        const dados = [
          { name: 'Prenhes', value: t.p, chave: 'diagnosticado', itemStyle: { color: COR.escuro } },
          { name: 'Vazias', value: t.vaz, chave: 'diagnosticado', itemStyle: { color: COR.cinza } },
          { name: 'Aguardando DG', value: t.pend, chave: 'pendente', itemStyle: { color: COR.claro2 } }
        ];
        const selD = ctx.sel('diag');
        dados.forEach(d => { if (selD.size && !selD.has(d.chave)) d.itemStyle.opacity = 0.3; });
        if (perda > 0) dados.push({ name: 'Inseminadas sem DG em lote diagnosticado', value: perda, itemStyle: { color: '#E3B341' } });
        const total = U.soma(dados, d => d.value);
        if (!total) return semDados();
        return base({
          tooltip: { trigger: 'item', confine: true, formatter: p => `${p.marker}${p.name}: <b>${U.int(p.value)}</b> (${U.pct(p.value / total)} das inseminações)` },
          legend: { bottom: 0, left: 'center', itemWidth: 12, itemHeight: 10, textStyle: { color: COR.textoSec, fontSize: 11 } },
          title: { text: U.int(total), subtext: 'inseminações', left: 'center', top: '36%', textStyle: { fontSize: 22, fontWeight: 'bold', color: COR.escuro }, subtextStyle: { color: COR.textoSec } },
          series: [{ type: 'pie', radius: ['48%', '72%'], center: ['50%', '46%'], data: dados, itemStyle: { borderColor: '#fff', borderWidth: 2 },
            label: { formatter: p => `${U.int(p.value)}\n${U.pct(p.value / total)}`, fontSize: 11, color: COR.texto }, labelLine: { length: 8, length2: 6 } }]
        });
      },
      clique(p, ctx, ev) { if (p.data && p.data.chave) ctx.alternar('diag', p.data.chave, ev); }
    },
    {
      id: 'g-prev-prenhez', titulo: 'Nº de prenhezes por IATF – previsto x realizado', dimensao: 'etapa',
      opcao(ctx) {
        const ag = M.agregar(ctx.regs('etapa'));
        const pp = ctx.prenhezPrevista();
        const real = [1, 2, 3, 4].map(k => ag.porEtapa[k].p);
        let a = 0; const realAc = real.map(v => (a += v));
        const series = [];
        let prev = null, prevAc = null;
        if (pp) { prev = [1, 2, 3, 4].map(k => (pp[k] ? pp[k].previsto : null)); let b = 0; prevAc = prev.map(v => (b += U.num(v))); }
        if (prev) series.push(barra('Previsto', prev, COR.cinza));
        series.push(barra('Realizado', real, COR.escuro));
        if (prevAc) series.push({ name: 'Previsto acumulado', type: 'line', data: prevAc, lineStyle: { type: 'dashed', width: 2, color: COR.cinzaEsc }, itemStyle: { color: COR.cinzaEsc }, symbolSize: 7, label: { show: true, position: 'top', fontSize: 10, color: COR.textoSec, formatter: p => (p.dataIndex ? U.int(p.value) : '') } });
        series.push({ name: 'Realizado acumulado', type: 'line', data: realAc, lineStyle: { width: 2, color: COR.claro }, itemStyle: { color: COR.claro }, symbolSize: 7, label: { show: true, position: 'right', fontSize: 10, color: COR.claro, formatter: p => (p.dataIndex === 3 ? U.int(p.value) : '') } });
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: ps => `<b>${ps[0].axisValue}</b><br>` + ps.map(p => `${p.marker}${p.seriesName}: <b>${U.int(p.value)}</b>`).join('<br>') },
          grid: { left: 12, right: 16, top: 48, bottom: 8, containLabel: true },
          xAxis: eixoCat(ETQ), yAxis: eixoVal(), series
        });
      },
      clique(p, ctx) { ctx.alternar('etapa', p.dataIndex + 1); }
    },
    {
      id: 'g-ating', titulo: 'Atingimento da meta de prenhez (realizado ÷ meta)', dimensao: 'etapa',
      opcao(ctx) {
        const ag = M.agregar(ctx.regs('etapa'));
        const cats = ETQ.concat(['Geral']);
        const val = [1, 2, 3, 4].map(k => { const m = ctx.meta(k), t = ag.porEtapa[k].taxa; return t != null && m ? t / m : null; });
        const mg = ctx.metaGeral(true); val.push(ag.tot.taxa != null && mg ? ag.tot.taxa / mg : null);
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: ps => `<b>${ps[0].axisValue}</b><br>Atingimento: <b>${ps[0].value == null ? 'aguardando diagnóstico' : U.pct(ps[0].value)}</b>` },
          xAxis: eixoCat(cats), yAxis: eixoVal({ min: 0, max: v => Math.max(1.2, Math.ceil(v.max * 10) / 10), axisLabel: { color: COR.textoSec, fontSize: 10, formatter: v => U.pct(v, 0) } }),
          legend: { show: false },
          series: [{ name: 'Atingimento', type: 'bar', barMaxWidth: 54,
            data: val.map(v => ({ value: v, itemStyle: { color: v == null ? COR.cinza : v >= 1 ? COR.verde : COR.vermelho, borderRadius: [4, 4, 0, 0] } })),
            label: { show: true, position: 'top', fontSize: 12, fontWeight: 'bold', color: COR.texto, formatter: p => (p.value == null ? 'Aguardando DG' : U.pct(p.value)) },
            markLine: { symbol: 'none', silent: true, lineStyle: { color: COR.ambar, type: 'dashed', width: 2 }, label: { formatter: 'Meta 100%', color: COR.ambar, fontSize: 10, position: 'insideStartTop' }, data: [{ yAxis: 1 }] } }]
        });
      },
      clique(p, ctx) { if (p.dataIndex < 4) ctx.alternar('etapa', p.dataIndex + 1); }
    },
    {
      id: 'g-setores', titulo: 'Comparativo Itaquirai x Paranhos – taxa de prenhez', dimensao: 'setor',
      opcao(ctx) {
        const cats = ETQ.concat(['Geral']);
        const serie = (s, cor) => {
          const ag = M.agregar(ctx.regsSetor(s));
          const v = [1, 2, 3, 4].map(k => ag.porEtapa[k].taxa).concat([ag.tot.taxa]);
          const n = [1, 2, 3, 4].map(k => ag.porEtapa[k]).concat([ag.tot]);
          return { name: s, type: 'bar', barMaxWidth: 40, barGap: '10%', itemStyle: { color: cor }, data: v.map((x, i) => ({ value: x, n: n[i], itemStyle: { color: cor, borderRadius: [4, 4, 0, 0], opacity: (ctx.setor === 'Consolidado' || ctx.setor === s) ? 1 : 0.28 } })),
            label: { show: true, position: 'top', fontSize: 11, color: COR.texto, formatter: p => (p.value == null ? '' : U.pct(p.value)) } };
        };
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: ps => `<b>${ps[0].axisValue}</b><br>` + ps.map(p => `${p.marker}${p.seriesName}: <b>${p.value == null ? 'aguardando DG' : U.pct(p.value)}</b> (${U.int(p.data.n.p)} prenhes / ${U.int(p.data.n.dg)} diagnosticadas)`).join('<br>') },
          xAxis: eixoCat(cats), yAxis: eixoPct(),
          series: [serie('Itaquirai', COR.escuro), serie('Paranhos', COR.claro)]
        });
      },
      clique(p, ctx) { ctx.definirSetor(ctx.setor === p.seriesName ? 'Consolidado' : p.seriesName); }
    },
    {
      id: 'g-nucleo', titulo: 'Desempenho por fazenda (núcleo) e retiro', dimensao: 'nucleo', seletorNivel: true,
      opcao(ctx) {
        const nivel = ctx.nivelLocal('g-nucleo');
        const regs = ctx.regs(nivel);
        const itens = U.unicos(regs.map(r => r[nivel])).sort();
        if (!itens.length) return semDados();
        const sel = ctx.sel(nivel);
        const ags = itens.map(i => M.agregar(regs.filter(r => r[nivel] === i), ctx.sel('etapa')));
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: ps => {
            const a = ags[ps[0].dataIndex]; return `<b>${itens[ps[0].dataIndex]}</b><br>Lotes: ${a.lotes}<br>Entrada (D0 1ª IATF): ${U.int(a.entrada)}<br>Inseminações: ${U.int(a.tot.ia)}<br>Diagnosticadas: ${U.int(a.tot.dg)}<br>Prenhes: ${U.int(a.tot.p)}<br>Taxa: <b>${a.tot.dg ? U.pct(a.tot.taxa) : 'aguardando diagnóstico'}</b>`;
          } },
          grid: { left: 12, right: 16, top: 40, bottom: 8, containLabel: true },
          xAxis: eixoCat(itens, { axisLabel: { color: COR.textoSec, fontSize: 10, interval: 0, rotate: itens.length > 7 ? 30 : 0 } }), yAxis: eixoPct(),
          legend: { show: false },
          series: [{ name: 'Taxa de prenhez', type: 'bar', barMaxWidth: 44, itemStyle: { color: COR.escuro },
            data: ags.map((a, i) => ({ value: a.tot.taxa, n: a.tot, itemStyle: { color: COR.escuro, borderRadius: [4, 4, 0, 0], opacity: (sel.size === 0 || sel.has(itens[i])) ? 1 : 0.28 } })),
            label: { show: true, position: 'top', fontSize: 10, color: COR.texto, formatter: p => (p.value == null ? 's/ DG' : U.pct(p.value) + '\n(' + U.int(p.data.n.p) + '/' + U.int(p.data.n.dg) + ')') } }]
        });
      },
      clique(p, ctx, ev) { ctx.alternar(ctx.nivelLocal('g-nucleo'), p.name, ev); }
    },
    {
      id: 'g-desvio', titulo: 'Desvio da taxa de prenhez em relação à meta, por categoria', dimensao: 'categoria', seletorEtapa: true,
      opcao(ctx) {
        const k = ctx.etapaLocal('g-desvio') || 1;
        const regs = ctx.regs('categoria');
        const cats = ctx.categorias(regs);
        const linhas = cats.map(c => { const a = M.agregar(regs.filter(r => r.categoria === c), new Set([k])).tot; const m = ctx.metaCat(k, c); return { c, a, m, d: a.dg && m != null ? a.taxa - m : null }; })
          .filter(x => x.d != null).sort((x, y) => x.d - y.d);
        if (!linhas.length) return semDados('Sem diagnósticos na ' + ETQ[k - 1] + ' para os filtros selecionados');
        const sel = ctx.sel('categoria');
        return base({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, formatter: ps => { const x = linhas[ps[0].dataIndex]; return `<b>${x.c}</b> – ${ETQ[k - 1]}<br>Realizado: ${U.pct(x.a.taxa)}<br>Meta: ${U.pct(x.m)}<br>Desvio: <b>${U.pp(x.d)}</b>`; } },
          grid: { left: 12, right: 50, top: 16, bottom: 8, containLabel: true },
          yAxis: eixoCat(linhas.map(x => x.c), { axisLabel: { color: COR.textoSec, fontSize: 11 } }),
          xAxis: eixoVal({ axisLabel: { color: COR.textoSec, fontSize: 10, formatter: v => U.pp(v).replace(' p.p.', '') } }),
          legend: { show: false },
          series: [{ type: 'bar', name: 'Desvio', barMaxWidth: 22,
            data: linhas.map(x => ({ value: x.d, itemStyle: { color: x.d >= 0 ? COR.verde : COR.vermelho, borderRadius: x.d >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4], opacity: (sel.size === 0 || sel.has(x.c)) ? 1 : 0.28 } })),
            label: { show: true, position: 'right', fontSize: 11, color: COR.texto, formatter: p => U.pp(p.value) },
            markLine: { symbol: 'none', silent: true, lineStyle: { color: COR.cinzaEsc }, label: { show: false }, data: [{ xAxis: 0 }] } }]
        });
      },
      clique(p, ctx, ev) { ctx.alternar('categoria', p.name, ev); }
    },
    {
      id: 'g-evolucao', titulo: 'Evolução da estação – entradas e prenhezes acumuladas por data do D0', dimensao: 'dia',
      opcao(ctx) {
        const regs = ctx.regs('dia').filter(r => r.data);
        if (!regs.length) return semDados();
        const selDia = ctx.sel('dia');
        const datas = U.unicos(regs.map(r => r.data.getTime())).sort((a, b) => a - b);
        let e = 0, p = 0, ia = 0;
        const sel = ctx.sel('etapa');
        const entr = [], pren = [], ins = [];
        datas.forEach(t => {
          const rs = regs.filter(r => r.data.getTime() === t);
          const ag = M.agregar(rs, sel);
          e += ag.entrada; p += ag.tot.p; ia += ag.porEtapa[1].ia;
          entr.push([t, e]); ins.push([t, ia]); pren.push([t, p]);
        });
        const linha = (nome, d, cor, larg, tipo) => ({ name: nome, type: 'line', step: 'end', showSymbol: true, symbolSize: 7,
          data: d.map(v => ({ value: v, itemStyle: { color: cor, opacity: (selDia.size === 0 || selDia.has(U.fmtData(new Date(v[0])))) ? 1 : 0.25 }, symbolSize: selDia.has(U.fmtData(new Date(v[0]))) ? 13 : 7 })), lineStyle: { width: larg, color: cor, type: tipo || 'solid' }, itemStyle: { color: cor },
          endLabel: { show: true, formatter: q => U.int(q.value[1]), color: cor, fontWeight: 'bold', fontSize: 11 } });
        return base({
          tooltip: { trigger: 'axis', confine: true, formatter: ps => `<b>Até ${U.fmtData(new Date(ps[0].value[0]))}</b><br>` + ps.map(q => `${q.marker}${q.seriesName}: <b>${U.int(q.value[1])}</b>`).join('<br>') },
          grid: { left: 12, right: 60, top: 40, bottom: 8, containLabel: true },
          xAxis: { type: 'time', axisLabel: { color: COR.textoSec, fontSize: 10, formatter: v => new Date(v).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) }, splitLine: { show: false } },
          yAxis: eixoVal(),
          series: [linha('Entradas na estação (D0)', entr, COR.escuro, 3), linha('Inseminadas na 1ª IATF', ins, COR.claro, 2, 'dashed'), linha('Prenhes (lotes com DG)', pren, COR.verde, 2)]
        });
      },
      clique(p, ctx, ev) { const v = p.value || (p.data && p.data.value); if (v) ctx.alternar('dia', U.fmtData(new Date(v[0])), ev); }
    }
  ];

  G.Graficos = { GRAFICOS, COR, ETQ };
})(window);
