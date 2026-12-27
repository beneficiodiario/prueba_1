"use client";

import { useState } from "react";
import { FileUp, ShieldCheck } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { IconTile, ListGroup, ListRow, PageHeader } from "@/components/ui";
import { CONNECTION_PROVIDERS } from "@/lib/db/schema/connections";
import { routes } from "@/lib/site";
import { BROKER_IMPORT_PATH } from "../paths";
import { providerInfo } from "../providers";
import type { ConnectionView } from "../types";
import { ConnectionCard } from "./connection-card";
import { KeySheet, type KeyTarget } from "./key-sheet";
import { ProviderTile } from "./provider-tile";
import { useReading } from "./use-reading";

/** Conexiones de solo lectura con brókers y exchanges. */
export function ConnectionsView({ connections }: { connections: ConnectionView[] }) {
  const { t } = useI18n();
  const { progress, read } = useReading(connections);
  // El destino se conserva al cerrar la hoja: así no cambia de texto mientras se va.
  const [target, setTarget] = useState<KeyTarget>({ provider: "ibkr", id: null });
  const [open, setOpen] = useState(false);
  const askKey = (next: KeyTarget) => {
    setTarget(next);
    setOpen(true);
  };
  const connected = new Set(connections.map((c) => c.provider));
  const available = CONNECTION_PROVIDERS.filter((p) => !connected.has(p));

  return (
    <>
      <PageHeader
        title={t("Conexiones", "Connections")}
        subtitle={t("Trae tus inversiones de brókers y exchanges", "Bring in your investments from brokers and exchanges")}
        back={{ href: routes.investments, label: t("Inversiones", "Investments") }}
      />
      <div className="flex max-w-3xl flex-col gap-7">
        <p className="flex items-start gap-3 rounded-card bg-success/10 p-4 text-sm leading-relaxed text-fg">
          <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-fg" />
          <span>
            {t(
              "Solo para leer: Velora nunca compra, vende ni mueve dinero. Trae tus operaciones, lo que tienes y lo que cobras, y lo actualiza una vez al día. Tus claves se guardan cifradas y las borras cuando quieras.",
              "Read-only: Velora never buys, sells or moves money. It brings in your transactions, what you hold and what you’re paid, and updates once a day. Your keys are stored encrypted and you can delete them whenever you like.",
            )}
          </span>
        </p>

        {connections.length > 0 && (
          <div className="flex flex-col gap-4">
            {connections.map((c) => (
              <ConnectionCard key={c.id} connection={c} progress={progress[c.id]} onRead={() => read(c.id)} onChangeKey={() => askKey({ provider: c.provider, id: c.id })} />
            ))}
          </div>
        )}

        {available.length > 0 && (
          <ListGroup label={t("Conectar", "Connect")}>
            {available.map((provider) => {
              const { name, summary } = providerInfo(provider, t);
              return <ListRow key={provider} leading={<ProviderTile provider={provider} />} title={name} subtitle={summary} chevron onClick={() => askKey({ provider, id: null })} />;
            })}
          </ListGroup>
        )}

        <ListGroup label={t("Sin conectar nada", "Without connecting anything")}>
          <ListRow
            href={BROKER_IMPORT_PATH}
            leading={<IconTile icon={<FileUp />} />}
            title={t("Importar un archivo de tu bróker", "Import a file from your broker")}
            subtitle="Interactive Brokers, Trading 212, DEGIRO, Trade Republic, Bitvavo"
            chevron
          />
        </ListGroup>
      </div>

      <KeySheet
        open={open}
        target={target}
        onClose={() => setOpen(false)}
        onSaved={(id) => {
          setOpen(false);
          read(id);
        }}
      />
    </>
  );
}
