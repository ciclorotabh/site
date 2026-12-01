import type { APIRoute } from 'astro';
import { csvJanelas } from '../../../functions/_lib/contagens';
import { carregarContagens } from '../../lib/dados';

// Retrato estático do CSV por janelas (usado em dev/preview; em produção a Pages Function responde ao vivo).
export const GET: APIRoute = async () => {
  const { dados } = await carregarContagens();
  return new Response(csvJanelas(dados), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8' },
  });
};
