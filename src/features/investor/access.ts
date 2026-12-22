import "server-only";
import { redirect } from "next/navigation";
import { getPlanAccess, type PlanAccess } from "@/features/plans/access";
import { routes } from "@/lib/site";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { requireUser, type SessionUser } from "@/server/session";

/** Las herramientas de Investor. Cada página, acción y ruta lo comprueba por su cuenta. */
interface InvestorSession {
  user: SessionUser;
  access: PlanAccess;
}

/** En una página: quien no lo tiene va a ver los planes. */
export async function requireInvestorPage(): Promise<InvestorSession> {
  const user = await requireUser();
  const access = await getPlanAccess(user);
  if (access.plan !== "investor") redirect(routes.plan);
  return { user, access };
}

async function assertInvestor(user: SessionUser): Promise<InvestorSession> {
  const access = await getPlanAccess(user);
  if (access.plan !== "investor") throw new ApiError(403, tr("Esta herramienta es del plan Investor.", "This tool is part of Investor."));
  return { user, access };
}

export const requireInvestorAction = async () => assertInvestor(await requireUser());

/** ¿Puede ver el informe de ese ejercicio? Lo comprado sigue siendo suyo aunque acabe el plan; quien prueba Investor sin pagarlo los ve todos. */
export const canSeeTaxReport = (access: PlanAccess, year: number): boolean =>
  access.source === "preview" || access.taxYears.includes(year);
