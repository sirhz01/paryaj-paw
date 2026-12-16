import { cycleSeconds, dayStartMs, roundWindow, roundsInDay, setTimingsProvider, stateAt } from './clock';
import { TIMINGS, Timings, validateTimings } from './games';
import { TimingVersion, resolveTimings } from './settings.service';

describe('durées des tours', () => {
  afterEach(() => setTimingsProvider(() => TIMINGS));

  const custom: Timings = { ...TIMINGS, keno: { bet: 40, draw: 30, result: 10 } };

  it('accepte les valeurs par défaut et des durées raisonnables', () => {
    expect(validateTimings(TIMINGS)).toEqual([]);
    expect(validateTimings(custom)).toEqual([]);
  });

  it('refuse un tirage plus court que l’animation, des mises trop courtes, des valeurs non entières', () => {
    expect(validateTimings({ ...TIMINGS, keno: { bet: 20, draw: 10, result: 8 } })).not.toEqual([]);
    expect(validateTimings({ ...TIMINGS, roulette: { bet: 3, draw: 11, result: 8 } })).not.toEqual([]);
    expect(validateTimings({ ...TIMINGS, luckyx: { bet: 20.5, draw: 24, result: 8 } })).not.toEqual([]);
    expect(validateTimings({ roulette: TIMINGS.roulette })).not.toEqual([]);
    expect(validateTimings(null)).not.toEqual([]);
  });

  it('chaque jour utilise ses propres durées : le jour en cours ne bouge pas quand le lendemain change', () => {
    const today = '2026-11-02';
    const tomorrow = '2026-11-03';
    setTimingsProvider((day) => (day >= tomorrow ? custom : TIMINGS));

    expect(cycleSeconds('keno', today)).toBe(58);
    expect(cycleSeconds('keno', tomorrow)).toBe(80);
    // Aujourd'hui : 58 s par tour comme avant.
    expect(roundWindow('keno', today, 3).startMs).toBe(dayStartMs(today) + 2 * 58_000);
    // Demain : 80 s par tour, et les tours de la veille restent calculés avec les durées de la veille.
    expect(roundWindow('keno', tomorrow, 3).startMs).toBe(dayStartMs(tomorrow) + 2 * 80_000);
    expect(roundsInDay('keno', today)).not.toBe(roundsInDay('keno', tomorrow));
    expect(stateAt('keno', dayStartMs(tomorrow) + 30_000)).toMatchObject({ day: tomorrow, round: 1, phase: 'bet' });
    expect(stateAt('keno', dayStartMs(tomorrow) - 1_000)).toMatchObject({ day: today, phase: 'result' });
  });

  describe('changement appliqué le jour même', () => {
    const day = '2026-12-16';
    const start = dayStartMs(day);
    const fast: Timings = { ...TIMINGS, roulette: { bet: 108, draw: 7, result: 10 } };
    const slow: Timings = { ...TIMINGS, roulette: { bet: 90, draw: 25, result: 10 } };
    const switchAt = start + 125_000 * 10 + 60_000; // au milieu du 11e tour
    const versions: TimingVersion[] = [
      { at: start - 1_000, timings: fast, effectiveAt: null },
      { at: switchAt - 300_000, timings: slow, effectiveAt: switchAt },
    ];

    it('bascule au début du tour suivant, sans toucher au tour en cours ni aux tours passés', () => {
      setTimingsProvider((d, at) => resolveTimings(versions, d, at));
      const bets = (round: number) => (roundWindow('roulette', day, round).drawStartMs - roundWindow('roulette', day, round).startMs) / 1000;
      expect([1, 10, 11].map(bets)).toEqual([108, 108, 108]);
      expect([12, 13, 500].map(bets)).toEqual([90, 90, 90]);
      // Le résultat tombe à la même seconde et les tours s'enchaînent comme avant.
      for (const round of [11, 12]) {
        const w = roundWindow('roulette', day, round);
        expect(w.startMs).toBe(start + (round - 1) * 125_000);
        expect(w.drawEndMs).toBe(w.startMs + 115_000);
        expect(w.nextStartMs).toBe(w.startMs + 125_000);
      }
      expect(stateAt('roulette', start + 125_000 * 10 + 100_000)).toMatchObject({ round: 11, phase: 'bet', left: 8 });
      expect(stateAt('roulette', start + 125_000 * 11 + 100_000)).toMatchObject({ round: 12, phase: 'draw', dur: 25, left: 15 });
      expect(roundWindow('roulette', '2026-12-17', 1).drawStartMs - dayStartMs('2026-12-17')).toBe(90_000);
    });

    it('attend le lendemain si la durée totale du tour change, ou sans instant d’effet', () => {
      const longer: Timings = { ...TIMINGS, roulette: { bet: 100, draw: 25, result: 10 } };
      const at = switchAt + 3_600_000;
      expect(resolveTimings([versions[0], { ...versions[1], timings: longer }], day, at).roulette).toEqual(fast.roulette);
      expect(resolveTimings([versions[0], { ...versions[1], effectiveAt: null }], day, at).roulette).toEqual(fast.roulette);
      expect(resolveTimings([versions[0], { ...versions[1], timings: longer }], '2026-12-17').roulette).toEqual(longer.roulette);
    });
  });
});
