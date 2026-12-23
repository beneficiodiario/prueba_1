"use client";

import { useId, type ReactNode } from "react";
import Link from "next/link";
import { Eye, EyeOff, ReceiptText } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, CardDescription, CardTitle, FieldError, IconTile, Switch, buttonClasses } from "@/components/ui";
import { AccountTile } from "@/features/accounts/components/account-tile";
import { AssetLogo } from "@/features/investments/components/bits";
import { kindLabel } from "@/features/investments/types";
import { ChainLogo } from "@/features/wallets/chain-logo";
import { shortAddress } from "@/features/wallets/constants";
import { cn } from "@/lib/cn";
import { site } from "@/lib/site";
import { LOOSE_ACCOUNT_ID, sharesSomething, sharesWallet, type Shareable, type ShareChange, type ShareSettings } from "../share";
import type { MyProfile } from "../types";
import { profilePath, profileUrl } from "../ui-logic";
import { ShareLink } from "./share-links";

export interface PublicSectionProps {
  profile: MyProfile;
  shareable: Shareable;
  origin: string;
  saving: boolean;
  error: string | null;
  onPublicChange: (on: boolean) => void;
  onShareChange: (change: ShareChange) => void;
}

/** Perfil público: encenderlo, su enlace y qué datos enseña. */
export function PublicSection({ profile, shareable, origin, saving, error, onPublicChange, onShareChange }: PublicSectionProps) {
  const { t } = useI18n();
  const link = profile.isPublic && profile.handle ? profileUrl(origin, profile.handle) : null;
  return (
    <section aria-labelledby="perfil-publico" className="flex flex-col gap-3">
      <h2 id="perfil-publico" className="px-1 font-display text-lg font-bold tracking-tight text-fg">
        {t("Perfil público", "Public profile")}
      </h2>
      <Card padding="md" className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-fg">
              {profile.isPublic ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />}
              {profile.isPublic ? t("Visible con el enlace", "Visible with the link") : t("Privado", "Private")}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-fg-muted">
              {t(
                "Quien tenga tu enlace ve tu nombre público, tu foto, tu marco, tus logros y desde cuándo usas la app. Tus números, solo si eliges enseñarlos. Tu correo, tus notas y tus tickets, nunca. No sale en buscadores y puedes apagarlo cuando quieras.",
                "Anyone with your link sees your public name, photo, frame, achievements and how long you’ve been using the app. Your numbers, only if you choose to show them. Your email, notes and receipts, never. It doesn’t appear in search engines and you can turn it off whenever you like.",
              )}
            </p>
          </div>
          <Switch checked={profile.isPublic} onCheckedChange={onPublicChange} disabled={saving} aria-label={t("Perfil público", "Public profile")} />
        </div>
        {/* Vacía no ocupa hueco: si no, la tarjeta quedaba con más aire abajo que arriba. */}
        <div aria-live="polite" className={error ? undefined : "sr-only"}>
          {error && <FieldError>{error}</FieldError>}
        </div>
        {link && profile.handle && (
          <>
            <ShareLink
              label={t("Enlace de tu perfil", "Your profile link")}
              url={link}
              what={t("tu perfil", "profile")}
              shareTitle={t(`${profile.displayName} en ${site.name}`, `${profile.displayName} on ${site.name}`)}
              shareText={t(`Mira mi perfil en ${site.name}.`, `Check out my ${site.name} profile.`)}
            />
            <p className="text-sm text-fg-muted">
              {t("También cuenta como invitación: si alguien crea su cuenta desde ahí, te suma.", "It also counts as an invite: if someone creates their account from it, you get the credit.")}
            </p>
            <Link href={profilePath(profile.handle)} prefetch={false} className={cn(buttonClasses({ variant: "secondary", size: "sm" }), "self-start")}>
              {t("Ver cómo queda", "See how it looks")}
            </Link>
          </>
        )}
      </Card>
      {(profile.isPublic || sharesSomething(profile.share)) && <SharePicker share={profile.share} shareable={shareable} saving={saving} onChange={onShareChange} />}
    </section>
  );
}

function SharePicker({
  share,
  shareable,
  saving,
  onChange,
}: {
  share: ShareSettings;
  shareable: Shareable;
  saving: boolean;
  onChange: (change: ShareChange) => void;
}) {
  const { t, lang } = useI18n();
  const { accounts, looseMovements, investments, wallets } = shareable;
  const toggleAccount = (id: string, on: boolean) => onChange({ accounts: { [id]: on } });
  const allWith = <T extends string>(ids: readonly T[], on: boolean) => Object.fromEntries(ids.map((id) => [id, on])) as Record<T, boolean>;
  const hasAccounts = accounts.length > 0 || looseMovements;
  const nothing = !hasAccounts && investments.length === 0 && wallets.length === 0;
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="p-5 pb-4 sm:p-6 sm:pb-4">
        <CardTitle className="text-base">{t("Qué enseñas", "What you show")}</CardTitle>
        <CardDescription>
          {nothing
            ? t("Cuando tengas cuentas, inversiones o wallets, podrás elegir aquí cuáles enseñar.", "Once you have accounts, investments or wallets, you can choose which ones to show here.")
            : t(
                `Quien no tiene cuenta en ${site.name} ve solo los nombres, también los de las categorías en las que gastas. Quien la tiene, que es gratis, ve además los números. Nadie puede cambiar nada.`,
                `People without a ${site.name} account only see the names, including the categories you spend on. Anyone with one, and they’re free, also sees the numbers. Nobody can change anything.`,
              )}
        </CardDescription>
      </div>
      {hasAccounts && (
        <Group title={t("Cuentas", "Accounts")}>
          {accounts.map((account) => (
            <Option
              key={account.id}
              icon={<AccountTile account={account} />}
              title={account.name}
              detail={t("Saldo, ingresos, gastos y movimientos.", "Balance, income, expenses and transactions.")}
              checked={share.accounts.includes(account.id)}
              disabled={saving}
              onChange={(on) => toggleAccount(account.id, on)}
            />
          ))}
          {looseMovements && (
            <Option
              icon={<IconTile icon={<ReceiptText />} />}
              title={t("Movimientos sin cuenta", "Transactions with no account")}
              detail={t("Los que no has puesto en ninguna cuenta y los de cuentas que has borrado.", "The ones you haven’t put in any account, and those from accounts you’ve deleted.")}
              checked={share.accounts.includes(LOOSE_ACCOUNT_ID)}
              disabled={saving}
              onChange={(on) => toggleAccount(LOOSE_ACCOUNT_ID, on)}
            />
          )}
          {share.accounts.length > 0 && (
            <Option
              nested
              title={t("Con el comercio o concepto", "With the shop or description")}
              detail={t(
                "Apagado, cada movimiento sale con su fecha, categoría e importe. Encendido puede enseñar nombres de otras personas, como en un Bizum o una nómina.",
                "When off, each transaction shows its date, category and amount. When on, it may reveal other people’s names, as in a transfer or a payslip.",
              )}
              checked={share.concepts}
              disabled={saving}
              onChange={(concepts) => onChange({ concepts })}
            />
          )}
        </Group>
      )}
      {share.accounts.length > 0 && (
        <p className="border-t border-line/80 px-5 py-4 text-sm text-fg-muted sm:px-6">
          {t("Si una cuenta la usáis varias personas, también se verá lo que apunten ellas: avísales.", "If several people use an account, what they add will be visible too: let them know.")}
        </p>
      )}
      {investments.length > 0 && (
        <Group
          title={t("Inversiones", "Investments")}
          detail={t(
            "Qué tienes de cada tipo, cuánto vale y cuánto ganas o pierdes. Si luego añades más de un tipo encendido, también se verá.",
            "What you hold of each type, what it’s worth and how much you’re up or down. If you later add more of a type that’s on, it will show too.",
          )}
          all={investments.length > 1 ? investments.every((kind) => share.investments.includes(kind)) : null}
          disabled={saving}
          onAll={(on) => onChange({ investments: allWith(investments, on) })}
        >
          {investments.map((kind) => (
            <Option
              key={kind}
              icon={<AssetLogo logoUrl={null} kind={kind} />}
              title={kindLabel(kind, lang)}
              checked={share.investments.includes(kind)}
              disabled={saving}
              onChange={(on) => onChange({ investments: { [kind]: on } })}
            />
          ))}
          {investments.some((kind) => share.investments.includes(kind)) && (
            <Option
              nested
              title={t("Con tus compras y ventas", "With your buys and sells")}
              detail={t("Fecha, unidades e importe de cada operación de los tipos encendidos.", "Date, units and amount of each operation, for the types that are on.")}
              checked={share.operations}
              disabled={saving}
              onChange={(operations) => onChange({ operations })}
            />
          )}
        </Group>
      )}
      {wallets.length > 0 && (
        <Group
          title={t("Cripto en tus wallets", "Crypto in your wallets")}
          detail={t(
            "Cantidades redondeadas y sin direcciones ni nombres de wallet, para que nadie pueda localizarlas. Las que conectes después empiezan apagadas.",
            "Rounded amounts, with no addresses or wallet names, so nobody can trace them. Any you connect later start switched off.",
          )}
          all={wallets.length > 1 ? wallets.every((w) => sharesWallet(share, w.id)) : null}
          disabled={saving}
          onAll={(on) => onChange({ wallets: allWith(wallets.map((w) => w.id), on) })}
        >
          {wallets.map((wallet) => (
            <Option
              key={wallet.id}
              icon={<ChainLogo chain={wallet.chain} />}
              title={wallet.label}
              detail={shortAddress(wallet.address)}
              checked={sharesWallet(share, wallet.id)}
              disabled={saving}
              onChange={(on) => onChange({ wallets: { [wallet.id]: on } })}
            />
          ))}
        </Group>
      )}
    </Card>
  );
}

function Group({
  title,
  detail,
  all = null,
  disabled = false,
  onAll,
  children,
}: {
  title: string;
  detail?: string;
  /** ¿Están todas encendidas? null: sin botón para encenderlas o apagarlas de golpe. */
  all?: boolean | null;
  disabled?: boolean;
  onAll?: (on: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="border-t border-line pt-4">
      <div className="flex items-start justify-between gap-3 px-5 pb-2 sm:px-6">
        <div className="min-w-0">
          <h3 id={id} className="font-display text-[15px] font-bold text-fg">
            {title}
          </h3>
          {detail && <p className="mt-0.5 text-sm text-fg-muted">{detail}</p>}
        </div>
        {all !== null && (
          <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onAll?.(!all)} aria-describedby={id} className="-mr-3 -mt-2 shrink-0">
            {all ? t("Ocultar todas", "Hide all") : t("Enseñar todas", "Show all")}
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line/80">{children}</ul>
    </div>
  );
}

function Option({
  icon,
  title,
  detail,
  checked,
  disabled,
  nested = false,
  onChange,
}: {
  icon?: ReactNode;
  title: string;
  detail?: string;
  checked: boolean;
  disabled: boolean;
  /** Matiza la opción de encima. */
  nested?: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <li className={cn("flex items-center gap-3 px-5 py-3.5 sm:px-6", nested && "bg-surface-sunken/60 pl-9 sm:pl-10")}>
      {icon}
      <div className="min-w-0 flex-1">
        <p id={id} className="text-[15px] font-medium text-fg [overflow-wrap:anywhere]">
          {title}
        </p>
        {detail && <p className="mt-0.5 text-sm text-fg-muted">{detail}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-labelledby={id} />
    </li>
  );
}
