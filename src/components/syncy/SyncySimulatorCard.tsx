'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, BookmarkPlus, Trash2 } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import type { WhatIfScenario } from '@/lib/syncy/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const STORAGE_KEY = 'syncy-whatif-scenarios';

interface SyncySimulatorCardProps {
  initialScenario: WhatIfScenario;
}

export function SyncySimulatorCard({ initialScenario }: SyncySimulatorCardProps) {
  const [travelers, setTravelers] = useState(initialScenario.travelers);
  const [days, setDays] = useState(initialScenario.days);
  const [hotelPerNight, setHotelPerNight] = useState(initialScenario.hotelPerNight);
  const [transportTotal, setTransportTotal] = useState(initialScenario.transportTotal);
  const [foodPerPersonPerDay, setFoodPerPersonPerDay] = useState(
    initialScenario.foodPerPersonPerDay
  );
  const [activitiesTotal, setActivitiesTotal] = useState(initialScenario.activitiesTotal);
  const [savedScenarios, setSavedScenarios] = useState<WhatIfScenario[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedScenarios(parsed);
      }
    } catch {
      // Ignore invalid local storage
    }
  }, []);

  const { totalEstimated, perPersonEstimated } = useMemo(() => {
    const nights = Math.max(1, days - 1);
    const rooms = Math.max(1, Math.ceil(travelers / 2));
    const hotelCost = nights * rooms * hotelPerNight;
    const foodCost = travelers * days * foodPerPersonPerDay;
    const total = Math.round((hotelCost + transportTotal + foodCost + activitiesTotal) * 100) / 100;
    const perPerson = Math.round((total / Math.max(1, travelers)) * 100) / 100;
    return { totalEstimated: total, perPersonEstimated: perPerson };
  }, [travelers, days, hotelPerNight, transportTotal, foodPerPersonPerDay, activitiesTotal]);

  const saveScenario = () => {
    const scenario: WhatIfScenario = {
      id: `${Date.now()}`,
      label: `${initialScenario.destination} (${travelers}p · ${days}d)`,
      destination: initialScenario.destination,
      travelers,
      days,
      hotelPerNight,
      transportTotal,
      foodPerPersonPerDay,
      activitiesTotal,
      totalEstimated,
      perPersonEstimated,
    };
    const next = [scenario, ...savedScenarios].slice(0, 5);
    setSavedScenarios(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const deleteScenario = (id: string) => {
    const next = savedScenarios.filter((s) => s.id !== id);
    setSavedScenarios(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const loadScenario = (s: WhatIfScenario) => {
    setTravelers(s.travelers);
    setDays(s.days);
    setHotelPerNight(s.hotelPerNight);
    setTransportTotal(s.transportTotal);
    setFoodPerPersonPerDay(s.foodPerPersonPerDay);
    setActivitiesTotal(s.activitiesTotal);
  };

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-teal-500/35 bg-card text-xs shadow-sm dark:border-teal-400/30 dark:bg-[#0d192e]">
      <div className="flex items-center justify-between border-b border-border/70 bg-teal-500/10 px-3 py-2 dark:border-white/10">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" />
          <span className="font-semibold">
            What-If Simulator · {initialScenario.destination}
          </span>
        </div>
        <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[10px] font-medium text-teal-700 dark:text-teal-300">
          Simulated
        </span>
      </div>

      <div className="space-y-3 p-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground">Travelers</Label>
            <Input
              type="number"
              min={1}
              max={30}
              className="h-7 text-xs"
              value={travelers}
              onChange={(e) => setTravelers(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground">Days</Label>
            <Input
              type="number"
              min={1}
              max={60}
              className="h-7 text-xs"
              value={days}
              onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground">Hotel / night</Label>
            <Input
              type="number"
              min={0}
              className="h-7 text-xs"
              value={hotelPerNight}
              onChange={(e) => setHotelPerNight(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground">Transport total</Label>
            <Input
              type="number"
              min={0}
              className="h-7 text-xs"
              value={transportTotal}
              onChange={(e) => setTransportTotal(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground">Food / person / day</Label>
            <Input
              type="number"
              min={0}
              className="h-7 text-xs"
              value={foodPerPersonPerDay}
              onChange={(e) => setFoodPerPersonPerDay(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] text-muted-foreground">Activities total</Label>
            <Input
              type="number"
              min={0}
              className="h-7 text-xs"
              value={activitiesTotal}
              onChange={(e) => setActivitiesTotal(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-2.5 dark:bg-white/[0.04]">
          <div>
            <p className="text-[10px] text-muted-foreground">Simulated Total</p>
            <p className="text-sm font-bold text-foreground">{formatCurrency(totalEstimated)}</p>
          </div>
          <div>
            <p className="text-[10px] text-muted-foreground">Per Person</p>
            <p className="text-sm font-bold text-cyan-600 dark:text-cyan-300">
              {formatCurrency(perPersonEstimated)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-muted-foreground">
            Kept separate from actual expenses
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={saveScenario}
            className="h-7 rounded-lg px-2.5 text-[11px]"
          >
            <BookmarkPlus className="h-3 w-3" /> Save Scenario
          </Button>
        </div>

        {savedScenarios.length > 0 && (
          <div className="space-y-1 border-t border-border/60 pt-2 dark:border-white/10">
            <p className="text-[10px] font-medium text-muted-foreground">Saved Scenarios</p>
            {savedScenarios.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2 py-1 dark:bg-white/[0.03]"
              >
                <button
                  type="button"
                  onClick={() => loadScenario(s)}
                  className="truncate text-left text-[11px] font-medium hover:text-cyan-500"
                >
                  {s.label} — {formatCurrency(s.totalEstimated)} ({formatCurrency(s.perPersonEstimated)}/ea)
                </button>
                <button
                  type="button"
                  onClick={() => deleteScenario(s.id)}
                  aria-label="Delete saved scenario"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
