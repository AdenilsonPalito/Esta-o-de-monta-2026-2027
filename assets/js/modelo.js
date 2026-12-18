/* Modelo de dados – transforma o conteúdo exportado dos arquivos Excel em registros e indicadores.
   Toda a metodologia segue a planilha INPUT:
     Inseminadas  = soma de QT IAk         (SUMIF BDD!QT IAk)
     Diagnosticadas = soma de QT DGk       (SUMIF BDD!QT DGk)
     Prenhas      = soma de PRENHASk       (SUMIF BDD!PRENHASk)
     P/IATF       = Prenhas ÷ Diagnosticadas            (INPUT!F36, F49, F60, F65)
     GERAL        = Σ Prenhas ÷ Σ Diagnosticadas (todas as IATFs)   (INPUT!C73)
     Entrada (D0) = soma de QT D01 por mês de DATA D01  (INPUT!C4:G4)
     Serviços IATF = soma de QT IA1..IA4               (INPUT!B23)
   Indicadores derivados por aritmética simples dos mesmos campos (documentados no relatório):
     Vazias = Diagnosticadas − Prenhas ; Pendentes de DG = Inseminadas dos lotes sem DG lançado. */
(function (G) {
  'use strict';
  const U = G.U;
  const ETAPAS = [1, 2, 3, 4];
  const SETORES = ['Itaquirai', 'Paranhos'];

  // ------------------------------------------------------------------------------------------
  // BDD -> registros de lote
  // ------------------------------------------------------------------------------------------
  function indiceCabecalho(cab) {
    const idx = {};
    cab.forEach((h, i) => { const k = U.chaveCab(h); if (k && !(k in idx)) idx[k] = i; });
    const obrig = ['LOTE', 'CATEGORIA', 'QTD01', 'DATAD01'];
    ETAPAS.forEach(k => obrig.push('QTIA' + k, 'QTDG' + k, 'PRENHAS' + k));
    const faltando = obrig.filter(k => !(k in idx));
    return { idx, faltando };
  }

  function lerValor(v) {
    if (U.isNum(v)) return { n: v, t: null };
    if (v == null || v === '') return { n: null, t: null };
    if (typeof v === 'string' && v.indexOf('#ERRO:') === 0) return { n: null, t: v.slice(6), erro: true };
    return { n: null, t: String(v) };
  }

  function partesLote(nome) {
    const p = String(nome).split('-').map(s => s.trim()).filter(Boolean);
    const nucleo = p[0] ? p[0].toUpperCase() : '(não identificado)';
    let retiro = p[1] && /^[A-Za-z]{2,3}$/.test(p[1]) ? p[1].toUpperCase() : null;
    return { nucleo, retiro: retiro ? nucleo + ' · ' + retiro : nucleo + ' · (sem código)' };
  }

  function construirRegistros(arquivo, setor) {
    const res = { registros: [], avisos: [], erro: null };
    if (!arquivo || !arquivo.bdd) { res.erro = 'Sem dados'; return res; }
    const { idx, faltando } = indiceCabecalho(arquivo.bdd.cabecalho);
    if (faltando.length) { res.erro = 'Colunas não encontradas na BDD: ' + faltando.join(', '); return res; }
    const col = (row, k) => row[idx[k] + 1];   // posição 0 = nº da linha do Excel
    for (const row of arquivo.bdd.linhas) {
      const linha = row[0];
      const lote = col(row, 'LOTE');
      if (lote == null || String(lote).trim() === '') {
        res.avisos.push({ linha, msg: 'Linha com valores mas sem nome de LOTE – desconsiderada.' });
        continue;
      }
      const categoria = String(col(row, 'CATEGORIA') == null ? '(sem categoria)' : col(row, 'CATEGORIA')).trim();
      const d0data = U.dataExcel(col(row, 'DATAD01'));
      const etapas = ETAPAS.map(k => {
        const d0 = lerValor(col(row, 'QTD0' + k)), ia = lerValor(col(row, 'QTIA' + k));
        const dg = lerValor(col(row, 'QTDG' + k)), p = lerValor(col(row, 'PRENHAS' + k));
        const textos = [d0.t, ia.t, dg.t, p.t].filter(Boolean);
        const repasse = textos.some(t => /repasse/i.test(t));
        let status = null;
        if (repasse) status = 'repasse';
        else if (dg.n != null) status = 'diagnosticado';
        else if (ia.n != null) status = 'aguardando_dg';
        else if (d0.n != null) status = 'aguardando_ia';
        textos.filter(t => !/repasse/i.test(t)).forEach(t =>
          res.avisos.push({ linha, msg: `Texto "${t}" em campo numérico da ${k}ª IATF (lote ${lote}) – não somado, igual ao Excel.` }));
        return { k, d0: d0.n, ia: ia.n, dg: dg.n, p: p.n, textos, repasse, status };
      });
      let situacao = 'Sem lançamento';
      for (let i = 3; i >= 0; i--) {
        const e = etapas[i];
        if (e.status) {
          situacao = e.status === 'repasse' ? 'Repasse (touro)'
            : e.status === 'diagnosticado' ? `${e.k}ª IATF · diagnosticado`
            : e.status === 'aguardando_dg' ? `${e.k}ª IATF · aguardando DG`
            : `${e.k}ª IATF · aguardando IA`;
          break;
        }
      }
      const pl = partesLote(lote);
      res.registros.push({
        setor, linha, lote: String(lote).trim(), categoria, catKey: U.norm(categoria),
        nucleo: pl.nucleo, retiro: pl.retiro, data: d0data,
        mes: d0data ? U.MESES[d0data.getMonth()] : '(sem data)', mesOrdem: d0data ? d0data.getFullYear() * 12 + d0data.getMonth() : 0,
        etapas, situacao
      });
    }
    return res;
  }

  // ------------------------------------------------------------------------------------------
  // INPUT -> previsto, metas e valores calculados pelo Excel (para conferência)
  // ------------------------------------------------------------------------------------------
  function lerInput(arquivo) {
    const cel = (arquivo && arquivo.abas && arquivo.abas.INPUT) || {};
    const v = ref => (ref in cel ? cel[ref] : null);
    const n = ref => (U.isNum(v(ref)) ? v(ref) : null);
    const colA = {};
    for (const ref in cel) { const m = /^A(\d+)$/.exec(ref); if (m) colA[+m[1]] = cel[ref]; }
    const linhaDe = (txt, aPartir) => {
      const alvo = U.norm(txt);
      const linhas = Object.keys(colA).map(Number).sort((a, b) => a - b);
      for (const r of linhas) if (r >= (aPartir || 1) && U.norm(colA[r]) === alvo) return r;
      return null;
    };
    const L = 'BCDEFGHIJ'.split('');
    const out = { previsto: { meses: [], total: null }, realizadoExcel: { meses: [], total: null }, servicos: {}, etapas: {}, geral: {}, prenhezPrevista: {}, atingimento: {}, celulas: cel };

    // Entrada na estação (D0): cabeçalho de meses + Previsto + Realizado
    const rD0 = linhaDe('Entrada na estação (D0)');
    if (rD0) {
      L.forEach(c => {
        const nome = v(c + rD0);
        if (nome == null) return;
        if (U.norm(nome) === 'total') {
          out.previsto.total = n(c + (rD0 + 1)); out.realizadoExcel.total = n(c + (rD0 + 2));
          out.previsto.refTotal = c + (rD0 + 1); out.realizadoExcel.refTotal = c + (rD0 + 2);
        } else if (U.MESES.some(m => U.norm(m) === U.norm(nome))) {
          out.previsto.meses.push({ mes: U.MESES.find(m => U.norm(m) === U.norm(nome)), valor: n(c + (rD0 + 1)), ref: c + (rD0 + 1) });
          out.realizadoExcel.meses.push({ mes: U.MESES.find(m => U.norm(m) === U.norm(nome)), valor: n(c + (rD0 + 2)), ref: c + (rD0 + 2) });
        }
      });
    }
    // Serviços IATF
    const rS = linhaDe('SERVIÇOS');
    if (rS) out.servicos = { previsto: n('B' + (rS + 1)), realizado: n('B' + (rS + 2)), refPrev: 'B' + (rS + 1), refReal: 'B' + (rS + 2) };

    // Blocos IATF 1..4 (categoria | Inseminadas | Diagnosticadas | Prenhas | META | P/IATF)
    ETAPAS.forEach(k => {
      let r0 = linhaDe('IATF ' + k) || linhaDe('IATF' + k);
      if (!r0) return;
      const bloco = { linhaTitulo: r0, categorias: [], total: null };
      for (let r = r0 + 2; r < r0 + 30; r++) {
        const a = colA[r];
        if (a != null && U.norm(a) === 'total') {
          bloco.total = { linha: r, ia: n('B' + r), dg: n('C' + r), p: n('D' + r), meta: n('E' + r), taxa: n('F' + r) };
          break;
        }
        if (a == null || String(a).trim() === '') continue;
        bloco.categorias.push({ linha: r, nome: String(a).trim(), key: U.norm(a), ia: n('B' + r), dg: n('C' + r), p: n('D' + r), meta: n('E' + r), taxa: n('F' + r) });
      }
      out.etapas[k] = bloco;
    });

    // Quadro SERVIÇO | total | REALIZADO | META  (IATF1..4 e GERAL)
    const rServ = linhaDe('SERVIÇO');
    if (rServ) {
      for (let r = rServ + 1; r <= rServ + 6; r++) {
        const a = colA[r]; if (a == null) continue;
        const key = U.norm(a).replace(/\s/g, '');
        if (key === 'geral') out.geral = { linha: r, taxa: n('C' + r), meta: n('D' + r) };
        else { const m = /^iatf(\d)$/.exec(key); if (m) out.geral['iatf' + m[1]] = { linha: r, taxa: n('C' + r), meta: n('D' + r) }; }
      }
    }
    // PRENHEZ | PREVISTO | REALIZADO | PREV ACUMULADO | PREV REALIZADO
    const rP = linhaDe('PRENHEZ');
    if (rP) {
      for (let r = rP + 1; r <= rP + 4; r++) {
        const m = /(\d)/.exec(String(colA[r] || '')); if (!m) continue;
        out.prenhezPrevista[+m[1]] = { linha: r, previsto: n('B' + r), realizado: n('C' + r), prevAcum: n('D' + r), realAcum: n('E' + r) };
      }
      // Segundo bloco PRENHEZ: atingimento (realizado ÷ meta)
      const rP2 = linhaDe('PRENHEZ', rP + 1);
      if (rP2) {
        for (let r = rP2 + 1; r <= rP2 + 5; r++) {
          const a = U.norm(colA[r] || '').replace(/\s/g, '');
          const m = /^iatf(\d)$/.exec(a);
          if (m) out.atingimento[+m[1]] = { linha: r, valor: n('E' + r) };
          else if (a === 'geral') out.atingimento.geral = { linha: r, valor: n('E' + r) };
        }
      }
    }
    return out;
  }

  function metaCategoria(input, k, catKey) {
    const b = input && input.etapas[k];
    if (!b) return null;
    const c = b.categorias.find(x => x.key === catKey);
    return c ? c.meta : null;
  }

  // ------------------------------------------------------------------------------------------
  // Agregação
  // ------------------------------------------------------------------------------------------
  function novaEtapa(k) { return { k, prot: 0, ia: 0, dg: 0, p: 0, vaz: 0, pend: 0, perdaIaDg: 0, lotes: 0, lotesDg: 0, lotesPend: 0, repasseLotes: 0, repasseAnimais: 0 }; }

  /** Agrega registros. etapasSel: Set de etapas consideradas (vazio = todas). */
  function agregar(registros, etapasSel) {
    const sel = k => !etapasSel || etapasSel.size === 0 || etapasSel.has(k);
    const porEtapa = {}; ETAPAS.forEach(k => { porEtapa[k] = novaEtapa(k); });
    let entrada = 0, lotes = 0;
    for (const r of registros) {
      lotes++;
      const e1 = r.etapas[0];
      if (e1.d0 != null) entrada += e1.d0;
      for (const e of r.etapas) {
        const a = porEtapa[e.k];
        if (e.d0 != null) a.prot += e.d0;
        if (e.ia != null) a.ia += e.ia;
        if (e.dg != null) a.dg += e.dg;
        if (e.p != null) a.p += e.p;
        if (e.status) a.lotes++;
        if (e.dg != null) { a.lotesDg++; if (e.ia != null) a.perdaIaDg += (e.ia - e.dg); }
        if (e.ia != null && e.dg == null) { a.pend += e.ia; a.lotesPend++; }
        if (e.repasse) { a.repasseLotes++; const ant = r.etapas[e.k - 2]; if (ant && ant.dg != null && ant.p != null) a.repasseAnimais += (ant.dg - ant.p); }
      }
    }
    ETAPAS.forEach(k => { const a = porEtapa[k]; a.vaz = a.dg - a.p; a.taxa = U.div(a.p, a.dg); });
    const tot = novaEtapa(0);
    ETAPAS.filter(sel).forEach(k => {
      const a = porEtapa[k];
      ['prot', 'ia', 'dg', 'p', 'vaz', 'pend', 'perdaIaDg', 'lotesDg', 'lotesPend', 'repasseLotes', 'repasseAnimais'].forEach(f => { tot[f] += a[f]; });
    });
    tot.taxa = U.div(tot.p, tot.dg);
    return { porEtapa, tot, entrada, lotes, servicos: U.soma(ETAPAS, k => porEtapa[k].ia) };
  }

  // ------------------------------------------------------------------------------------------
  // Conjunto de dados completo
  // ------------------------------------------------------------------------------------------
  function carregar(raw) {
    const ds = { raw, setores: {}, input: {}, registros: [], erros: [], avisos: [], arquivos: {} };
    const arqs = (raw && raw.arquivos) || {};
    ['Consolidado', 'Itaquirai', 'Paranhos'].forEach(k => {
      const a = arqs[k];
      ds.arquivos[k] = a || null;
      ds.input[k] = lerInput(a);
      if (!a) ds.erros.push(`Arquivo ${k}: não lido.`);
      else if (a.erro) ds.erros.push(`Arquivo ${k}: ${a.erro}${a.desatualizado ? ' (exibindo os últimos dados válidos)' : ''}`);
    });
    SETORES.forEach(s => {
      const r = construirRegistros(arqs[s], s);
      if (r.erro) ds.erros.push(`BDD ${s}: ${r.erro}`);
      r.avisos.forEach(a => ds.avisos.push(Object.assign({ setor: s }, a)));
      ds.setores[s] = r.registros;
      ds.registros.push(...r.registros);
    });
    // BDD do arquivo Consolidado – usada SOMENTE para conferência (evita contagem em duplicidade)
    const rc = construirRegistros(arqs.Consolidado, 'Consolidado');
    ds.registrosArquivoConsolidado = rc.registros;
    if (rc.erro) ds.erros.push(`BDD Consolidado: ${rc.erro}`);
    // Lotes repetidos dentro de um mesmo setor
    SETORES.forEach(s => {
      const cont = {};
      ds.setores[s].forEach(r => { cont[r.lote] = (cont[r.lote] || 0) + 1; });
      Object.keys(cont).filter(l => cont[l] > 1).forEach(l => ds.avisos.push({ setor: s, msg: `Lote "${l}" aparece ${cont[l]} vezes na BDD (verificar duplicidade).` }));
    });
    return ds;
  }

  G.Modelo = { ETAPAS, SETORES, carregar, agregar, lerInput, metaCategoria, construirRegistros };
})(window);
