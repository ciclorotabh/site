import { csvCompleto, csvJanelas, lerPlanilha, type Dados } from './contagens';
import type { CacheBorda, Contexto } from './tipos';
import { SITE } from '../../src/lib/site';

const TTL_OK = 300; // 5 minutos com a planilha respondendo
const TTL_RESERVA = 60; // 1 minuto quando a planilha falhou (para não martelar o Google)

export type FormatoCsv = 'completo' | 'janelas';

/**
 * Entrega o CSV de contagens lido ao vivo da planilha (com cache na borda e reserva do build).
 * Evita que os dados abertos fiquem congelados na data do último deploy do site.
 */
export async function responderCsv({ request, env, waitUntil }: Contexto, formato: FormatoCsv): Promise<Response> {
  const url = new URL(request.url);
  const chave = new Request(`${url.origin}${url.pathname}`);
  const cache = (globalThis as unknown as { caches?: { default?: CacheBorda } }).caches?.default;

  if (cache) {
    const salvo = await cache.match(chave).catch(() => undefined);
    if (salvo) return salvo;
  }

  let dados: Dados;
  let ttl = TTL_OK;
  try {
    dados = await lerPlanilha(SITE.planilha);
  } catch {
    ttl = TTL_RESERVA;
    const r = await env.ASSETS.fetch(new URL('/api-dados/contagens.json', url).toString());
    if (!r.ok) return new Response('Não foi possível ler as contagens agora.\n', { status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    dados = (await r.json()) as Dados;
  }

  const corpo = formato === 'janelas' ? csvJanelas(dados) : csvCompleto(dados);
  const arquivo = formato === 'janelas' ? 'ciclorotabh-contagens-janelas.csv' : 'ciclorotabh-contagens.csv';
  const resposta = new Response(corpo, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${arquivo}"`,
      'Cache-Control': `public, max-age=${ttl}`,
    },
  });
  if (cache) {
    const gravar = cache.put(chave, resposta.clone()).catch(() => undefined);
    if (waitUntil) waitUntil(gravar); else await gravar;
  }
  return resposta;
}
