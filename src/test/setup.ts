import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Se ejecuta antes de cada fichero de test: cada uno trabaja con su propio almacén
 * en memoria (nunca toca Upstash ni el disco del proyecto) y su propio directorio
 * temporal. `setupTestDb()` (ver ./db.ts) lo deja vacío.
 */
const dir = path.join(os.tmpdir(), "caudal-tests", randomUUID());
mkdirSync(dir, { recursive: true });

// Las credenciales reales del entorno no deben llegar nunca a los tests.
for (const name of Object.keys(process.env)) {
  if (/^(BD_DB_|KV_REST_|UPSTASH_|BREVO_|SMTP_URL$|MAIL_|VERCEL)/.test(name)) delete process.env[name];
}

process.env.KV_DRIVER = "memory";
process.env.KV_PREFIX = "test";
process.env.UPLOADS_DIR = path.join(dir, "uploads");
process.env.MAIL_TRANSPORT = "log";
// Sin correo real y fuera de producción, el buzón de demostración está encendido por defecto
// (ver `isDemoOutboxEnabled`): los tests leen ahí los códigos.
delete process.env.DEMO_OUTBOX;
process.env.BETTER_AUTH_SECRET = "test-secret-test-secret-test-secret-0000";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
