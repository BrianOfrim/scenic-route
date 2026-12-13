import sharp from "sharp";
import { escapeText } from "../../web/src/poster/procedural/modernist";

// Sharp rejects strings without any visible glyphs, including zero-width spaces
// copied into an otherwise empty title. They need no space in the layout.
export async function measureTitle(value: string) {
  const text = escapeText(value);
  if (!/[^\s\p{Default_Ignorable_Code_Point}]/u.test(text)) return 0;
  return (await sharp({ text: { text, font: "Helvetica Neue Bold 80", dpi: 72 } }).metadata()).width;
}
