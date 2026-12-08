// Destaque da página inicial: a última contagem feita (pedido do Cristiano em 07/12/2026). Antes o destaque era a
// maior contagem de 24 h, que ficaria parada na mesma contagem para sempre.
//
// Regra:
//  1. Vale o dia mais recente da planilha, mesmo que só tenha contagem de 1 h.
//  2. Nesse dia, vale a maior janela que existir: 24 h, depois 12 h, depois 2 h, depois 1 h.
//  3. Se mais de um local foi contado nesse dia, vale o de maior janela e, no empate, o de mais ciclistas.
// Puro e sem DOM: roda no build (Astro) e no navegador (atualização ao vivo pela /api/contagens).

import type { Dados } from '../../functions/_lib/contagens';

export type Ultima = {
  local: string; nome: string; data: string; periodo: number; ciclistas: number;
  /** Outros locais contados no mesmo dia (não aparecem no cartão). */
  outrosLocais: number;
};

export function ultimaContagem(dados: Pick<Dados, 'contagens' | 'locais'>): Ultima | null {
  if (!dados.contagens.length) return null;
  const dia = dados.contagens.reduce((m, c) => (c.data > m ? c.data : m), '');
  const doDia = dados.contagens.filter((c) => c.data === dia);
  const melhor = [...doDia].sort((a, b) => b.periodo - a.periodo || b.ciclistas - a.ciclistas)[0];
  const nome = dados.locais.find((l) => l.id === melhor.local)?.nome ?? melhor.local;
  const locais = new Set(doDia.map((c) => c.local));
  return { local: melhor.local, nome, data: dia, periodo: melhor.periodo, ciclistas: melhor.ciclistas, outrosLocais: locais.size - 1 };
}

export type TextoCartao = { numero: string; titulo: string; sub: string };

/** Textos do cartão. `janelas` vem de `Dados.janelas` (ex.: { "1": [18, 19] }). */
export function textoCartao(u: Ultima, janelas: Dados['janelas']): TextoCartao {
  const horas = u.periodo === 1 ? '1 hora' : `${u.periodo} horas`;
  const j = janelas[String(u.periodo)];
  const faixa = u.periodo !== 24 && j ? `, das ${j[0]}h às ${j[1]}h` : '';
  return {
    numero: u.ciclistas.toLocaleString('pt-BR'),
    titulo: `ciclistas em ${horas}`,
    sub: `${u.nome}, ${u.data.split('-').reverse().join('/')}${faixa}.`,
  };
}
