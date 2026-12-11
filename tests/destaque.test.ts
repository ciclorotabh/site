import { describe, it, expect } from 'vitest';
import { montar, type Tabela } from '../functions/_lib/contagens';
import { lerDestaque, linhasDestaque, fmtPct, fmtValor, MAX_LINHAS, type Destaque } from '../src/lib/destaque';
import padrao from '../src/data/destaque-inicio.json';

const CAB = ['Data', 'Horário', 'Período', 'Latitude', 'Longitude', 'Ciclistas', 'Fonte', 'Local', 'Tipo'];
const LAT = `19°55'15.9"S`, LON = `43°57'08.6"W`;
const linha = (d: string, p: string, c: number, local: string) => [d, '', p, LAT, LON, String(c), 'Cristiano Scarpelli', local, 'Video'];
const dados = (...linhas: string[][]) => montar([CAB, ...linhas] as Tabela);
const base: Destaque = { mostrar: true, titulo: 'T', texto: '', janela: '1', anoA: '2023', anoB: '2024', locais: [] };

// Três locais da Augusto de Lima e um da Praça 7, como na planilha.
const D = dados(
  linha('10/05/2023', '1 hora', 18, 'Av. Augusto de Lima 1075'), linha('10/05/2024', '1 hora', 36, 'Av. Augusto de Lima 1075'),
  linha('10/05/2023', '1 hora', 8, 'Ciclovia Augusto de Lima'), linha('10/05/2024', '1 hora', 32, 'Ciclovia Augusto de Lima'),
  linha('10/05/2024', '1 hora', 40, 'Av. Augusto de Lima 1674'),
  linha('10/05/2023', '1 hora', 20, 'Praça 7'), linha('10/05/2024', '1 hora', 15, 'Praça 7'),
  linha('10/05/2023', '24 horas', 300, 'Praça 7'), linha('10/05/2024', '24 horas', 409, 'Praça 7'),
);

describe('lerDestaque', () => {
  // O arquivo é editado pelo Cristiano no painel: o teste confere a forma, não o texto.
  it('o arquivo do repositório é válido', () => {
    const d = lerDestaque(padrao)!;
    expect(d).not.toBeNull();
    expect(d.titulo.trim()).not.toBe('');
    expect(['1', '12', '24']).toContain(d.janela);
    expect(d.anoA).toMatch(/^\d{4}$/);
    expect(d.anoB).toMatch(/^\d{4}$/);
    expect(d.locais.length).toBeGreaterThan(0);
  });
  it('sem título, sem ano de 4 dígitos ou sem local: null (a chamada some)', () => {
    expect(lerDestaque({ ...padrao, titulo: '  ' })).toBeNull();
    expect(lerDestaque({ ...padrao, anoB: '24' })).toBeNull();
    expect(lerDestaque({ ...padrao, locais: [] })).toBeNull();
    expect(lerDestaque(null)).toBeNull();
  });
  it('janela desconhecida vira 1 h; mostrar ausente vale true', () => {
    const { mostrar, ...sem } = padrao;
    expect(lerDestaque({ ...sem, janela: '7' })).toMatchObject({ janela: '1', mostrar: true });
  });
});

describe('linhasDestaque', () => {
  it('pedaço do nome pega todos os locais que o contêm, sem acento nem maiúscula', () => {
    const { linhas, avisos } = linhasDestaque({ ...base, locais: ['augusto de lima'] }, D);
    expect(linhas.map((l) => l.nome)).toEqual(['Av. Augusto de Lima 1075', 'Ciclovia Augusto de Lima']);
    expect(avisos).toEqual(['Av. Augusto de Lima 1674: sem contagem de 1 h em 2023']);
    expect(linhas[0]).toMatchObject({ va: 18, vb: 36, pct: 100 });
  });
  it('ordem do painel, sem repetir local', () => {
    const { linhas } = linhasDestaque({ ...base, locais: ['Ciclovia Augusto de Lima', 'Augusto de Lima', 'praca 7'] }, D);
    expect(linhas.map((l) => l.nome)).toEqual(['Ciclovia Augusto de Lima', 'Av. Augusto de Lima 1075', 'Praça 7']);
  });
  it('queda vira percentual negativo', () => {
    const { linhas } = linhasDestaque({ ...base, locais: ['Praça 7'] }, D);
    expect(linhas[0]).toMatchObject({ va: 20, vb: 15, pct: -25 });
  });
  it('janela de 24 h usa as médias de 24 h', () => {
    const { linhas } = linhasDestaque({ ...base, janela: '24', locais: ['Praça 7', 'Augusto de Lima'] }, D);
    expect(linhas).toEqual([{ nome: 'Praça 7', va: 300, vb: 409, pct: expect.closeTo(36.33, 1) }]);
  });
  it('local que não existe vira aviso', () => {
    const { linhas, avisos } = linhasDestaque({ ...base, locais: ['Rua Inexistente'] }, D);
    expect(linhas).toEqual([]);
    expect(avisos).toEqual(['local não encontrado na planilha: "Rua Inexistente"']);
  });
  it(`no máximo ${MAX_LINHAS} linhas`, () => {
    const muitos = dados(...Array.from({ length: 7 }, (_, i) => [linha('01/01/2023', '1 hora', 10, `Rua ${i}`), linha('01/01/2024', '1 hora', 12, `Rua ${i}`)]).flat());
    const { linhas, avisos } = linhasDestaque({ ...base, locais: ['Rua'] }, muitos);
    expect(linhas).toHaveLength(MAX_LINHAS);
    expect(avisos[0]).toMatch(/ficam os 5 primeiros/);
  });
  it('base zero: sem percentual', () => {
    const z = dados(linha('01/01/2023', '1 hora', 0, 'Rua Nova'), linha('01/01/2024', '1 hora', 9, 'Rua Nova'));
    expect(linhasDestaque({ ...base, locais: ['Rua Nova'] }, z).linhas[0].pct).toBeNull();
  });
});

describe('formatos', () => {
  it('percentual com sinal e uma casa abaixo de 10%', () => {
    expect(fmtPct(96.55)).toBe('+97%');
    expect(fmtPct(-25)).toBe('−25%');
    expect(fmtPct(4.54)).toBe('+4,5%');
    expect(fmtPct(0.01)).toBe('0%');
  });
  it('1 h com uma casa; 24 h inteiro com milhar', () => {
    expect(fmtValor(17.4, '1')).toBe('17,4');
    expect(fmtValor(1343.6, '24')).toBe('1.344');
  });
});
