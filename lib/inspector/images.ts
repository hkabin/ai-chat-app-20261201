const MAX_IMAGES = 8;
const MAX_DEPTH = 8;
const MIN_BASE64 = 64;
const MAX_BASE64 = 12_000_000;

const DATA_URL = /^data:(image\/(?:png|jpe?g|gif|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

export function findInlineImages(value: unknown): string[] {
  const images: string[] = [];
  const seen = new Set<string>();
  collect(value, images, seen, 0);
  return images;
}

export function redactImages(value: unknown): unknown {
  return redact(value, 0).value;
}

function collect(value: unknown, images: string[], seen: Set<string>, depth: number) {
  if (depth > MAX_DEPTH || images.length >= MAX_IMAGES) return;
  const src = sourceOf(value);
  if (src) {
    if (!seen.has(src)) {
      seen.add(src);
      images.push(src);
    }
    return;
  }
  if (typeof value === "string") {
    const nested = nestedJson(value);
    if (nested !== undefined) collect(nested, images, seen, depth + 1);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collect(item, images, seen, depth + 1);
    return;
  }
  if (!isRecord(value)) return;
  if (value.type === "resource") collect(value.resource, images, seen, depth + 1);
  for (const item of Object.values(value)) collect(item, images, seen, depth + 1);
}

function redact(value: unknown, depth: number): { value: unknown; changed: boolean } {
  if (depth > MAX_DEPTH) return { value, changed: false };
  if (sourceOf(value)) return { value: "[이미지]", changed: true };
  if (typeof value === "string") {
    const nested = nestedJson(value);
    if (nested === undefined) return { value, changed: false };
    const next = redact(nested, depth + 1);
    return next.changed ? { value: JSON.stringify(next.value), changed: true } : { value, changed: false };
  }
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const redacted = redact(item, depth + 1);
      changed ||= redacted.changed;
      return redacted.value;
    });
    return { value: changed ? next : value, changed };
  }
  if (!isRecord(value)) return { value, changed: false };
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    const redacted = redact(item, depth + 1);
    changed ||= redacted.changed;
    next[key] = redacted.value;
  }
  return { value: changed ? next : value, changed };
}

function sourceOf(value: unknown): string | null {
  if (typeof value === "string") return imageSrc(value);
  if (!isRecord(value)) return null;
  if (value.type === "image" && typeof value.data === "string") return imageSrc(value.data);
  if (typeof value.blob === "string" && imageMime(value.mimeType)) return imageSrc(value.blob);
  return null;
}

function imageSrc(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_BASE64 + 64) return null;
  const dataUrl = DATA_URL.exec(trimmed);
  if (dataUrl) {
    const mime = imageMime(dataUrl[1]);
    const payload = dataUrl[2].replace(/\s/g, "");
    if (!mime || sniffMime(payload) !== mime) return null;
    return `data:${mime};base64,${payload}`;
  }
  const payload = trimmed.replace(/\s/g, "");
  const mime = sniffMime(payload);
  return mime ? `data:${mime};base64,${payload}` : null;
}

function sniffMime(payload: string): string | null {
  if (payload.length < MIN_BASE64 || payload.length > MAX_BASE64 || payload.length % 4 !== 0) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
  if (payload.startsWith("iVBORw0KGgo")) return "image/png";
  if (payload.startsWith("/9j/")) return "image/jpeg";
  if (payload.startsWith("R0lGOD")) return "image/gif";
  if (payload.startsWith("UklGR") && isWebp(payload)) return "image/webp";
  return null;
}

function isWebp(payload: string): boolean {
  try {
    const bytes = atob(payload.slice(0, 16));
    return bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
  } catch {
    return false;
  }
}

function imageMime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const mime = value.toLowerCase().split(";", 1)[0]?.trim();
  if (mime === "image/jpg" || mime === "image/jpeg") return "image/jpeg";
  if (mime === "image/png" || mime === "image/gif" || mime === "image/webp") return mime;
  return null;
}

function nestedJson(value: string): unknown {
  const trimmed = value.trim();
  if (trimmed.length < 2 || (trimmed[0] !== "{" && trimmed[0] !== "[")) return undefined;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
