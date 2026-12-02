"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import {
  Bell,
  Car,
  Coffee,
  Copy,
  Ellipsis,
  House,
  Inbox,
  Moon,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  ScanLine,
  Search,
  Settings,
  Share2,
  ShoppingCart,
  Sun,
  Trash2,
  TrendingUp,
  Utensils,
  Wallet,
} from "lucide-react";
import { formatMoney } from "@/lib/money";
import {
  AmountInput,
  AnimatedNumber,
  Avatar,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Chip,
  ConfirmDialog,
  Delta,
  EmptyState,
  ErrorState,
  Field,
  FieldError,
  IconButton,
  IconTile,
  Input,
  ListGroup,
  ListRow,
  Menu,
  Money,
  PageHeader,
  ProgressBar,
  ProgressRing,
  SegmentedControl,
  Select,
  Sheet,
  Skeleton,
  Spinner,
  Switch,
  Textarea,
  Toaster,
  buttonClasses,
  toast,
} from "@/components/ui";
import { AreaChart, BarChart, CHART_COLORS, DonutChart, FlowWave, Sparkline, colorAt } from "@/components/charts";

/* ---------- Datos de ejemplo ---------- */

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const NET_WORTH = [18240, 18910, 18620, 19480, 20150, 20020, 21390, 22105, 21870, 23040, 23910, 24785];
const BALANCE = [420, 310, -120, -340, 80, 260, -60, 510, 690, 380, -210, 140];
const INCOME = [2450, 2450, 2610, 2450, 2450, 3890, 2450, 2450, 2520, 2450, 2450, 3920];
const EXPENSE = [1980, 2140, 2730, 2290, 2370, 2640, 2510, 1940, 1830, 2070, 2660, 3780];

const CATEGORIES = [
  { id: "hogar", label: "Hogar", value: 820, icon: House },
  { id: "super", label: "Supermercado", value: 412.6, icon: ShoppingCart },
  { id: "rest", label: "Restaurantes", value: 236.4, icon: Utensils },
  { id: "trans", label: "Transporte", value: 148.9, icon: Car },
  { id: "cafe", label: "Cafeterías", value: 42.3, icon: Coffee },
  { id: "otros", label: "Otros", value: 96.15, icon: Receipt },
].map((c, i) => ({ ...c, color: colorAt(i) }));

const eur = (n: number) => formatMoney(Math.round(n * 100), "EUR", { trimZeros: true });

/* ---------- Tema ---------- */

function subscribeTheme(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
}

function ThemeToggle() {
  const dark = useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      /* almacenamiento no disponible: el cambio dura hasta recargar */
    }
  };
  return (
    <IconButton variant="secondary" aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"} onClick={toggle}>
      {dark ? <Sun /> : <Moon />}
    </IconButton>
  );
}

/* ---------- Secciones ---------- */

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6">
      <h2 className="font-display text-2xl font-bold tracking-tight">{title}</h2>
      {description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function HeroBlock() {
  const [balance, setBalance] = useState(2478512);
  return (
    <Card variant="brand" radius="blob" padding="none" className="overflow-hidden">
      <FlowWave className="absolute inset-x-0 bottom-0 h-40 opacity-70" intensity={0.7} />
      <div className="relative p-6 sm:p-8">
        <p className="text-sm font-medium text-white/80">Patrimonio total</p>
        <AnimatedNumber
          value={balance}
          format={(n) => formatMoney(Math.round(n), "EUR")}
          className="mt-1 block text-[40px] font-extrabold leading-none sm:text-5xl"
        />
        <div className="mt-3 flex items-center gap-2 text-sm text-white/85">
          <span className="inline-flex h-7 items-center rounded-pill bg-white/20 px-2.5 font-semibold">+3,7 %</span>
          este mes
        </div>
        <div className="mt-16 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<TrendingUp />}
            onClick={() => setBalance((b) => b + Math.round((Math.random() - 0.3) * 250000))}
          >
            Simular cambio
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function Showcase() {
  const [period, setPeriod] = useState<"semana" | "mes" | "año">("mes");
  const [kind, setKind] = useState<"gasto" | "ingreso">("gasto");
  const [filters, setFilters] = useState<string[]>(["super"]);
  const [amount, setAmount] = useState<number | null>(1250);
  const [heroAmount, setHeroAmount] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notify, setNotify] = useState(true);
  const [roundUp, setRoundUp] = useState(false);
  const [accepted, setAccepted] = useState(true);
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [loadingBtn, setLoadingBtn] = useState(false);

  const totalSpent = CATEGORIES.reduce((a, c) => a + c.value, 0);
  const selected = CATEGORIES.find((c) => c.id === selectedCat);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-tabbar pt-6 sm:px-6">
      <PageHeader
        title="Kit de interfaz"
        subtitle="Todos los componentes de ControlDiario, en sus estados reales."
        back={{ href: "/", label: "Inicio" }}
        actions={<ThemeToggle />}
      />

      <div className="flex flex-col gap-12">
        <HeroBlock />

        <Section id="botones" title="Botones">
          <div className="flex flex-wrap items-center gap-3">
            <Button leftIcon={<Plus />}>Añadir gasto</Button>
            <Button variant="secondary">Exportar</Button>
            <Button variant="soft" leftIcon={<ScanLine />}>
              Escanear ticket
            </Button>
            <Button variant="ghost">Cancelar</Button>
            <Button variant="danger" leftIcon={<Trash2 />}>
              Eliminar
            </Button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button size="sm">Pequeño</Button>
            <Button size="md">Mediano</Button>
            <Button size="lg">Grande</Button>
            <Button
              loading={loadingBtn}
              onClick={() => {
                setLoadingBtn(true);
                window.setTimeout(() => setLoadingBtn(false), 1800);
              }}
            >
              Guardar cambios
            </Button>
            <Button disabled>Desactivado</Button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <IconButton aria-label="Notificaciones">
              <Bell />
            </IconButton>
            <IconButton variant="secondary" aria-label="Ajustes">
              <Settings />
            </IconButton>
            <IconButton variant="soft" aria-label="Compartir" size="md">
              <Share2 />
            </IconButton>
            <IconButton variant="primary" aria-label="Nuevo movimiento" size="lg">
              <Plus />
            </IconButton>
            <Link href="/dev/ui#tarjetas" className={buttonClasses({ variant: "secondary", size: "sm" })}>
              Enlace con aspecto de botón
            </Link>
          </div>
          <div className="mt-4 max-w-sm">
            <Button fullWidth size="lg">
              Continuar
            </Button>
          </div>
        </Section>

        <Section id="tarjetas" title="Tarjetas">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader actions={<Badge tone="success">Al día</Badge>}>
                <CardTitle>Cuenta nómina</CardTitle>
                <CardDescription>Banco Sabadell · ···· 4821</CardDescription>
              </CardHeader>
              <Money cents={482290} className="text-3xl font-bold" />
            </Card>
            <Card variant="glass" className="grid-bg">
              <CardHeader>
                <CardTitle>Vidrio esmerilado</CardTitle>
                <CardDescription>Para capas sobre fondos con textura.</CardDescription>
              </CardHeader>
              <Delta ratio={0.042} />
            </Card>
            <Card variant="sunken" radius="blob">
              <CardTitle>Hundida</CardTitle>
              <CardDescription>Agrupa contenido secundario sin sombra.</CardDescription>
            </Card>
            <Card variant="brand" radius="blob">
              <CardTitle>Objetivo: vacaciones</CardTitle>
              <CardDescription>Te faltan 340 € para llegar a 1.800 €.</CardDescription>
              <ProgressBar value={0.81} className="mt-4" ariaLabel="Progreso del objetivo" />
            </Card>
            <Card interactive as="article" className="sm:col-span-2">
              <div className="flex items-center gap-4">
                <IconTile icon={PiggyBank} color={CHART_COLORS[2]} size="lg" />
                <div className="min-w-0 flex-1">
                  <CardTitle>Tarjeta interactiva</CardTitle>
                  <CardDescription>Pasa el cursor: se eleva y la recorre un brillo.</CardDescription>
                </div>
                <Sparkline data={NET_WORTH} trend endDot />
              </div>
            </Card>
          </div>
        </Section>

        <Section id="formularios" title="Formularios">
          <Card>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Concepto" hint="Aparecerá en tu lista de movimientos.">
                <Input placeholder="Compra semanal" defaultValue="Mercadona" />
              </Field>
              <Field label="Categoría">
                <Select defaultValue="super">
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Importe">
                <AmountInput valueCents={amount} onChangeCents={setAmount} name="amount" />
              </Field>
              <Field label="Correo de avisos" error="Introduce un correo válido.">
                <Input type="email" defaultValue="hola@" />
              </Field>
              <Field label="Buscar" className="sm:col-span-2">
                <Input leftIcon={<Search />} placeholder="Busca por comercio, nota o importe" type="search" />
              </Field>
              <Field label="Nota" className="sm:col-span-2">
                <Textarea placeholder="Añade un detalle para recordarlo luego" />
              </Field>
            </div>
            <p className="mt-4 text-sm text-fg-muted">
              Valor en céntimos: <span className="font-mono">{amount ?? "null"}</span>
            </p>
          </Card>
          <Card variant="sunken" radius="blob" className="mt-4">
            <p className="text-center text-sm font-medium text-fg-muted">Nuevo gasto</p>
            <AmountInput
              size="hero"
              valueCents={heroAmount}
              onChangeCents={setHeroAmount}
              aria-label="Importe del gasto"
            />
            <p className="text-center text-sm text-fg-subtle">
              {heroAmount === null ? "Escribe un importe" : formatMoney(heroAmount, "EUR")}
            </p>
          </Card>
        </Section>

        <Section id="selectores" title="Selectores, chips y etiquetas">
          <div className="flex flex-col gap-4">
            <SegmentedControl
              ariaLabel="Periodo"
              value={period}
              onChange={setPeriod}
              options={[
                { value: "semana", label: "1S", ariaLabel: "1 semana" },
                { value: "mes", label: "1M", ariaLabel: "1 mes" },
                { value: "año", label: "1A", ariaLabel: "1 año" },
              ]}
            />
            <div className="max-w-sm">
              <SegmentedControl
                ariaLabel="Tipo de movimiento"
                fullWidth
                size="sm"
                value={kind}
                onChange={setKind}
                options={[
                  { value: "gasto", label: "Gasto", icon: <Receipt /> },
                  { value: "ingreso", label: "Ingreso", icon: <Wallet /> },
                ]}
              />
            </div>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1">
              {CATEGORIES.map((c) => {
                const on = filters.includes(c.id);
                const Icon = c.icon;
                return (
                  <Chip
                    key={c.id}
                    selected={on}
                    icon={<Icon />}
                    onClick={() => setFilters((f) => (on ? f.filter((x) => x !== c.id) : [...f, c.id]))}
                  >
                    {c.label}
                  </Chip>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge>Pendiente</Badge>
              <Badge tone="brand">Recurrente</Badge>
              <Badge tone="success">Cobrado</Badge>
              <Badge tone="danger">Vencido</Badge>
              <Badge tone="warning">Revisar</Badge>
              <Badge tone="info" size="sm">
                Escaneado
              </Badge>
            </div>
          </div>
        </Section>

        <Section id="modales" title="Hojas, diálogos, menús y avisos">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => setSheetOpen(true)}>
              Abrir hoja
            </Button>
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>
              Eliminar movimiento
            </Button>
            <Menu
              label="Acciones del movimiento"
              trigger={(p) => (
                <IconButton {...p} variant="secondary" aria-label="Más opciones">
                  <Ellipsis />
                </IconButton>
              )}
              items={[
                { label: "Editar", icon: <Pencil />, onSelect: () => toast.info("Editar movimiento") },
                { label: "Duplicar", icon: <Copy />, onSelect: () => toast.success("Movimiento duplicado") },
                { label: "Eliminar", icon: <Trash2 />, tone: "danger", onSelect: () => setConfirmOpen(true) },
              ]}
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button variant="soft" onClick={() => toast.success("Gasto guardado", { description: "Mercadona · 52,30 €" })}>
              Aviso de éxito
            </Button>
            <Button variant="soft" onClick={() => toast.error("No se pudo sincronizar el banco")}>
              Aviso de error
            </Button>
            <Button
              variant="soft"
              onClick={() =>
                toast.info("Movimiento archivado", { action: { label: "Deshacer", onClick: () => toast.success("Restaurado") } })
              }
            >
              Aviso con acción
            </Button>
          </div>

          <Sheet
            open={sheetOpen}
            onClose={() => setSheetOpen(false)}
            title="Nuevo gasto"
            description="Se guardará en tu cuenta principal."
            footer={
              <Button
                fullWidth
                size="lg"
                onClick={() => {
                  setSheetOpen(false);
                  toast.success("Gasto guardado");
                }}
              >
                Guardar gasto
              </Button>
            }
          >
            <div className="flex flex-col gap-5">
              <AmountInput size="hero" valueCents={heroAmount} onChangeCents={setHeroAmount} aria-label="Importe" />
              <Field label="Concepto">
                <Input placeholder="¿En qué lo has gastado?" data-autofocus />
              </Field>
              <Field label="Categoría">
                <Select defaultValue="rest">
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Nota">
                <Textarea rows={4} placeholder="Opcional" />
              </Field>
            </div>
          </Sheet>

          <ConfirmDialog
            open={confirmOpen}
            onClose={() => setConfirmOpen(false)}
            onConfirm={() => {
              setDeleting(true);
              window.setTimeout(() => {
                setDeleting(false);
                setConfirmOpen(false);
                toast.success("Movimiento eliminado");
              }, 1200);
            }}
            loading={deleting}
            title="¿Eliminar este movimiento?"
            description="Mercadona · 52,30 € del 9 de marzo. No se puede deshacer."
            confirmLabel="Eliminar"
          />
        </Section>

        <Section id="dinero" title="Cifras">
          <Card>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-sm text-fg-muted">Estándar</p>
                <Money cents={123456} className="text-2xl font-bold" />
              </div>
              <div>
                <p className="text-sm text-fg-muted">Con signo y color</p>
                <div className="flex flex-col">
                  <Money cents={245000} signed colored className="text-2xl font-bold" />
                  <Money cents={-5230} signed colored className="text-2xl font-bold" />
                </div>
              </div>
              <div>
                <p className="text-sm text-fg-muted">Compacto</p>
                <Money cents={124356700} compact className="text-2xl font-bold" />
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Delta ratio={0.124} />
              <Delta ratio={-0.032} />
              <Delta ratio={0} />
              <Delta ratio={null} />
              <Delta ratio={0.18} invert size="sm" />
              <Delta ratio={-0.07} invert size="sm" />
            </div>
          </Card>
        </Section>

        <Section id="listas" title="Listas">
          <div className="grid gap-6 sm:grid-cols-2">
            <ListGroup label="Hoy">
              <ListRow
                leading={<IconTile icon={ShoppingCart} color={colorAt(1)} />}
                title="Mercadona"
                subtitle="Supermercado · Tarjeta"
                trailing={<Money cents={-5230} className="font-semibold" />}
                onClick={() => toast.info("Abrir movimiento")}
              />
              <ListRow
                leading={<IconTile icon={Coffee} color={colorAt(4)} />}
                title="Café con Lucía"
                subtitle="Cafeterías · Efectivo"
                trailing={<Money cents={-340} className="font-semibold" />}
                onClick={() => toast.info("Abrir movimiento")}
              />
              <ListRow
                leading={<IconTile icon={Wallet} color="var(--success)" />}
                title="Nómina de marzo"
                subtitle="Ingreso · Cuenta nómina"
                trailing={<Money cents={245000} signed colored className="font-semibold" />}
                onClick={() => toast.info("Abrir movimiento")}
              />
            </ListGroup>
            <ListGroup label="Ajustes">
              <ListRow
                leading={<IconTile icon={<Bell />} size="sm" shape="circle" />}
                title="Avisos de gasto"
                trailing={<Switch checked={notify} onCheckedChange={setNotify} aria-label="Avisos de gasto" />}
              />
              <ListRow
                leading={<IconTile icon={<PiggyBank />} size="sm" shape="circle" color={colorAt(2)} />}
                title="Redondeo al ahorro"
                subtitle="Aparta los céntimos de cada compra"
                trailing={<Switch checked={roundUp} onCheckedChange={setRoundUp} aria-label="Redondeo al ahorro" />}
              />
              <ListRow
                leading={<IconTile icon={<Settings />} size="sm" shape="circle" color={colorAt(9)} />}
                title="Preferencias"
                href="/dev/ui#controles"
                chevron
              />
            </ListGroup>
          </div>
        </Section>

        <Section id="controles" title="Controles y progreso">
          <Card>
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Checkbox
                  checked={accepted}
                  onCheckedChange={setAccepted}
                  label="Incluir en el presupuesto"
                  description="Cuenta para el límite mensual de la categoría."
                />
                <Checkbox checked={false} onCheckedChange={() => {}} label="Desactivado" disabled />
                <Checkbox
                  id="dev-required"
                  checked={false}
                  onCheckedChange={() => {}}
                  label="Acepto las condiciones (con error)"
                  aria-invalid
                  aria-describedby="dev-required-error"
                />
                <FieldError id="dev-required-error">Marca la casilla para continuar.</FieldError>
              </div>
              <div className="flex flex-col gap-4">
                {[
                  { label: "Supermercado", v: 0.46 },
                  { label: "Restaurantes", v: 0.88 },
                  { label: "Ocio", v: 1.12 },
                ].map((b) => (
                  <div key={b.label}>
                    <div className="mb-1.5 flex justify-between text-sm">
                      <span className="font-medium">{b.label}</span>
                      <span className="money text-fg-muted">{Math.round(b.v * 100)} %</span>
                    </div>
                    <ProgressBar value={b.v} autoTone ariaLabel={`Presupuesto de ${b.label}`} />
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-6">
              <ProgressRing value={0.62} ariaLabel="Ahorro del mes">
                <span className="money text-sm font-bold">62 %</span>
              </ProgressRing>
              <ProgressRing value={0.9} autoTone size={80} thickness={9} ariaLabel="Gasto del mes">
                <span className="money text-base font-bold">90 %</span>
              </ProgressRing>
              <ProgressRing value={1} tone="success" size={56} ariaLabel="Objetivo cumplido">
                <span className="text-xs font-semibold text-success-fg">Listo</span>
              </ProgressRing>
            </div>
          </Card>
        </Section>

        <Section id="estados" title="Carga, vacío y error">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <div className="flex items-center gap-3">
                <Skeleton className="size-11 rounded-[34%]" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="mt-5 h-24 w-full rounded-2xl" />
              <div className="mt-4 flex items-center gap-2 text-sm text-fg-muted">
                <Spinner size="sm" /> Cargando movimientos
              </div>
            </Card>
            <Card padding="none">
              <EmptyState
                icon={<Inbox />}
                title="Aún no hay movimientos"
                description="Añade tu primer gasto o escanea un ticket para empezar."
                action={
                  <Button size="sm" leftIcon={<Plus />}>
                    Añadir gasto
                  </Button>
                }
              />
            </Card>
            <Card padding="none">
              <ErrorState onRetry={() => toast.info("Reintentando…")} />
            </Card>
          </div>
        </Section>

        <Section id="avatares" title="Avatares">
          <div className="flex items-center gap-3">
            <Avatar name="Lucía Martín" size="sm" />
            <Avatar name="Marta Gil" />
            <Avatar name="Ana" size="lg" />
            <Avatar name="Pablo Ruiz" size="xl" src="data:image/png;base64,AAAA" />
          </div>
        </Section>

        <Section id="graficos" title="Gráficos" description="Pasa el dedo o el cursor por encima; con teclado, usa las flechas.">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="lg:col-span-2">
              <CardHeader
                actions={
                  <SegmentedControl
                    size="sm"
                    ariaLabel="Periodo del gráfico"
                    value={period}
                    onChange={setPeriod}
                    options={[
                      { value: "semana", label: "7 d" },
                      { value: "mes", label: "1 m" },
                      { value: "año", label: "1 a" },
                    ]}
                  />
                }
              >
                <CardTitle>Patrimonio</CardTitle>
                <Money cents={2478500} className="text-2xl font-bold" />
              </CardHeader>
              <AreaChart
                data={NET_WORTH.map((v, i) => ({ label: `${MONTHS[i]} 2026`, value: v }))}
                formatValue={eur}
                ariaLabel="Evolución del patrimonio en 2026"
                height={240}
              />
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Ahorro mensual</CardTitle>
                <CardDescription>Por encima y por debajo de cero</CardDescription>
              </CardHeader>
              <AreaChart
                data={BALANCE.map((v, i) => ({ label: MONTHS[i], value: v }))}
                baseline={0}
                color="var(--success)"
                formatValue={eur}
                ariaLabel="Ahorro mensual de 2026"
                height={200}
              />
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Ingresos y gastos</CardTitle>
                <CardDescription>Últimos 6 meses</CardDescription>
              </CardHeader>
              <BarChart
                ariaLabel="Ingresos y gastos de los últimos 6 meses"
                height={200}
                formatValue={eur}
                series={[
                  { key: "in", label: "Ingresos", color: "var(--brand-500)" },
                  { key: "out", label: "Gastos", color: CHART_COLORS[5] },
                ]}
                data={MONTHS.slice(6).map((m, i) => ({
                  label: m,
                  values: [
                    { key: "in", value: INCOME[i + 6] },
                    { key: "out", value: EXPENSE[i + 6] },
                  ],
                }))}
              />
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Gasto por categoría</CardTitle>
                <CardDescription>Toca un segmento para destacarlo</CardDescription>
              </CardHeader>
              <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
                <DonutChart
                  segments={CATEGORIES.map(({ id, label, value, color }) => ({ id, label, value, color }))}
                  selectedId={selectedCat}
                  onSelect={setSelectedCat}
                  formatValue={eur}
                  centerLabel={
                    <>
                      <span className="text-xs text-fg-muted">{selected ? selected.label : "Total"}</span>
                      <span className="money text-xl font-bold">{eur(selected ? selected.value : totalSpent)}</span>
                    </>
                  }
                />
                <ul className="w-full flex-1 space-y-1">
                  {CATEGORIES.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedCat(selectedCat === c.id ? null : c.id)}
                        aria-pressed={selectedCat === c.id}
                        className="flex h-11 w-full items-center gap-2.5 rounded-2xl px-2.5 text-sm transition-colors hover:bg-surface-sunken aria-pressed:bg-surface-sunken"
                      >
                        <span className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                        <span className="flex-1 text-left">{c.label}</span>
                        <span className="money font-semibold">{eur(c.value)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Casos límite</CardTitle>
                <CardDescription>Sin datos, un punto y valores iguales</CardDescription>
              </CardHeader>
              <div className="flex flex-col gap-4">
                <AreaChart data={[]} height={90} ariaLabel="Gráfico vacío" showAxis={false} />
                <AreaChart data={[{ label: "hoy", value: 120 }]} height={90} ariaLabel="Un único punto" formatValue={eur} />
                <AreaChart
                  data={MONTHS.slice(0, 6).map((m) => ({ label: m, value: 50 }))}
                  height={90}
                  ariaLabel="Valores constantes"
                  formatValue={eur}
                  color={CHART_COLORS[4]}
                />
              </div>
            </Card>

            <Card className="lg:col-span-2">
              <CardTitle>Sparklines</CardTitle>
              <div className="mt-4 flex flex-wrap items-center gap-6">
                <Sparkline data={NET_WORTH} />
                <Sparkline data={NET_WORTH} trend endDot />
                <Sparkline data={[...NET_WORTH].reverse()} trend endDot />
                <Sparkline data={EXPENSE} color={CHART_COLORS[6]} width={140} height={40} />
              </div>
            </Card>

            <Card variant="sunken" radius="blob" padding="none" className="relative h-48 overflow-hidden lg:col-span-2">
              <FlowWave className="absolute inset-0" tone="success" intensity={0.5} />
              <p className="relative p-6 font-display text-lg font-bold">Onda en verde, tono success</p>
            </Card>
          </div>
        </Section>
      </div>

      <Toaster />
    </main>
  );
}
