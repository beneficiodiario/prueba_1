import type { CaptureDevice, CapturedPayment } from "@/lib/db/schema";

const iso = (ms: number): string => new Date(ms).toISOString();

/** Pagos con el móvil para la descarga de datos. Sin el hash del código de cada móvil. */
export const exportCaptures = (devices: readonly CaptureDevice[], payments: readonly CapturedPayment[]) => ({
  devices: devices.map((d) => ({
    id: d.id,
    name: d.name,
    platform: d.platform,
    timeZone: d.timeZone,
    connectedAt: iso(d.createdAt),
    lastPaymentAt: d.lastUsedAt === null ? null : iso(d.lastUsedAt),
  })),
  payments: payments.map((p) => ({
    id: p.id,
    deviceId: p.deviceId,
    source: p.source,
    status: p.status,
    amountCents: p.amountCents,
    currency: p.currency,
    merchant: p.merchant,
    date: p.date,
    time: p.time,
    notices: p.notices,
    receivedAt: iso(p.createdAt),
    updatedAt: iso(p.updatedAt),
  })),
});
