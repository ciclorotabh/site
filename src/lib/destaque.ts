// Chamada do CicloDados na página inicial ("Na Augusto de Lima, o número de ciclistas dobrou em um ano").
// O Cristiano edita título, texto, locais, anos e janela pelo painel (Páginas > Chamada da página inicial), no arquivo
// src/data/destaque-inicio.json. Os números saem da planilha. Pedido dele em 07/12/2026: antes a chamada era fixa
// no código.
//
// Regras:
//  - Cada local do painel casa com todos os locais da planilha que contêm o texto (sem acento e sem diferença de
//    maiúscula): "Augusto de Lima" pega os três. Ordem: a do painel; dentro de um texto, a da planilha.
//  - Local sem contagem nos dois anos, na janela escolhida, sai da chamada e vira aviso no build.
//  - Sem nenhuma linha, a chamada some (nunca quebra o build nem mostra gráfico vazio).

import { slug, type Dados } from '../../functions/_lib/contagens';

export type Janela = '1' | '12' | '24';
export type Destaque = { mostrar: boolean; titulo: string; texto: string; janela: Janela; anoA: string; anoB: string; locais: string[] };
export type LinhaDestaque = { nome: string; va: number; vb: number; pct: number | null };

export const MAX_LINHAS = 5;
export const UNIDADE: Record<Janela, string> = {
  '1': 'ciclistas por hora',
  '12': 'ciclistas das 7h às 19h',
  '24': 'ciclistas em 24 horas',
};
/** Frase de método, automática: muda junto com a janela, para o texto do painel nunca descrever a janela errada. */
export const METODO: Record<Janela, string> = {
  '1': 'Média das contagens de 1 hora, das 18h às 19h, em cada ano.',
  '12': 'Média das contagens de 12 horas, das 7h às 19h, em cada ano.',
  '24': 'Média das contagens de 24 horas em cada ano.',
};

/** Confere o JSON do painel. Inválido: null (a chamada some e o build avisa). */
export function lerDestaque(bruto: unknown): Destaque | null {
  const o = (bruto ?? {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const ano = (v: unknown) => (/^\d{4}$/.test(String(v ?? '').trim()) ? String(v).trim() : '');
  const janela = String(o.janela ?? '1') as Janela;
  const d: Destaque = {
    mostrar: o.mostrar !== false,
    titulo: texto(o.titulo),
    texto: texto(o.texto),
    janela: janela in UNIDADE ? janela : '1',
    anoA: ano(o.anoA),
    anoB: ano(o.anoB),
    locais: Array.isArray(o.locais) ? o.locais.map(texto).filter(Boolean) : [],
  };
  if (!d.titulo || !d.anoA || !d.anoB || !d.locais.length) return null;
  return d;
}

export function linhasDestaque(d: Destaque, dados: Pick<Dados, 'locais'>): { linhas: LinhaDestaque[]; avisos: string[] } {
  const avisos: string[] = [];
  const linhas: LinhaDestaque[] = [];
  const vistos = new Set<string>();
  for (const pedido of d.locais) {
    const alvo = slug(pedido);
    const achados = dados.locais.filter((l) => slug(l.nome).includes(alvo));
    if (!alvo || !achados.length) { avisos.push(`local não encontrado na planilha: "${pedido}"`); continue; }
    for (const l of achados) {
      if (vistos.has(l.id)) continue;
      vistos.add(l.id);
      const m = l.mediaPorJanelaAno?.[d.janela] ?? {};
      const va = m[d.anoA], vb = m[d.anoB];
      if (va === undefined || vb === undefined) {
        const falta = [va === undefined ? d.anoA : null, vb === undefined ? d.anoB : null].filter(Boolean).join(' e ');
        avisos.push(`${l.nome}: sem contagem de ${d.janela} h em ${falta}`);
        continue;
      }
      linhas.push({ nome: l.nome, va, vb, pct: va ? ((vb - va) / va) * 100 : null });
    }
  }
  if (linhas.length > MAX_LINHAS) {
    avisos.push(`${linhas.length} locais na chamada; ficam os ${MAX_LINHAS} primeiros`);
    linhas.length = MAX_LINHAS;
  }
  return { linhas, avisos };
}

/** +97%, −13%, +4,5% (uma casa abaixo de 10%), 0%. Igual ao CicloDados. */
export function fmtPct(p: number): string {
  const c = Math.abs(p) < 10 ? 1 : 0;
  const r = Number(p.toFixed(c));
  if (r === 0) return '0%';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c })}%`;
}

/** 1 h com uma casa (17,4 por hora); 12 h e 24 h em inteiro (1.324). */
export function fmtValor(v: number, j: Janela): string {
  return j === '1'
    ? v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : Math.round(v).toLocaleString('pt-BR');
}
