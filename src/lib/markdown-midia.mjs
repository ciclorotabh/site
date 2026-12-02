// Plugins Markdown (Sätteri) para figuras com legenda, alinhamento, tamanho e par de imagens.
// Sintaxe padrão Markdown preservada para que o Astro continue otimizando imagens locais:
//   ![alt](./foto.png "Legenda")
//   ![alt](./foto.png "[esquerda,m] Legenda")
//   ![alt 1](./a.png "Legenda 1") ![alt 2](./b.png "Legenda 2")

const ALINHAMENTOS = new Set(['centro', 'esquerda', 'direita']);
const TAMANHOS = new Set(['total', 'g', 'm', 'p']);
const RE_DIRETIVA = /^\[(centro|esquerda|direita)(?:,(total|g|m|p))?\]\s*/i;

/**
 * Separa diretiva opcional `[alinhamento,tamanho]` da legenda visível.
 * Exemplos:
 *   "Fonte: IPEA" -> { alinhamento: 'centro', tamanho: 'total', legenda: 'Fonte: IPEA' }
 *   "[esquerda,m] Gráfico 1" -> { alinhamento: 'esquerda', tamanho: 'm', legenda: 'Gráfico 1' }
 *   "[centro,g]" -> { alinhamento: 'centro', tamanho: 'g', legenda: '' }
 */
export function parseTituloMidia(rawTitle) {
  const texto = typeof rawTitle === 'string' ? rawTitle.trim() : '';
  if (!texto) {
    return { alinhamento: 'centro', tamanho: 'total', legenda: '' };
  }
  const m = texto.match(RE_DIRETIVA);
  if (!m) {
    return { alinhamento: 'centro', tamanho: 'total', legenda: texto };
  }
  const alinhamento = ALINHAMENTOS.has(m[1].toLowerCase()) ? m[1].toLowerCase() : 'centro';
  const tamanho = m[2] && TAMANHOS.has(m[2].toLowerCase()) ? m[2].toLowerCase() : 'total';
  const legenda = texto.slice(m[0].length).trim();
  return { alinhamento, tamanho, legenda };
}

/**
 * Normaliza caminhos de imagem salvos pelo Decap CMS na pasta do artigo sem prefixo `./`
 * (ex.: `grafico.png` -> `./grafico.png`) antes do coletor de imagens do Astro rodar.
 */
export function mdastNormalizarImagensLocais() {
  return {
    name: 'normalizar-imagens-locais',
    image(node, ctx) {
      const url = typeof node.url === 'string' ? node.url.trim() : '';
      if (!url) return;
      const ehExterna = /^[a-z][a-z0-9+.-]*:/i.test(url);
      if (!ehExterna && !url.startsWith('/') && !url.startsWith('.') && !url.startsWith('#')) {
        ctx.setField(node, 'url', `./${url}`);
      }
    },
  };
}

function extrairItemImagem(child) {
  if (!child || child.type !== 'element') return null;
  if (child.tagName === 'img') {
    return { envoltorio: null, img: child };
  }
  if (child.tagName === 'a') {
    const significativos = (child.children ?? []).filter(
      (c) => !(c.type === 'text' && c.value.trim() === ''),
    );
    if (significativos.length === 1 && significativos[0].type === 'element' && significativos[0].tagName === 'img') {
      return { envoltorio: child, img: significativos[0] };
    }
  }
  return null;
}

function clonarImgSemTitle(img) {
  const { title: _title, ...propsRestantes } = img.properties ?? {};
  return {
    type: 'element',
    tagName: 'img',
    properties: propsRestantes,
    children: [],
  };
}

function construirFigura(item, incluirModificadores) {
  const { alinhamento, tamanho, legenda } = parseTituloMidia(item.img.properties?.title);
  const imgLimpa = clonarImgSemTitle(item.img);
  const conteudoImg = item.envoltorio
    ? {
        type: 'element',
        tagName: 'a',
        properties: { ...(item.envoltorio.properties ?? {}) },
        children: [imgLimpa],
      }
    : imgLimpa;

  const classes = incluirModificadores
    ? ['midia', `midia-${alinhamento}`, `midia-${tamanho}`]
    : ['midia'];

  const children = [conteudoImg];
  if (legenda) {
    children.push({
      type: 'element',
      tagName: 'figcaption',
      properties: {},
      children: [{ type: 'text', value: legenda }],
    });
  }

  return {
    type: 'element',
    tagName: 'figure',
    properties: { className: classes },
    children,
  };
}

/**
 * Converte parágrafos compostos apenas por 1 ou 2 imagens em `<figure>` (com legenda/alinhamento/tamanho)
 * ou `<div class="midia-par">` (duas imagens lado a lado).
 * Roda antes do `image-marker` do Astro para manter a otimização de imagens intacta.
 */
export function hastFigurasMidia() {
  return {
    name: 'figuras-midia',
    element: {
      filter: ['p'],
      visit(node, ctx) {
        const children = node.children ?? [];
        const itens = [];
        for (const child of children) {
          if (child.type === 'text' && child.value.trim() === '') continue;
          const item = extrairItemImagem(child);
          if (!item) return;
          itens.push(item);
        }

        if (itens.length === 1) {
          ctx.replaceNode(node, construirFigura(itens[0], true));
        } else if (itens.length === 2) {
          ctx.replaceNode(node, {
            type: 'element',
            tagName: 'div',
            properties: { className: ['midia-par'] },
            children: itens.map((item) => construirFigura(item, false)),
          });
        }
      },
    },
  };
}

function ehLinkExterno(href) {
  if (typeof href !== 'string' || !/^https?:\/\//i.test(href)) return false;
  try {
    const host = new URL(href).hostname.toLowerCase();
    return host !== 'ciclorotabh.com' && host !== 'www.ciclorotabh.com';
  } catch {
    return false;
  }
}

/**
 * Abre links externos (fora de ciclorotabh.com) em nova aba com `rel="noopener noreferrer"`.
 * Links internos (`/artigo/...`), âncoras (`#_ftn1`) e do próprio domínio permanecem na mesma aba.
 */
export function hastLinksExternos() {
  return {
    name: 'links-externos',
    element: {
      filter: ['a'],
      visit(node, ctx) {
        const href = node.properties?.href;
        if (!ehLinkExterno(href)) return;
        ctx.setProperty(node, 'target', '_blank');
        const atual = node.properties?.rel;
        const tokens = new Set(
          Array.isArray(atual)
            ? atual.flatMap((v) => String(v).split(/\s+/))
            : typeof atual === 'string'
              ? atual.split(/\s+/)
              : [],
        );
        tokens.delete('');
        tokens.add('noopener');
        tokens.add('noreferrer');
        ctx.setProperty(node, 'rel', Array.from(tokens).join(' '));
      },
    },
  };
}
