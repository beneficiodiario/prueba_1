"use client";

import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  House,
  Landmark,
  Layers,
  Link2,
  Plus,
  ScanLine,
  Settings,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { Sheet } from "@/components/ui/sheet";
import { AvatarFrame } from "@/features/profile/components/avatar-frame";
import { avatarUrl, type HeaderProfile } from "@/features/profile/types";
import { cn } from "@/lib/cn";
import { COLLECTION_ENABLED, routes } from "@/lib/site";
import { ThemeToggle } from "./theme";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Coincidencia exacta de ruta (para Inicio). */
  exact?: boolean;
}

const PRIMARY_NAV: NavItem[] = [
  { href: routes.app, label: "Inicio", icon: House, exact: true },
  { href: routes.transactions, label: "Movimientos", icon: ArrowLeftRight },
  { href: routes.investments, label: "Inversiones", icon: TrendingUp },
  { href: routes.wallets, label: "Carteras", icon: Wallet },
];

/** Herramientas: en el lateral (escritorio) y en la hoja de "Añadir" (móvil, donde no caben en la barra). */
const TOOLS_NAV: NavItem[] = [
  { href: routes.accounts, label: "Cuentas", icon: Landmark },
  { href: routes.recurring, label: "Recurrentes", icon: CalendarClock },
  { href: routes.splits, label: "Dividir gastos", icon: Users },
  ...(COLLECTION_ENABLED ? [{ href: routes.collection, label: "Mi colección", icon: Layers }] : []),
  { href: routes.links, label: "Links de interés", icon: Link2 },
];

const QUICK_ACTIONS: { href: string; label: string; hint: string; icon: LucideIcon; color: string }[] = [
  {
    href: `${routes.transactions}?nuevo=gasto`,
    label: "Añadir gasto",
    hint: "Escribe el importe y listo",
    icon: ArrowUpRight,
    color: "var(--danger)",
  },
  {
    href: `${routes.transactions}?nuevo=ingreso`,
    label: "Añadir ingreso",
    hint: "Nómina, ventas, reembolsos…",
    icon: ArrowDownLeft,
    color: "var(--success)",
  },
  {
    href: `${routes.investments}?nueva=1`,
    label: "Añadir inversión",
    hint: "Cripto, acciones, ETF y fondos",
    icon: TrendingUp,
    color: "var(--info)",
  },
  {
    href: `${routes.wallets}?nueva=1`,
    label: "Conectar wallet",
    hint: "Solo lectura, con tu dirección pública",
    icon: Wallet,
    color: "var(--warning)",
  },
];

function isActive(pathname: string, item: NavItem): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export interface AppShellProps {
  user: { name: string; email: string; image: string | null };
  /** Marco y foto del perfil (ver `getHeaderProfile`). */
  profile: HeaderProfile;
  children: ReactNode;
}

/**
 * Estructura de la zona privada.
 * - Móvil: cabecera mínima + barra inferior flotante con el botón de captura en el centro.
 * - Escritorio: lateral flotante de vidrio.
 */
export function AppShell({ user, profile, children }: AppShellProps) {
  const pathname = usePathname();
  const avatarName = user.name || user.email;
  const photo = profile.avatarVersion !== null ? avatarUrl(profile.avatarVersion) : user.image;
  const onProfile = pathname.startsWith(routes.profile);
  const [quickOpen, setQuickOpen] = useState(false);
  // Al elegir una acción se cierra la hoja (también si solo cambia la query de la misma ruta).
  const closeQuick = () => setQuickOpen(false);

  return (
    <div className="relative flex min-h-dvh w-full flex-col lg:flex-row">
      {/* Primer elemento enfocable: salta la navegación (lateral o cabecera + barra inferior). */}
      <a
        href="#contenido"
        className="sr-only z-[70] rounded-pill bg-surface px-4 py-2 font-semibold text-fg shadow-e3 focus:not-sr-only focus:fixed focus:left-3 focus:top-[calc(var(--safe-top)+12px)]"
      >
        Saltar al contenido
      </a>
      <Backdrop />

      {/* ───── Lateral (escritorio) ───── */}
      <aside className="sticky top-0 z-30 hidden h-dvh w-[272px] shrink-0 p-4 lg:block">
        <div className="glass no-scrollbar flex h-full flex-col overflow-y-auto rounded-blob p-4 shadow-e2">
          <Link href={routes.app} className="mb-6 mt-1 flex items-center px-2" aria-label="Ir al inicio">
            <Logo size={34} />
          </Link>

          <button
            type="button"
            onClick={() => setQuickOpen(true)}
            aria-haspopup="dialog"
            className="bg-brand-gradient mb-5 inline-flex h-12 items-center justify-center gap-2 rounded-btn px-4 font-display text-[15px] font-bold text-white shadow-glow transition-[transform,box-shadow,filter] duration-200 hover:-translate-y-0.5 hover:shadow-glow-lg hover:brightness-105 active:scale-[0.97]"
          >
            <Plus aria-hidden className="size-5" strokeWidth={2.6} />
            Añadir
          </button>

          <nav aria-label="Principal" className="flex flex-col gap-1">
            {PRIMARY_NAV.map((item) => (
              <RailLink key={item.href} item={item} active={isActive(pathname, item)} />
            ))}
            <RailLink
              item={{ href: routes.scan, label: "Escanear ticket", icon: ScanLine }}
              active={pathname.startsWith(routes.scan)}
            />
          </nav>

          <nav aria-label="Herramientas" className="mt-5 flex flex-col gap-1">
            <p className="px-3.5 pb-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Herramientas</p>
            {TOOLS_NAV.map((item) => (
              <RailLink key={item.href} item={item} active={isActive(pathname, item)} />
            ))}
          </nav>

          <div className="mt-auto flex flex-col gap-1 pt-4">
            <RailLink
              item={{ href: routes.settings, label: "Ajustes", icon: Settings }}
              active={pathname.startsWith(routes.settings)}
            />
            <div className="mt-2 flex items-center gap-2 rounded-card border border-line bg-surface/60 p-1.5">
              <Link
                href={routes.profile}
                aria-current={onProfile ? "page" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-2.5 rounded-btn p-1 transition-colors hover:bg-surface-sunken",
                  onProfile && "bg-brand-500/10",
                )}
              >
                <AvatarFrame frameId={profile.frameId} size={40} name={avatarName} src={photo} decorative />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold leading-tight text-fg">{user.name || "Tu cuenta"}</span>
                  <span className="block truncate text-xs text-fg-subtle">Mi perfil</span>
                </span>
              </Link>
              <ThemeToggle className="size-9" />
            </div>
          </div>
        </div>
      </aside>

      {/* ───── Columna de contenido ───── */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Cabecera (móvil) */}
        <header className="pt-safe sticky top-0 z-30 lg:hidden">
          <div className="glass flex h-14 items-center justify-between border-x-0 border-t-0 px-4">
            <Link href={routes.app} className="flex items-center" aria-label="Ir al inicio">
              <Logo size={28} />
            </Link>
            <div className="flex items-center gap-1">
              <ThemeToggle className="size-10" />
              <Link
                href={routes.settings}
                aria-label="Ajustes"
                aria-current={pathname.startsWith(routes.settings) ? "page" : undefined}
                className="grid size-10 place-items-center rounded-full text-fg-muted transition-[transform,color,background-color] duration-200 hover:bg-surface-sunken hover:text-fg active:scale-90"
              >
                <Settings aria-hidden className="size-5" />
              </Link>
              <Link
                href={routes.profile}
                aria-label="Mi perfil"
                aria-current={onProfile ? "page" : undefined}
                // Avatar de 32 px dentro de un área táctil de 44 px.
                className="grid size-11 place-items-center rounded-full transition-transform duration-200 active:scale-90"
              >
                <AvatarFrame frameId={profile.frameId} size={32} name={avatarName} src={photo} decorative />
              </Link>
            </div>
          </div>
        </header>

        <main id="contenido" className="pb-tabbar mx-auto w-full max-w-[1120px] flex-1 px-4 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-10">
          {children}
        </main>
      </div>

      {/* ───── Barra inferior (móvil) ───── */}
      <nav
        aria-label="Principal"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(var(--safe-bottom)+10px)] lg:hidden"
      >
        <div className="glass pointer-events-auto relative mx-auto grid h-[68px] max-w-md grid-cols-5 items-center rounded-pill px-1.5 shadow-e4">
          <TabLink item={PRIMARY_NAV[0]} active={isActive(pathname, PRIMARY_NAV[0])} />
          <TabLink item={PRIMARY_NAV[1]} active={isActive(pathname, PRIMARY_NAV[1])} />
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setQuickOpen((v) => !v)}
              aria-label="Añadir movimiento o escanear ticket"
              aria-haspopup="dialog"
              aria-expanded={quickOpen}
              className="bg-brand-vivid relative -mt-7 inline-flex size-[62px] items-center justify-center rounded-full text-white shadow-glow-lg ring-[5px] ring-bg transition-transform duration-300 ease-spring active:scale-90"
            >
              <Plus
                className={cn("size-7 transition-transform duration-300 ease-spring", quickOpen && "rotate-45")}
                strokeWidth={2.6}
              />
            </button>
          </div>
          <TabLink item={PRIMARY_NAV[2]} active={isActive(pathname, PRIMARY_NAV[2])} />
          <TabLink item={PRIMARY_NAV[3]} active={isActive(pathname, PRIMARY_NAV[3])} />
        </div>
      </nav>

      {/* ───── Acciones rápidas ───── */}
      <Sheet open={quickOpen} onClose={closeQuick} title="¿Qué quieres hacer?">
        <div className="flex flex-col gap-3 pb-2">
          <Link
            href={routes.scan}
            onClick={closeQuick}
            className="bg-brand-gradient shine group flex items-center gap-4 rounded-blob p-5 text-white shadow-glow transition-transform duration-200 active:scale-[0.98]"
          >
            <span className="flex size-14 shrink-0 items-center justify-center rounded-[20px] bg-white/20 backdrop-blur-sm">
              <ScanLine className="size-7" strokeWidth={2.2} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-lg font-bold leading-tight">Escanear ticket</span>
              <span className="block text-sm text-white/85">Haz una foto y rellenamos el gasto por ti</span>
            </span>
            <ChevronRight className="size-5 shrink-0 opacity-80 transition-transform duration-300 group-hover:translate-x-1" />
          </Link>

          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {QUICK_ACTIONS.map((action) => (
              <li key={action.href}>
                <Link
                  href={action.href}
                  onClick={closeQuick}
                  className="flex h-full items-center gap-3 rounded-card border border-line bg-surface p-3.5 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-brand-500/40 hover:shadow-e2 active:scale-[0.98]"
                >
                  <span
                    className="flex size-11 shrink-0 items-center justify-center rounded-[16px]"
                    style={{
                      background: `color-mix(in srgb, ${action.color} 14%, transparent)`,
                      color: action.color,
                    }}
                  >
                    <action.icon className="size-5" strokeWidth={2.4} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-[15px] font-bold leading-tight text-fg">{action.label}</span>
                    <span className="block truncate text-[13px] text-fg-subtle">{action.hint}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <nav aria-label="Herramientas" className="mt-2 flex flex-col gap-2">
            <p className="px-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Herramientas</p>
            <ul className="grid grid-cols-2 gap-2">
              {TOOLS_NAV.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={closeQuick}
                    className="flex h-full items-center gap-2.5 rounded-card border border-line bg-surface p-3 text-[14px] font-semibold text-fg transition-[transform,border-color] duration-200 hover:border-brand-500/40 active:scale-[0.98]"
                  >
                    <item.icon aria-hidden className="size-5 shrink-0 text-brand-fg" />
                    <span className="min-w-0 leading-tight">{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </Sheet>
    </div>
  );
}

/** Fondo ambiental: rejilla tenue y dos manchas de luz de marca. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="grid-bg mask-radial absolute inset-0 opacity-70" />
      <div
        className="absolute -left-[12%] -top-[16%] size-[34rem] rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgb(0 180 216 / 0.13) 0%, transparent 70%)" }}
      />
      <div
        className="absolute -right-[10%] top-[38%] size-[28rem] rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgb(0 119 182 / 0.09) 0%, transparent 70%)" }}
      />
    </div>
  );
}

function RailLink({ item, active }: { item: NavItem; active: boolean }) {
  const reduce = useReducedMotion();
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-12 items-center gap-3 rounded-btn px-3.5 text-[15px] font-medium transition-colors duration-200",
        active ? "text-brand-fg" : "text-fg-muted hover:bg-surface-sunken hover:text-fg",
      )}
    >
      {active && (
        <motion.span
          layoutId="rail-active"
          className="absolute inset-0 rounded-btn bg-brand-500/12 ring-1 ring-inset ring-brand-500/20"
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 }}
        />
      )}
      <item.icon className="relative size-5 shrink-0" strokeWidth={active ? 2.5 : 2} />
      <span className={cn("relative", active && "font-semibold")}>{item.label}</span>
    </Link>
  );
}

function TabLink({ item, active }: { item: NavItem; active: boolean }) {
  const reduce = useReducedMotion();
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-pill text-[11px] font-medium transition-colors duration-200",
        active ? "text-brand-fg" : "text-fg-subtle",
      )}
    >
      {active && (
        <motion.span
          layoutId="tab-active"
          className="absolute inset-x-1 inset-y-1 rounded-pill bg-brand-500/12"
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
        />
      )}
      <item.icon className="relative size-[22px]" strokeWidth={active ? 2.5 : 2} />
      <span className={cn("relative leading-none", active && "font-semibold")}>{item.label}</span>
    </Link>
  );
}

/** Marca compacta para pantallas de carga. */
export function ShellMark() {
  return <LogoMark size={40} className="animate-float" />;
}
