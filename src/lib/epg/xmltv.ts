import { XMLParser } from "fast-xml-parser";
import type { Program } from "@/types/media";
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}
function xmlText(value: unknown): string {
  if (Array.isArray(value)) return xmlText(value[0]);
  const text =
    typeof value === "string"
      ? value
      : typeof value === "object"
        ? String(record(value)["#text"] || "")
        : "";
  return text.replace(
    /&(amp|lt|gt|quot|apos);/g,
    (_, name: string) =>
      ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[name] || "",
  );
}
export function xmltvTime(value: unknown): number {
  if (typeof value !== "string") return NaN;
  const m = value.match(
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s+([+-])(\d{2})(\d{2}))?$/,
  );
  if (!m) return NaN;
  const offset =
    (Number(m[8] || 0) * 60 + Number(m[9] || 0)) * (m[7] === "-" ? -1 : 1);
  return (
    Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) -
    offset * 60000
  );
}
export function parseXmltv(
  text: string,
  channelId: string,
  now = Date.now(),
): Program[] {
  if (/<!ENTITY/i.test(text))
    throw new Error("Declarações de entidades não são permitidas.");
  const parser = new XMLParser({
    ignoreAttributes: false,
    processEntities: false,
    parseTagValue: false,
  });
  const programs: Program[] = [];
  for (const match of text.matchAll(
    /<programme\b[^>]*>[\s\S]*?<\/programme>/g,
  )) {
    const program = record(record(parser.parse(match[0])).programme);
    if (xmlText(program["@_channel"]) !== channelId) continue;
    const start = xmltvTime(program["@_start"]),
      end = xmltvTime(program["@_stop"]);
    const title = xmlText(program.title);
    if (
      !title ||
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end <= start ||
      end < now
    )
      continue;
    programs.push({ title, description: xmlText(program.desc), start, end });
  }
  return programs.sort((a, b) => a.start - b.start).slice(0, 12);
}
