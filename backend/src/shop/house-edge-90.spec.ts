import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { NUMBER_GAMES, ShopPaytables, rouletteOddsForRtp, rtpReport, validatePaytables } from './games';

const root = join(__dirname, '..', '..');

/** Tables insérées par la migration 038 (avantage maison 90 % : le joueur récupère en moyenne 10 % de ses mises). */
function paytables(): ShopPaytables {
  const sql = readFileSync(join(root, 'migrations', '038_house_edge_90_all_games.sql'), 'utf8');
  const match = sql.match(/'(\{[\s\S]*\})'::jsonb/);
  if (!match) throw new Error('paytables introuvables dans 038_house_edge_90_all_games.sql');
  return JSON.parse(match[1]) as ShopPaytables;
}

const choose = (n: number, k: number): number => {
  let r = k < 0 || k > n ? 0 : 1;
  for (let i = 1; i <= k && r; i++) r = (r * (n - k + i)) / i;
  return r;
};

describe('migration 038 : avantage maison 90 % sur les quatre jeux', () => {
  const tables = paytables();

  it('passe la validation de structure et de RTP', () => {
    expect(validatePaytables(tables)).toEqual([]);
  });

  it('donne un RTP de 10 % (à 0,5 point près) ; seules exceptions, les mises au gain minimum de 1,1', () => {
    const exceptions: Record<string, number> = {
      'roulette corner': 11.58, 'roulette top line': 14.47, 'roulette six': 17.37, 'roulette column/douzaine': 34.74, 'roulette chance simple': 52.11, 'keno 1 numéros': 27.5,
    };
    const lines = rtpReport(tables, true);
    expect(new Set(lines.map((l) => l.game)).size).toBe(4);
    for (const { game, line, rtpPercent } of lines) {
      const target = exceptions[`${game} ${line}`] ?? 10;
      expect({ game, line, ok: Math.abs(rtpPercent - target) <= 0.5 }).toEqual({ game, line, ok: true });
    }
  });

  it('Keno (2 numéros et plus), Lucky Six et Lucky X : 10 % de chances de gagner au plus', () => {
    for (const [n, row] of Object.entries(tables.keno)) {
      if (n === '1') continue;   // un numéro sort 1 fois sur 4, quel que soit le barème
      const p = Object.keys(row).reduce((s, h) => s + (choose(20, Number(h)) * choose(60, Number(n) - Number(h))) / choose(80, Number(n)), 0);
      expect(p).toBeLessThanOrEqual(0.1);
      expect(Math.min(...Object.values(row))).toBeGreaterThan(1);
    }
    const last = 5 + tables.luckysix.filter((c) => c > 0).length;
    expect(choose(last, 6) / choose(48, 6)).toBeLessThanOrEqual(0.1);
    for (const [n, ladder] of Object.entries(tables.luckyx.ladders ?? {})) {
      expect(choose(Number(n) + ladder.length - 1, Number(n)) / choose(NUMBER_GAMES.luckyx.max, Number(n))).toBeLessThanOrEqual(0.1);
    }
  });

  it('les gains ne remontent jamais quand la sélection se complète plus tard', () => {
    for (const ladder of [tables.luckysix, ...Object.values(tables.luckyx.ladders ?? {})]) ladder.slice(1).forEach((c, i) => expect(c).toBeLessThanOrEqual(ladder[i]));
  });

  it('enregistrer les réglages avec le même RTP visé (10) ne change pas les cotes de la roulette', () => {
    expect(tables.roulette).toEqual({ targetRtp: 10, odds: rouletteOddsForRtp(10) });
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
