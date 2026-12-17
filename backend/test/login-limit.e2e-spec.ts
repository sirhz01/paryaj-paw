import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createStaff } from '../src/admin/staff';
import { AppModule, configureApp } from '../src/app.module';
import { loadConfig } from '../src/config';
import { DATABASE } from '../src/database/db';
import { migrate } from '../src/database/migrate';
import { createPgliteDatabase } from '../src/database/pglite';

jest.setTimeout(120_000);

const PASSWORD = 'motdepasse-solide';

/** Toutes les caisses d'une boutique ont la même adresse Internet (limites actives : environnement « development »). */
describe('limite des essais de connexion (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const db = createPgliteDatabase();
    await migrate(db);
    for (const name of ['a', 'b']) await createStaff(db, { email: `${name}@paryajpaw.test`, role: 'cashier', password: PASSWORD });
    const config = loadConfig({ NODE_ENV: 'development', STAFF_TOTP: 'off', TRUST_PROXY: '2', FORCE_HTTPS: 'false' });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] }).overrideProvider(DATABASE).useValue(db).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, config);
    await app.init();
  });
  afterAll(() => app.close());

  const login = (email: string, password: string, ip = '10.1.1.1') =>
    request(app.getHttpServer()).post('/api/v1/admin/auth/login').set('X-Forwarded-For', `${ip}, 152.233.1.1`).send({ email, password });

  it('un caissier qui se trompe ne bloque pas les autres caisses', async () => {
    for (let i = 0; i < 5; i++) await login('a@paryajpaw.test', 'mauvais').expect(401);
    const blocked = await login(' A@paryajpaw.test', PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ code: 'TOO_MANY_REQUESTS', retryAfterSeconds: expect.any(Number) });
    expect(blocked.body.retryAfterSeconds).toBeLessThanOrEqual(60);
    await login('b@paryajpaw.test', PASSWORD).expect(200);
  });

  it('une même adresse ne peut pas essayer une longue liste de comptes', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) statuses.push((await login(`inconnu${i}@paryajpaw.test`, 'x', '10.2.2.2')).status);
    expect(statuses.slice(0, 30).every((s) => s === 401)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});
