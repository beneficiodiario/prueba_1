import { ogAlt, ogSize, renderOgImage } from "@/components/marketing/og-image";

export const alt = ogAlt;
export const size = ogSize;
export const contentType = "image/png";

export default function OpengraphImage() {
  return renderOgImage();
}
