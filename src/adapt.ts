import { useEffect, useState } from "react";
import { dayMacros } from "./db";
import { adaptation } from "./plan";
import { Settings } from "./types";
import { addDays, ymd } from "./util";

/* Carica le kcal mangiate dei giorni chiusi dal giorno di partenza e calcola l'adeguamento di oggi. `tick` serve a ricalcolare dopo una modifica. */
const same = (a: Record<string, number>, b: Record<string, number>) => { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every(k => a[k] === b[k]); };
let cache: { key: string; eaten: Record<string, number> } | null = null;

/* `ready` diventa true quando le kcal dei giorni chiusi sono state lette (o non servono): le schermate aspettano, così non mostrano un target provvisorio. */
export function useAdaptation(settings: Settings, tick?: unknown) {
  const today = ymd(new Date());
  const y = addDays(today, -1);
  const needed = !!settings.adaptive && !!settings.adaptFrom && settings.adaptFrom <= y;
  const key = settings.adaptFrom + "|" + today;
  const hit = needed && cache && cache.key === key ? cache.eaten : null;
  const [eaten, setEaten] = useState<Record<string, number>>(hit ?? {});
  const [loaded, setLoaded] = useState(!!hit);
  useEffect(() => {
    if (!needed) { setEaten({}); return; }
    let on = true;
    dayMacros(settings.adaptFrom, y).then(rows => { const m: Record<string, number> = {}; for (const r of rows) m[r.date] = r.kcal; cache = { key, eaten: m }; if (on) { setEaten(prev => same(prev, m) ? prev : m); setLoaded(true); } });
    return () => { on = false; };
  }, [settings.adaptive, settings.adaptFrom, today, tick]);
  return { ...adaptation(settings, today, eaten), eaten, ready: !needed || loaded };
}
