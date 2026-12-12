import { NextFunction, Request, Response } from 'express';
import { HEALTH_PATH } from './https';

/**
 * Arrêt programmé du service. Jusqu'à cette date, toute l'API répond 503 `{ code: 'MAINTENANCE', until }`
 * (seule la sonde de santé reste joignable) : la caisse, l'administration, les écrans TV, l'app de bureau et le
 * site des joueurs affichent un écran « service arrêté » et reprennent seuls à l'heure dite.
 * Production seulement. La variable d'environnement MAINTENANCE_UNTIL (date ISO, ou « off ») la remplace.
 */
export const SCHEDULED_MAINTENANCE_UNTIL: string = ''; // vide : aucun arrêt prévu (ex. '2026-12-12T19:00:00Z')

/** Fin de l'arrêt en millisecondes, 0 si aucun arrêt n'est prévu. */
export function maintenanceUntil(env: string, raw: string | undefined = process.env.MAINTENANCE_UNTIL): number {
  const value = raw ?? (env === 'production' ? SCHEDULED_MAINTENANCE_UNTIL : undefined);
  if (!value || value === 'off') return 0;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : 0;
}

/** Répond 503 MAINTENANCE à toute requête d'API tant que l'arrêt dure ; les pages du front restent servies. */
export function maintenance(untilMs: number, now: () => number = Date.now) {
  const until = new Date(untilMs).toISOString();
  return (req: Request, res: Response, next: NextFunction): void => {
    const left = untilMs - now();
    if (left <= 0 || !req.path.startsWith('/api/') || req.path === HEALTH_PATH) return next();
    res.set({ 'Retry-After': String(Math.ceil(left / 1000)), 'Cache-Control': 'no-store' });
    res.status(503).json({ code: 'MAINTENANCE', until });
  };
}
