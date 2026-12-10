"use client";
/** Step-by-step guide to build the two iOS Shortcuts and their automations. */
import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Collapse } from "@/components/ui";
import { cn } from "@/lib/cn";
import { CopyField } from "./copy";

/** A Shortcuts action name, as it appears in the action search. */
function A({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-nowrap rounded-md border border-line/70 bg-elevated px-1.5 py-px text-[12px] font-semibold text-ink">{children}</span>;
}
/** A dictionary key or literal value to type exactly. */
function K({ children }: { children: React.ReactNode }) {
  return <code className="whitespace-nowrap rounded bg-bg/60 px-1 py-px font-mono text-[12px] text-peach">{children}</code>;
}

function Steps({ children }: { children: React.ReactNode }) {
  return (
    <ol className="space-y-2.5 text-sm leading-relaxed text-muted">
      {React.Children.toArray(children).map((child, i) => (
        <li key={i} className="flex gap-2.5">
          <span aria-hidden className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-elevated text-[11px] font-bold text-ink">{i + 1}</span>
          <span className="min-w-0 flex-1">{child}</span>
        </li>
      ))}
    </ol>
  );
}
/** One step; Steps numbers it. */
function S({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function Part({ n, title, hint, open, onToggle, children }: {
  n: number; title: string; hint: string; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  const id = `health-guide-${n}`;
  return (
    <div className="rounded-xl border border-line/60 bg-bg/30">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id} className="flex w-full items-center gap-3 p-3.5 text-left">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-peach/12 text-xs font-bold text-peach">{n}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{title}</span>
          <span className="block text-xs text-muted">{hint}</span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden />
      </button>
      <div id={id}>
        <Collapse open={open}>
          <div className="border-t border-line/50 px-3.5 pb-4 pt-3.5">{children}</div>
        </Collapse>
      </div>
    </div>
  );
}

export function ShortcutGuide({ origin, token }: { origin: string; token: string | null }) {
  const [open, setOpen] = React.useState<number | null>(null);
  const toggle = (n: number) => setOpen((o) => (o === n ? null : n));
  const pull = `${origin}/api/health/pull`;
  const ack = `${origin}/api/health/ack`;
  const push = `${origin}/api/health/push`;
  const auth = `Bearer ${token ?? "YOUR_TOKEN"}`;

  const header = (
    <>Show More → <K>Headers</K> → add <K>Authorization</K> with the value <K>Bearer</K> + space + your token</>
  );
  const fromItem = <>tap the field → <K>Repeat Item</K> → set its type to <K>Dictionary</K> and enter the key</>;

  return (
    <div className="space-y-2.5">
      <div className="space-y-2 rounded-xl border border-line/60 bg-bg/30 p-3.5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Your links</p>
        <CopyField label="Send to Health (GET)" value={pull} />
        <CopyField label="Confirm sent (POST)" value={ack} />
        <CopyField label="Receive from Health (POST)" value={push} />
        <CopyField label="Authorization header" value={auth} display={token ? `Bearer ${token.slice(0, 6)}…` : "Bearer YOUR_TOKEN"} disabled={!token} />
      </div>

      <Part n={1} title="Shortcut “Dusk → Health”" hint="Workouts, weight and meals into Apple Health" open={open === 1} onToggle={() => toggle(1)}>
        <Steps>
          <S>In Shortcuts, tap <K>+</K> and name it <K>Dusk → Health</K>.</S>
          <S>Add <A>Get Contents of URL</A>. URL: the “Send to Health” link. {header}.</S>
          <S>Add <A>Get Dictionary Value</A>: get value for <K>workouts</K> in Contents of URL.</S>
          <S>
            Add <A>Repeat with Each</A> item in Dictionary Value. Inside it add <A>Log Workout</A> and for each field {fromItem}:
            Type <K>activity</K>, Start Date <K>start</K>, Duration <K>durationMin</K> (minutes); under Show More, Calories <K>kcal</K> and Distance <K>distanceKm</K> (km).
          </S>
          <S>
            Add <A>Get Dictionary Value</A> for <K>bodyweights</K> (tap the input and pick the first Contents of URL), then <A>Repeat with Each</A> with
            {" "}<A>Log Health Sample</A>: Type Weight, Value <K>kg</K>, Unit kg, Date <K>date</K>.
          </S>
          <S>
            Same for <K>nutrition</K>: inside its loop add four <A>Log Health Sample</A> actions, each with Date <K>date</K>:
            Dietary Energy <K>kcal</K> (kcal), Protein <K>proteinG</K> (g), Carbohydrates <K>carbsG</K> (g), Total Fat <K>fatG</K> (g).
          </S>
          <S>
            Add <A>Get Dictionary Value</A> for <K>cursor</K> in the first Contents of URL. Then <A>Get Contents of URL</A> with the “Confirm sent” link,
            Method <K>POST</K>, the same Authorization header, Request Body <K>JSON</K> with a Text field <K>cursor</K> set to that Dictionary Value.
          </S>
        </Steps>
        <p className="mt-3 text-xs text-muted">Each item is sent once. If a run fails before the last step, the next run sends it again.</p>
      </Part>

      <Part n={2} title="Shortcut “Health → Dusk”" hint="Steps, sleep, resting HR and HRV into Dusk" open={open === 2} onToggle={() => toggle(2)}>
        <Steps>
          <S>Create a shortcut named <K>Health → Dusk</K> and add <A>Dictionary</A> (leave it empty).</S>
          <S>
            Add <A>Find Health Samples</A> where Type is <K>Steps</K> and Start Date is in the last <K>7 days</K>; Group By <K>Day</K>.
          </S>
          <S>
            Add <A>Repeat with Each</A> sample. Inside it add <A>Dictionary</A> with Text keys <K>date</K> = Repeat Item’s Start Date
            (tap it → Date Format <K>ISO 8601</K>) and <K>value</K> = Repeat Item’s Value.
          </S>
          <S>
            After the loop add <A>Set Dictionary Value</A>: key <K>steps</K>, value Repeat Results, in the first Dictionary.
            The next ones go into the Updated Dictionary.
          </S>
          <S>
            Repeat steps 2–4 for Active Energy → <K>activeKcal</K>, Walking + Running Distance (km) → <K>walkingKm</K>,
            Resting Heart Rate → <K>restingHr</K> and Heart Rate Variability → <K>hrvMs</K>. Optional: Flights Climbed → <K>flights</K>,
            Weight (kg) → <K>weightKg</K>, Body Fat Percentage → <K>bodyFatPct</K>, VO2 Max → <K>vo2max</K>.
          </S>
          <S>
            Sleep: <A>Find Health Samples</A> of <K>Sleep Analysis</K> in the last 7 days, no grouping. In its loop the
            {" "}<A>Dictionary</A> holds <K>start</K> = Start Date, <K>end</K> = End Date, <K>stage</K> = Value. Save Repeat Results as <K>sleep</K>.
          </S>
          <S>
            Add <A>Get Contents of URL</A> with the “Receive from Health” link, Method <K>POST</K>, the Authorization header and
            {" "}<K>Content-Type</K> <K>application/json</K>; Request Body <K>File</K> set to the last Updated Dictionary.
          </S>
        </Steps>
        <p className="mt-3 text-xs text-muted">Sending the same days again just updates them. Weight lands in your bodyweight log.</p>
      </Part>

      <Part n={3} title="Run them automatically" hint="Every night, and when you leave Dusk" open={open === 3} onToggle={() => toggle(3)}>
        <Steps>
          <S>
            Shortcuts → <K>Automation</K> → <K>+</K> → <A>Time of Day</A>: <K>10:00 PM</K>, Daily, <K>Run Immediately</K>.
            Add <A>Run Shortcut</A> “Health → Dusk”, then <A>Run Shortcut</A> “Dusk → Health”.
          </S>
          <S>
            Add a second automation: <A>App</A> → choose Dusk → <K>Is Closed</K> → <K>Run Immediately</K>, with the same two actions.
            If Dusk is not listed (home-screen web apps sometimes are not), add another Time of Day instead, e.g. <K>7:00 AM</K>.
          </S>
          <S>Run each shortcut once by hand first and allow Health access when iOS asks.</S>
        </Steps>
        <p className="mt-3 text-xs text-muted">Health data is only readable while the iPhone is unlocked; a locked run simply tries again next time.</p>
      </Part>
    </div>
  );
}
