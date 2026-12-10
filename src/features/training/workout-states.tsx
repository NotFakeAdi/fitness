"use client";
/** Non-logger states of /training/workout: loading, interrupted-session recovery, safety stop. */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { motion } from "motion/react";
import { CheckCircle2, Pause, Play, ShieldAlert, XCircle } from "lucide-react";
import { Button, Card, Confirm, Skeleton, toast } from "@/components/ui";
import { getDb } from "@/lib/db";
import { repo } from "@/lib/repo";
import { formatDuration, formatTime } from "@/lib/time";
import type { WorkoutSession } from "@/lib/types";
import { resume } from "@/lib/training/clock";
import { abandonWorkout } from "@/lib/training/ops";
import { useTz } from "./hooks";
import { SafetyCareNote } from "./safety";

export function LoggerSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <Skeleton className="h-24" />
      <Skeleton className="h-64" />
      <Skeleton className="h-64" />
    </div>
  );
}

export function RecoveryScreen({ session, onFinish }: { session: WorkoutSession; onFinish: () => Promise<void> }) {
  const tz = useTz();
  const router = useRouter();
  const [discard, setDiscard] = React.useState(false);
  const [finish, setFinish] = React.useState(false);
  const sets = useLiveQuery(async () => (await getDb().sets.where("sessionId").equals(session.id).toArray()).filter((s) => !s.deletedAt && s.completedAt), [session.id]);
  const at = session.segmentStartedAt ?? session.lastSeenAt;

  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col justify-center">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="text-center">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-warn/15 text-warn">
            <Pause className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold">Workout interrupted{at ? ` at ${formatTime(at, tz)}` : ""}</h1>
          <p className="mt-1 text-sm text-muted">
            {session.name} · {sets?.length ?? 0} sets logged · {formatDuration(session.activeMs)} active.
            The time away is not counted as training time.
          </p>
          <div className="mt-5 grid gap-2">
            <Button size="xl" onClick={() => void repo.update("sessions", session.id, resume(session, Date.now()))}>
              <Play className="h-5 w-5" /> Resume
            </Button>
            <Button variant="secondary" size="lg" onClick={() => setFinish(true)}>
              <CheckCircle2 className="h-5 w-5" /> Finish and save
            </Button>
            <Button variant="danger" size="lg" onClick={() => setDiscard(true)}>
              <XCircle className="h-5 w-5" /> Discard
            </Button>
          </div>
        </Card>
      </motion.div>
      <Confirm
        open={discard}
        onOpenChange={setDiscard}
        danger
        title="Discard this workout?"
        body="It ends now and is kept in history as abandoned, with the sets you completed. It will not drive progression."
        confirmLabel="Discard"
        onConfirm={async () => {
          await abandonWorkout(session.id);
          toast.info("Workout discarded", { body: "Kept in history as abandoned." });
          router.push("/training");
        }}
      />
      <Confirm
        open={finish}
        onOpenChange={setFinish}
        title="Finish and save?"
        body="The workout is saved as completed with the sets you logged, and recommendations are generated."
        confirmLabel="Finish"
        onConfirm={onFinish}
      />
    </div>
  );
}

export function SafetyStopped() {
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-md flex-col justify-center">
      <Card className="text-center">
        <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-bad/15 text-bad">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold">Session stopped for safety</h1>
        <p className="mt-1 text-sm text-muted">Logged as stopped. It does not count as a failed attempt and will not change your weights.</p>
        <SafetyCareNote className="mt-4 text-left" />
        <Link href="/training" className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-xl bg-elevated font-semibold text-ink">Back to training</Link>
      </Card>
    </div>
  );
}
