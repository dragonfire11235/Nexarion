# Nexarion

Die eine Tür für Claude in Davids Apps. Stufe 0: eine kleine Probe mit einem einzigen harmlosen Werkzeug (`nexarion_ping`). Sie liest nichts aus den Apps und ändert nichts.

- `/health` antwortet mit „ok“.
- `/mcp` ist der MCP-Eingang für Claude (nur mit Schlüssel).
- Der Schlüssel `NEXARION_KEY` steht nur im Cloudflare-Dashboard (Secret), nie in diesem Repo.

Tests: `npm test` (braucht nur Node 20+).

## Stufe 0, Teil 2: Test-App über Service-Binding
1. `probe-app/` ist ein eigener Worker `nexarion-probe` (ohne öffentliche Adresse). Er muss **zuerst** deployt werden.
2. Danach wird in `wrangler.jsonc` von Nexarion das Binding ergänzt:
   `"services": [{ "binding": "PROBE", "service": "nexarion-probe", "entrypoint": "Steckdose" }]`
   (Vorher nicht eintragen: Ein Binding auf einen noch nicht vorhandenen Worker lässt den Build von Nexarion scheitern.)
3. Test in Claude: „Ruf nexarion_probe_app auf.“

Stand 27.12.: Probe Teil 2 geschafft (Nexarion erreicht nexarion-probe per Service-Binding). Production branch ist main.
