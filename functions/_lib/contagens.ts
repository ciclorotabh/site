// Converte a planilha de contagens do CicloRota BH no formato que o site usa.
// Usado no build (retrato inicial da página) e na função /api/contagens (leitura ao vivo).
//
// Formatos aceitos:
//  1. Uma aba: Data, [Horário], Período, Latitude, Longitude, Ciclistas, Fonte, Local, Tipo (Ano é ignorado).
//     Linhas com Horário são contagens de 1 hora daquela hora de início.
//  2. Três abas: "Locais" (Local, Latitude, Longitude), "Hora a hora" (Data, Hora, Local, Ciclistas, Fonte, Tipo)
//     e "Histórico" (formato 1).
//
// Regras: dias com hora a hora geram as janelas fixas (JANELAS) e substituem as linhas agregadas do mesmo dia e
// local; soma divergente vira aviso e a soma das horas vale. Erro de dado lança ErroDeDado com a linha da planilha.

export const JANELAS: Record<number, [number, number]> = { 1: [18, 19], 2: [17, 19], 12: [7, 19], 24: [0, 24] };
const BH = { lat: [-20.1, -19.7], lon: [-44.1, -43.8] } as const;
const TIPOS: Record<string, string> = { video: 'Vídeo', 'vídeo': 'Vídeo', presencial: 'Presencial', presenciial: 'Presencial' };

export class ErroDeDado extends Error {}

export type Local = {
  id: string; nome: string; lat: number; lon: number;
  /** Dias de contagem no local (datas distintas). Um dia hora a hora gera até 4 janelas (1, 2, 12 e 24 h), mas é
   *  um dia só: contar as janelas mostrava "8 contagens" para 2 dias (bug relatado pelo Cristiano em 29/11/2026). */
  dias: number;
  anos: number[]; mediaHoraPorAno: Record<string, number>;
  /** Média de ciclistas por janela de contagem (1, 2, 12, 24 h) e por ano. */
  mediaPorJanelaAno: Record<string, Record<string, number>>;
  /** Número de contagens por janela e por ano (as mesmas chaves de mediaPorJanelaAno). Dentro de uma janela, cada
   *  contagem é um dia. */
  nPorJanelaAno: Record<string, Record<string, number>>;
  /** Média de todos os anos por janela, com o número de contagens. */
  mediaPorJanela: Record<string, { media: number; n: number }>;
  ultimoAno: string | null; mediaHora: number | null;
  max24h: { ciclistas: number; data: string } | null;
  periodos: number[]; horaAHora: boolean; ultimaContagem: string;
};
export type Contagem = { data: string; periodo: number; local: string; ciclistas: number; tipo: string; fonte: string[]; derivada: boolean };
export type Perfil = { local: string; data: string; horas: (number | null)[]; tipo: string; fonte: string[] };
export type Dados = {
  geradoEm: string; janelas: Record<string, [number, number]>;
  /** Linhas de `contagens`: uma por dia, local e janela. Não é o número para mostrar ao público. */
  totalContagens: number;
  /** Dias de contagem somados entre os locais (pares local e dia distintos). É o número que o site mostra. */
  totalDias: number;
  primeiraData: string | null; ultimaData: string | null;
  locais: Local[]; contagens: Contagem[]; perfis: Perfil[]; avisos: string[];
};
export type Tabela = string[][]; // primeira linha = cabeçalho

// ---------- leitura de CSV (RFC 4180) ----------

export function lerCsv(texto: string): Tabela {
  const linhas: Tabela = [];
  let campo = '', linha: string[] = [], aspas = false;
  const s = texto.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (aspas) {
      if (c === '"') {
        if (s[i + 1] === '"') { campo += '"'; i++; } else aspas = false;
      } else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

// ---------- normalização ----------

export function slug(texto: string): string {
  return texto.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
const chave = (h: string) => slug(h).replace(/-/g, '');

export function coord(valor: string, eixo: 'latitude' | 'longitude'): number {
  const s = String(valor ?? '').trim().replace(',', '.');
  if (!s) throw new ErroDeDado(`${eixo} vazia`);
  let x: number;
  const m = /^(\d+(?:\.\d+)?)\s*°\s*(\d+(?:\.\d+)?)?\s*'?\s*(\d+(?:\.\d+)?)?\s*(?:"|'')?\s*([NSEWLO])$/i.exec(s);
  if (m) {
    x = Number(m[1]) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600;
    if (/[SWO]/i.test(m[4])) x = -x;
  } else {
    x = Number(s);
    if (!Number.isFinite(x)) throw new ErroDeDado(`${eixo} ilegível: "${valor}"`);
  }
  const [lo, hi] = eixo === 'latitude' ? BH.lat : BH.lon;
  if (x < lo || x > hi) throw new ErroDeDado(`${eixo} fora de BH: "${valor}"`);
  return Math.round(x * 1e6) / 1e6;
}

/** "24/09/2026", "2026-09-24" ou "24/09/26" -> "2026-09-24" */
export function data(valor: string): string {
  const s = String(valor ?? '').trim();
  let a: number, m: number, d: number;
  let r = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (r) { d = +r[1]; m = +r[2]; a = +r[3]; if (a < 100) a += 2000; }
  else if ((r = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) { a = +r[1]; m = +r[2]; d = +r[3]; }
  else throw new ErroDeDado(`data inválida: "${valor}"`);
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) throw new ErroDeDado(`data inválida: "${valor}"`);
  return dt.toISOString().slice(0, 10);
}

export function inteiro(valor: string, campo: string, min = 0, max?: number): number {
  const n = Number(String(valor ?? '').trim().replace(/\./g, '').replace(',', '.'));
  if (String(valor ?? '').trim() === '' || !Number.isFinite(n)) throw new ErroDeDado(`${campo} inválido: "${valor}"`);
  const r = Math.round(n);
  if (r < min || (max !== undefined && r > max)) throw new ErroDeDado(`${campo} fora do intervalo: ${r}`);
  return r;
}

export function periodo(valor: string): number {
  const m = /^\s*(\d+)/.exec(String(valor ?? ''));
  if (!m) throw new ErroDeDado(`período inválido: "${valor}"`);
  return Number(m[1]);
}

export function hora(valor: string): number {
  const m = /^(\d{1,2})(?::\d{2})?h?$/.exec(String(valor ?? '').trim());
  if (!m) throw new ErroDeDado(`hora inválida: "${valor}"`);
  return inteiro(m[1], 'hora', 0, 23);
}

export const tipo = (v: string) => TIPOS[String(v ?? '').trim().toLowerCase()] ?? (String(v ?? '').trim() || 'Não informado');
export const fontes = (v: string) => String(v ?? '').split(';').map((f) => f.trim()).filter(Boolean);

function* registros(t: Tabela | undefined, aba: string) {
  if (!t || !t.length) return;
  const cab = t[0].map(chave);
  for (let i = 1; i < t.length; i++) {
    if (!t[i].some((v) => String(v ?? '').trim() !== '')) continue;
    const r: Record<string, string> = {};
    cab.forEach((k, j) => (r[k] = t[i][j] ?? ''));
    yield { onde: `${aba}, linha ${i + 1}`, r };
  }
}

// ---------- montagem ----------

export function montar(historico: Tabela, horas?: Tabela, locaisTab?: Tabela, agora = new Date()): Dados {
  const avisos: string[] = [];
  const locais = new Map<string, { id: string; nome: string; lat: number; lon: number }>();
  const registraLocal = (nome: string, lat: string, lon: string, onde: string) => {
    nome = String(nome ?? '').trim();
    if (!nome) throw new ErroDeDado(`${onde}: local vazio`);
    const la = coord(lat, 'latitude'), lo = coord(lon, 'longitude');
    const ja = locais.get(nome);
    if (ja && (Math.abs(ja.lat - la) > 0.0005 || Math.abs(ja.lon - lo) > 0.0005)) avisos.push(`${onde}: "${nome}" com coordenada diferente da primeira ocorrência`);
    if (!ja) locais.set(nome, { id: slug(nome), nome, lat: la, lon: lo });
    return nome;
  };
  const comLinha = <T,>(onde: string, f: () => T): T => {
    try { return f(); } catch (e) {
      if (e instanceof ErroDeDado && !e.message.startsWith(onde)) throw new ErroDeDado(`${onde}: ${e.message}`);
      throw e;
    }
  };

  for (const { onde, r } of registros(locaisTab, 'Locais')) comLinha(onde, () => registraLocal(r.local, r.latitude, r.longitude, onde));

  type Agregada = { data: string; periodo: number; local: string; ciclistas: number; tipo: string; fonte: string[]; derivada?: boolean };
  const agregadas: Agregada[] = [];
  const horarias = new Map<string, Map<number, { c: number; tipo: string; fonte: string[] }>>(); // "data|local"
  const entraHora = (d: string, h: number, nome: string, c: number, t: string, f: string[], onde: string) => {
    const k = `${d}|${nome}`;
    const m = horarias.get(k) ?? new Map();
    if (m.has(h)) throw new ErroDeDado(`${onde}: hora ${h} repetida em ${d.split('-').reverse().join('/')} ${nome}`);
    m.set(h, { c, tipo: t, fonte: f });
    horarias.set(k, m);
  };

  const nomeHistorico = horas || locaisTab ? 'Histórico' : 'Planilha';
  for (const { onde, r } of registros(historico, nomeHistorico)) {
    comLinha(onde, () => {
      const nome = String(r.latitude ?? '').trim() ? registraLocal(r.local, r.latitude, r.longitude, onde) : String(r.local ?? '').trim();
      if (!locais.has(nome)) throw new ErroDeDado(`local sem coordenada: "${nome}"`);
      const d = data(r.data);
      const c = inteiro(r.ciclistas, 'ciclistas');
      const h = r.horario ?? r.hora ?? '';
      if (String(h).trim() !== '') entraHora(d, hora(h), nome, c, tipo(r.tipo), fontes(r.fonte), onde);
      else agregadas.push({ data: d, periodo: periodo(r.periodo), local: nome, ciclistas: c, tipo: tipo(r.tipo), fonte: fontes(r.fonte) });
    });
  }
  for (const { onde, r } of registros(horas, 'Hora a hora')) {
    comLinha(onde, () => {
      const nome = String(r.local ?? '').trim();
      if (!locais.has(nome)) throw new ErroDeDado(`local não cadastrado na aba Locais: "${nome}"`);
      entraHora(data(r.data), hora(r.hora ?? r.horario), nome, inteiro(r.ciclistas, 'ciclistas'), tipo(r.tipo), fontes(r.fonte), onde);
    });
  }

  const derivadas: Agregada[] = [];
  const perfis: Perfil[] = [];
  for (const k of [...horarias.keys()].sort()) {
    const [d, nome] = k.split('|');
    const hs = horarias.get(k)!;
    const q = hs.values().next().value!;
    // Uma hora só (ex.: contagem de 1 h com Horário 18) não é curva do dia: não entra em perfis.
    if (hs.size > 1) perfis.push({ local: locais.get(nome)!.id, data: d, horas: Array.from({ length: 24 }, (_, h) => hs.get(h)?.c ?? null), tipo: q.tipo, fonte: q.fonte });
    // Buraco = hora que falta entre a primeira e a última hora do dia. Janela fora do intervalo contado não é erro
    // (contagem de 1 h ou de 12 h não pede as outras horas); janela com buraco vira aviso.
    const ordem = [...hs.keys()].sort((a, b) => a - b);
    const buraco = (h: number) => h > ordem[0] && h < ordem.at(-1)! && !hs.has(h);
    for (const [p, [ini, fim]] of Object.entries(JANELAS)) {
      const faixa = Array.from({ length: fim - ini }, (_, i) => ini + i);
      if (faixa.every((h) => hs.has(h))) {
        derivadas.push({ data: d, periodo: Number(p), local: nome, ciclistas: faixa.reduce((s, h) => s + hs.get(h)!.c, 0), tipo: q.tipo, fonte: q.fonte, derivada: true });
      } else if (faixa.some(buraco)) {
        avisos.push(`${d.split('-').reverse().join('/')} ${nome}: faltam horas para a janela de ${p} h (${faixa.filter(buraco).map((h) => `${h}h`).join(', ')})`);
      }
    }
  }

  const porChave = new Map(derivadas.map((x) => [`${x.data}|${x.local}|${x.periodo}`, x]));
  const finais: Agregada[] = [];
  for (const x of agregadas) {
    const dv = porChave.get(`${x.data}|${x.local}|${x.periodo}`);
    if (!dv) finais.push(x);
    else if (dv.ciclistas !== x.ciclistas) avisos.push(`${x.data.split('-').reverse().join('/')} ${x.local}, ${x.periodo} h: planilha diz ${x.ciclistas}, soma das horas dá ${dv.ciclistas}`);
  }
  finais.push(...derivadas);
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  finais.sort((a, b) => cmp(a.data, b.data) || cmp(a.local, b.local) || a.periodo - b.periodo);

  const porLocal = new Map<string, Agregada[]>();
  for (const x of finais) porLocal.set(x.local, [...(porLocal.get(x.local) ?? []), x]);
  const saidaLocais: Local[] = [];
  for (const nome of [...locais.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const loc = locais.get(nome)!;
    const cs = porLocal.get(nome) ?? [];
    if (!cs.length) continue;
    const anos = [...new Set(cs.map((x) => Number(x.data.slice(0, 4))))].sort();
    const media = (v: number[]) => Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10;
    const mediaPorJanelaAno: Record<string, Record<string, number>> = {};
    const nPorJanelaAno: Record<string, Record<string, number>> = {};
    const mediaPorJanela: Record<string, { media: number; n: number }> = {};
    for (const p of [...new Set(cs.map((x) => x.periodo))].sort((a, b) => a - b)) {
      const daJanela = cs.filter((x) => x.periodo === p);
      mediaPorJanela[String(p)] = { media: media(daJanela.map((x) => x.ciclistas)), n: daJanela.length };
      for (const a of anos) {
        const v = daJanela.filter((x) => Number(x.data.slice(0, 4)) === a).map((x) => x.ciclistas);
        if (!v.length) continue;
        (mediaPorJanelaAno[String(p)] ??= {})[String(a)] = media(v);
        (nPorJanelaAno[String(p)] ??= {})[String(a)] = v.length;
      }
    }
    const mediaHoraPorAno: Record<string, number> = { ...(mediaPorJanelaAno['1'] ?? {}) };
    const ultimoAno = Object.keys(mediaHoraPorAno).sort().at(-1) ?? null;
    const max24 = cs.filter((x) => x.periodo === 24).reduce<Agregada | null>((m, x) => (!m || x.ciclistas > m.ciclistas ? x : m), null);
    saidaLocais.push({
      ...loc, dias: new Set(cs.map((x) => x.data)).size, anos, mediaHoraPorAno, mediaPorJanelaAno, nPorJanelaAno, mediaPorJanela, ultimoAno,
      mediaHora: ultimoAno ? mediaHoraPorAno[ultimoAno] : null,
      max24h: max24 ? { ciclistas: max24.ciclistas, data: max24.data } : null,
      periodos: [...new Set(cs.map((x) => x.periodo))].sort((a, b) => a - b),
      horaAHora: perfis.some((p) => p.local === loc.id),
      ultimaContagem: cs.map((x) => x.data).sort().at(-1)!,
    });
  }

  return {
    geradoEm: agora.toISOString().replace(/\.\d{3}Z$/, '+00:00'),
    janelas: Object.fromEntries(Object.entries(JANELAS).map(([k, v]) => [k, v])),
    totalContagens: finais.length,
    totalDias: saidaLocais.reduce((s, l) => s + l.dias, 0),
    primeiraData: finais[0]?.data ?? null,
    ultimaData: finais.at(-1)?.data ?? null,
    locais: saidaLocais,
    contagens: finais.map((x) => ({ data: x.data, periodo: x.periodo, local: locais.get(x.local)!.id, ciclistas: x.ciclistas, tipo: x.tipo, fonte: x.fonte, derivada: !!x.derivada })),
    perfis,
    avisos,
  };
}

// ---------- leitura da planilha pelo link de exportação ----------

export type Planilha = { id: string; abas: { historico: number; horas?: number; locais?: number } };

export const urlAba = (id: string, gid: number) => `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/export?format=csv&gid=${gid}`;

/** Baixa as abas (com tempo limite e uma nova tentativa) e monta os dados. Lança erro se não conseguir. */
export async function lerPlanilha(p: Planilha, buscar: typeof fetch = fetch): Promise<Dados> {
  const baixar = async (gid: number): Promise<Tabela> => {
    let ultimo: unknown;
    for (let t = 0; t < 2; t++) {
      try {
        const r = await buscar(urlAba(p.id, gid), { signal: AbortSignal.timeout(8000), redirect: 'follow' });
        if (!r.ok) throw new Error(`Google respondeu ${r.status}`);
        const tipoResp = r.headers.get('Content-Type') ?? '';
        if (!tipoResp.includes('csv')) throw new Error('a planilha não está compartilhada por link (o Google pediu login)');
        return lerCsv(await r.text());
      } catch (e) {
        ultimo = e;
        if (t === 0) await new Promise((res) => setTimeout(res, 400));
      }
    }
    throw ultimo instanceof Error ? ultimo : new Error(String(ultimo));
  };
  const [hist, horas, locais] = await Promise.all([
    baixar(p.abas.historico),
    p.abas.horas !== undefined ? baixar(p.abas.horas) : Promise.resolve(undefined),
    p.abas.locais !== undefined ? baixar(p.abas.locais) : Promise.resolve(undefined),
  ]);
  return montar(hist, horas, locais);
}

// ---------- exportação CSV (dados abertos) ----------

const escCsv = (v: string | number | boolean) => {
  const s = String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * CSV completo: preserva o hora a hora de cada dia (uma linha por hora, coluna `horario` de 0 a 23) e inclui
 * as contagens históricas sem hora a hora (como os dias antigos registrados só por janela).
 */
export function csvCompleto(dados: Dados): string {
  const locais = Object.fromEntries(dados.locais.map((l) => [l.id, l]));
  const comPerfil = new Set(dados.perfis.map((p) => `${p.local}|${p.data}`));
  type Linha = { data: string; horario: number | null; periodo: number; ciclistas: number; local: string; lat: number; lon: number; tipo: string; fonte: string };
  const registros: Linha[] = [];

  for (const p of dados.perfis) {
    const l = locais[p.local];
    if (!l) continue;
    const fonte = p.fonte.join('; ');
    p.horas.forEach((c, h) => {
      if (c === null) return;
      registros.push({ data: p.data, horario: h, periodo: 1, ciclistas: c, local: l.nome, lat: l.lat, lon: l.lon, tipo: p.tipo, fonte });
    });
  }
  for (const c of dados.contagens) {
    if (c.derivada && comPerfil.has(`${c.local}|${c.data}`)) continue;
    const l = locais[c.local];
    if (!l) continue;
    const horario = c.derivada && c.periodo === 1 ? JANELAS[1][0] : null;
    registros.push({ data: c.data, horario, periodo: c.periodo, ciclistas: c.ciclistas, local: l.nome, lat: l.lat, lon: l.lon, tipo: c.tipo, fonte: c.fonte.join('; ') });
  }

  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  registros.sort((a, b) =>
    cmp(a.data, b.data)
    || cmp(a.local, b.local)
    || (a.horario ?? 99) - (b.horario ?? 99)
    || a.periodo - b.periodo,
  );

  const linhas = [['data', 'horario', 'periodo_horas', 'ciclistas', 'local', 'latitude', 'longitude', 'tipo', 'fonte'].join(',')];
  for (const r of registros) {
    linhas.push([r.data, r.horario ?? '', r.periodo, r.ciclistas, r.local, r.lat, r.lon, r.tipo, r.fonte].map(escCsv).join(','));
  }
  return '\uFEFF' + linhas.join('\n') + '\n';
}

/** CSV resumido por janelas (1, 2, 12 e 24 h), incluindo as janelas derivadas da contagem hora a hora. */
export function csvJanelas(dados: Dados): string {
  const locais = Object.fromEntries(dados.locais.map((l) => [l.id, l]));
  const linhas = [['data', 'periodo_horas', 'ciclistas', 'local', 'latitude', 'longitude', 'tipo', 'fonte', 'derivada_hora_a_hora'].join(',')];
  for (const c of dados.contagens) {
    const l = locais[c.local];
    if (!l) continue;
    linhas.push([c.data, c.periodo, c.ciclistas, l.nome, l.lat, l.lon, c.tipo, c.fonte.join('; '), c.derivada ? 'sim' : 'não'].map(escCsv).join(','));
  }
  return '\uFEFF' + linhas.join('\n') + '\n';
}
