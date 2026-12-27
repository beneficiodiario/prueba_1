import { setLanguageAction } from "@/components/i18n/actions";
import type { ServerAction } from "@/components/host/host";
import { createTransferAction, deleteTransferAction } from "@/features/accounts/actions";
import { settleDebtAction, undoSettlementAction } from "@/features/accounts/sharing-actions";
import { addContributionAction, archiveGoalAction, deleteContributionAction, deleteGoalAction, markGoalCelebratedAction, restoreGoalAction, saveGoalAction } from "@/features/goals/actions";
import { deleteValuationAction, saveValuationAction } from "@/features/property/actions";
import {
  confirmChargeAction,
  deleteRecurringAction,
  dismissSuggestionAction,
  pauseRecurringAction,
  saveRecurringAction,
  skipChargeAction,
  undoChargeAction,
} from "@/features/recurring/actions";
import { createTagAction, tagTransactionsAction } from "@/features/rules/actions";
import { deleteSplitAction, recordSplitAction, saveSplitAction, setPaidAction } from "@/features/splits/actions";
import { createTransactionAction, deleteTransactionAction, restoreTransactionAction, updateTransactionAction } from "@/features/transactions/actions";
import * as handlers from "./handlers";
import type { DemoState, DemoContext, Handler } from "./state";

/**
 * Qué se hace en la memoria de la página en lugar de cada acción del servidor. Las acciones solo se usan
 * para reconocerlas: no se llama a ninguna. Las que no están aquí no se pueden hacer en la demo, y se dice.
 */

/** Un cambio ya con sus datos: solo falta el estado sobre el que se hace. */
export type Change = (state: DemoState, ctx: DemoContext, args: unknown[]) => readonly [state: DemoState, data: unknown];

const changes = new Map<object, Change>();

/** Los tipos obligan a que responda lo mismo que la acción. */
function on<Args extends unknown[], T>(action: ServerAction<Args, T>, handler: Handler<Args, T>): void {
  changes.set(action, (state, ctx, args) => handler(state, ctx, ...(args as Args)));
}

on(createTransactionAction, handlers.createTransaction);
on(updateTransactionAction, handlers.updateTransaction);
on(deleteTransactionAction, handlers.deleteTransaction);
on(restoreTransactionAction, handlers.restoreTransaction);
on(createTagAction, handlers.createTag);
on(tagTransactionsAction, handlers.tagTransactions);
on(saveRecurringAction, handlers.saveRecurring);
on(deleteRecurringAction, handlers.deleteRecurring);
on(pauseRecurringAction, handlers.pauseRecurring);
on(confirmChargeAction, handlers.confirmCharge);
on(skipChargeAction, handlers.skipCharge);
on(undoChargeAction, handlers.undoCharge);
on(dismissSuggestionAction, handlers.dismissSuggestion);
on(saveGoalAction, handlers.saveGoal);
on(addContributionAction, handlers.addContribution);
on(deleteContributionAction, handlers.deleteContribution);
on(archiveGoalAction, handlers.archiveGoal);
on(restoreGoalAction, handlers.restoreGoal);
on(deleteGoalAction, handlers.deleteGoal);
on(markGoalCelebratedAction, handlers.markGoalCelebrated);
on(createTransferAction, handlers.createTransfer);
on(deleteTransferAction, handlers.deleteTransfer);
on(settleDebtAction, handlers.settleDebt);
on(undoSettlementAction, handlers.undoSettlement);
on(saveSplitAction, handlers.saveSplit);
on(setPaidAction, handlers.setPaid);
on(recordSplitAction, handlers.recordSplit);
on(deleteSplitAction, handlers.deleteSplit);
on(saveValuationAction, handlers.saveValuation);
on(deleteValuationAction, handlers.deleteValuation);

export const changeFor = (action: object): Change | undefined => changes.get(action);

/** El idioma no es un dato de la demo: cambia los textos de todos (ver `store.ts`). */
export const isLanguageAction = (action: object): boolean => action === setLanguageAction;
