import { AppShell } from "@/components/shell/app-shell";

/** Signed-in app (dashboard, training, food, progress, profile): shell, nav and the local-DB bootstrap gate. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
