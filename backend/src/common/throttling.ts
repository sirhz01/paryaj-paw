import { ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerLimitDetail, ThrottlerModuleOptions } from '@nestjs/throttler';
import { AppError } from './errors';

const LOGIN_PATH = '/api/v1/admin/auth/login';

/** Limite de requêtes : erreur au format `{ code }` commun, avec l'attente en secondes, pour que la caisse l'explique. */
@Injectable()
export class ApiThrottlerGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(_context: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    throw new AppError('TOO_MANY_REQUESTS', HttpStatus.TOO_MANY_REQUESTS, { retryAfterSeconds: Math.max(1, Math.ceil(detail.timeToExpire)) });
  }
}

/**
 * Connexion du personnel : essais comptés par compte et par adresse. Toutes les caisses d'une boutique sortent par la même
 * adresse Internet : compter par adresse seule laissait un caissier qui se trompe bloquer tous les autres.
 */
export function loginTracker(req: Record<string, any>): string {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
  return `${req.ip}|${email}`;
}

export function throttlerOptions(enabled: boolean): ThrottlerModuleOptions {
  return {
    throttlers: [
      { name: 'default', ttl: 60_000, limit: 120, skipIf: () => !enabled },
      // Plafond par adresse, tous comptes confondus : empêche d'essayer une longue liste de comptes depuis un même endroit.
      {
        name: 'login',
        ttl: 60_000,
        limit: 30,
        skipIf: (context) => !enabled || context.switchToHttp().getRequest<{ path: string }>().path !== LOGIN_PATH,
      },
    ],
  };
}
