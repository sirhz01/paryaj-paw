import { randomBytes } from 'node:crypto';

export const CONFIG = Symbol('CONFIG');

/**
 * Secrets de repli hors production, tirés au hasard une fois par processus et jamais en dur dans le code :
 * un dépôt public ne divulgue donc aucun secret qui marche. Les jetons signés avec deviennent invalides
 * au redémarrage ; pour une base de démo qui survit aux redémarrages, fournir de vrais secrets (voir demo.ts).
 */
const randomDevSecrets = new Map<string, string>();

export interface AppConfig {
  env: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  staffJwtSecret: string;
  agentJwtSecret: string;
  otpPepper: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  corsOrigins: string[];
  /**
   * Nombre de proxys de confiance devant le serveur (0 : aucun). L'adresse du client, qui sert aux limites de requêtes, est lue
   * à cette profondeur dans X-Forwarded-For : 1 derrière un nginx, 2 sur Railway, qui envoie « client, proxy de Railway ».
   */
  trustProxy: number;
  /** Redirige tout HTTP vers HTTPS et envoie HSTS (par défaut : en production). Derrière un proxy TLS, TRUST_PROXY=true. */
  forceHttps: boolean;
  /** Dossier du front-end de la boutique à servir avec l'API ; vide = non servi. */
  frontDir: string;
  withdrawalApprovalThresholdCents: number;
  fakePayments: boolean;
  /** Début de l'adresse encodée dans le QR des tickets (le code est ajouté) ; vide : le QR contient le code seul. */
  ticketQrBaseUrl: string;
  /** Code TOTP exigé à la connexion du back-office et de la caisse ; désactivable hors production seulement. */
  staffTotpRequired: boolean;
  /** Clé d'API Resend pour envoyer les codes de vérification par e-mail ; vide = écrit le code dans les journaux. */
  resendApiKey: string;
  /** Expéditeur des e-mails (« Nom <adresse> »). */
  emailFrom: string;
  /** SMTP (ex. Gmail) pour l'e-mail sans domaine : s'il est renseigné, il a la priorité sur Resend. */
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  /** Compte de l'éditeur de la plateforme (une instance par exploitant) : invisible et intouchable depuis le back-office. Vide = aucun. */
  platformAdminEmail: string;
}

/** TRUST_PROXY : « true » (un proxy), « false » ou vide (aucun), ou le nombre de proxys. */
function proxyHops(raw: string | undefined): number {
  if (!raw || raw === 'false') return 0;
  if (raw === 'true') return 1;
  if (!/^[0-9]$/.test(raw)) throw new Error('TRUST_PROXY : true, false ou un nombre de proxys de 0 à 9');
  return Number(raw);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (nodeEnv !== 'development' && nodeEnv !== 'test' && nodeEnv !== 'production') {
    throw new Error(`NODE_ENV inconnu : ${nodeEnv}`);
  }
  const production = nodeEnv === 'production';

  const secret = (name: string): string => {
    const value = env[name];
    if (value && value.length >= 32) return value;
    if (production) throw new Error(`${name} doit faire au moins 32 caractères en production`);
    let generated = randomDevSecrets.get(name);
    if (!generated) {
      generated = randomBytes(32).toString('hex');
      randomDevSecrets.set(name, generated);
    }
    return generated;
  };

  const integer = (name: string, fallback: number): number => {
    const raw = env[name];
    if (raw === undefined || raw === '') return fallback;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} doit être un entier positif`);
    return value;
  };

  const fakePayments = env.PAYMENTS_FAKE === 'true';
  if (production && fakePayments) throw new Error('PAYMENTS_FAKE est interdit en production');

  const staffTotp = env.STAFF_TOTP ?? 'on';
  if (staffTotp !== 'on' && staffTotp !== 'off') throw new Error('STAFF_TOTP : on ou off');

  return {
    env: nodeEnv,
    port: integer('PORT', 3000),
    databaseUrl: env.DATABASE_URL ?? 'postgres://keno:keno@localhost:5432/keno',
    jwtSecret: secret('JWT_SECRET'),
    staffJwtSecret: secret('STAFF_JWT_SECRET'),
    agentJwtSecret: secret('AGENT_JWT_SECRET'),
    otpPepper: secret('OTP_PEPPER'),
    accessTokenTtlSeconds: integer('ACCESS_TOKEN_TTL_SECONDS', 900),
    refreshTokenTtlDays: integer('REFRESH_TOKEN_TTL_DAYS', 30),
    corsOrigins: (env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
    trustProxy: proxyHops(env.TRUST_PROXY),
    forceHttps: env.FORCE_HTTPS ? env.FORCE_HTTPS === 'true' : production,
    frontDir: env.FRONT_DIR ?? '',
    withdrawalApprovalThresholdCents: integer('WITHDRAWAL_APPROVAL_THRESHOLD_CENTS', 1_000_000),
    fakePayments,
    ticketQrBaseUrl: env.TICKET_QR_BASE_URL ?? '',
    staffTotpRequired: staffTotp === 'on',
    resendApiKey: env.RESEND_API_KEY ?? '',
    emailFrom: env.EMAIL_FROM ?? 'Paryaj Paw <onboarding@resend.dev>',
    smtpHost: env.SMTP_HOST ?? 'smtp.gmail.com',
    smtpPort: integer('SMTP_PORT', 465),
    smtpUser: env.SMTP_USER ?? '',
    smtpPass: env.SMTP_PASS ?? '',
    platformAdminEmail: (env.PLATFORM_ADMIN_EMAIL ?? '').trim().toLowerCase(),
  };
}
