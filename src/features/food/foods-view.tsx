"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Copy, History, MoreHorizontal, Pencil, Plus, Search, Trash2, UtensilsCrossed } from "lucide-react";
import { Badge, Button, Card, EmptyState, Menu, PageHeader, Segmented, Skeleton, toast } from "@/components/ui";
import { useSettings } from "@/lib/settings";
import { DEFAULT_TZ, todayKey } from "@/lib/time";
import type { Food, ID } from "@/lib/types";
import { searchFoods } from "@/lib/food/foods";
import { servingText } from "@/lib/food/units";
import { archiveFood, deleteFood, duplicateFood, restoreFood, setFavorite } from "@/lib/food/actions";
import { FavButton, MacroLine, SourceTag } from "./parts";
import { FoodFormSheet } from "./food-form-sheet";
import { FoodHistorySheet } from "./food-history-sheet";
import { LogFoodSheet, type LogTarget } from "./log-food-sheet";
import { FoodNav } from "./food-nav";
import { useFoods } from "./hooks";

type Filter = "all" | "favorites" | "archived";

/** My Foods: the user's own food database. Nothing is pre-filled. */
export function FoodsView() {
  const settings = useSettings();
  const tz = settings?.timezone ?? DEFAULT_TZ;
  const today = todayKey(tz);
  const router = useRouter();
  const foods = useFoods();
  const [q, setQ] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [sort, setSort] = React.useState<"name" | "recent">("name");
  const [form, setForm] = React.useState<{ open: boolean; food: Food | null; name: string }>({ open: false, food: null, name: "" });
  const [history, setHistory] = React.useState<{ open: boolean; foodId: ID | null; name: string }>({ open: false, foodId: null, name: "" });
  const [logOpen, setLogOpen] = React.useState(false);
  const [logTarget, setLogTarget] = React.useState<LogTarget | null>(null);

  const list = React.useMemo(() => {
    const base = (foods ?? []).filter((f) => (filter === "archived" ? f.archived : !f.archived && (filter === "all" || f.favorite)));
    if (q.trim()) return searchFoods(base, q);
    return [...base].sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "") || a.name.localeCompare(b.name),
    );
  }, [foods, filter, q, sort]);
  const archivedCount = (foods ?? []).filter((f) => f.archived).length;

  const remove = async (f: Food) => {
    await deleteFood(f.id);
    toast.info(`Deleted ${f.name}`, { body: "Past entries keep their values.", action: { label: "Undo", onClick: () => void restoreFood(f.id) } });
  };
  const archive = async (f: Food, on: boolean) => {
    await archiveFood(f.id, on);
    toast.info(on ? `Archived ${f.name}` : `Restored ${f.name}`, { body: on ? "Hidden from search and recents." : undefined, action: { label: "Undo", onClick: () => void archiveFood(f.id, !on) } });
  };
  const duplicate = async (f: Food) => {
    const copy = await duplicateFood(f);
    toast.success(`Duplicated ${f.name}`, { action: { label: "Edit copy", onClick: () => setForm({ open: true, food: copy, name: "" }) } });
  };

  return (
    <div>
      <FoodNav />
      <PageHeader
        title="My foods"
        subtitle={foods ? `${foods.length - archivedCount} food${foods.length - archivedCount === 1 ? "" : "s"}${archivedCount ? ` · ${archivedCount} archived` : ""}` : " "}
        actions={<Button onClick={() => setForm({ open: true, food: null, name: q.trim() })}><Plus className="h-4 w-4" /> New food</Button>}
      />

      <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="Search my foods"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name or brand"
            className="h-11 w-full rounded-xl border border-line bg-bg/60 pl-10 pr-3 text-ink outline-none placeholder:text-muted/60 focus:border-peach/70"
          />
        </div>
        <div className="flex gap-2">
          <Segmented<Filter> size="sm" value={filter} onChange={setFilter} className="flex-1 sm:flex-none" options={[{ value: "all", label: "All" }, { value: "favorites", label: "Favourites" }, { value: "archived", label: "Archived" }]} />
          <Segmented<"name" | "recent"> size="sm" value={sort} onChange={setSort} options={[{ value: "name", label: "A–Z" }, { value: "recent", label: "Recent" }]} />
        </div>
      </div>

      {foods === undefined ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : foods.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed className="h-8 w-8" />}
          title="Your food list is empty"
          body="Add each food once with the values from its label (per piece, per 100 g, per scoop…). Logging it later takes one tap."
          action={<Button onClick={() => setForm({ open: true, food: null, name: "" })}><Plus className="h-4 w-4" /> Create your first food</Button>}
        />
      ) : list.length === 0 ? (
        <EmptyState
          title={q.trim() ? `No match for “${q.trim()}”` : filter === "favorites" ? "No favourites yet" : filter === "archived" ? "Nothing archived" : "No foods"}
          body={filter === "favorites" && !q.trim() ? "Tap the star on a food to keep it one tap away when logging." : undefined}
          action={q.trim() ? <Button variant="outline" onClick={() => setForm({ open: true, food: null, name: q.trim() })}><Plus className="h-4 w-4" /> Create “{q.trim()}”</Button> : undefined}
        />
      ) : (
        <Card className="p-2 sm:p-2">
          <ul className="divide-y divide-line/50">
            {list.map((f) => (
              <li key={f.id} className="flex items-center gap-1">
                <button type="button" onClick={() => setForm({ open: true, food: f, name: "" })} className="flex min-w-0 flex-1 flex-col gap-1 rounded-xl px-2.5 py-3 text-left transition-colors hover:bg-white/[0.03]">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">{f.name}</span>
                    {f.archived && <Badge>archived</Badge>}
                    <SourceTag source={f.source} />
                  </div>
                  <div className="truncate text-xs text-muted">{f.brand && <>{f.brand} · </>}per {servingText(f)}{f.sourceNote && <> · {f.sourceNote}</>}</div>
                  <MacroLine n={f.nutrients} />
                </button>
                <FavButton on={f.favorite} onToggle={() => void setFavorite(f.id, !f.favorite)} />
                <Menu
                  trigger={<Button size="icon" variant="ghost" aria-label={`Actions for ${f.name}`} className="h-9 w-9 shrink-0 pointer-coarse:h-10 pointer-coarse:w-10"><MoreHorizontal className="h-4 w-4" /></Button>}
                  items={[
                    { label: "Log today", icon: <Plus className="h-4 w-4" />, onSelect: () => { setLogTarget({ kind: "food", food: f }); setLogOpen(true); } },
                    { label: "Edit", icon: <Pencil className="h-4 w-4" />, onSelect: () => setForm({ open: true, food: f, name: "" }) },
                    { label: "Duplicate", icon: <Copy className="h-4 w-4" />, onSelect: () => void duplicate(f) },
                    { label: "History", icon: <History className="h-4 w-4" />, onSelect: () => setHistory({ open: true, foodId: f.id, name: f.name }) },
                    "separator",
                    f.archived
                      ? { label: "Unarchive", icon: <ArchiveRestore className="h-4 w-4" />, onSelect: () => void archive(f, false) }
                      : { label: "Archive", icon: <Archive className="h-4 w-4" />, onSelect: () => void archive(f, true) },
                    { label: "Delete", icon: <Trash2 className="h-4 w-4" />, danger: true, onSelect: () => void remove(f) },
                  ]}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="mt-4 text-xs text-muted">Editing or deleting a food never changes entries already logged; each entry keeps the values it was logged with.</p>

      <FoodFormSheet open={form.open} onOpenChange={(o) => setForm((s) => ({ ...s, open: o }))} food={form.food} initialName={form.name} />
      <FoodHistorySheet
        open={history.open}
        onOpenChange={(o) => setHistory((h) => ({ ...h, open: o }))}
        foodId={history.foodId}
        name={history.name}
        tz={tz}
        onPickDay={(k) => router.push(k === today ? "/food" : `/food?date=${k}`)}
      />
      <LogFoodSheet open={logOpen} onOpenChange={setLogOpen} target={logTarget} dateKey={today} />
    </div>
  );
}
