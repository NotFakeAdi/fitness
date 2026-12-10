import { Activity, AlertTriangle, Dumbbell, MessageSquare, Users } from "lucide-react";
import { Card, Stat } from "@/components/ui";
import type { AdminPulse } from "@/lib/admin/queries";

const nf = new Intl.NumberFormat("en-GB");

export function PulseCards({ pulse }: { pulse: AdminPulse }) {
  const items = [
    { label: "Total users", value: pulse.totalUsers, icon: Users },
    { label: "Active (24h)", value: pulse.active24h, icon: Activity },
    { label: "Workouts logged", value: pulse.workoutsLogged, icon: Dumbbell },
    { label: "Feedback", value: pulse.feedbackCount, icon: MessageSquare },
    { label: "Errors", value: pulse.errorCount, icon: AlertTriangle, sub: pulse.errors24h ? `${nf.format(pulse.errors24h)} in 24h` : "None in 24h" },
  ];
  return (
    <section aria-label="Pulse" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="admin-pulse">
      {items.map(({ label, value, icon: Icon, sub }) => (
        <Card key={label} className="p-4 sm:p-4">
          <Icon className="mb-2 h-4 w-4 text-peach" aria-hidden />
          <Stat label={label} value={nf.format(value)} sub={sub} />
        </Card>
      ))}
    </section>
  );
}
