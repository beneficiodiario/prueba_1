import { NextResponse } from "next/server";
import { authenticateDevice } from "@/features/captures/devices";
import { receivePayment } from "@/features/captures/receive";
import { handleApi, readJsonBody } from "@/server/api";
import { assertRateLimit } from "@/server/rate-limit";

export const runtime = "nodejs";

/**
 * Pagos hechos con el móvil: los manda la app de Android o un atajo de iPhone, con el código de ese móvil en
 * `Authorization: Bearer <código>`. Solo escribe en la bandeja de su dueño y nunca devuelve datos: un aviso
 * repetido responde lo mismo que uno nuevo. El cuerpo está en `noticeSchema` (`receive.ts`).
 *
 * Antes de mirar el código solo cuenta el límite por IP de `src/proxy.ts` (en memoria). Con un código que no
 * vale no se lee el cuerpo ni se dice por qué. Los importes y los comercios no salen en los registros.
 */
export const POST = handleApi(async (request) => {
  const device = await authenticateDevice(request.headers.get("authorization"));
  await assertRateLimit(`captura:${device.id}`, { limit: 60, windowMs: 10 * 60_000 });
  await receivePayment(device, await readJsonBody(request, { maxBytes: 2048 }));
  return NextResponse.json({ ok: true }, { status: 202, headers: { "Cache-Control": "no-store" } });
});
