import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { ShopPaytables, rouletteOddsForRtp, rtpReport, validatePaytables } from './games';

const root = join(__dirname, '..', '..');

/** Tables insérées par la migration 039 (retour aux cotes d'avant les migrations 037 et 038). */
function paytables(): ShopPaytables {
  const sql = readFileSync(join(root, 'migrations', '039_odds_36_restore.sql'), 'utf8');
  const match = sql.match(/'(\{[\s\S]*\})'::jsonb/);
  if (!match) throw new Error('paytables introuvables dans 039_odds_36_restore.sql');
  return JSON.parse(match[1]) as ShopPaytables;
}

describe('migration 039 : retour à la cote 36 et aux anciennes tables', () => {
  const tables = paytables();

  it('passe la validation de structure et de RTP', () => {
    expect(validatePaytables(tables)).toEqual([]);
  });

  it('roulette aux cotes internationales, inchangées si l administration réenregistre 94,74 %', () => {
    expect(tables.roulette).toEqual({ targetRtp: 94.74, odds: rouletteOddsForRtp(94.74) });
    expect(tables.roulette?.odds).toMatchObject({ n: 36, sp: 18, st: 12, co: 9, six: 6, col: 3, doz: 3, red: 2, basket: 7 });
  });

  it('RTP de chaque jeu : roulette 94,74 % (top line 92,11 %), Keno 45 %, Lucky Six 85,87 %, Lucky X 90 %', () => {
    const target = { roulette: 94.74, keno: 45, luckysix: 85.87, luckyx: 90 };
    for (const { game, line, rtpPercent } of rtpReport(tables, true)) {
      const expected = line === 'top line' ? 92.11 : target[game];
      expect({ game, line, ok: Math.abs(rtpPercent - expected) <= 0.3 }).toEqual({ game, line, ok: true });
    }
  });

  it('les valeurs par défaut des écrans (js/config.js) sont les mêmes', () => {
    const window: { PP?: Record<string, unknown> } = {};
    const code = readFileSync(join(root, '..', 'js', 'config.js'), 'utf8');
    const plain = JSON.parse(runInNewContext(`${code}; JSON.stringify(PP)`, Object.assign(window, { window, PP: (window.PP = {}) })) as string);
    expect(plain.KENO_PAY).toEqual(tables.keno);
    expect(plain.LUCKY_LADDER).toEqual(tables.luckysix);
    expect(plain.LUCKYX_LADDERS).toEqual(tables.luckyx.ladders);
  });
});
