import { ImageResponse } from "next/og";

export const alt = "Dusk: your training, food and progress, offline-first";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#161419";
const SURFACE = "#201d25";
const ELEVATED = "#2e2935";
const LINE = "#37313d";
const INK = "#f8f4e9";
const MUTED = "#a9a2b1";
const PEACH = "#f6dbc0";

function Chip({ label }: { label: string }) {
  return (
    <div style={{ display: "flex", padding: "10px 18px", borderRadius: 999, border: `1px solid ${LINE}`, color: INK, fontSize: 22 }}>
      {label}
    </div>
  );
}

function SetRow({ label, value, done }: { label: string; value: string; done: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderRadius: 14, background: done ? "rgba(199,243,107,0.12)" : BG }}>
      <div style={{ display: "flex", color: MUTED, fontSize: 20 }}>{label}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ display: "flex", color: INK, fontSize: 24, fontWeight: 700 }}>{value}</div>
        <div style={{ display: "flex", width: 26, height: 26, borderRadius: 999, background: done ? PEACH : "transparent", border: done ? "none" : `2px solid ${LINE}` }} />
      </div>
    </div>
  );
}

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: BG, padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 640 }}>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 800, color: PEACH, letterSpacing: -2 }}>dusk.</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", flexDirection: "column", fontSize: 74, fontWeight: 800, color: INK, lineHeight: 1.02, letterSpacing: -3 }}>
              <div style={{ display: "flex" }}>Train. Eat.</div>
              <div style={{ display: "flex" }}>Progress.</div>
            </div>
            <div style={{ display: "flex", fontSize: 28, color: MUTED, lineHeight: 1.35 }}>
              Your workouts, food and body progress in one private app. Works offline.
            </div>
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <Chip label="Workout logger" />
            <Chip label="Macros" />
            <Chip label="Progress" />
          </div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 400, padding: 28, gap: 14, borderRadius: 28, background: SURFACE, border: `1px solid ${LINE}` }}>
            <div style={{ display: "flex", color: MUTED, fontSize: 18, textTransform: "uppercase", letterSpacing: 2 }}>Current workout</div>
            <div style={{ display: "flex", color: INK, fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>Barbell Row</div>
            <div style={{ display: "flex", color: PEACH, fontSize: 20, marginBottom: 6 }}>Pull 1 · Set 2 of 3</div>
            <SetRow label="Top set" value="70 kg × 8" done />
            <SetRow label="Back-off 1" value="62.5 kg × 10" done={false} />
            <SetRow label="Back-off 2" value="62.5 kg × 10" done={false} />
            <div style={{ display: "flex", justifyContent: "center", marginTop: 8, padding: "16px 0", borderRadius: 14, background: PEACH, color: BG, fontSize: 24, fontWeight: 800 }}>
              Complete set
            </div>
            <div style={{ display: "flex", justifyContent: "center", padding: "10px 0", borderRadius: 14, background: ELEVATED, color: MUTED, fontSize: 18 }}>
              Rest 2:00 · plate calculator
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
