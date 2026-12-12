import { Request, Response } from 'express';
import { maintenance, maintenanceUntil } from './maintenance';

const UNTIL = Date.parse('2026-12-12T19:00:00Z');

function run(path: string, now: number) {
  const res = { set: jest.fn(), status: jest.fn().mockReturnThis(), json: jest.fn() };
  const next = jest.fn();
  maintenance(UNTIL, () => now)({ path } as Request, res as unknown as Response, next);
  return { res, next };
}

describe('maintenance', () => {
  it("répond 503 MAINTENANCE à l'API pendant l'arrêt, avec l'heure de reprise", () => {
    const { res, next } = run('/api/v1/shop/config', UNTIL - 90_000);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ code: 'MAINTENANCE', until: '2026-12-12T19:00:00.000Z' });
    expect(res.set).toHaveBeenCalledWith(expect.objectContaining({ 'Retry-After': '90' }));
    expect(next).not.toHaveBeenCalled();
  });

  it("laisse passer l'API une fois l'heure de reprise atteinte", () => {
    expect(run('/api/v1/shop/config', UNTIL).next).toHaveBeenCalled();
  });

  it('laisse la sonde de santé et les pages du front', () => {
    expect(run('/api/v1/health', UNTIL - 1000).next).toHaveBeenCalled();
    expect(run('/caisse.html', UNTIL - 1000).next).toHaveBeenCalled();
  });

  it('aucun arrêt prévu par défaut', () => {
    expect(maintenanceUntil('production', undefined)).toBe(0);
  });

  it("n'arrête que la production, sauf variable MAINTENANCE_UNTIL", () => {
    expect(maintenanceUntil('production', '2027-01-01T00:00:00Z')).toBe(Date.parse('2027-01-01T00:00:00Z'));
    expect(maintenanceUntil('development', undefined)).toBe(0);
    expect(maintenanceUntil('production', 'off')).toBe(0);
    expect(maintenanceUntil('development', '2027-01-01T00:00:00Z')).toBe(Date.parse('2027-01-01T00:00:00Z'));
    expect(maintenanceUntil('production', 'pas une date')).toBe(0);
  });
});
