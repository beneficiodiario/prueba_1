/**
 * Cuántas veces sale y se consigue cada meta diaria:
 *   npx tsx scripts/contar-metas.mjs [--prefix caudal]
 *
 * - SOLO LECTURA: una orden (HGETALL). Los totales no dicen de quién son: la app no lo guarda.
 * - Sirve para retirar los retos que no salen nunca o que salen siempre (`retired: true` en
 *   src/features/daily/velora-goals.ts). Con menos de MIN_TIMES veces, un porcentaje no dice nada.
 */
import { PERSONAL_GROUPS } from "../src/features/daily/personal-goals.ts";
import { PIECES } from "../src/features/daily/velora-goals.ts";
import { PAIRS } from "../src/features/daily/velora-pairs.ts";
import { connect, fail, loadEnv, parseArgs } from "./lib/kv-admin.mjs";

const MIN_TIMES = 20;

const { positional, flags, options } = parseArgs(process.argv.slice(2));
if (positional.length > 0 || flags.size > 0) fail("Uso: npx tsx scripts/contar-metas.mjs [--prefix caudal]");

const env = loadEnv();
const readOnlyToken = env.BD_DB_KV_REST_API_READ_ONLY_TOKEN?.trim();
const db = connect(readOnlyToken ? { ...env, BD_DB_KV_REST_API_TOKEN: readOnlyToken } : env, options.prefix);

const flat = (await db.run("HGETALL", db.key("stats:goals"))) ?? [];
const pieces = new Map();
const personal = new Map();
let days = 0;

const add = (map, key, met, times) => {
  const row = map.get(key) ?? { met: 0, total: 0 };
  map.set(key, { met: row.met + (met ? times : 0), total: row.total + times });
};

// Campos «v<posición>:ok|no» (metas de Velora) y «p:<id>:ok|no» (propias).
for (let i = 0; i < flat.length; i += 2) {
  const field = String(flat[i]);
  const times = Number(flat[i + 1]);
  const met = field.endsWith(":ok");
  const key = field.slice(0, -3);
  if (key.startsWith("p:")) {
    add(personal, key.slice(2), met, times);
    continue;
  }
  days += times;
  for (const piece of PAIRS[Number(key.slice(1))] ?? []) add(pieces, piece, met, times);
}

const print = (title, map, textOf) => {
  console.log(`\n${title}`);
  const rows = [...map].map(([key, row]) => ({ ...row, text: textOf(key), rate: row.met / row.total })).sort((a, b) => a.rate - b.rate);
  if (rows.length === 0) console.log("  Todavía ninguna.");
  for (const { text, met, total, rate } of rows) {
    const share = total < MIN_TIMES ? "pocas" : `${Math.round(rate * 100)} %`;
    console.log(`  ${share.padStart(6)}  ${`${met} de ${total}`.padStart(12)}  ${text}`);
  }
};

const personalTexts = new Map(PERSONAL_GROUPS.flatMap((g) => g.goals.map((goal) => [goal.id, goal.text.es])));
const plain = (text) => text.replace(/\{(\d+)\}/g, "$1 €");

console.log(`Metas diarias, base "${db.prefix}". Metas de Velora cerradas: ${days}.`);
print("Retos de Velora (cada meta junta dos: cuenta si salieron los dos)", pieces, (i) => plain(PIECES[i].text.es));
print("Metas propias", personal, (id) => plain(personalTexts.get(id) ?? id));
console.log();
