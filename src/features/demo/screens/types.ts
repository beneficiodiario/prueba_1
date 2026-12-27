import type { ISODate } from "@/lib/dates";
import type { I18n } from "@/lib/i18n";
import type { DemoState } from "../state";

/** Desde dónde se mira: el día de la demo y el idioma. */
export interface View extends I18n {
  today: ISODate;
}

/** Lo que recibe cada pantalla: hace con la memoria de la página lo que la suya de la aplicación con la base de datos. */
export interface ScreenProps {
  state: DemoState;
  view: View;
  /** Lo que se abre (`/app/cuentas/<id>`), o null en la lista. */
  id: string | null;
  params: URLSearchParams;
}
