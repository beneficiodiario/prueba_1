import sharp from "sharp";
import { ImageResponse } from "next/og";
import { translator, type Lang } from "@/lib/i18n";
import type { FeaturePath } from "@/lib/public-features";
import { featureAt, type ExampleRow } from "./features";
import { loadOgAssets, OgFrame, ogSize } from "./og-image";

function Row({ row }: { row: ExampleRow }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 18, padding: "14px 0", borderTop: "2px solid #e3edf5" }}>
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <div style={{ display: "flex", fontSize: 23, fontWeight: 800 }}>{row.name}</div>
        <div style={{ display: "flex", fontSize: 19, fontWeight: 500, color: "#4a6078" }}>{row.detail}</div>
      </div>
      {row.value !== "" && <div style={{ display: "flex", flexShrink: 0, fontSize: 23, fontWeight: 800, color: "#00529f" }}>{row.value}</div>}
    </div>
  );
}

/**
 * Imagen para compartir una función (1200×630): su título y la pantalla de muestra del resumen.
 * En JPEG pesa la quinta parte que en PNG, y WhatsApp descarta las que pesan mucho.
 */
export async function renderFeatureImage(path: FeaturePath, lang: Lang): Promise<Uint8Array<ArrayBuffer>> {
  const t = translator(lang);
  const { heading, label, example } = featureAt(path, lang);
  const { images, fonts } = await loadOgAssets();
  const png = new ImageResponse(
    (
      <OgFrame images={images} footer={t("Gratis y sin rastreadores", "Free, with no trackers")} lang={lang}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 48 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, width: 560 }}>
            <div style={{ display: "flex", fontSize: 27, fontWeight: 500, color: "#90e0ef" }}>{label}</div>
            <div style={{ display: "flex", fontSize: 50, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1.4 }}>{heading}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", width: 448, padding: "20px 28px 10px", borderRadius: 30, color: "#0b1f35", backgroundColor: "#ffffff" }}>
            <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: 14, fontSize: 19, fontWeight: 500, color: "#4a6078" }}>
              <div style={{ display: "flex" }}>{example.title}</div>
              <div style={{ display: "flex" }}>{t("Ejemplo", "Sample")}</div>
            </div>
            {example.rows.map((row) => (
              <Row key={`${row.name}-${row.detail}`} row={row} />
            ))}
          </div>
        </div>
      </OgFrame>
    ),
    { ...ogSize, fonts },
  );
  return new Uint8Array(await sharp(Buffer.from(await png.arrayBuffer())).jpeg({ quality: 86, mozjpeg: true }).toBuffer());
}
