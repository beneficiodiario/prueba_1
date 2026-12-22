import "server-only";
import { describeError } from "@/server/api";

/** Personas a la vez. Más irían más deprisa, pero gastarían de golpe el cupo de la base de datos. */
const CONCURRENCY = 5;

/**
 * Recorre las cuentas de cinco en cinco sin pasar de `budgetMs` (una función de Vercel se corta a los
 * 300 s). Si una falla, las demás siguen. `pending`: las que quedaron sin terminar.
 */
export async function forEachUser(userIds: string[], budgetMs: number, task: (userId: string) => Promise<void>): Promise<{ pending: number }> {
  const deadline = Date.now() + budgetMs;
  const queue = [...userIds];
  let failed = 0;
  const worker = async () => {
    while (Date.now() < deadline) {
      const userId = queue.pop();
      if (!userId) return;
      try {
        await task(userId);
      } catch (error) {
        failed++;
        console.error("[avisos] una cuenta ha fallado:", describeError(error));
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { pending: queue.length + failed };
}
