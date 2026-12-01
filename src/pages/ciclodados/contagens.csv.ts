import type { APIRoute } from 'astro';
import { csvCompleto } from '../../../functions/_lib/contagens';
import { carregarContagens } from '../../lib/dados';

// Retrato estático do CSV completo (usado em dev/preview; em produção a Pages Function responde ao vivo).
export const GET: APIRoute = async () => {
  const { dados } = await carregarContagens();
  return new Response(csvCompleto(dados), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8' },
  });
};
