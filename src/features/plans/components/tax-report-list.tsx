"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, CardDescription, CardTitle, toast } from "@/components/ui";
import { downloadFile } from "@/lib/download";

/** Informes de la renta ya comprados, para quien ya no tiene Investor: siguen siendo suyos. */
export function TaxReportList({ years }: { years: number[] }) {
  const { t } = useI18n();
  const [downloading, setDownloading] = useState<number | null>(null);
  const download = async (year: number) => {
    setDownloading(year);
    const error = await downloadFile(`/api/investor/renta?ejercicio=${year}`, `renta-${year}.csv`, t);
    if (error) toast.error(error);
    setDownloading(null);
  };
  return (
    <Card>
      <CardTitle>{t("Tus informes de la renta", "Your tax reports")}</CardTitle>
      <CardDescription>{t("Los compraste y siguen siendo tuyos.", "You bought them and they’re still yours.")}</CardDescription>
      <div className="mt-4 flex flex-wrap gap-2">
        {years.map((year) => (
          <Button key={year} variant="secondary" leftIcon={<Download />} loading={downloading === year} disabled={downloading !== null} onClick={() => void download(year)}>
            {t(`Descargar ${year}`, `Download ${year}`)}
          </Button>
        ))}
      </div>
    </Card>
  );
}
