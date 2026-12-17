import { Body, Controller, Get, HttpCode, Inject, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_MONEY_CENTS } from '../common/money';
import { CurrentStaff, Roles, StaffGuard, StaffPrincipal } from '../common/auth';
import { AppError } from '../common/errors';
import { AppConfig, CONFIG } from '../config';
import { IDEMPOTENCY_KEY } from '../fairness/dto';
import { CLOSE_MARGIN_SECONDS, NUMBER_GAMES, SHOP_GAMES, ShopGame, ShopPaytables, Timings, WHEEL_ORDER } from './games';
import { DAY_FORMAT, ROULETTE_STATS_WINDOW, RoundsService } from './rounds.service';
import { ShopSettingsService } from './settings.service';
import { TicketsService } from './tickets.service';

class LineDto {
  @IsOptional()
  @IsString()
  @MaxLength(12)
  key?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsInt({ each: true })
  picks?: number[];

  @IsInt()
  @Min(1)
  @Max(MAX_MONEY_CENTS)
  stakeCents!: number;
}

/** Mises d'un tour en plus d'une fiche multi-tours : une mise par ligne du ticket, dans le même ordre. */
class LaterRoundDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_MONEY_CENTS, { each: true })
  stakesCents!: number[];
}

class SellDto {
  @IsIn(SHOP_GAMES)
  game!: ShopGame;

  @IsString()
  @MaxLength(32)
  terminal!: string;

  @Matches(IDEMPOTENCY_KEY)
  idempotencyKey!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => LineDto)
  lines!: LineDto[];

  /** Fiche multi-tours : mêmes mises sur les tours suivants (jusqu'à 9), avec une mise par tour. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(9)
  @ValidateNested({ each: true })
  @Type(() => LaterRoundDto)
  later?: LaterRoundDto[];
}

/** Argent déclaré par le caissier (centimes) à l'ouverture et à la fermeture de sa caisse. */
class CashDto {
  @IsInt()
  @Min(0)
  @Max(MAX_MONEY_CENTS)
  cents!: number;
}

class LogoutDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_MONEY_CENTS)
  closingCents?: number;
}

class PayDto {
  @IsString()
  @MaxLength(32)
  terminal!: string;
}

class VerifyRoundDto {
  @IsIn(SHOP_GAMES)
  game!: ShopGame;

  @IsString()
  @MaxLength(128)
  serverSeed!: string;

  @Matches(DAY_FORMAT)
  day!: string;

  @IsInt()
  @Min(1)
  round!: number;
}

class ListQuery {
  @IsOptional()
  @Matches(DAY_FORMAT)
  day?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  terminal?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

class ResultsQuery {
  @IsIn(SHOP_GAMES)
  game!: ShopGame;

  @Matches(DAY_FORMAT)
  day!: string;
}

class LatestQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

class StatsQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  window?: number;
}

class DayQuery {
  @IsOptional()
  @Matches(DAY_FORMAT)
  day?: string;
}

class RangeQuery {
  @Matches(DAY_FORMAT)
  from!: string;

  @Matches(DAY_FORMAT)
  to!: string;
}

const CASHIER_REPORTS_LIMIT = 1000;

class CashierReportsQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  staffId?: number;

  @IsOptional()
  @Matches(DAY_FORMAT)
  from?: string;

  @IsOptional()
  @Matches(DAY_FORMAT)
  to?: string;
}

class ShopSettingsDto {
  @IsString()
  @MaxLength(120)
  pointOfSale!: string;

  @IsString()
  @MaxLength(120)
  issuer!: string;

  @IsArray()
  @IsString({ each: true })
  terminals!: string[];

  @IsArray()
  @IsInt({ each: true })
  stakesCents!: number[];

  @IsInt()
  @Min(1)
  minStakeCents!: number;

  @IsInt()
  maxStakeCents!: number;

  @IsInt()
  maxTicketCents!: number;

  @IsInt()
  @Min(1)
  maxPayoutCents!: number;

  @IsInt()
  @Min(1)
  approvalThresholdCents!: number;

  /** Mise totale acceptée sur un même numéro dans un tour ; absente, la valeur actuelle est conservée. */
  @IsOptional()
  @IsInt()
  @Min(1)
  maxNumberStakeCents?: number;

  /** Pire somme à payer sur un tour ; absente, la valeur actuelle est conservée. */
  @IsOptional()
  @IsInt()
  @Min(1)
  maxRoundPayoutCents?: number;

  @IsBoolean()
  topLineEnabled!: boolean;

  @IsObject()
  paytables!: ShopPaytables;

  /** RTP visé de la roulette (%), de 1 à 100 : les cotes sont recalculées par le serveur. */
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  rouletteTargetRtp?: number;

  /** Durées des tours par jeu ; absentes, les durées actuelles sont conservées. */
  @IsOptional()
  @IsObject()
  timings?: Timings;
}

function gameOf(value: string): ShopGame {
  if (!SHOP_GAMES.includes(value as ShopGame)) throw new AppError('NOT_FOUND', 404);
  return value as ShopGame;
}

/** Écrans TV (public) et caisse (jeton du back-office : caissier, super_admin). */
@Controller('shop')
export class ShopController {
  constructor(
    private readonly rounds: RoundsService,
    private readonly tickets: TicketsService,
    private readonly settings: ShopSettingsService,
    @Inject(CONFIG) private readonly appConfig: AppConfig,
  ) {}

  /** Réglages d'affichage : durées, grilles, tables de gains, mises rapides, point de vente. */
  @Get('config')
  async config() {
    const s = await this.settings.current();
    return {
      serverTime: this.rounds.now(),
      pointOfSale: s.pointOfSale,
      issuer: s.issuer,
      terminals: s.terminals,
      stakesCents: s.stakesCents,
      minStakeCents: s.minStakeCents,
      maxStakeCents: s.maxStakeCents,
      maxTicketCents: s.maxTicketCents,
      topLineEnabled: s.topLineEnabled,
      closeMarginSeconds: CLOSE_MARGIN_SECONDS,
      // Durées du tour en cours : un changement de réglage s'applique à partir du lendemain (les écrans se rechargent à minuit).
      timings: this.settings.timingsAt(this.rounds.now()),
      grids: NUMBER_GAMES,
      wheelOrder: WHEEL_ORDER,
      paytables: s.paytables,
      settingsVersion: s.version,
      // La caisse cache le champ du code à 6 chiffres quand il n'est pas exigé (STAFF_TOTP=off).
      staffTotpRequired: this.appConfig.staffTotpRequired,
    };
  }

  /** Horloge du serveur et tour en cours de chaque jeu, avec le hash scellé de sa graine. */
  @Get('state')
  state() {
    return this.rounds.states();
  }

  /** Résultats d'un jeu pour un jour d'Haïti : les tours dont le tirage est terminé (caisse et administration). */
  @Get('results')
  async results(@Query() q: ResultsQuery) {
    return { serverTime: this.rounds.now(), game: q.game, day: q.day, rounds: await this.rounds.byDay(q.game, q.day) };
  }

  /** Roue de l'écran TV de la roulette : sorties de chaque numéro sur les derniers tirages terminés (400 par défaut). */
  @Get('rounds/roulette/stats')
  async rouletteStats(@Query() q: StatsQuery) {
    return { serverTime: this.rounds.now(), ...(await this.rounds.rouletteStats(q.window ?? ROULETTE_STATS_WINDOW)) };
  }

  @Get('rounds/:game/latest')
  async latest(@Param('game') g: string, @Query() q: LatestQuery) {
    return { serverTime: this.rounds.now(), rounds: await this.rounds.latest(gameOf(g), q.limit ?? 10) };
  }

  @Get('rounds/:game/:day/:round')
  async round(@Param('game') g: string, @Param('day') day: string, @Param('round', ParseIntPipe) round: number) {
    return { serverTime: this.rounds.now(), ...(await this.rounds.get(gameOf(g), day, round)) };
  }

  @Post('verify')
  @HttpCode(200)
  verify(@Body() dto: VerifyRoundDto) {
    return this.rounds.verify(dto.game, dto.serverSeed, dto.day, dto.round);
  }

  @Post('tickets')
  @UseGuards(StaffGuard)
  @Roles('cashier', 'super_admin')
  sell(@CurrentStaff() staff: StaffPrincipal, @Body() dto: SellDto) {
    return this.tickets.sell(staff, dto);
  }

  @Get('tickets')
  @UseGuards(StaffGuard)
  @Roles('cashier', 'super_admin', 'finance', 'auditor')
  list(@Query() q: ListQuery) {
    return this.tickets.list(q.day, q.terminal, q.limit ?? 50);
  }

  @Get('tickets/:id')
  @UseGuards(StaffGuard)
  @Roles('cashier', 'super_admin', 'finance', 'auditor')
  async ticket(@Param('id') id: string) {
    return { serverTime: this.rounds.now(), ...(await this.tickets.get(id)) };
  }

  @Post('tickets/:id/pay')
  @HttpCode(200)
  @UseGuards(StaffGuard)
  @Roles('cashier', 'super_admin', 'finance')
  pay(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string, @Body() dto: PayDto) {
    return this.tickets.pay(staff, id, dto.terminal);
  }

  /** Annule un ticket (impression annulée, erreur) tant que le tirage du tour n'a pas commencé. */
  @Post('tickets/:id/void')
  @HttpCode(200)
  @UseGuards(StaffGuard)
  @Roles('cashier', 'super_admin')
  voidTicket(@CurrentStaff() staff: StaffPrincipal, @Param('id') id: string) {
    return this.tickets.voidTicket(staff, id);
  }

  /** Déconnexion du caissier : enregistre son rapport de session et coupe son jeton. */
  @Post('logout')
  @HttpCode(200)
  @UseGuards(StaffGuard)
  @Roles('cashier', 'super_admin', 'finance', 'auditor')
  logout(@CurrentStaff() staff: StaffPrincipal, @Body() dto: LogoutDto) {
    return this.tickets.closeShift(staff, dto.closingCents);
  }

  /** Début de service : le caissier déclare l'argent qu'il a en caisse. */
  @Post('shift/open')
  @HttpCode(200)
  @UseGuards(StaffGuard)
  @Roles('cashier')
  openShift(@CurrentStaff() staff: StaffPrincipal, @Body() dto: CashDto) {
    return this.tickets.openShift(staff, dto.cents);
  }

  /** Argent attendu dans la caisse pour la session en cours (ouverture + ventes − décaissements), pour l'afficher. */
  @Get('shift/current')
  @UseGuards(StaffGuard)
  @Roles('cashier')
  currentShift(@CurrentStaff() staff: StaffPrincipal) {
    return this.tickets.currentShift(staff);
  }

  @Get('report')
  @UseGuards(StaffGuard)
  @Roles('cashier', 'super_admin', 'finance', 'auditor')
  report(@Query() q: DayQuery) {
    return this.tickets.report(q.day ?? this.rounds.today());
  }
}

@Controller('admin/shop')
@UseGuards(StaffGuard)
export class ShopAdminController {
  constructor(
    private readonly settings: ShopSettingsService,
    private readonly tickets: TicketsService,
    private readonly rounds: RoundsService,
  ) {}

  /** Paramètres actifs et RTP de chaque ligne de gains. */
  @Get('settings')
  @Roles('super_admin', 'finance', 'auditor')
  async current() {
    const s = await this.settings.current();
    return { settings: s, rtp: this.settings.rtp(s), timings: this.settings.timingsPlan(this.rounds.now()) };
  }

  @Put('settings')
  @Roles('super_admin')
  async update(@CurrentStaff() staff: StaffPrincipal, @Body() dto: ShopSettingsDto) {
    const s = await this.settings.update(staff.id, dto);
    return { settings: s, rtp: this.settings.rtp(s), timings: this.settings.timingsPlan(this.rounds.now()) };
  }

  @Get('dashboard')
  @Roles('super_admin', 'finance', 'auditor')
  dashboard(@Query() q: RangeQuery) {
    return this.tickets.dashboard(q.from, q.to);
  }

  /** Ventilation d'une période par caissier et par heure d'émission. */
  @Get('breakdown')
  @Roles('super_admin', 'finance', 'auditor')
  breakdown(@Query() q: RangeQuery) {
    return this.tickets.breakdown(q.from, q.to);
  }

  /** Rapports de session des caissiers (un par déconnexion), filtrables par caissier et par période (jours d'Haïti, selon la déconnexion). */
  @Get('cashier-reports')
  @Roles('super_admin', 'finance', 'auditor')
  cashierReports(@Query() q: CashierReportsQuery) {
    return this.tickets.cashierReports(CASHIER_REPORTS_LIMIT, { staffId: q.staffId, from: q.from, to: q.to });
  }

  /** Comptes caissiers (y compris supprimés, qui ont des rapports) pour choisir un caissier dans le rapport. */
  @Get('cashiers')
  @Roles('super_admin', 'finance', 'auditor')
  cashiers() {
    return this.tickets.cashierAccounts();
  }
}
