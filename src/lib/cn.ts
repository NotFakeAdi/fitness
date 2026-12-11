import clsx, { type ClassValue } from "clsx";

/*
 * Tailwind v4 orders conflicting utilities by value, not by their position in className,
 * so with plain clsx `cn("p-4", "p-0")` kept p-4 and every override that shrank a
 * primitive's padding, height or radius (Card p-0, select h-9, EmptyState py-6 ...) was
 * silently ignored. mergeClasses keeps the last class of each conflict group per variant,
 * like tailwind-merge, for the groups this app overrides. Other classes pass through.
 */
const TOKENS = "ink|muted|peach|bg|good|bad|warn|info|rose|ivory|plum|surface|sheet|elevated|lavender|line|white|black|transparent|current";
const GROUPS: [RegExp, string][] = [
  [/^p-/, "p"], [/^px-/, "px"], [/^py-/, "py"], [/^pt-/, "pt"], [/^pb-/, "pb"], [/^pl-/, "pl"], [/^pr-/, "pr"],
  [/^-?m-/, "m"], [/^-?mx-/, "mx"], [/^-?my-/, "my"], [/^-?mt-/, "mt"], [/^-?mb-/, "mb"], [/^-?ml-/, "ml"], [/^-?mr-/, "mr"],
  [/^h-/, "h"], [/^w-/, "w"], [/^size-/, "size"], [/^min-h-/, "min-h"], [/^min-w-/, "min-w"], [/^max-h-/, "max-h"], [/^max-w-/, "max-w"],
  [/^rounded(-(none|xs|sm|md|lg|xl|2xl|3xl|4xl|full|\[[^\]]+\]))?$/, "rounded"],
  [/^gap-(?!x-|y-)/, "gap"], [/^gap-x-/, "gap-x"], [/^gap-y-/, "gap-y"],
  [/^text-(xs|sm|base|lg|xl|[2-9]xl)(\/.+)?$|^text-\[[\d.]+(px|rem|em)\]$/, "font-size"],
  [new RegExp(`^text-(${TOKENS})(\\/[\\d.]+)?$`), "text-color"],
  [new RegExp(`^bg-(${TOKENS})(\\/[\\d.]+)?$`), "bg-color"],
  [new RegExp(`^border-(${TOKENS})(\\/[\\d.]+)?$`), "border-color"],
  [/^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/, "font-weight"],
  [/^(block|inline-block|inline|flex|inline-flex|grid|inline-grid|hidden|contents)$/, "display"],
  [/^(static|fixed|absolute|relative|sticky)$/, "position"],
  [/^flex-(row|col)(-reverse)?$/, "flex-dir"],
  [/^justify-(start|end|center|between|around|evenly|stretch)$/, "justify"],
  [/^items-(start|end|center|baseline|stretch)$/, "items"],
  [/^leading-/, "leading"], [/^tracking-/, "tracking"],
];
/** A later shorthand also replaces earlier longhands in the same variant (p-0 after px-4). */
const COVERS: Record<string, string[]> = {
  p: ["px", "py", "pt", "pb", "pl", "pr"], px: ["pl", "pr"], py: ["pt", "pb"],
  m: ["mx", "my", "mt", "mb", "ml", "mr"], mx: ["ml", "mr"], my: ["mt", "mb"],
  size: ["h", "w"], gap: ["gap-x", "gap-y"],
};

function groupOf(cls: string): [variant: string, group: string] | null {
  const i = cls.lastIndexOf(":");
  const variant = i === -1 ? "" : cls.slice(0, i + 1);
  const base = (i === -1 ? cls : cls.slice(i + 1)).replace(/^!|!$/g, "");
  for (const [re, g] of GROUPS) if (re.test(base)) return [variant, g];
  return null;
}

export function mergeClasses(input: string): string {
  const list = input.split(/\s+/).filter(Boolean);
  const keep = list.map(() => true);
  const last = new Map<string, number>();
  list.forEach((cls, idx) => {
    const hit = groupOf(cls);
    if (!hit) return;
    const [variant, g] = hit;
    for (const k of [g, ...(COVERS[g] ?? [])]) {
      const prev = last.get(variant + "|" + k);
      if (prev !== undefined) keep[prev] = false;
      last.delete(variant + "|" + k);
    }
    last.set(variant + "|" + g, idx);
  });
  return list.filter((_, i) => keep[i]).join(" ");
}

export const cn = (...v: ClassValue[]) => mergeClasses(clsx(v));
