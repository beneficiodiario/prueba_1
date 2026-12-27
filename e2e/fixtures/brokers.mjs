/**
 * Brókers de mentira para el servidor de las pruebas (`--import` en playwright.config.ts): ninguna petición sale hacia ellos.
 * Las respuestas siguen la documentación de cada uno, con datos inventados. La clave decide qué contesta cada uno.
 */
const HOSTS = ["ndcdyn.interactivebrokers.com", "live.trading212.com", "api.indexacapital.com", "api.bitvavo.com", "gateway.bit2me.com"];
/** Fondos y acciones que no existen: así no hace falta buscarlos en las fuentes de precios. */
const INVENTED = /(IE|US)00000000\d\d/;

const json = (body, status = 200) => Response.json(body, { status });
const dayAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

const fund = { isin_code: "IE0000000014", name: "Fondo Inventado Mundial", identifier_name: "ISIN" };
const subscription = (reference, days, titles, price) => ({
  account_number: "ABCD1234",
  reference,
  date: dayAgo(days),
  value_date: `${dayAgo(days)} 00:00:00`,
  currency: "EUR",
  titles,
  price,
  amount: titles * price,
  status: "closed",
  operation_type: "SUSCRIPCIÓN FONDOS INVERSIÓN",
  instrument: fund,
  transfer: [],
});

function indexa(path, token) {
  if (token !== "clave-inventada-indexa") return json({ code: 403, message: "Authentication error" }, 403);
  if (path === "/users/me") return json({ accounts: [{ account_number: "ABCD1234", status: "active", type: "mutual" }], accounts_relations: [{ account_number: "ABCD1234", relation: "owner" }] });
  // Hay 5 participaciones más de las que salen de las operaciones.
  if (path.endsWith("/portfolio")) return json({ instrument_accounts: [{ positions: [{ instrument: fund, titles: 20, price: 25, amount: 500 }] }] });
  return json([subscription("1", 200, 10, 20), subscription("2", 100, 5, 22)]);
}

/** Una clave que puede ver las órdenes abiertas también puede operar. */
const bitvavo = (path) => json(path === "/v2/balance" || path === "/v2/ordersOpen" ? [] : { errorCode: 205 });

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "api.indexacapital.com") return indexa(url.pathname, new Headers(init?.headers).get("x-auth-token"));
  if (url.hostname === "api.bitvavo.com") return bitvavo(url.pathname);
  if (HOSTS.includes(url.hostname)) return json({}, 503);
  if (url.hostname.endsWith("finance.yahoo.com") && INVENTED.test(url.search)) return json({ quotes: [] });
  return realFetch(input, init);
};
