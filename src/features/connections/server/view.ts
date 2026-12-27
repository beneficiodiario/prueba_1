import "server-only";
import type { Asset, Connection, ConnectionReview, ConnectionState, DividendPayment, InvestmentOp } from "@/lib/db/schema";
import type { Book } from "../plan";
import type { ConnectionView, ReviewView, RowView } from "../types";

const opRow = ({ date, units, amountCents, currency }: InvestmentOp): RowView => ({ date, units, amountCents, currency });
const paymentRow = ({ date, grossCents, currency }: DividendPayment): RowView => ({ date, units: null, amountCents: grossCents, currency });

/** Lo que hay que decidir, con el nombre de cada inversión. `drafts`: las que aún no se han creado. */
export function toReviewViews(reviews: readonly ConnectionReview[], drafts: readonly Asset[], book: Book): ReviewView[] {
  const assets = new Map([...drafts, ...book.assets].map((a) => [a.id, a]));
  const stored = new Set(book.assets.map((a) => a.id));
  const ops = new Map(book.ops.map((o) => [o.id, o]));
  const payments = new Map(book.payments.map((p) => [p.id, p]));
  return reviews.flatMap((review): ReviewView[] => {
    const assetId = review.type === "duplicate" || review.type === "uncovered" ? review.op.assetId : review.type === "duplicatePayment" ? review.payment.assetId : review.assetId;
    const asset = assets.get(assetId);
    if (!asset) return [];
    const base = { id: review.id, assetId, name: asset.name, symbol: asset.provider === "manual" ? "" : asset.symbol };
    switch (review.type) {
      case "duplicate": {
        const match = ops.get(review.matchId);
        return match ? [{ ...base, type: "duplicate", kind: review.op.side, fresh: opRow(review.op), stored: opRow(match) }] : [];
      }
      case "duplicatePayment": {
        const match = payments.get(review.matchId);
        return match ? [{ ...base, type: "duplicate", kind: "income", fresh: paymentRow(review.payment), stored: paymentRow(match) }] : [];
      }
      case "uncovered":
        return [{ ...base, type: "uncovered", fresh: opRow(review.op) }];
      case "missing":
        return [{ ...base, type: "missing", units: review.units, date: review.date, cost: review.cost, currency: review.cost?.currency ?? asset.quoteCurrency }];
      case "surplus":
        return [{ ...base, type: "surplus", units: review.units, stored: stored.has(assetId) }];
    }
  });
}

/** Lo que se manda al navegador, campo a campo: la clave cifrada no sale nunca del servidor. */
export function toConnectionView(connection: Connection, state: ConnectionState, book: Book): ConnectionView {
  const seen = new Set(state.seen);
  return {
    id: connection.id,
    provider: connection.provider,
    lastReadAt: connection.lastReadAt,
    problem: connection.problem,
    reading: state.staged !== null || (connection.busyUntil ?? 0) > Date.now(),
    skipped: connection.skipped,
    operations: book.ops.filter((o) => seen.has(o.id)).length,
    payments: book.payments.filter((p) => seen.has(p.id)).length,
    reviews: toReviewViews(state.reviews, state.drafts, book),
  };
}
