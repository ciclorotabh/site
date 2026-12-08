import { describe, it, expect } from 'vitest';
import { montar, type Tabela } from '../functions/_lib/contagens';
import { ultimaContagem, textoCartao } from '../src/lib/ultimaContagem';

const CAB = ['Data', 'Horário', 'Período', 'Latitude', 'Longitude', 'Ciclistas', 'Fonte', 'Local', 'Tipo'];
const LAT = `19°55'15.9"S`, LON = `43°57'08.6"W`;
const linha = (d: string, h: string, p: string, c: number, local = 'Ciclovia Augusto de Lima') =>
  [d, h, p, LAT, LON, String(c), 'Cristiano Scarpelli', local, 'Video'];
// 24 horas que somam 380 (24/09/2026 na planilha real).
const HORAS = [6, 1, 2, 0, 1, 3, 7, 22, 32, 14, 17, 19, 10, 19, 22, 11, 18, 32, 49, 40, 20, 17, 10, 8];
const diaInteiro = (d: string, local?: string) => HORAS.map((c, h) => linha(d, String(h), '1 hora', c, local));
const dados = (...linhas: string[][]) => montar([CAB, ...linhas] as Tabela);

describe('ultimaContagem', () => {
  it('dia hora a hora: mostra a janela de 24 h', () => {
    const u = ultimaContagem(dados(...diaInteiro('29/09/2026')))!;
    expect(u).toMatchObject({ data: '2026-09-29', periodo: 24, ciclistas: 380, nome: 'Ciclovia Augusto de Lima', outrosLocais: 0 });
  });

  it('o dia mais recente vale mesmo com janela menor (não volta para a contagem de 24 h antiga)', () => {
    const d = dados(...diaInteiro('29/09/2026'), linha('15/10/2026', '', '1 hora', 38, 'Av. Augusto de Lima 1075'));
    expect(ultimaContagem(d)).toMatchObject({ data: '2026-10-15', periodo: 1, ciclistas: 38, nome: 'Av. Augusto de Lima 1075' });
  });

  it('sem 24 h no dia, usa 12 h; sem 12 h, usa 1 h', () => {
    const d = dados(linha('10/10/2026', '', '12 horas', 265), linha('10/10/2026', '', '1 hora', 49));
    expect(ultimaContagem(d)).toMatchObject({ periodo: 12, ciclistas: 265 });
  });

  it('dois locais no mesmo dia: maior janela primeiro, depois mais ciclistas', () => {
    const d = dados(linha('01/11/2026', '', '1 hora', 90, 'Praça 7'), ...diaInteiro('01/11/2026'));
    expect(ultimaContagem(d)).toMatchObject({ periodo: 24, nome: 'Ciclovia Augusto de Lima', outrosLocais: 1 });
    const empate = dados(linha('01/11/2026', '', '1 hora', 20, 'Praça 7'), linha('01/11/2026', '', '1 hora', 31, 'Rua da Bahia'));
    expect(ultimaContagem(empate)).toMatchObject({ periodo: 1, ciclistas: 31, nome: 'Rua da Bahia' });
  });

  it('planilha vazia: sem cartão', () => {
    expect(ultimaContagem({ contagens: [], locais: [] })).toBeNull();
  });
});

describe('textoCartao', () => {
  const janelas = { '1': [18, 19], '2': [17, 19], '12': [7, 19], '24': [0, 24] } as Record<string, [number, number]>;
  const u = { local: 'x', nome: 'Praça 7', data: '2025-08-28', outrosLocais: 0 };

  it('24 h: sem faixa de horário, número com ponto de milhar', () => {
    expect(textoCartao({ ...u, periodo: 24, ciclistas: 1409 }, janelas)).toEqual({
      numero: '1.409', titulo: 'ciclistas em 24 horas', sub: 'Praça 7, 28/08/2025.',
    });
  });

  it('1 h no singular e com a faixa; 12 h com a faixa', () => {
    expect(textoCartao({ ...u, periodo: 1, ciclistas: 21 }, janelas)).toMatchObject({ titulo: 'ciclistas em 1 hora', sub: 'Praça 7, 28/08/2025, das 18h às 19h.' });
    expect(textoCartao({ ...u, periodo: 12, ciclistas: 224 }, janelas)).toMatchObject({ titulo: 'ciclistas em 12 horas', sub: 'Praça 7, 28/08/2025, das 7h às 19h.' });
  });
});
