"use client";
import { useRef, useState } from "react";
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
  return <li className="space-y-2 rounded-xl bg-elevated p-3"><strong>{food.name}</strong>
    <p className="text-sm text-good">{fmtNum(total?.calories ?? null,0)} kcal · {fmtNum(total?.protein ?? null,1)} g protein</p>
    <div className="flex items-center gap-2"><Button variant="secondary" aria-label={"Less " + food.name} disabled={quantity <= food.servingQty} onClick={() => setQuantity(q => Math.max(food.servingQty,q-food.servingQty))}>−</Button>
    <span className="tnum flex-1 text-center">{fmtQty(quantity)} {unitLabel(unit,quantity)}</span>
    <Button variant="secondary" aria-label={"More " + food.name} onClick={() => setQuantity(q => q+food.servingQty)}>+</Button>
    <Button disabled={busy} onClick={add}>Add</Button></div></li>;
}

export function Staples({date}:{date:DateKey}) {
  const foods = useFoods()?.filter(f => f.favorite && !f.archived && !f.deletedAt);
  if (!foods?.length) return null;
  return <Card><CardTitle>My staples</CardTitle><ul className="grid gap-2 sm:grid-cols-2">{foods.map(f => <StapleRow key={f.id} food={f} date={date}/>)}</ul></Card>;
}
