"use client";
import * as React from "react";
import { Button, Field, Input, NativeSelect, Segmented, Sheet, Textarea, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Equipment, Exercise, LoadType, MovementPattern, Muscle } from "@/lib/types";
import { EQUIPMENT, LOAD_TYPES, MUSCLE_GROUPS, PATTERNS, cap, normalize } from "@/lib/exercises/catalog";
import { createCustomExercise, updateCustomExercise, useExercises, type ExerciseDraft } from "@/lib/exercises/hooks";

interface FormState {
  name: string;
  aliases: string;
  category: "compound" | "isolation";
  pattern: MovementPattern;
  equipment: Equipment;
  loadType: LoadType;
  primary: Muscle[];
  secondary: Muscle[];
  mediaFrom: string; // library exercise id whose images to reuse, "" = none
  setup: string;
  instructions: string;
  mistakes: string;
  variations: string;
}

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
const list = (s: string) => s.split(/[,\n]/).map((l) => l.trim()).filter(Boolean);

function initial(ex: Exercise | null | undefined, name: string, library: Exercise[]): FormState {
  if (!ex) {
    return {
      name, aliases: "", category: "compound", pattern: "horizontal push", equipment: "machine", loadType: "weight",
      primary: [], secondary: [], mediaFrom: "", setup: "", instructions: "", mistakes: "", variations: "",
    };
  }
  const mediaFrom = ex.mediaId ? library.find((l) => !l.isCustom && l.mediaId === ex.mediaId)?.id ?? "" : "";
  return {
    name: ex.name,
    aliases: ex.aliases.join(", "),
    category: ex.category,
    pattern: ex.pattern,
    equipment: ex.equipment,
    loadType: ex.loadType,
    primary: ex.primaryMuscles,
    secondary: ex.secondaryMuscles,
    mediaFrom,
    setup: ex.setup.join("\n"),
    instructions: ex.instructions.join("\n"),
    mistakes: ex.mistakes.join("\n"),
    variations: ex.variations
      .map((v) => library.find((l) => l.id === v)?.name ?? v)
      .join("\n"),
  };
}

function MuscleChips({ value, onChange, disabled, tone }: { value: Muscle[]; onChange: (v: Muscle[]) => void; disabled: Muscle[]; tone: "peach" | "rose" }) {
  return (
    <div className="space-y-2">
      {MUSCLE_GROUPS.map((g) => (
        <div key={g.value} className="flex items-start gap-1.5">
          <span className="w-16 shrink-0 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted/70">{g.label}</span>
          <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
            {g.muscles.map((m) => {
              const on = value.includes(m);
              const off = disabled.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  disabled={off}
                  aria-pressed={on}
                  onClick={() => onChange(on ? value.filter((x) => x !== m) : [...value, m])}
                  className={cn(
                    "min-h-10 rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-30",
                    on
                      ? tone === "peach" ? "border-peach bg-peach text-bg" : "border-rose bg-rose text-ivory"
                      : "border-line text-muted hover:border-muted hover:text-ink",
                  )}
                >
                  {cap(m)}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Create or edit a custom exercise. Built-in exercises are read-only. */
export function ExerciseFormSheet({ open, onOpenChange, exercise, initialName = "", onSaved }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  exercise?: Exercise | null;
  initialName?: string;
  onSaved?: (ex: Exercise) => void;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={exercise ? "Edit exercise" : "Create custom exercise"}
      description={exercise ? exercise.name : "Saved to your library on this device and synced."}
    >
      {open && <FormBody key={exercise?.id ?? "new"} exercise={exercise} initialName={initialName} onDone={(ex) => { onOpenChange(false); if (ex) onSaved?.(ex); }} />}
    </Sheet>
  );
}

function FormBody({ exercise, initialName, onDone }: { exercise?: Exercise | null; initialName: string; onDone: (ex: Exercise | null) => void }) {
  const library = useExercises();
  if (!library) return <div className="skeleton h-80 rounded-2xl" />;
  return <Form exercise={exercise} initialName={initialName} library={library} onDone={onDone} />;
}

function Form({ exercise, initialName, library, onDone }: { exercise?: Exercise | null; initialName: string; library: Exercise[]; onDone: (ex: Exercise | null) => void }) {
  const [f, setF] = React.useState<FormState>(() => initial(exercise, initialName, library));
  const [saving, setSaving] = React.useState(false);
  const [touched, setTouched] = React.useState(false);
  const up = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((p) => ({ ...p, [k]: v }));

  const mediaSources = React.useMemo(() => library.filter((l) => !l.isCustom && l.mediaId), [library]);
  const duplicate = library.find((l) => l.id !== exercise?.id && normalize(l.name) === normalize(f.name) && normalize(f.name) !== "");
  const errors = {
    name: !f.name.trim() ? "Give the exercise a name." : duplicate ? `“${duplicate.name}” already exists.` : null,
    primary: f.primary.length === 0 ? "Pick at least one primary muscle." : null,
  };
  const valid = !errors.name && !errors.primary;

  async function save() {
    setTouched(true);
    if (!valid || saving) return;
    setSaving(true);
    const source = mediaSources.find((m) => m.id === f.mediaFrom) ?? null;
    const byName = new Map(library.map((l) => [normalize(l.name), l.id]));
    const draft: ExerciseDraft = {
      name: f.name.trim(),
      aliases: list(f.aliases),
      category: f.category,
      pattern: f.pattern,
      primaryMuscles: f.primary,
      secondaryMuscles: f.secondary.filter((m) => !f.primary.includes(m)),
      equipment: f.equipment,
      loadType: f.loadType,
      mediaId: source?.mediaId ?? null,
      mediaNote: source ? `The images show ${source.name}.` : null,
      setup: lines(f.setup),
      instructions: lines(f.instructions),
      mistakes: lines(f.mistakes),
      // Store library ids where a name matches, so variations link.
      variations: lines(f.variations).map((v) => byName.get(normalize(v)) ?? v),
    };
    try {
      const saved = exercise ? await updateCustomExercise(exercise.id, draft) : await createCustomExercise(draft);
      toast.success(exercise ? "Exercise updated" : "Exercise created", { body: draft.name });
      onDone(saved ?? null);
    } catch (e) {
      toast.error("Couldn't save the exercise", { body: String((e as Error)?.message ?? e) });
      setSaving(false);
    }
  }

  return (
    <form
      className="space-y-5 pt-1"
      onSubmit={(e) => { e.preventDefault(); void save(); }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <Input value={f.name} onChange={(e) => up("name", e.target.value)} placeholder="e.g. Machine Incline Press" autoFocus maxLength={80} />
          {touched && errors.name && <p className="mt-1 text-xs text-bad">{errors.name}</p>}
          {!touched && duplicate && <p className="mt-1 text-xs text-warn">“{duplicate.name}” already exists.</p>}
        </Field>
        <Field label="Other names" hint="comma separated" className="sm:col-span-2">
          <Input value={f.aliases} onChange={(e) => up("aliases", e.target.value)} placeholder="e.g. hammer press, plate loaded press" />
        </Field>
        <div>
          <span className="mb-1.5 block text-xs font-medium text-muted">Type</span>
          <Segmented
            className="w-full"
            value={f.category}
            onChange={(v) => up("category", v)}
            options={[{ value: "compound", label: "Compound" }, { value: "isolation", label: "Isolation" }]}
          />
        </div>
        <Field label="Movement pattern">
          <NativeSelect value={f.pattern} onChange={(e) => up("pattern", e.target.value as MovementPattern)}>
            {PATTERNS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Equipment">
          <NativeSelect
            value={f.equipment}
            onChange={(e) => {
              const eq = e.target.value as Equipment;
              setF((p) => ({
                ...p,
                equipment: eq,
                // Sensible default load type; still editable.
                loadType: eq === "smith" ? "plates" : eq === "assisted machine" ? "assisted" : eq === "bodyweight" ? "bodyweight" : p.loadType === "plates" || p.loadType === "assisted" || p.loadType === "bodyweight" ? "weight" : p.loadType,
              }));
            }}
          >
            {EQUIPMENT.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </NativeSelect>
        </Field>
        <Field label="How load is logged" hint={LOAD_TYPES.find((l) => l.value === f.loadType)?.hint}>
          <NativeSelect value={f.loadType} onChange={(e) => up("loadType", e.target.value as LoadType)}>
            {LOAD_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </NativeSelect>
        </Field>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-muted">Primary muscles</p>
        <MuscleChips value={f.primary} onChange={(v) => setF((p) => ({ ...p, primary: v, secondary: p.secondary.filter((m) => !v.includes(m)) }))} disabled={[]} tone="peach" />
        {touched && errors.primary && <p className="mt-1.5 text-xs text-bad">{errors.primary}</p>}
      </div>
      <div>
        <p className="mb-2 text-xs font-medium text-muted">Secondary muscles</p>
        <MuscleChips value={f.secondary} onChange={(v) => up("secondary", v)} disabled={f.primary} tone="rose" />
      </div>

      <Field label="Reference images" hint="borrow from a library exercise">
        <NativeSelect value={f.mediaFrom} onChange={(e) => up("mediaFrom", e.target.value)}>
          <option value="">None</option>
          {mediaSources.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </NativeSelect>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Setup" hint="one step per line">
          <Textarea rows={4} value={f.setup} onChange={(e) => up("setup", e.target.value)} />
        </Field>
        <Field label="Technique" hint="one cue per line">
          <Textarea rows={4} value={f.instructions} onChange={(e) => up("instructions", e.target.value)} />
        </Field>
        <Field label="Common mistakes" hint="one per line">
          <Textarea rows={3} value={f.mistakes} onChange={(e) => up("mistakes", e.target.value)} />
        </Field>
        <Field label="Variations" hint="names, one per line">
          <Textarea rows={3} value={f.variations} onChange={(e) => up("variations", e.target.value)} placeholder="e.g. Incline Dumbbell Press" />
        </Field>
      </div>

      <div className="sticky -bottom-5 -mx-5 -mb-5 flex justify-end gap-2 border-t border-line bg-surface px-5 pb-5 pt-3">
        <Button variant="ghost" onClick={() => onDone(null)}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : exercise ? "Save changes" : "Create exercise"}</Button>
      </div>
    </form>
  );
}
