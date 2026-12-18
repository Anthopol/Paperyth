/** "A, B, C et al." */
export function authorLine(authors: { name: string }[] | null | undefined, max = 3) {
  const list = (authors ?? []).map((a) => a?.name).filter(Boolean);
  if (!list.length) return "Unknown";
  return list.length > max ? `${list.slice(0, max).join(", ")} et al.` : list.join(", ");
}

/** Surname of a full name ("Tunde Adeyemi" → "Adeyemi"; "Adeyemi, Tunde" → "Adeyemi"). */
export function surname(name: string) {
  const n = name.trim();
  if (n.includes(",")) return n.split(",")[0].trim();
  const parts = n.split(/\s+/);
  return parts[parts.length - 1];
}

/** In-text citation name: "Adeyemi", "Adeyemi and Weiss", "Adeyemi et al." */
export function citeName(authors: { name: string }[] | null | undefined): string {
  const list = (authors ?? []).filter((a) => a?.name);
  if (!list.length) return "Anonymous";
  if (list.length === 1) return surname(list[0].name);
  if (list.length === 2) return `${surname(list[0].name)} and ${surname(list[1].name)}`;
  return `${surname(list[0].name)} et al.`;
}

/** Uploaded documents store authors as free text. */
export function authorsFromText(s: string | null | undefined): { name: string }[] {
  if (!s) return [];
  return s
    .split(/;|\band\b|,(?=\s*[A-Z][a-z]+\s+[A-Z])/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((name) => ({ name }));
}
