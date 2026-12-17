import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { NestExpressApplication } from '@nestjs/platform-express';
import compression from 'compression';
import { NextFunction, Request, Response } from 'express';

const PAGES = ['index', 'caisse', 'admin', 'roulette', 'keno', 'luckysix', 'luckyx', 'telecharger', 'rgpd', 'cgu', 'contact'];
/** Fichiers servis à la racine : application d'administration installable et icônes. */
const ROOT_FILES = ['admin.webmanifest', 'sw-admin.js', 'icon-32.png', 'icon-180.png'];
const ASSET_DIRS = ['css', 'js', 'assets'];
/** Pages publiques référencées dans le sitemap ; la caisse et les écrans TV restent hors des moteurs de recherche. */
const INDEXED = ['index', 'cgu', 'rgpd', 'contact'];
const ORIGIN_TOKEN = /%ORIGIN%/g;
const ONE_DAY = 24 * 3600 * 1000;

/** Adresse publique du site, pour les URL absolues (image de partage, sitemap) : celle de la requête. */
export const originOf = (req: Request): string => `${req.protocol}://${req.get('host')}`;

export function robotsTxt(origin: string): string {
  return ['User-agent: *', 'Disallow: /api/', 'Disallow: /caisse.html', 'Disallow: /admin.html', `Sitemap: ${origin}/sitemap.xml`, ''].join('\n');
}

export function sitemapXml(origin: string): string {
  const urls = INDEXED.map((p) => `  <url><loc>${origin}${p === 'index' ? '/' : `/${p}.html`}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

/**
 * Sert le front-end de la boutique (pages HTML, css, js, assets) depuis le même serveur que l'API :
 * pas de CORS, et les écrans appellent `/api/v1` directement. Seuls ces fichiers sont exposés,
 * jamais le reste du dépôt (code du back-end, .env). Sans FRONT_DIR, l'API tourne seule.
 */
export function serveFront(app: NestExpressApplication, dir: string): void {
  const root = resolve(dir);
  if (!existsSync(join(root, 'index.html'))) throw new Error(`FRONT_DIR : index.html introuvable dans ${root}`);

  app.use(compression());
  for (const sub of ASSET_DIRS) {
    // css et js changent à chaque mise à jour : max-age=0 force la revalidation (ETag) pour ne jamais
    // servir un ancien script ; les images (assets) changent rarement et restent en cache un jour.
    const maxAge = sub === 'assets' ? ONE_DAY : 0;
    app.useStaticAssets(join(root, sub), { prefix: `/${sub}`, dotfiles: 'deny', index: false, maxAge });
  }

  // Change à chaque démarrage : suffixe ?v=… ajouté à chaque js/css des pages, pour que le navigateur
  // charge toujours la dernière version après une mise à jour (jamais un ancien script en cache).
  const version = Date.now().toString(36);
  const html = (name: string, req: Request): string =>
    readFileSync(join(root, `${name}.html`), 'utf8')
      .replace(ORIGIN_TOKEN, originOf(req))
      .replace(/\b(src|href)="((?:js|css)\/[^"?]+)"/g, `$1="$2?v=${version}"`);
  // Seulement les pages présentes : le site construit (web/dist) n'en contient qu'une partie. « /admin » vaut « /admin.html ».
  const present = PAGES.filter((p) => existsSync(join(root, `${p}.html`)));
  const pages = new Map<string, string>([['/', 'index'], ...present.flatMap((p): [string, string][] => [[`/${p}.html`, p], [`/${p}`, p]])]);
  const rootFiles = new Set([...ROOT_FILES, 'robots.txt', 'sitemap.xml'].filter((f) => existsSync(join(root, f))).map((f) => `/${f}`));

  // Les pages HTML sont toujours revalidées (no-cache) ; seuls les js/css/images sont mis en cache.
  const sendPage = (res: Response, name: string, req: Request, status = 200): void =>
    void res.status(status).type('html').set('Cache-Control', 'no-cache').send(html(name, req));

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') return next();
    // Un robots.txt ou un sitemap.xml du site construit passe avant celui généré ici. Service worker : toujours revalidé.
    if (rootFiles.has(req.path)) return void res.sendFile(join(root, req.path), { maxAge: 0 });
    if (req.path === '/robots.txt') return void res.type('text/plain').send(robotsTxt(originOf(req)));
    if (req.path === '/sitemap.xml') return void res.type('application/xml').send(sitemapXml(originOf(req)));
    if (req.path === '/favicon.ico') return void res.redirect(301, '/assets/icon-32.png');
    const page = pages.get(req.path);
    if (page) return sendPage(res, page, req);
    // Tout le reste hors de l'API est une page introuvable (l'API, sous /api/, garde ses réponses JSON).
    if (!req.path.startsWith('/api/') && existsSync(join(root, '404.html'))) {
      return sendPage(res, '404', req, 404);
    }
    next();
  });
}
