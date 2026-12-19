import type { OpeningCandidate } from "./prediction-openings";
import { signalCaption } from "./discovery-sharing";

// Loaded only on request. Only the local wordmark and the visible public facts enter the image.
export async function saveSignalImage(signal: OpeningCandidate) {
  const logo = new Image();
  logo.src = "/brand/rarebird-logo.svg";
  await logo.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const gradient = ctx.createLinearGradient(0, 0, 1200, 500);
  gradient.addColorStop(0, "#252141");
  gradient.addColorStop(.52, "#0b0e18");
  gradient.addColorStop(1, "#113430");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1200, 630);
  ctx.drawImage(logo, 66, 58, 244, 28);
  ctx.fillStyle = "#b5b4cb";
  ctx.textAlign = "right";
  ctx.font = "24px monospace";
  ctx.fillText("rarebird.network", 1134, 82);
  ctx.textAlign = "left";

  const lines = (text: string, limit: number) => {
    const rows: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > 1060) {
        rows.push(line);
        line = word;
      } else line = next;
    }
    rows.push(line);
    if (rows.length > limit) rows[limit - 1] = Array.from(rows[limit - 1]!).slice(0, -2).join("") + "…";
    return rows.slice(0, limit);
  };

  ctx.fillStyle = "#82f6d2";
  ctx.font = "bold 28px Arial, sans-serif";
  const phase = signal.development?.phase;
  const tag = phase === "developing" ? "Developing" : phase === "follow_up" ? "Follow-up"
    : phase === "moving" ? "Move observed" : "";
  ctx.fillText(lines(`${signal.categoryLabel}  /  ${signal.subject}${tag ? `  /  ${tag}` : ""}`, 1)[0]!, 66, 169, 1068);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 54px Arial, sans-serif";
  const headline = lines(signal.title, 4);
  headline.forEach((row, i) => ctx.fillText(row, 66, 252 + 62 * i, 1068));
  ctx.fillStyle = "#ffffff36";
  ctx.fillRect(66, 487, 1068, 2);
  ctx.fillStyle = "#d2d5e0";
  ctx.font = "27px Arial, sans-serif";
  lines(signalCaption(signal), 2).forEach((row, i) => ctx.fillText(row, 66, 547 + i * 36, 1068));

  const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!image) throw new Error("PNG unavailable");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(image);
  link.download = `rarebird-${signal.kind}-${signal.observedAt?.slice(0, 10) ?? "signal"}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
