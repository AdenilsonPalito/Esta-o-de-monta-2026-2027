/* Validação automática Dashboard x Excel – executada a cada atualização dos dados.
   Compara os valores calculados pelo dashboard (a partir da BDD) com os valores calculados pelo
   próprio Excel na aba INPUT de cada arquivo. Resultado: tabela de validação exibida no painel
   "Validação dos dados" e exportável em CSV. */
(function (G) {
  'use strict';
  const U = G.U, M = G.Modelo;

  function validar(ds) {
    const linhas = [];
    const add = (setor, grupo, indicador, ref, excel, dash, tipo, obs) => {
      let dif = null, status;
      if (excel == null && dash == null) { status = 'OK'; dif = 0; }
      else if (tipo === 'pct' && excel == null && dash === 0) {
        // Fórmula do Excel =IF(Prenhas=0,"",...) exibe vazio quando há diagnóstico e nenhuma prenhe; o dashboard mostra 0,0%.
        status = 'OK'; obs = (obs ? obs + ' ' : '') + 'Excel exibe vazio quando Prenhas = 0 (fórmula IF(D=0,"",...)); dashboard exibe 0,0% porque há diagnóstico.';
      }
      else if (excel == null || dash == null) {
        // Percentual sem diagnóstico: Excel mostra vazio e o dashboard "—" (não disponível) => equivalente
        status = (tipo === 'pct' && (excel == null || excel === '') && dash == null) ? 'OK' : 'Divergente';
      } else {
        dif = dash - excel;
        const tol = tipo === 'pct' ? 1e-9 : 0;
        status = Math.abs(dif) <= tol ? 'OK' : 'Divergente';
      }
      linhas.push({ setor, grupo, indicador, ref, excel, dash, dif, status, tipo, obs: obs || '' });
    };

    ['Consolidado', 'Itaquirai', 'Paranhos'].forEach(setor => {
      const regs = setor === 'Consolidado' ? ds.registros : ds.setores[setor];
      const inp = ds.input[setor];
      const ag = M.agregar(regs);
      if (!ds.arquivos[setor]) { add(setor, 'Arquivo', 'Leitura do arquivo', '', null, null, 'n', 'Arquivo não lido'); return; }

      // Entrada na estação (D0)
      add(setor, 'Entrada na estação', 'Fêmeas planejadas (previsto D0) – total', 'INPUT!' + (inp.previsto.refTotal || 'H3'), inp.previsto.total, inp.previsto.total, 'n', 'Valor digitado no Excel, exibido diretamente');
      add(setor, 'Entrada na estação', 'Fêmeas que entraram na estação (D0) – total', 'INPUT!' + (inp.realizadoExcel.refTotal || 'H4'), inp.realizadoExcel.total, ag.entrada, 'n');
      inp.realizadoExcel.meses.forEach(m => {
        const v = U.soma(regs.filter(r => r.mes === m.mes), r => U.num(r.etapas[0].d0));
        add(setor, 'Entrada na estação', `Entrada (D0) – ${m.mes}`, 'INPUT!' + m.ref, m.valor, v, 'n');
      });
      // Meses presentes na BDD mas ausentes do INPUT
      U.unicos(regs.map(r => r.mes)).filter(m => !inp.realizadoExcel.meses.some(x => x.mes === m)).forEach(m => {
        const v = U.soma(regs.filter(r => r.mes === m), r => U.num(r.etapas[0].d0));
        if (v) add(setor, 'Entrada na estação', `Entrada (D0) – ${m} (mês sem coluna no INPUT)`, '—', 0, v, 'n', 'Animais da BDD não considerados no INPUT');
      });
      add(setor, 'Serviços', 'Serviços de IATF realizados (Σ inseminações 1ª a 4ª)', 'INPUT!' + (inp.servicos.refReal || 'B23'), inp.servicos.realizado, ag.servicos, 'n');

      // Por etapa
      M.ETAPAS.forEach(k => {
        const b = inp.etapas[k], a = ag.porEtapa[k];
        if (!b || !b.total) { add(setor, `${k}ª IATF`, 'Bloco não encontrado no INPUT', '—', null, a.ia || null, 'n'); return; }
        const r = b.total.linha;
        add(setor, `${k}ª IATF`, 'Inseminadas', 'INPUT!B' + r, b.total.ia, a.ia, 'n');
        add(setor, `${k}ª IATF`, 'Diagnosticadas', 'INPUT!C' + r, b.total.dg, a.dg, 'n');
        add(setor, `${k}ª IATF`, 'Prenhes', 'INPUT!D' + r, b.total.p, a.p, 'n');
        add(setor, `${k}ª IATF`, 'Vazias (Diagnosticadas − Prenhes)', `INPUT!C${r}-D${r}`, (b.total.dg != null && b.total.p != null) ? b.total.dg - b.total.p : null, a.vaz, 'n');
        add(setor, `${k}ª IATF`, 'Taxa de prenhez (P/IATF)', 'INPUT!F' + r, b.total.taxa, a.taxa, 'pct');
        b.categorias.forEach(c => {
          const rc = regs.filter(x => x.catKey === c.key);
          const ac = M.agregar(rc).porEtapa[k];
          add(setor, `${k}ª IATF – ${c.nome}`, 'Inseminadas', 'INPUT!B' + c.linha, c.ia, ac.ia, 'n');
          add(setor, `${k}ª IATF – ${c.nome}`, 'Diagnosticadas', 'INPUT!C' + c.linha, c.dg, ac.dg, 'n');
          add(setor, `${k}ª IATF – ${c.nome}`, 'Prenhes', 'INPUT!D' + c.linha, c.p, ac.p, 'n');
          add(setor, `${k}ª IATF – ${c.nome}`, 'Taxa de prenhez', 'INPUT!F' + c.linha, c.taxa, ac.taxa, 'pct');
        });
        // Categorias da BDD com valores nesta etapa e ausentes da lista do INPUT (não entram no total do Excel)
        U.unicos(regs.map(x => x.categoria)).forEach(cat => {
          if (b.categorias.some(c => c.key === U.norm(cat))) return;
          const ac = M.agregar(regs.filter(x => x.categoria === cat)).porEtapa[k];
          if (ac.ia || ac.dg || ac.p) add(setor, `${k}ª IATF – ${cat}`, 'Categoria ausente da lista do INPUT', '—', 0, ac.ia, 'n', 'Animais da BDD não considerados no INPUT');
        });
      });
      if (inp.geral && inp.geral.linha) add(setor, 'Geral', 'Taxa de prenhez geral (Σ prenhes ÷ Σ diagnosticadas)', 'INPUT!C' + inp.geral.linha, inp.geral.taxa, ag.tot.taxa, 'pct');
      M.ETAPAS.forEach(k => {
        const pp = inp.prenhezPrevista[k];
        if (pp) add(setor, 'Prenhez prevista x realizada', `Prenhes realizadas – ${k}ª IATF`, 'INPUT!C' + pp.linha, pp.realizado, ag.porEtapa[k].p, 'n');
      });
    });

    // ---- Consolidado = Itaquirai + Paranhos ----
    const ci = ds.input.Consolidado, ii = ds.input.Itaquirai, pi = ds.input.Paranhos;
    const somaOuNull = (a, b) => (a == null && b == null ? null : U.num(a) + U.num(b));
    const consist = (indicador, ref, vc, vsoma, obs) => {
      const dif = (vc == null || vsoma == null) ? null : vc - vsoma;
      linhas.push({ setor: 'Consolidado', grupo: 'Consistência Consolidado = Itaquirai + Paranhos', indicador, ref, excel: vc, dash: vsoma, dif,
        status: dif === 0 || (vc == null && vsoma == null) ? 'OK' : 'Atenção', tipo: 'n', obs: obs || 'Coluna "Dashboard" = soma dos arquivos dos setores' });
    };
    ci.previsto.meses.forEach(m => {
      const a = ii.previsto.meses.find(x => x.mes === m.mes), b = pi.previsto.meses.find(x => x.mes === m.mes);
      consist(`Previsto D0 – ${m.mes}`, 'INPUT!' + m.ref, m.valor, somaOuNull(a && a.valor, b && b.valor), 'Valor digitado no Consolidado x soma dos setores');
    });
    consist('Previsto D0 – total', 'INPUT!' + (ci.previsto.refTotal || 'H3'), ci.previsto.total, somaOuNull(ii.previsto.total, pi.previsto.total), 'Valor digitado no Consolidado x soma dos setores');
    consist('Serviços IATF previstos', 'INPUT!B22', ci.servicos.previsto, somaOuNull(ii.servicos.previsto, pi.servicos.previsto), 'Valor digitado no Consolidado x soma dos setores');
    M.ETAPAS.forEach(k => {
      const c = ci.prenhezPrevista[k], a = ii.prenhezPrevista[k], b = pi.prenhezPrevista[k];
      if (c) consist(`Prenhez prevista – ${k}ª IATF`, 'INPUT!B' + c.linha, c.previsto, somaOuNull(a && a.previsto, b && b.previsto), 'Valor digitado no Consolidado x soma dos setores');
    });
    // BDD do arquivo Consolidado x BDDs dos setores
    const chave = r => r.lote;
    const doc = new Map(ds.registrosArquivoConsolidado.map(r => [chave(r), r]));
    const dos = new Map(ds.registros.map(r => [chave(r), r]));
    let difLotes = [];
    dos.forEach((r, k) => {
      const c = doc.get(k);
      if (!c) { difLotes.push(`${k}: ausente no Consolidado`); return; }
      const campos = [];
      if (c.categoria !== r.categoria) campos.push('categoria');
      r.etapas.forEach((e, i) => ['d0', 'ia', 'dg', 'p'].forEach(f => { if (e[f] !== c.etapas[i][f] || e.textos.join() !== c.etapas[i].textos.join()) campos.push(f.toUpperCase() + (i + 1)); }));
      if ((r.data && r.data.getTime()) !== (c.data && c.data.getTime())) campos.push('DATA D01');
      if (campos.length) difLotes.push(`${k}: ${U.unicos(campos).join(', ')}`);
    });
    doc.forEach((r, k) => { if (!dos.has(k)) difLotes.push(`${k}: existe só no Consolidado`); });
    linhas.push({ setor: 'Consolidado', grupo: 'Consistência Consolidado = Itaquirai + Paranhos', indicador: 'BDD do Consolidado idêntica à soma das BDDs dos setores (lote a lote)', ref: 'BDD',
      excel: ds.registrosArquivoConsolidado.length, dash: ds.registros.length, dif: difLotes.length, status: difLotes.length ? 'Atenção' : 'OK', tipo: 'n',
      obs: difLotes.length ? 'Diferenças: ' + difLotes.slice(0, 12).join(' | ') + (difLotes.length > 12 ? ` (+${difLotes.length - 12})` : '') : 'Nº de lotes: Excel = arquivo Consolidado; Dashboard = Itaquirai + Paranhos' });
    const resumo = { total: linhas.length, ok: linhas.filter(l => l.status === 'OK').length, div: linhas.filter(l => l.status === 'Divergente').length, aten: linhas.filter(l => l.status === 'Atenção').length };
    return { linhas, resumo };
  }

  function csv(res) {
    const fmt = (v, t) => (v == null ? '' : t === 'pct' ? (v * 100).toFixed(4).replace('.', ',') + '%' : String(v).replace('.', ','));
    const cab = ['Setor', 'Grupo', 'Indicador', 'Referência Excel', 'Valor no Excel', 'Valor no Dashboard', 'Diferença', 'Status', 'Observação'];
    const q = s => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
    const rows = res.linhas.map(l => [l.setor, l.grupo, l.indicador, l.ref, fmt(l.excel, l.tipo), fmt(l.dash, l.tipo), fmt(l.dif, l.tipo), l.status, l.obs].map(q).join(';'));
    return '﻿' + cab.map(q).join(';') + '\r\n' + rows.join('\r\n');
  }

  G.Validacao = { validar, csv };
})(window);
