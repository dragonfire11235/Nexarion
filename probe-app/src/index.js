// Test-App „nexarion-probe“: zeigt, wie eine „Steckdose“ aussieht und wie sie den Anrufer prüft.
// Keine echten Daten. Von außen (Internet) ist sie nicht erreichbar (workers_dev aus).
import { WorkerEntrypoint } from 'cloudflare:workers';

const ERLAUBT = new Set(['nexarion']);

export class Steckdose extends WorkerEntrypoint {
  // Cloudflare gibt über ein Service-Binding keine Anmelde-Identität weiter (kein Access-Token).
  // Darum prüft jede Steckdose selbst: nur benannte Anrufer, nur lesende Methoden.
  hallo(anrufer) {
    if (!ERLAUBT.has(anrufer)) throw new Error('Anrufer nicht erlaubt');
    return { app: 'nexarion-probe', ok: true, anrufer, lesend: true };
  }
}

export default { fetch: () => new Response('Nicht gefunden', { status: 404 }) };
