import type { ConnectionProblem } from "@/lib/db/schema";
import type { Translate } from "@/lib/i18n";

/** Qué ha pasado y qué se puede hacer, con el nombre del proveedor. */
export function problemText(problem: ConnectionProblem, name: string, t: Translate): string {
  switch (problem) {
    case "auth":
      return t(`${name} no reconoce la clave. Puede que esté mal copiada, borrada o desactivada.`, `${name} doesn’t recognise the key. It may have been copied wrong, deleted or turned off.`);
    case "expired":
      return t(`La clave de ${name} ha caducado. Crea otra y cámbiala aquí.`, `Your ${name} key has expired. Create a new one and change it here.`);
    case "ip":
      return t(`La clave de ${name} solo funciona desde unas direcciones IP concretas. Quita ese límite o crea otra.`, `Your ${name} key only works from certain IP addresses. Remove that restriction or create another key.`);
    case "permissions":
      return t(`A la clave de ${name} le falta algún permiso de lectura.`, `Your ${name} key is missing a read permission.`);
    case "trading":
      return t(`Esa clave de ${name} permite operar, así que no la hemos guardado. Crea otra que solo pueda leer.`, `That ${name} key can place trades, so we haven’t saved it. Create one that can only read.`);
    case "setup":
      return t(
        `La consulta de ${name} no vale. Comprueba que existe, que es una Activity Flex Query en XML y que lleva Trades, Cash Transactions y Open Positions.`,
        `That ${name} query doesn’t work. Check that it exists, that it’s an Activity Flex Query in XML and that it includes Trades, Cash Transactions and Open Positions.`,
      );
    case "busy":
      return t(`${name} pide que esperemos un poco. Inténtalo en unos minutos.`, `${name} is asking us to wait. Try again in a few minutes.`);
    case "down":
      return t(`${name} no responde ahora mismo. Lo volveremos a intentar.`, `${name} isn’t responding right now. We’ll try again.`);
    case "market":
      return t(`Hemos leído ${name}, pero no los precios y cambios de divisa que hacen falta. Lo volveremos a intentar.`, `We read ${name}, but couldn’t get the prices and exchange rates we need. We’ll try again.`);
    case "format":
      return t(`${name} ha contestado algo que no entendemos. No hemos apuntado nada.`, `${name} replied with something we don’t understand. Nothing has been added.`);
    case "key":
      return t(`Tenemos que volver a guardar la clave de ${name}. Cámbiala para seguir.`, `We need to save your ${name} key again. Change it to carry on.`);
    case "full":
      return t(`No caben más operaciones: has llegado al máximo.`, `There’s no room for more transactions: you’ve reached the maximum.`);
  }
}

/** Problemas que solo arregla la persona: no sirve de nada volver a intentarlo hasta que cambie la clave. */
export const needsNewKey = (problem: ConnectionProblem | null): boolean => problem !== null && ["auth", "expired", "ip", "permissions", "trading", "setup", "key"].includes(problem);
