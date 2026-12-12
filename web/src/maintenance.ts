/**
 * Arrêt programmé du service : l'API répond 503 `{ code: 'MAINTENANCE', until }`. Un écran bloquant remplace
 * le site jusqu'à la reprise, puis la page se recharge d'elle-même.
 */
const PROBE = '/api/v1/shop/config';
let shown = false;

export function showMaintenance(until?: string): void {
  if (shown) return;
  shown = true;
  const end = until ? new Date(until) : null;
  const hour =
    end && !Number.isNaN(end.getTime())
      ? end.toLocaleTimeString('fr-FR', { timeZone: 'America/Port-au-Prince', hour: '2-digit', minute: '2-digit' })
      : '';
  const screen = document.createElement('div');
  screen.setAttribute('role', 'alert');
  screen.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'gap:1rem;padding:2rem;text-align:center;background:#0b1020;color:#fff;font:600 1.1rem/1.5 system-ui,sans-serif';
  const lines: [string, string][] = [
    ['Sèvis la kanpe / Service arrêté', 'font-size:2.2rem;font-weight:800;color:#f5b301'],
    [`Sistèm nan an antretyen${hour ? `, l ap reprann a ${hour}` : ''}.`, ''],
    [`Le système est en maintenance${hour ? `, reprise à ${hour}` : ''}.`, ''],
    ['Paj la ap rechaje poukont li. / La page se rechargera d’elle-même.', 'opacity:.7;font-weight:400;font-size:.95rem'],
  ];
  for (const [text, css] of lines) {
    const p = document.createElement('p');
    p.textContent = text;
    p.style.cssText = `margin:0;${css}`;
    screen.appendChild(p);
  }
  document.body.appendChild(screen);
  setInterval(async () => {
    try {
      if ((await fetch(PROBE, { cache: 'no-store' })).ok) location.reload();
    } catch {
      /* toujours arrêté */
    }
  }, 60_000);
}

/** Au chargement : le site n'apparaît pas du tout si le service est arrêté. */
export async function checkMaintenance(): Promise<void> {
  try {
    const res = await fetch(PROBE, { cache: 'no-store' });
    if (res.status !== 503) return;
    const body = (await res.json()) as { code?: string; until?: string };
    if (body.code === 'MAINTENANCE') showMaintenance(body.until);
  } catch {
    /* serveur injoignable : le site gère déjà ce cas */
  }
}
