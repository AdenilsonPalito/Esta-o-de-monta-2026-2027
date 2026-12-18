/* Utilitários gerais – formatação, normalização e datas */
(function (G) {
  'use strict';
  const NF0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const NF1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const U = {
    /** Texto sem acentos, minúsculo e com espaços simples – usado para comparar categorias e cabeçalhos. */
    norm(s) {
      return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/\s+/g, ' ').trim();
    },
    /** Chave de cabeçalho: sem acentos, maiúsculo, sem espaços ("QT D01" -> "QTD01"). */
    chaveCab(s) { return U.norm(s).toUpperCase().replace(/[^A-Z0-9]/g, ''); },
    isNum(v) { return typeof v === 'number' && isFinite(v); },
    num(v) { return U.isNum(v) ? v : 0; },
    int(v) { return v == null ? '—' : NF0.format(v); },
    /** Percentual: null => "—" (resultado ainda não disponível), 0 => "0,0%". */
    pct(v, casas) {
      if (v == null || !isFinite(v)) return '—';
      const f = casas === 0 ? NF0 : NF1;
      return f.format(v * 100) + '%';
    },
    pp(v) {
      if (v == null || !isFinite(v)) return '—';
      const a = Math.abs(v * 100);
      // abaixo de 0,1 p.p. mostra 2 casas para não exibir "−0,0"
      const s = a > 0 && a < 0.05 ? new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(a) : NF1.format(a);
      return (v > 0 ? '+' : v < 0 ? '−' : '') + s + ' p.p.';
    },
    div(a, b) { return b > 0 ? a / b : null; },
    /** Número de série do Excel (sistema 1900) -> Date local (meia-noite). */
    dataExcel(serial) {
      if (!U.isNum(serial)) return null;
      const ms = Math.round((serial - 25569) * 86400000);
      const d = new Date(ms);
      return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    },
    fmtData(d) { return d ? d.toLocaleDateString('pt-BR') : '—'; },
    fmtDataHora(iso) {
      if (!iso) return '—';
      const d = new Date(iso);
      if (isNaN(d)) return iso;
      return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    },
    MESES: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'],
    esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },
    soma(arr, f) { let t = 0; for (const x of arr) t += f(x); return t; },
    unicos(arr) { return Array.from(new Set(arr)); },
    /** Comparação com tolerância de arredondamento (percentuais com 4 casas). */
    igual(a, b, tol) {
      if (a == null && b == null) return true;
      if (a == null || b == null) return false;
      return Math.abs(a - b) <= (tol == null ? 1e-9 : tol);
    }
  };
  G.U = U;
})(window);
