export interface LeafAtlasEntry {
  u: number;
  v: number;
  w: number;
  h: number;
}

export interface LeafAtlas {
  image: string;
  leaves: ReadonlyArray<LeafAtlasEntry>;
}

function isEntry(value: unknown): value is LeafAtlasEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (["u", "v", "w", "h"] as const).every((key) => {
    const n = entry[key];
    return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
  });
}

export function isLeafAtlas(value: unknown): value is LeafAtlas {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.image === "string" &&
    record.image.startsWith("/") &&
    Array.isArray(record.leaves) &&
    record.leaves.length > 0 &&
    record.leaves.every(isEntry)
  );
}
