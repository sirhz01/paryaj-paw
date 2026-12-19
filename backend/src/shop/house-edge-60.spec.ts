import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { ROULETTE_COVERED, ShopPaytables, rouletteOddsForRtp, rtpReport, validatePaytables } from './games';

const root = join(__dirname, '..', '..');

/** Tables insérées par la migration 037 (avantage maison 60 % : le joueur récupère en moyenne 40 % de ses mises). */
function paytables(): ShopPaytables {
  const sql = readFileSync(join(root, 'migrations', '037_house_edge_60_all_games.sql'), 'utf8');
  const match = sql.match(/'(\{[\s\S]*\})'::jsonb/);
  if (!match) throw new Error('paytables introuvables dans 037_house_edge_60_all_games.sql');
  return JSON.parse(match[1]) as ShopPaytables;
}

describe('migration 037 : avantage maison 60 % sur les quatre jeux', () => {
  const tables = paytables();

  it('passe la validation de structure et de RTP', () => {
    expect(validatePaytables(tables)).toEqual([]);
  });

  it('donne un RTP de 40 % (à 0,2 point près) sur chaque ligne, 52,11 % sur les chances simples', () => {
    const lines = rtpReport(tables, true);
    expect(new Set(lines.map((l) => l.game)).size).toBe(4);
    for (const { game, line, rtpPercent } of lines) {
      const target = line === 'chance simple' ? 52.11 : 40;
      expect({ game, line, ok: Math.abs(rtpPercent - target) <= 0.25 }).toEqual({ game, line, ok: true });
    }
  });

  it('une mise gagnante à la roulette rend toujours plus que la mise, quel que soit le RTP visé', () => {
    for (const target of [1, 15, 40, 52]) for (const kind of Object.keys(ROULETTE_COVERED)) expect(rouletteOddsForRtp(target)[kind]).toBeGreaterThanOrEqual(1.1);
  });

  it('enregistrer les réglages avec le même RTP visé (40) ne change pas les cotes de la roulette', () => {
    expect(tables.roulette).toEqual({ targetRtp: 40, odds: rouletteOddsForRtp(40) });
  });

  it('Lucky Six et Lucky X : mêmes rangs payés, gains qui ne remontent jamais et rendent au moins la mise', () => {
    const ladders = [tables.luckysix, ...Object.values(tables.luckyx.ladders ?? {})];
    expect(ladders).toHaveLength(11);
    for (const ladder of ladders) {
      expect(Math.min(...ladder)).toBeGreaterThanOrEqual(1);
      ladder.slice(1).forEach((c, i) => expect(c).toBeLessThanOrEqual(ladder[i]));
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
