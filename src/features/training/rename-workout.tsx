"use client";

import * as React from "react";
import { Pencil } from "lucide-react";
import { Button, Field, Input, Sheet, toast } from "@/components/ui";
import { repo } from "@/lib/repo";
import type { WorkoutSession } from "@/lib/types";

export function RenameWorkout({ session }: { session: WorkoutSession }) {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState(session.name);
  const [saving, setSaving] = React.useState(false);
  const formId = React.useId();
  const trimmed = name.trim();
  const canSave = !saving && trimmed.length > 0 && trimmed !== session.name;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      const updated = await repo.update("sessions", session.id, { name: trimmed });
      if (!updated || updated.deletedAt) throw new Error("Workout unavailable");
      setOpen(false);
      toast.success("Workout renamed");
    } catch {
      toast.error("Couldn't rename this workout");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant="ghost" size="icon" className="size-11 shrink-0" aria-label="Rename workout" title="Rename workout" onClick={() => {
        setName(session.name);
        setOpen(true);
      }}>
        <Pencil className="size-4" />
      </Button>
      <Sheet
        open={open}
        onOpenChange={(value) => { if (!saving) setOpen(value); }}
        title="Rename workout"
        footer={
          <>
            <Button variant="ghost" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form={formId} disabled={!canSave}>Save name</Button>
          </>
        }
      >
        <form id={formId} onSubmit={save}>
          <Field label="Workout name">
            <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
        </form>
      </Sheet>
    </>
  );
}
