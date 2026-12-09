"use client";
import * as React from "react";
import { HardDrive, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, CardTitle, ProgressBar, toast } from "@/components/ui";
import { formatBytes, getStorageInfo, requestPersistentStorage, type StorageInfo } from "@/lib/backup/files";

export function StorageCard() {
  const [info, setInfo] = React.useState<StorageInfo | null>(null);
  const refresh = React.useCallback(() => {
    getStorageInfo().then(setInfo).catch(() => setInfo({ supported: false, usage: null, quota: null, persisted: null }));
  }, []);
  React.useEffect(() => {
    refresh();
  }, [refresh]);

  const pct = info?.usage != null && info.quota ? info.usage / info.quota : 0;

  return (
    <Card>
      <CardTitle
        action={
          info?.persisted === true ? (
            <Badge tone="good"><ShieldCheck className="h-3 w-3" /> Persistent</Badge>
          ) : info?.persisted === false ? (
            <Badge tone="warn">Can be evicted</Badge>
          ) : null
        }
      >
        <span className="inline-flex items-center gap-2"><HardDrive className="h-4 w-4" /> Storage on this device</span>
      </CardTitle>
      {!info ? (
        <p className="text-sm text-muted">Checking…</p>
      ) : !info.supported ? (
        <p className="text-sm text-muted">This browser does not report storage usage.</p>
      ) : (
        <div className="space-y-3 text-sm">
          <div>
            <div className="mb-1.5 flex justify-between text-muted">
              <span>
                Used <span className="tnum text-ink">{formatBytes(info.usage)}</span>
              </span>
              <span>
                of <span className="tnum">{formatBytes(info.quota)}</span> available
              </span>
            </div>
            <ProgressBar value={pct} tone={pct > 0.8 ? "warn" : "accent"} />
          </div>
          {info.persisted ? (
            <p className="text-muted">The browser has agreed to keep this site&apos;s data even when the device is low on space.</p>
          ) : (
            <>
              <p className="text-muted">
                The browser may delete this site&apos;s data when the device runs low on space (Safari also clears it after weeks without a
                visit unless the app is installed to the home screen). Ask it to keep the data:
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const ok = await requestPersistentStorage();
                  refresh();
                  if (ok) toast.success("Storage is now persistent");
                  else toast.info("The browser said no", { body: "Installing Dusk to the home screen or using it regularly usually changes that. Keep exporting backups." });
                }}
              >
                Request persistent storage
              </Button>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
