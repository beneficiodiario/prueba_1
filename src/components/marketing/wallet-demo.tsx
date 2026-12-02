import { Check, Eye, KeyRound, Send, Wallet, X } from "lucide-react";
import { IconTile } from "@/components/ui";
import { site } from "@/lib/site";

const CAN = ["Leer el saldo público de la dirección", "Pasarlo a euros con el precio de hoy", "Mostrarte qué monedas y tokens contiene"];
const CANNOT = ["Enviar, mover o congelar fondos", "Firmar ninguna transacción", "Pedirte la frase semilla o claves privadas"];

/** Tarjeta de wallet en solo lectura (datos de ejemplo) y lo que la app puede y no puede hacer. */
export function WalletDemo() {
  return (
    <div className="w-full max-w-[420px]">
      <div className="relative overflow-hidden rounded-blob bg-[linear-gradient(135deg,#0b1626,#0f2a44_55%,#0077b6)] p-5 text-white shadow-e4 ring-1 ring-white/10">
        <div aria-hidden className="absolute -top-16 -right-10 size-48 rounded-full bg-cyan-400/25 blur-3xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="squircle inline-flex size-11 items-center justify-center bg-white/12 text-cyan-200">
              <Wallet className="size-[22px]" aria-hidden />
            </span>
            <div>
              <p className="font-display text-[15px] font-bold">Ledger · Bitcoin</p>
              <p className="font-mono text-xs text-white/60">bc1q…ejemplo…7k2m</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-pill bg-white/12 px-2.5 py-1 text-xs font-semibold text-cyan-100">
            <Eye className="size-3.5" aria-hidden /> Solo lectura
          </span>
        </div>
        <p className="money relative mt-6 text-[32px] leading-none font-extrabold">0,4821 BTC</p>
        <p className="relative mt-1.5 text-sm text-white/70">Saldo leído de la cadena pública · datos de ejemplo</p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-card border border-line bg-surface p-4 shadow-e1">
          <div className="flex items-center gap-2">
            <IconTile icon={Eye} size="sm" color="#10B981" />
            <h4 className="font-display text-[15px] font-bold text-fg">Puede</h4>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {CAN.map((t) => (
              <li key={t} className="flex gap-2 text-sm text-fg-muted">
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success-fg" strokeWidth={2.6} />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-card border border-line bg-surface p-4 shadow-e1">
          <div className="flex items-center gap-2">
            <IconTile icon={KeyRound} size="sm" color="#F43F5E" />
            <h4 className="font-display text-[15px] font-bold text-fg">Nunca podrá</h4>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {CANNOT.map((t) => (
              <li key={t} className="flex gap-2 text-sm text-fg-muted">
                <X aria-hidden className="mt-0.5 size-4 shrink-0 text-danger-fg" strokeWidth={2.6} />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mt-3 flex items-center gap-2 text-xs text-fg-subtle">
        <Send aria-hidden className="size-3.5" />
        Para mover fondos hace falta tu clave privada, que se queda en tu wallet y nunca llega a {site.name}.
      </p>
    </div>
  );
}
