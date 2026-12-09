'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { differenceInDays, format, addDays, parseISO } from 'date-fns';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  CalendarDays,
  Plus,
  GripVertical,
  Clock,
  MapPin,
  Trash2,
  Pencil,
  ExternalLink,
  Check,
  CheckCheck,
  CheckCircle2,
  FileText,
  Lock,
  Receipt,
  X,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { EXPENSE_CATEGORIES } from '@/constants';
import { sendNotifications } from '@/lib/notifications';
import { calculateEqualSplits } from '@/lib/settlement';
import { formatCurrency } from '@/lib/utils';
import type {
  ExpenseCategory,
  ItineraryItem,
  PlaceSuggestion,
  SplitType,
  Trip,
  TripMember,
} from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

function SortableActivityCard({
  item,
  completed,
  locked,
  onToggleComplete,
  onEdit,
  onDelete,
}: {
  item: ItineraryItem;
  completed: boolean;
  locked: boolean;
  onToggleComplete: (id: string) => void;
  onEdit: (item: ItineraryItem) => void;
  onDelete: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: item.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-start gap-3 rounded-xl border bg-card p-4 shadow-sm transition-colors ${
        completed ? 'border-emerald/40 bg-emerald/5' : ''
      }`}
    >
      <button
        {...attributes}
        {...listeners}
        className="mt-1 cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing"
        aria-label="Drag to reorder"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <button
        type="button"
        onClick={() => onToggleComplete(item.id)}
        aria-label={
          locked
            ? `"${item.activity}" is completed and added to Expenses`
            : completed
            ? `Mark "${item.activity}" as incomplete`
            : `Mark "${item.activity}" as completed`
        }
        aria-pressed={completed}
        title={locked ? 'Added to Expenses (locked)' : undefined}
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
          completed
            ? 'border-emerald bg-emerald text-white'
            : 'border-muted-foreground/50 bg-background hover:border-primary'
        } ${locked ? 'cursor-not-allowed opacity-90' : ''}`}
      >
        {completed && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
      </button>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {item.start_time && (
              <Badge variant="secondary" className="gap-1 font-mono">
                <Clock className="h-3 w-3" /> {item.start_time.slice(0, 5)}
              </Badge>
            )}
            <h4
              className={`font-semibold ${
                completed ? 'text-muted-foreground line-through' : 'text-foreground'
              }`}
            >
              {item.activity}
            </h4>
            {completed && (
              <Badge
                variant="outline"
                className="border-emerald/40 bg-emerald/10 text-[10px] text-emerald"
              >
                Done
              </Badge>
            )}
            {locked && (
              <Badge
                variant="outline"
                className="gap-1 border-sky-500/40 bg-sky-500/10 text-[10px] text-sky-600 dark:text-sky-400"
              >
                <Lock className="h-2.5 w-2.5" /> Expensed
              </Badge>
            )}
          </div>
          {Number(item.estimated_cost) > 0 && (
            <span className="text-xs font-semibold text-accent">
              Est. {formatCurrency(Number(item.estimated_cost))}
            </span>
          )}
        </div>

        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-sky" />
          {item.location_name}
          {item.address ? ` — ${item.address}` : ''}
        </p>

        {item.description && <p className="text-xs text-muted-foreground">{item.description}</p>}
        {item.notes && (
          <p className="rounded-lg bg-muted/60 px-2.5 py-1 text-[11px] text-muted-foreground">
            Note: {item.notes}
          </p>
        )}
      </div>

      <div className="flex shrink-0 gap-1">
        <Button size="icon" variant="ghost" onClick={() => onEdit(item)}>
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="text-destructive"
          onClick={() => onDelete(item.id)}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

export default function ItineraryPage() {
  const { user, profile } = useAuth();
  const searchParams = useSearchParams();
  const initialTripId = searchParams.get('tripId') || '';

  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState(initialTripId);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [items, setItems] = useState<ItineraryItem[]>([]);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [activeDay, setActiveDay] = useState(1);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [loadingItinerary, setLoadingItinerary] = useState(false);
  const [completedMap, setCompletedMap] = useState<Record<string, boolean>>({});
  const [expensedMap, setExpensedMap] = useState<Record<string, boolean>>({});
  const [expensePromptItems, setExpensePromptItems] = useState<ItineraryItem[]>([]);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('Other');
  const [expPaidBy, setExpPaidBy] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expSplitType, setExpSplitType] = useState<SplitType>('equal');
  const [expSelectedMemberIds, setExpSelectedMemberIds] = useState<string[]>([]);
  const [expCustomSplits, setExpCustomSplits] = useState<Record<string, string>>({});
  const [expDescription, setExpDescription] = useState('');
  const [expReceiptFile, setExpReceiptFile] = useState<File | null>(null);
  const [expReceiptPreviewUrl, setExpReceiptPreviewUrl] = useState<string | null>(null);
  const [addingExpenses, setAddingExpenses] = useState(false);

  useEffect(() => {
    if (!expReceiptFile) {
      setExpReceiptPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(expReceiptFile);
    setExpReceiptPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [expReceiptFile]);

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ItineraryItem | null>(null);
  const [activity, setActivity] = useState('');
  const [locationName, setLocationName] = useState('');
  const [address, setAddress] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [estimatedCost, setEstimatedCost] = useState('0');
  const [travelDuration, setTravelDuration] = useState('30');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const sensors = useSensors(useSensor(PointerSensor));

  const loadTrips = useCallback(async () => {
    if (!user || !isSupabaseConfigured()) {
      setLoadingTrips(false);
      return;
    }
    setLoadingTrips(true);
    try {
      const supabase = createClient();
      const { data: memRows } = await supabase
        .from('trip_members')
        .select('trip_id')
        .eq('user_id', user.id)
        .eq('status', 'active');

      const ids = (memRows || []).map((r) => r.trip_id);
      if (ids.length === 0) {
        setTrips([]);
        return;
      }

      const { data } = await supabase.from('trips').select('*').in('id', ids);
      const list = (data || []) as Trip[];
      setTrips(list);
      if (list.length > 0) {
        setSelectedTripId((prev) => prev || list[0].id);
      }
    } finally {
      setLoadingTrips(false);
    }
  }, [user]);

  const loadItinerary = useCallback(async (showLoader = false) => {
    if (!selectedTripId || !isSupabaseConfigured()) return;
    if (showLoader) setLoadingItinerary(true);
    try {
      const supabase = createClient();
      const [{ data: memData }, { data: itemData }, { data: sugData }] = await Promise.all([
        supabase
          .from('trip_members')
          .select('*, profile:profiles(*)')
          .eq('trip_id', selectedTripId)
          .eq('status', 'active'),
        supabase
          .from('itinerary_items')
          .select('*')
          .eq('trip_id', selectedTripId)
          .order('sort_order', { ascending: true }),
        supabase
          .from('place_suggestions')
          .select('*, suggester:profiles!place_suggestions_suggested_by_fkey(*)')
          .eq('trip_id', selectedTripId)
          .eq('status', 'pending'),
      ]);

      if (memData) setMembers(memData as TripMember[]);
      if (itemData) {
        const fetched = itemData as ItineraryItem[];
        setItems(fetched);
        // Merge any server-side is_completed flags with local fallback state
        let stored: Record<string, boolean> = {};
        try {
          const raw = window.localStorage.getItem(`tripsync:itinerary-completed:${selectedTripId}`);
          if (raw) stored = JSON.parse(raw) as Record<string, boolean>;
        } catch {
          stored = {};
        }
        const merged: Record<string, boolean> = { ...stored };
        for (const it of fetched) {
          if (typeof it.is_completed === 'boolean') {
            merged[it.id] = it.is_completed;
          }
        }
        setCompletedMap(merged);
        try {
          const expRaw = window.localStorage.getItem(`tripsync:itinerary-expensed:${selectedTripId}`);
          setExpensedMap(expRaw ? (JSON.parse(expRaw) as Record<string, boolean>) : {});
        } catch {
          setExpensedMap({});
        }
      }
      if (sugData) setSuggestions(sugData as PlaceSuggestion[]);
    } finally {
      if (showLoader) setLoadingItinerary(false);
    }
  }, [selectedTripId]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  useEffect(() => {
    loadItinerary(true);
    if (!selectedTripId || !isSupabaseConfigured()) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`itinerary:${selectedTripId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'itinerary_items', filter: `trip_id=eq.${selectedTripId}` },
        () => loadItinerary(false)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedTripId, loadItinerary]);

  const currentTrip = trips.find((t) => t.id === selectedTripId);
  const totalDays = currentTrip
    ? Math.max(1, differenceInDays(parseISO(currentTrip.end_date), parseISO(currentTrip.start_date)) + 1)
    : 3;

  const dayItems = useMemo(
    () => items.filter((i) => i.day_number === activeDay),
    [items, activeDay]
  );

  const dayCompletedCount = useMemo(
    () => dayItems.filter((i) => Boolean(completedMap[i.id])).length,
    [dayItems, completedMap]
  );
  const isDayCompleted = dayItems.length > 0 && dayCompletedCount === dayItems.length;
  const dayProgressPercent =
    dayItems.length > 0 ? Math.round((dayCompletedCount / dayItems.length) * 100) : 0;

  const persistCompletion = useCallback(
    async (updates: Record<string, boolean>) => {
      if (!selectedTripId) return;
      const next = { ...completedMap, ...updates };
      setCompletedMap(next);
      try {
        window.localStorage.setItem(
          `tripsync:itinerary-completed:${selectedTripId}`,
          JSON.stringify(next)
        );
      } catch {
        // Ignore storage quota errors
      }
      if (!isSupabaseConfigured()) return;
      const supabase = createClient();
      await Promise.all(
        Object.entries(updates).map(async ([id, value]) => {
          await supabase.from('itinerary_items').update({ is_completed: value }).eq('id', id);
        })
      );
    },
    [completedMap, selectedTripId]
  );

  const handleToggleItemComplete = (id: string) => {
    if (expensedMap[id] && completedMap[id]) {
      toast.info('This activity has already been added to Expenses and cannot be unticked.');
      return;
    }
    const nextVal = !completedMap[id];
    void persistCompletion({ [id]: nextVal });
  };

  const openItineraryExpenseForm = (itemsToExpense: ItineraryItem[]) => {
    if (!user || itemsToExpense.length === 0) return;
    const totalAmount = itemsToExpense.reduce(
      (sum, item) => sum + Number(item.estimated_cost || 0),
      0
    );
    const defaultTitle =
      itemsToExpense.length === 1
        ? itemsToExpense[0].activity || itemsToExpense[0].location_name
        : `Day ${activeDay}: ${itemsToExpense.map((i) => i.activity).join(', ')}`;
    const defaultDesc = itemsToExpense
      .map((i) => `${i.activity} (${i.location_name}): ${formatCurrency(Number(i.estimated_cost || 0))}`)
      .join('\n');

    setExpTitle(defaultTitle);
    setExpAmount(String(totalAmount));
    setExpCategory('Other');
    setExpPaidBy(user.id);
    setExpDate(new Date().toISOString().slice(0, 10));
    setExpSplitType('equal');
    setExpSelectedMemberIds(members.length > 0 ? members.map((m) => m.user_id) : [user.id]);
    setExpCustomSplits({});
    setExpDescription(defaultDesc);
    setExpReceiptFile(null);
    setExpensePromptItems(itemsToExpense);
    setExpenseModalOpen(true);
  };

  const handleCompleteDay = () => {
    if (dayItems.length === 0) return;

    const unaddedCostItems = dayItems.filter(
      (item) => Number(item.estimated_cost) > 0 && !expensedMap[item.id]
    );

    if (isDayCompleted) {
      if (unaddedCostItems.length > 0) {
        setExpensePromptItems(unaddedCostItems);
      } else {
        toast.info(`Day ${activeDay} is already completed.`);
      }
      return;
    }

    const updates: Record<string, boolean> = {};
    for (const item of dayItems) {
      updates[item.id] = true;
    }
    void persistCompletion(updates);
    toast.success(`Day ${activeDay} marked as completed!`);

    if (unaddedCostItems.length > 0) {
      setExpensePromptItems(unaddedCostItems);
    }
  };

  const handleSaveItineraryExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTripId) return;
    const numAmount = parseFloat(expAmount);
    if (!expTitle.trim() || isNaN(numAmount) || numAmount <= 0) {
      toast.error('Please enter a valid title and positive amount.');
      return;
    }

    const activeIds = members.length > 0 ? members.map((m) => m.user_id) : [user.id];
    const splitsPayload: { user_id: string; amount: number; percentage: number | null }[] = [];

    if (expSplitType === 'equal') {
      const equalMap = calculateEqualSplits(numAmount, activeIds);
      for (const uid of activeIds) {
        splitsPayload.push({ user_id: uid, amount: equalMap[uid] ?? 0, percentage: null });
      }
    } else if (expSplitType === 'selected') {
      if (expSelectedMemberIds.length === 0) {
        toast.error('Select at least one member to split with.');
        return;
      }
      const equalMap = calculateEqualSplits(numAmount, expSelectedMemberIds);
      for (const uid of expSelectedMemberIds) {
        splitsPayload.push({ user_id: uid, amount: equalMap[uid] ?? 0, percentage: null });
      }
    } else if (expSplitType === 'percentage') {
      let pctSum = 0;
      for (const uid of activeIds) {
        const pct = parseFloat(expCustomSplits[uid] || '0');
        pctSum += pct;
        if (pct > 0) {
          splitsPayload.push({
            user_id: uid,
            amount: Math.round(numAmount * (pct / 100) * 100) / 100,
            percentage: pct,
          });
        }
      }
      if (Math.abs(pctSum - 100) > 0.5) {
        toast.error(`Percentages must sum to 100% (currently ${pctSum.toFixed(1)}%).`);
        return;
      }
    } else if (expSplitType === 'unequal') {
      let amtSum = 0;
      for (const uid of activeIds) {
        const a = parseFloat(expCustomSplits[uid] || '0');
        amtSum += a;
        if (a > 0) {
          splitsPayload.push({ user_id: uid, amount: a, percentage: null });
        }
      }
      if (Math.abs(amtSum - numAmount) > 0.5) {
        toast.error(
          `Split amounts (${formatCurrency(amtSum)}) must match total (${formatCurrency(numAmount)}).`
        );
        return;
      }
    }

    setAddingExpenses(true);
    try {
      const supabase = createClient();
      let receiptUrl: string | null = null;

      if (expReceiptFile) {
        const path = `${selectedTripId}/${Date.now()}-${expReceiptFile.name}`;
        const { error: upErr } = await supabase.storage
          .from('receipts')
          .upload(path, expReceiptFile, { upsert: true });
        if (upErr) {
          toast.error(`Bill upload failed: ${upErr.message}`);
        } else {
          receiptUrl = path;
        }
      }

      const { data: inserted, error } = await supabase
        .from('expenses')
        .insert({
          trip_id: selectedTripId,
          title: expTitle.trim(),
          amount: numAmount,
          category: expCategory,
          paid_by: expPaidBy || user.id,
          expense_date: expDate,
          description: expDescription.trim() || null,
          split_type: expSplitType,
          receipt_url: receiptUrl,
          created_by: user.id,
        })
        .select('id')
        .single();

      if (error || !inserted) {
        toast.error(error?.message || 'Could not add itinerary costs to Expenses.');
        return;
      }

      if (splitsPayload.length > 0) {
        await supabase.from('expense_splits').insert(
          splitsPayload.map((s) => ({
            expense_id: inserted.id,
            ...s,
          }))
        );
      }

      // Lock completed + expensed items so they cannot be unticked
      const nextCompleted = { ...completedMap };
      const nextExpensed = { ...expensedMap };
      for (const item of expensePromptItems) {
        nextCompleted[item.id] = true;
        nextExpensed[item.id] = true;
      }
      void persistCompletion(nextCompleted);
      setExpensedMap(nextExpensed);
      try {
        window.localStorage.setItem(
          `tripsync:itinerary-expensed:${selectedTripId}`,
          JSON.stringify(nextExpensed)
        );
      } catch {
        // Ignore storage quota errors
      }

      await sendNotifications({
        userIds: activeIds.filter((id) => id !== user.id),
        tripId: selectedTripId,
        type: 'expense_added',
        title: 'New Expense Added',
        message: `${profile?.full_name || 'A member'} added "${expTitle.trim()}" (${formatCurrency(
          numAmount
        )}).`,
        link: `/expenses?tripId=${selectedTripId}`,
      });

      toast.success(`Added "${expTitle.trim()}" (${formatCurrency(numAmount)}) to Expenses!`);
      setExpenseModalOpen(false);
      setExpensePromptItems([]);
      setExpReceiptFile(null);
    } finally {
      setAddingExpenses(false);
    }
  };

  const dayCost = dayItems.reduce((sum, i) => sum + Number(i.estimated_cost || 0), 0);
  const totalTripItineraryCost = items.reduce((sum, i) => sum + Number(i.estimated_cost || 0), 0);

  const myRole = members.find((m) => m.user_id === user?.id)?.role;
  const isAdmin = currentTrip?.created_by === user?.id || myRole === 'owner' || myRole === 'admin';

  const openAddModal = () => {
    setEditing(null);
    setActivity('');
    setLocationName('');
    setAddress('');
    setStartTime('09:00');
    setEstimatedCost('0');
    setTravelDuration('30');
    setDescription('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (item: ItineraryItem) => {
    setEditing(item);
    setActivity(item.activity);
    setLocationName(item.location_name);
    setAddress(item.address || '');
    setStartTime(item.start_time?.slice(0, 5) || '09:00');
    setEstimatedCost(String(item.estimated_cost || 0));
    setTravelDuration(String(item.travel_duration_minutes || 0));
    setDescription(item.description || '');
    setNotes(item.notes || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTripId) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { data: dayRow } = await supabase
        .from('itineraries')
        .upsert(
          { trip_id: selectedTripId, day_number: activeDay, title: `Day ${activeDay}` },
          { onConflict: 'trip_id,day_number' }
        )
        .select()
        .single();

      if (!dayRow) return;

      if (editing) {
        await supabase
          .from('itinerary_items')
          .update({
            activity,
            location_name: locationName,
            address: address || null,
            start_time: startTime || null,
            estimated_cost: parseFloat(estimatedCost) || 0,
            travel_duration_minutes: parseInt(travelDuration, 10) || 0,
            description: description || null,
            notes: notes || null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', editing.id);
        toast.success('Activity updated!');
      } else {
        await supabase.from('itinerary_items').insert({
          itinerary_id: dayRow.id,
          trip_id: selectedTripId,
          day_number: activeDay,
          sort_order: dayItems.length,
          activity,
          location_name: locationName,
          address: address || null,
          start_time: startTime || null,
          estimated_cost: parseFloat(estimatedCost) || 0,
          travel_duration_minutes: parseInt(travelDuration, 10) || 0,
          description: description || null,
          notes: notes || null,
          created_by: user.id,
        });

        await sendNotifications({
          userIds: members.map((m) => m.user_id).filter((id) => id !== user.id),
          tripId: selectedTripId,
          type: 'itinerary_updated',
          title: 'Itinerary Updated',
          message: `${profile?.full_name || 'A member'} added "${activity}" to Day ${activeDay}.`,
          link: `/itinerary?tripId=${selectedTripId}`,
        });
        toast.success('Activity added!');
      }

      setModalOpen(false);
      loadItinerary();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const supabase = createClient();
    await supabase.from('itinerary_items').delete().eq('id', id);
    toast.success('Activity removed.');
    loadItinerary();
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = dayItems.findIndex((i) => i.id === active.id);
    const newIndex = dayItems.findIndex((i) => i.id === over.id);
    const reordered = arrayMove(dayItems, oldIndex, newIndex);

    setItems((prev) => [
      ...prev.filter((i) => i.day_number !== activeDay),
      ...reordered.map((item, idx) => ({ ...item, sort_order: idx })),
    ]);

    const supabase = createClient();
    await Promise.all(
      reordered.map((item, idx) =>
        supabase.from('itinerary_items').update({ sort_order: idx }).eq('id', item.id)
      )
    );
  };

  const handleApproveSuggestion = async (sug: PlaceSuggestion, approve: boolean) => {
    if (!user || !selectedTripId) return;
    const supabase = createClient();
    await supabase
      .from('place_suggestions')
      .update({ status: approve ? 'approved' : 'rejected', reviewed_by: user.id })
      .eq('id', sug.id);

    if (approve) {
      const { data: dayRow } = await supabase
        .from('itineraries')
        .upsert(
          { trip_id: selectedTripId, day_number: sug.suggested_day, title: `Day ${sug.suggested_day}` },
          { onConflict: 'trip_id,day_number' }
        )
        .select()
        .single();
      if (dayRow) {
        await supabase.from('itinerary_items').insert({
          itinerary_id: dayRow.id,
          trip_id: selectedTripId,
          day_number: sug.suggested_day,
          sort_order: 99,
          start_time: sug.suggested_time,
          location_name: sug.name,
          address: sug.address,
          latitude: sug.latitude,
          longitude: sug.longitude,
          place_id: sug.place_id,
          activity: `Visit ${sug.name}`,
          notes: sug.notes,
          created_by: user.id,
        });
      }
      toast.success(`Approved "${sug.name}" into Day ${sug.suggested_day}!`);
    } else {
      toast.success('Suggestion declined.');
    }
    loadItinerary();
  };

  const dailyRouteUrl = useMemo(() => {
    if (dayItems.length === 0) return null;
    const stops = dayItems.map((i) => encodeURIComponent(i.address || i.location_name));
    const destination = stops[stops.length - 1];
    const origin = stops[0];
    const waypoints = stops.slice(1, -1).join('|');
    return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${
      waypoints ? `&waypoints=${waypoints}` : ''
    }`;
  }, [dayItems]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Collaborative Itinerary</h1>
          <p className="text-sm text-muted-foreground">
            Plan day-by-day activities, drag to reorder, and preview daily Google Maps routes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {trips.length > 0 && (
            <select
              value={selectedTripId}
              onChange={(e) => {
                setSelectedTripId(e.target.value);
                setActiveDay(1);
              }}
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm font-medium"
            >
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <Button onClick={openAddModal} disabled={!selectedTripId}>
            <Plus className="h-4 w-4" /> Add Activity
          </Button>
        </div>
      </div>

      {loadingTrips ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-28 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-16 w-full rounded-xl" />
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-start gap-3 rounded-xl border bg-card p-4">
                <Skeleton className="mt-1 h-5 w-5 rounded-md" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-64" />
                </div>
                <Skeleton className="h-8 w-16 rounded-lg" />
              </div>
            ))}
          </div>
        </div>
      ) : !selectedTripId ? (
        <EmptyState
          icon={<CalendarDays className="h-6 w-6" />}
          title="No trips available"
          description="Create or join a trip to start building a collaborative itinerary."
        />
      ) : (
        <>
          {/* Day Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: totalDays }).map((_, i) => {
                const dayNum = i + 1;
                const dateLabel = currentTrip
                  ? format(addDays(parseISO(currentTrip.start_date), i), 'MMM d')
                  : '';
                const itemsForDay = items.filter((it) => it.day_number === dayNum);
                const doneForDay = itemsForDay.filter((it) => Boolean(completedMap[it.id])).length;
                const dayDone = itemsForDay.length > 0 && doneForDay === itemsForDay.length;
                return (
                  <button
                    key={dayNum}
                    onClick={() => setActiveDay(dayNum)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                      activeDay === dayNum
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : dayDone
                        ? 'border border-emerald/40 bg-emerald/10 text-emerald hover:bg-emerald/20'
                        : 'border bg-card text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    {dayDone && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                    <span>
                      Day {dayNum} {dateLabel ? `· ${dateLabel}` : ''}
                    </span>
                    {itemsForDay.length > 0 && !dayDone && (
                      <span className="rounded-full bg-background/20 px-1.5 py-0.5 text-[10px] font-bold">
                        {doneForDay}/{itemsForDay.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="text-muted-foreground">
                Day Est: <strong>{formatCurrency(dayCost)}</strong> · Trip Est:{' '}
                <strong>{formatCurrency(totalTripItineraryCost)}</strong>
              </span>
              {dailyRouteUrl && (
                <Button size="sm" variant="outline" asChild>
                  <a href={dailyRouteUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" /> Daily Route
                  </a>
                </Button>
              )}
            </div>
          </div>

          {/* Pending Suggestions */}
          {isAdmin && suggestions.length > 0 && (
            <Card className="border-sky/40">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Member Place Suggestions ({suggestions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {suggestions.map((sug) => (
                  <div
                    key={sug.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold">{sug.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Suggested for Day {sug.suggested_day} by{' '}
                        {sug.suggester?.full_name || 'Member'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="accent"
                        onClick={() => handleApproveSuggestion(sug, true)}
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleApproveSuggestion(sug, false)}
                      >
                        <X className="h-3.5 w-3.5" /> Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Day Checklist Progress Bar */}
          {!loadingItinerary && dayItems.length > 0 && (
            <Card className="border-border/70">
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex-1 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">
                      Day {activeDay} Checklist ({dayCompletedCount}/{dayItems.length} completed)
                    </span>
                    <span className="font-mono text-muted-foreground">{dayProgressPercent}%</span>
                  </div>
                  <Progress value={dayProgressPercent} className="h-2" />
                </div>
                <Button
                  size="sm"
                  variant={isDayCompleted ? 'accent' : 'outline'}
                  onClick={handleCompleteDay}
                  className="shrink-0 gap-1.5"
                >
                  <CheckCheck className="h-4 w-4" />
                  {isDayCompleted ? `Day ${activeDay} Completed` : `Complete Day ${activeDay}`}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Day Activities with Drag & Drop */}
          {loadingItinerary ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-start gap-3 rounded-xl border bg-card p-4">
                  <Skeleton className="mt-1 h-5 w-5 rounded-md" />
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <Skeleton className="h-5 w-14 rounded-md" />
                      <Skeleton className="h-4 w-44" />
                    </div>
                    <Skeleton className="h-3 w-56" />
                  </div>
                  <Skeleton className="h-8 w-16 rounded-lg" />
                </div>
              ))}
            </div>
          ) : dayItems.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="h-6 w-6" />}
              title={`Nothing planned for Day ${activeDay}`}
              description="Add a custom activity or add places directly from Explore Nearby."
              action={<Button onClick={openAddModal}>Add Activity</Button>}
            />
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={dayItems.map((i) => i.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-3">
                  {dayItems.map((item) => (
                    <SortableActivityCard
                      key={item.id}
                      item={item}
                      completed={Boolean(completedMap[item.id])}
                      locked={Boolean(expensedMap[item.id] && completedMap[item.id])}
                      onToggleComplete={handleToggleItemComplete}
                      onEdit={openEditModal}
                      onDelete={handleDelete}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </>
      )}

      {/* Add / Edit Activity Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? 'Edit Activity' : `Add Activity to Day ${activeDay}`}
            </DialogTitle>
            <DialogDescription>
              Collaborate with your group on timing, locations, and estimated costs.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Activity Title</Label>
              <Input
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                placeholder="Morning Darshan / Beach Sunset"
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Location Name</Label>
                <Input
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="Tirumala Temple"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Start Time</Label>
                <Input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Address (optional)</Label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Full street address for Google Maps route"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Estimated Cost (₹)</Label>
                <Input
                  type="number"
                  value={estimatedCost}
                  onChange={(e) => setEstimatedCost(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Travel Duration (mins)</Label>
                <Input
                  type="number"
                  value={travelDuration}
                  onChange={(e) => setTravelDuration(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Details about the stop..."
              />
            </div>

            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Carry ID proof, book tickets online..."
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? 'Update' : 'Add Activity'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Day Itinerary Costs to Expenses Prompt */}
      <Dialog
        open={expensePromptItems.length > 0 && !expenseModalOpen}
        onOpenChange={(o) => !o && !addingExpenses && setExpensePromptItems([])}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-emerald" /> Add Day {activeDay} Costs to Expenses?
            </DialogTitle>
            <DialogDescription>
              You completed Day {activeDay} with estimated activity costs. Would you like to record
              them in Trip Expenses?
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="divide-y rounded-xl border bg-muted/30">
              {expensePromptItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                  <div className="min-w-0 pr-3">
                    <p className="truncate font-medium">{item.activity}</p>
                    <p className="truncate text-xs text-muted-foreground">{item.location_name}</p>
                  </div>
                  <span className="shrink-0 font-semibold text-foreground">
                    {formatCurrency(Number(item.estimated_cost || 0))}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between rounded-xl border bg-card px-3.5 py-2.5 text-sm">
              <span className="text-muted-foreground">
                Total ({expensePromptItems.length} item{expensePromptItems.length === 1 ? '' : 's'})
              </span>
              <span className="font-bold text-emerald">
                {formatCurrency(
                  expensePromptItems.reduce((sum, i) => sum + Number(i.estimated_cost || 0), 0)
                )}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <Button variant="ghost" size="sm" asChild>
                <Link href={`/expenses?tripId=${selectedTripId}`}>View Expenses</Link>
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setExpensePromptItems([])}
                >
                  Skip
                </Button>
                <Button
                  type="button"
                  onClick={() => openItineraryExpenseForm(expensePromptItems)}
                >
                  Add to Expenses
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Full Add Expense Modal (matching /expenses) */}
      <Dialog
        open={expenseModalOpen}
        onOpenChange={(o) => {
          if (!o && !addingExpenses) {
            setExpenseModalOpen(false);
            setExpensePromptItems([]);
          }
        }}
      >
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Expense</DialogTitle>
            <DialogDescription>
              Split costs accurately across trip members.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveItineraryExpense} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Title</Label>
                <Input
                  placeholder="Hotel stay / Dinner"
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Amount (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="1500"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Paid By</Label>
                <select
                  value={expPaidBy}
                  onChange={(e) => setExpPaidBy(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.profile?.full_name || 'Member'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Split Method</Label>
              <select
                value={expSplitType}
                onChange={(e) => setExpSplitType(e.target.value as SplitType)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="equal">Equally among all members</option>
                <option value="selected">Selected members only</option>
                <option value="percentage">By exact percentage (%)</option>
                <option value="unequal">By exact amount (₹)</option>
              </select>
            </div>

            {expSplitType === 'selected' && (
              <div className="space-y-2 rounded-xl border p-3">
                <Label className="text-xs">Select members involved</Label>
                <div className="flex flex-wrap gap-2">
                  {members.map((m) => {
                    const checked = expSelectedMemberIds.includes(m.user_id);
                    return (
                      <button
                        key={m.user_id}
                        type="button"
                        onClick={() =>
                          setExpSelectedMemberIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== m.user_id)
                              : [...prev, m.user_id]
                          )
                        }
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          checked
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {m.profile?.full_name || 'Member'}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(expSplitType === 'percentage' || expSplitType === 'unequal') && (
              <div className="space-y-2 rounded-xl border p-3">
                <Label className="text-xs">
                  {expSplitType === 'percentage'
                    ? 'Enter percentage per member (sum = 100%)'
                    : 'Enter exact amount per member'}
                </Label>
                {members.map((m) => (
                  <div key={m.user_id} className="flex items-center justify-between gap-3 text-sm">
                    <span>{m.profile?.full_name || 'Member'}</span>
                    <Input
                      type="number"
                      step="0.01"
                      className="h-8 w-28"
                      placeholder={expSplitType === 'percentage' ? '25' : '500'}
                      value={expCustomSplits[m.user_id] || ''}
                      onChange={(e) =>
                        setExpCustomSplits((prev) => ({
                          ...prev,
                          [m.user_id]: e.target.value,
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Description (optional)</Label>
              <Textarea
                placeholder="Notes about this expense..."
                value={expDescription}
                onChange={(e) => setExpDescription(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Receipt / Bill Attachment (optional)</Label>
              <Input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setExpReceiptFile(e.target.files?.[0] ?? null)}
              />
              {expReceiptFile && expReceiptPreviewUrl && (
                <div className="relative overflow-hidden rounded-xl border bg-muted/30 p-2.5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="truncate font-medium">{expReceiptFile.name}</span>
                    <button
                      type="button"
                      onClick={() => setExpReceiptFile(null)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                  {expReceiptFile.type === 'application/pdf' ? (
                    <div className="flex items-center gap-2 rounded-lg border bg-background p-3 text-xs text-muted-foreground">
                      <FileText className="h-5 w-5 shrink-0 text-sky-500" />
                      <span>
                        PDF bill ready to upload ({Math.max(1, Math.round(expReceiptFile.size / 1024))} KB)
                      </span>
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={expReceiptPreviewUrl}
                      alt="Bill preview"
                      className="max-h-48 w-full rounded-lg bg-background object-contain"
                    />
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setExpenseModalOpen(false);
                  setExpensePromptItems([]);
                }}
                disabled={addingExpenses}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={addingExpenses}>
                {addingExpenses && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Expense
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
