"use client";
import { FadeIn, PageHeader } from "@/components/ui";
import { BackupCard, CsvCard } from "./backup-card";
import { ConflictsCard } from "./conflicts-card";
import { FirstSyncCard } from "./first-sync-card";
import { ImportCard } from "./import-card";
import { StorageCard } from "./storage-card";
import { SyncCard } from "./sync-card";

export function DataPage() {
  return (
    <div>
      <PageHeader title="Data & backup" />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          <FirstSyncCard />
          <FadeIn>
            <SyncCard />
          </FadeIn>
          <ConflictsCard />
          <FadeIn delay={0.1}>
            <StorageCard />
          </FadeIn>
        </div>
        <div className="space-y-4">
          <FadeIn delay={0.05}>
            <BackupCard />
          </FadeIn>
          <FadeIn delay={0.15}>
            <CsvCard />
          </FadeIn>
          <FadeIn delay={0.2}>
            <ImportCard />
          </FadeIn>
        </div>
      </div>
    </div>
  );
}
