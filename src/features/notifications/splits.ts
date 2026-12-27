import "server-only";
import { splitClaimMessage } from "./messages";
import { notifyLater, notifyUser } from "./send";

/** Alguien ha dicho, desde el enlace de un gasto dividido, que ya ha pagado: lo sabe quien lo creó, que es quien confirma. */
export function notifySplitClaim({ ownerId, splitId, title, person }: { ownerId: string; splitId: string; title: string; person: { id: string; name: string } }): void {
  notifyLater(() => notifyUser(ownerId, (lang) => splitClaimMessage(person.name, title, `split:${splitId}:${person.id}`, lang)));
}
