import { responderCsv } from '../_lib/csvResposta';
import type { Contexto } from '../_lib/tipos';

// GET /ciclodados/contagens.csv -> CSV completo ao vivo da planilha (hora a hora + histórico).
export const onRequestGet = (ctx: Contexto) => responderCsv(ctx, 'completo');
