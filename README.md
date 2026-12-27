# Nexarion

Die eine Tür für Claude in Davids Apps. Stufe 0: eine kleine Probe mit einem einzigen harmlosen Werkzeug (`nexarion_ping`). Sie liest nichts aus den Apps und ändert nichts.

- `/health` antwortet mit „ok“.
- `/mcp` ist der MCP-Eingang für Claude (nur mit Schlüssel).
- Der Schlüssel `NEXARION_KEY` steht nur im Cloudflare-Dashboard (Secret), nie in diesem Repo.

Tests: `npm test` (braucht nur Node 20+).
