/**
 * Arrêt programmé du service : l'API répond 503 `{ code: 'MAINTENANCE', until }`. Un écran bloquant remplace
 * le site jusqu'à la reprise, puis la page se recharge d'elle-même.
 */
const PROBE = '/api/v1/shop/config';
let shown = false;

export function showMaintenance(): void {
  if (shown) return;
  shown = true;
  const screen = document.createElement('div');
  screen.setAttribute('role', 'alert');
  screen.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'gap:1rem;padding:2rem;text-align:center;background:#0b1020;color:#fff;font:600 1.1rem/1.5 system-ui,sans-serif';
  const lines: [string, string][] = [['Sèvis la kanpe / Service arrêté', 'font-size:2.2rem;font-weight:800;color:#f5b301']];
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
    const body = (await res.json()) as { code?: string };
    if (body.code === 'MAINTENANCE') showMaintenance();
  } catch {
    /* serveur injoignable : le site gère déjà ce cas */
  }
}
