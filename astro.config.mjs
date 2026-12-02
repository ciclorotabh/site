// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { satteri } from '@astrojs/markdown-satteri';
import { hastFigurasMidia, hastLinksExternos, mdastNormalizarImagensLocais } from './src/lib/markdown-midia.mjs';

// Site estático. Os endereços terminam em "/" como no WordPress antigo (/artigo/<slug>/).
export default defineConfig({
  site: 'https://ciclorotabh.com',
  trailingSlash: 'always',
  build: { format: 'directory' },
  markdown: {
    processor: satteri({
      mdastPlugins: [mdastNormalizarImagensLocais()],
      hastPlugins: [hastFigurasMidia(), hastLinksExternos()],
    }),
  },
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/admin/'),
    }),
  ],
});
