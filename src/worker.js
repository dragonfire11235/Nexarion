// Einstieg für Cloudflare: der MCP-Server (index.js) plus Vorschlagsbox und Steckdose (brauchen cloudflare:workers).
export { default } from './index.js';
export { Vorschlagsbox, Steckdose } from './vorschlaege.js';
