import { NestExpressApplication } from '@nestjs/platform-express';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { serveFront } from '../src/front';

@Module({})
class EmptyModule {}

/** Le site construit (web/dist) ne contient qu'une partie des pages : le serveur unique doit servir le reste en 404, jamais en 500. */
describe('pages servies avec l’API', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'front-'));
    for (const d of ['js', 'css', 'assets']) mkdirSync(join(dir, d));
    writeFileSync(join(dir, 'index.html'), '<title>Administration</title><script src="js/admin.js?v=1"></script>');
    for (const p of ['admin', 'caisse', 'telecharger', '404']) writeFileSync(join(dir, `${p}.html`), `<title>${p}</title>`);
    writeFileSync(join(dir, 'sw-admin.js'), '/* sw */');
    writeFileSync(join(dir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
    app = await NestFactory.create<NestExpressApplication>(EmptyModule, { logger: false });
    serveFront(app, dir);
    await app.init();
  });
  afterAll(() => app.close());

  it('sert les pages présentes, avec ou sans .html', async () => {
    await request(app.getHttpServer()).get('/').expect(200, /Administration/);
    for (const path of ['/admin', '/admin.html', '/caisse', '/caisse.html', '/telecharger.html']) {
      await request(app.getHttpServer()).get(path).expect(200).expect('Cache-Control', 'no-cache');
    }
  });

  it('répond 404 pour une page absente du site construit', async () => {
    await request(app.getHttpServer()).get('/rgpd.html').expect(404, /404/);
    await request(app.getHttpServer()).get('/inconnue').expect(404, /404/);
  });

  it('sert le service worker et le robots.txt du site construit', async () => {
    await request(app.getHttpServer()).get('/sw-admin.js').expect(200).expect('Content-Type', /javascript/);
    await request(app.getHttpServer()).get('/robots.txt').expect(200, /Disallow: \/\n/);
  });
});
