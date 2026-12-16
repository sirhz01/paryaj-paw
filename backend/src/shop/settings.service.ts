import { Inject, Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { AuditService } from '../common/audit.service';
import { AppError } from '../common/errors';
import { DATABASE, Database, Queryable } from '../database/db';
import { dayKeyOf, dayStartMs, nextDayKey, setTimingsProvider, stateAt } from './clock';
import { RtpLine, SHOP_GAMES, ShopPaytables, TIMINGS, Timings, rouletteOddsForRtp, rtpReport, validatePaytables, validateTimings } from './games';

export interface ShopSettings {
  version: number;
  pointOfSale: string;
  issuer: string;
  terminals: string[];
  stakesCents: number[];
  minStakeCents: number;
  maxStakeCents: number;
  maxTicketCents: number;
  maxPayoutCents: number;
  approvalThresholdCents: number;
  /** Mise totale acceptée sur un même numéro dans un tour, toutes caisses confondues. */
  maxNumberStakeCents: number;
  /** Pire somme à payer sur un tour : une vente qui la dépasserait est refusée. */
  maxRoundPayoutCents: number;
  topLineEnabled: boolean;
  paytables: ShopPaytables;
  /** Durées des tours : elles s'appliquent à partir du jour suivant la création de cette version. */
  timings: Timings;
  createdAt: Date;
}

/** Nom d'une caisse : imprimé sur les tickets et affiché dans la caisse, donc sans balisage. */
const TERMINAL_NAME = /^[\p{L}\p{N} #._-]{1,32}$/u;

export type ShopSettingsInput = Omit<ShopSettings, 'version' | 'createdAt' | 'timings' | 'maxNumberStakeCents' | 'maxRoundPayoutCents'> & {
  timings?: Timings;
  /** Absentes : les limites par tour de la version actuelle sont conservées. */
  maxNumberStakeCents?: number;
  maxRoundPayoutCents?: number;
  /** RTP visé de la roulette (en %) : les cotes sont calculées par le serveur. Absent : la table de la version actuelle est conservée. */
  rouletteTargetRtp?: number;
};

const COLUMNS = `version, point_of_sale AS "pointOfSale", issuer, terminals, stakes_cents AS "stakesCents",
  min_stake_cents AS "minStakeCents", max_stake_cents AS "maxStakeCents", max_ticket_cents AS "maxTicketCents",
  max_payout_cents AS "maxPayoutCents", approval_threshold_cents AS "approvalThresholdCents",
  max_number_stake_cents AS "maxNumberStakeCents", max_round_payout_cents AS "maxRoundPayoutCents",
  top_line_enabled AS "topLineEnabled", paytables, timings, created_at AS "createdAt"`;

/** Une version créée avant l'ajout des durées (colonne NULL) garde les valeurs par défaut. */
const withTimings = (s: ShopSettings | undefined): ShopSettings => (s ? { ...s, timings: s.timings ?? TIMINGS } : (s as unknown as ShopSettings));

export interface TimingVersion {
  /** Instant de création de la version. */
  at: number;
  timings: Timings;
  /** Instant à partir duquel ses durées s'appliquent le jour même ; null : seulement à partir du lendemain. */
  effectiveAt: number | null;
}

const cycleOf = (t: { bet: number; draw: number; result: number }) => t.bet + t.draw + t.result;

/**
 * Durées applicables au jour `day` : celles de la dernière version créée avant le début de ce jour.
 * Avec `roundStartMs`, une version du jour même portant `effectiveAt` s'applique aussi aux tours qui commencent après cet
 * instant, jeu par jeu et seulement si la durée totale du tour est inchangée : les numéros de tour ne bougent jamais.
 */
export function resolveTimings(versions: readonly TimingVersion[], day: string, roundStartMs?: number): Timings {
  const start = dayStartMs(day);
  let found: Timings = TIMINGS;
  for (const v of versions) if (v.at < start) found = v.timings;
  if (roundStartMs === undefined) return found;
  for (const v of versions) {
    if (v.at < start || v.effectiveAt === null || v.effectiveAt > roundStartMs) continue;
    const merged = { ...found };
    for (const game of SHOP_GAMES) if (cycleOf(v.timings[game]) === cycleOf(found[game])) merged[game] = v.timings[game];
    found = merged;
  }
  return found;
}

/** Paramètres versionnés : chaque modification ajoute une version, la plus récente s'applique. */
@Injectable()
export class ShopSettingsService implements OnModuleInit, OnApplicationShutdown {
  /** Durées par version (instant de création → durées), pour savoir quelles durées s'appliquent à un jour donné. */
  private timingVersions: TimingVersion[] = [];
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    setTimingsProvider((day, roundStartMs) => resolveTimings(this.timingVersions, day, roundStartMs));
    await this.loadTimings();
    // Rechargé régulièrement : une modification faite ailleurs ou le passage à minuit sont pris en compte sans redémarrage.
    this.timer = setInterval(() => void this.loadTimings().catch(() => undefined), 10_000);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async loadTimings(): Promise<void> {
    const { rows } = await this.db.query<{ at: Date; timings: Timings | null; effectiveAt: Date | null }>(
      'SELECT created_at AS at, timings, timings_effective_at AS "effectiveAt" FROM shop_settings ORDER BY version',
    );
    this.timingVersions = rows.map((r) => ({
      at: new Date(r.at).getTime(),
      timings: r.timings ?? TIMINGS,
      effectiveAt: r.effectiveAt ? new Date(r.effectiveAt).getTime() : null,
    }));
  }

  /** Durées du tour en cours de chaque jeu à l'instant `now`. */
  timingsAt(now: number): Timings {
    const day = dayKeyOf(now);
    return Object.fromEntries(
      SHOP_GAMES.map((game) => [game, resolveTimings(this.timingVersions, day, stateAt(game, now).startMs)[game]]),
    ) as Timings;
  }

  /** Durées en cours et de demain, pour l'écran d'administration. */
  timingsPlan(now: number): { today: Timings; tomorrow: Timings } {
    return { today: this.timingsAt(now), tomorrow: resolveTimings(this.timingVersions, nextDayKey(dayKeyOf(now))) };
  }

  async current(q: Queryable = this.db): Promise<ShopSettings> {
    const { rows } = await q.query<ShopSettings>(`SELECT ${COLUMNS} FROM shop_settings ORDER BY version DESC LIMIT 1`);
    return withTimings(rows[0]);
  }

  async byVersion(version: number, q: Queryable = this.db): Promise<ShopSettings> {
    const { rows } = await q.query<ShopSettings>(`SELECT ${COLUMNS} FROM shop_settings WHERE version = $1`, [version]);
    return withTimings(rows[0]);
  }

  async history(): Promise<ShopSettings[]> {
    const { rows } = await this.db.query<ShopSettings>(`SELECT ${COLUMNS} FROM shop_settings ORDER BY version DESC`);
    return rows.map((r) => withTimings(r));
  }

  /** RTP de chaque ligne de gains : à comparer à la cible de 90-95 % du cahier des charges. */
  rtp(settings: ShopSettings): RtpLine[] {
    return rtpReport(settings.paytables, settings.topLineEnabled);
  }

  async update(staffId: number, input: ShopSettingsInput): Promise<ShopSettings> {
    const current = await this.current();
    const target = input.rouletteTargetRtp;
    const paytables: ShopPaytables = { ...input.paytables };
    if (target !== undefined) {
      if (!Number.isFinite(target) || target < 1 || target > 100) throw new AppError('INVALID_SETTINGS', 400, { errors: ['roulette : RTP visé entre 1 et 100 %'] });
      paytables.roulette = { targetRtp: target, odds: rouletteOddsForRtp(target) };
    } else if (!paytables.roulette && current.paytables.roulette) {
      paytables.roulette = current.paytables.roulette;   // les taux Keno / Lucky enregistrés seuls ne touchent pas la roulette
    }
    const errors = validatePaytables(paytables);
    const timings = input.timings ?? current.timings;
    errors.push(...validateTimings(timings));
    const ints = (list: unknown[]) => list.every((v) => Number.isSafeInteger(v) && (v as number) > 0);
    if (!input.terminals.length || input.terminals.some((t) => !TERMINAL_NAME.test(t))) errors.push('caisses invalides (lettres, chiffres, espace, # . _ - seulement, 32 caractères au plus)');
    if (new Set(input.terminals).size !== input.terminals.length) errors.push('deux caisses portent le même nom');
    if (/[<>]/.test(input.pointOfSale + input.issuer)) errors.push('nom du point de vente ou émetteur : caractères < et > interdits');
    if (!input.stakesCents.length || !ints(input.stakesCents)) errors.push('mises rapides invalides');
    if (input.stakesCents.some((s) => s < input.minStakeCents || s > input.maxStakeCents)) {
      errors.push('mise rapide hors des limites');
    }
    if (input.maxStakeCents < input.minStakeCents) errors.push('mise maximum inférieure à la mise minimum');
    if (input.maxTicketCents < input.maxStakeCents) errors.push('total du ticket inférieur à la mise maximum');
    const maxNumberStakeCents = input.maxNumberStakeCents ?? current.maxNumberStakeCents;
    const maxRoundPayoutCents = input.maxRoundPayoutCents ?? current.maxRoundPayoutCents;
    if (!ints([maxNumberStakeCents])) errors.push('mise maximum par numéro et par tour invalide');
    else if (maxNumberStakeCents < input.minStakeCents) errors.push('mise maximum par numéro et par tour inférieure à la mise minimum');
    if (!ints([maxRoundPayoutCents])) errors.push('gain maximum par tirage invalide');
    if (errors.length > 0) throw new AppError('INVALID_SETTINGS', 400, { errors });

    const saved = await this.db.transaction(async (tx) => {
      // Les comptes caissiers suivent leur caisse : renommée (même position) → le lien est renommé ;
      // supprimée → le lien est retiré. Sans cela, le caissier resterait bloqué sur une caisse inconnue.
      const before = current.terminals, after = input.terminals;
      if (before.length === after.length) {
        for (let i = 0; i < before.length; i++) {
          if (before[i] !== after[i] && !after.includes(before[i]) && !before.includes(after[i])) {
            await tx.query('UPDATE staff SET terminal = $2 WHERE terminal = $1', [before[i], after[i]]);
          }
        }
      }
      await tx.query(
        'UPDATE staff SET terminal = NULL WHERE terminal IS NOT NULL AND terminal NOT IN (SELECT jsonb_array_elements_text($1::jsonb))',
        [JSON.stringify(after)],
      );
      const { rows } = await tx.query<ShopSettings>(
        `INSERT INTO shop_settings (point_of_sale, issuer, terminals, stakes_cents, min_stake_cents, max_stake_cents,
                                    max_ticket_cents, max_payout_cents, approval_threshold_cents, top_line_enabled,
                                    paytables, created_by, timings, max_number_stake_cents, max_round_payout_cents)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING ${COLUMNS}`,
        [
          input.pointOfSale,
          input.issuer,
          JSON.stringify(input.terminals),
          JSON.stringify(input.stakesCents),
          input.minStakeCents,
          input.maxStakeCents,
          input.maxTicketCents,
          input.maxPayoutCents,
          input.approvalThresholdCents,
          input.topLineEnabled,
          JSON.stringify(paytables),
          staffId,
          JSON.stringify(timings),
          maxNumberStakeCents,
          maxRoundPayoutCents,
        ],
      );
      await this.audit.log(staffId, 'shop_settings.update', { type: 'shop_settings', id: rows[0].version }, {}, tx);
      return rows[0];
    });
    await this.loadTimings();
    return withTimings(saved);
  }
}
