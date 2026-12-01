import { responderCsv } from '../_lib/csvResposta';
import type { Contexto } from '../_lib/tipos';

// GET /ciclodados/contagens-janelas.csv -> CSV resumido por janelas (1, 2, 12 e 24 h) ao vivo da planilha.
export const onRequestGet = (ctx: Contexto) => responderCsv(ctx, 'janelas');
