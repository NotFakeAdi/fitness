"use client";
import { useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button, Card, CardTitle, toast } from "@/components/ui";
import type { Food, DateKey } from "@/lib/types";
import { logFood } from "@/lib/food/actions";
import { nutrientsFor } from "@/lib/food/totals";
import { fmtNum } from "@/lib/units";
import { fmtQty, unitLabel } from "@/lib/food/units";
import { useFoods } from "./hooks";

function StapleRow({ food, date }: {food: Food; date: DateKey}) {
  const [quantity,setQuantity] = useState(food.servingQty);
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const unit = food.servingUnit;
  const total = nutrientsFor(food,quantity,unit);
  async function add() {
    if (lock.current || !total) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await logFood({food,quantity,unit,dateKey:date,group:"",clientOpId:crypto.randomUUID()});
      if (result.status === "invalid") toast.error(result.reason);
      else toast.success("Logged " + food.name);
    } catch { toast.error("Could not log food"); }
    finally { lock.current = false; setBusy(false); }
  }
  return (
    <li className="flex items-center gap-2 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-ink">{food.name}</div>
        <div className="tnum text-xs text-muted"><span className="font-semibold text-ink/90">{fmtNum(total?.calories ?? null, 0)}</span> kcal · P {fmtNum(total?.protein ?? null, 1)}</div>
      </div>
      <div className="flex shrink-0 items-center rounded-xl border border-line">
        <button type="button" aria-label={"Less " + food.name} disabled={quantity <= food.servingQty} onClick={() => setQuantity(q => Math.max(food.servingQty, q - food.servingQty))} className="grid h-10 w-9 place-items-center rounded-l-xl text-muted transition-colors hover:bg-white/5 hover:text-ink disabled:opacity-40"><Minus className="h-3.5 w-3.5" /></button>
        <span className="tnum min-w-14 text-center text-xs font-semibold">{fmtQty(quantity)} {unitLabel(unit, quantity)}</span>
        <button type="button" aria-label={"More " + food.name} onClick={() => setQuantity(q => q + food.servingQty)} className="grid h-10 w-9 place-items-center rounded-r-xl text-muted transition-colors hover:bg-white/5 hover:text-ink"><Plus className="h-3.5 w-3.5" /></button>
      </div>
      <Button size="sm" variant="secondary" aria-label={"Add " + food.name} disabled={busy} onClick={add} className="h-10 shrink-0">Add</Button>
    </li>
  );
}

export function Staples({date}:{date:DateKey}) {
  const foods = useFoods()?.filter(f => f.favorite && !f.archived && !f.deletedAt);
  if (!foods?.length) return null;
  return <Card><CardTitle>Staples</CardTitle><ul className="-my-1 divide-y divide-line/50">{foods.map(f => <StapleRow key={f.id} food={f} date={date}/>)}</ul></Card>;
}
