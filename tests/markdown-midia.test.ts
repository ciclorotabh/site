import { describe, it, expect } from 'vitest';
import { createSatteriMarkdownProcessor } from '@astrojs/markdown-satteri';
import {
  parseTituloMidia,
  mdastNormalizarImagensLocais,
  hastFigurasMidia,
  hastLinksExternos,
} from '../src/lib/markdown-midia.mjs';

async function renderMd(markdown: string) {
  const processor = await createSatteriMarkdownProcessor({
    mdastPlugins: [mdastNormalizarImagensLocais()],
    hastPlugins: [hastFigurasMidia(), hastLinksExternos()],
  });
  return processor.render(markdown);
}

describe('parseTituloMidia', () => {
  it('usa centro e largura total por padrão', () => {
    expect(parseTituloMidia('')).toEqual({ alinhamento: 'centro', tamanho: 'total', legenda: '' });
    expect(parseTituloMidia('Custos pessoais, 2025')).toEqual({
      alinhamento: 'centro',
      tamanho: 'total',
      legenda: 'Custos pessoais, 2025',
    });
  });

  it('separa diretiva de alinhamento e tamanho da legenda', () => {
    expect(parseTituloMidia('[esquerda,m] Gráfico 1')).toEqual({
      alinhamento: 'esquerda',
      tamanho: 'm',
      legenda: 'Gráfico 1',
    });
    expect(parseTituloMidia('[direita,p]')).toEqual({
      alinhamento: 'direita',
      tamanho: 'p',
      legenda: '',
    });
  });
});

describe('plugins Sätteri de mídia', () => {
  it('centraliza imagem simples, normaliza caminho local e preserva marcação do Astro', async () => {
    const res = await renderMd('![Gráfico](grafico.png "Custos pessoais, 2025")');
    expect(res.metadata.localImagePaths).toEqual(['./grafico.png']);
    expect(res.code).toContain('<figure class="midia midia-centro midia-total">');
    expect(res.code).toContain('__ASTRO_IMAGE_');
    expect(res.code).not.toContain('title="Custos');
    expect(res.code).toContain('<figcaption>Custos pessoais, 2025</figcaption>');
  });

  it('aplica alinhamento e tamanho configurados na diretiva', async () => {
    const res = await renderMd('![Foto](./foto.jpg "[direita,m] Vista da ciclovia")');
    expect(res.metadata.localImagePaths).toEqual(['./foto.jpg']);
    expect(res.code).toContain('<figure class="midia midia-direita midia-m">');
    expect(res.code).toContain('<figcaption>Vista da ciclovia</figcaption>');
  });

  it('renderiza duas imagens na mesma linha lado a lado', async () => {
    const res = await renderMd('![Antes](antes.jpg "Antes") ![Depois](depois.jpg "Depois")');
    expect(res.metadata.localImagePaths).toEqual(['./antes.jpg', './depois.jpg']);
    expect(res.code).toContain('<div class="midia-par">');
    expect(res.code).toContain('<figcaption>Antes</figcaption>');
    expect(res.code).toContain('<figcaption>Depois</figcaption>');
  });

  it('mantém parágrafos mistos de texto e imagem intactos', async () => {
    const res = await renderMd('Veja o ícone ![selo](./selo.png) no texto.');
    expect(res.code).toContain('<p>Veja o ícone');
    expect(res.code).not.toContain('<figure');
  });

  it('abre links externos em nova aba e mantém internos/âncoras na mesma aba', async () => {
    const res = await renderMd(
      'Veja [IPEA](https://repositorio.ipea.gov.br/x), [outro artigo](/artigo/teste/), [home](https://ciclorotabh.com/ciclodados/) e [nota](#_ftn1).',
    );
    expect(res.code).toContain('<a href="https://repositorio.ipea.gov.br/x" target="_blank" rel="noopener noreferrer">IPEA</a>');
    expect(res.code).toContain('<a href="/artigo/teste/">outro artigo</a>');
    expect(res.code).toContain('<a href="https://ciclorotabh.com/ciclodados/">home</a>');
    expect(res.code).toContain('<a href="#_ftn1">nota</a>');
  });
});
