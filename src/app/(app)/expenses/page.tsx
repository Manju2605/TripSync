'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { format, parseISO } from 'date-fns';
import {
  Wallet,
  Plus,
  Search,
  Download,
  FileText,
  Pencil,
  Trash2,
  CheckCircle2,
  ArrowRight,
  Receipt,
  Loader2,
  Calculator,
  Eye,
  ExternalLink,
  X,
  Camera,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { CATEGORY_COLORS, EXPENSE_CATEGORIES } from '@/constants';
import {
  calculateEqualSplits,
  computeTripBalancesAndSettlements,
  type OptimizedTransfer,
} from '@/lib/settlement';
import { sendNotifications } from '@/lib/notifications';
import { formatCurrency, getInitials } from '@/lib/utils';
import { captureOrPickImage } from '@/lib/native/camera';
import { isNativeApp } from '@/lib/native/platform';
import { triggerHaptic } from '@/lib/native/haptics';
import type {
  Expense,
  ExpenseCategory,
  SettlementPayment,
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
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ExpenseCalculatorDialog } from '@/components/expenses/expense-calculator-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export default function ExpensesPage() {
  const { user, profile } = useAuth();
  const searchParams = useSearchParams();
  const initialTripId = searchParams.get('tripId') || '';

  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState(initialTripId);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [payments, setPayments] = useState<SettlementPayment[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [memberFilter, setMemberFilter] = useState<string>('ALL');

  // Calculator & Modals
  const [calcOpen, setCalcOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(searchParams.get('add') === '1');
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Food');
  const [paidBy, setPaidBy] = useState('');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [customSplits, setCustomSplits] = useState<Record<string, string>>({});
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [viewReceiptExp, setViewReceiptExp] = useState<Expense | null>(null);
  const [viewReceiptSignedUrl, setViewReceiptSignedUrl] = useState<string | null>(null);
  const [loadingReceiptUrl, setLoadingReceiptUrl] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!receiptFile) {
      setReceiptPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(receiptFile);
    setReceiptPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [receiptFile]);

  const openReceiptPreview = async (exp: Expense) => {
    if (!exp.receipt_url) return;
    setViewReceiptExp(exp);
    setViewReceiptSignedUrl(null);
    setLoadingReceiptUrl(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.storage
        .from('receipts')
        .createSignedUrl(exp.receipt_url, 300);
      if (!error && data?.signedUrl) {
        setViewReceiptSignedUrl(data.signedUrl);
      } else {
        const { data: pub } = supabase.storage.from('receipts').getPublicUrl(exp.receipt_url);
        setViewReceiptSignedUrl(pub?.publicUrl || null);
      }
    } finally {
      setLoadingReceiptUrl(false);
    }
  };

  // Delete & Settle Modals
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [settleTarget, setSettleTarget] = useState<OptimizedTransfer | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState('UPI');
  const [settling, setSettling] = useState(false);

  const loadTrips = useCallback(async () => {
    if (!user || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = createClient();
    const { data: memRows } = await supabase
      .from('trip_members')
      .select('trip_id')
      .eq('user_id', user.id)
      .eq('status', 'active');

    const ids = (memRows || []).map((r) => r.trip_id);
    if (ids.length === 0) {
      setTrips([]);
      setLoading(false);
      return;
    }

    const { data: tripsData } = await supabase
      .from('trips')
      .select('*')
      .in('id', ids)
      .order('start_date', { ascending: false });

    const list = (tripsData || []) as Trip[];
    setTrips(list);
    if (!selectedTripId && list.length > 0) {
      setSelectedTripId(list[0].id);
    }
  }, [user, selectedTripId]);

  const loadTripExpenses = useCallback(async () => {
    if (!selectedTripId || !isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const supabase = createClient();
      const [{ data: memData }, { data: expData }, { data: payData }] = await Promise.all([
        supabase
          .from('trip_members')
          .select('*, profile:profiles(*)')
          .eq('trip_id', selectedTripId)
          .eq('status', 'active'),
        supabase
          .from('expenses')
          .select('*, payer:profiles!expenses_paid_by_fkey(*), splits:expense_splits(*)')
          .eq('trip_id', selectedTripId)
          .order('expense_date', { ascending: false }),
        supabase
          .from('settlement_payments')
          .select(
            '*, from_user:profiles!settlement_payments_from_user_id_fkey(*), to_user:profiles!settlement_payments_to_user_id_fkey(*)'
          )
          .eq('trip_id', selectedTripId)
          .order('paid_at', { ascending: false }),
      ]);

      const activeMem = (memData || []) as TripMember[];
      setMembers(activeMem);
      setExpenses((expData || []) as Expense[]);
      setPayments((payData || []) as SettlementPayment[]);

      if (!paidBy && user) {
        setPaidBy(user.id);
      }
      if (selectedMemberIds.length === 0 && activeMem.length > 0) {
        setSelectedMemberIds(activeMem.map((m) => m.user_id));
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTripId, user, paidBy, selectedMemberIds.length]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  useEffect(() => {
    loadTripExpenses();
  }, [loadTripExpenses]);

  const currentTrip = trips.find((t) => t.id === selectedTripId);

  const { totalExpenditure, balances, transfers } = useMemo(
    () => computeTripBalancesAndSettlements(members, expenses, payments),
    [members, expenses, payments]
  );

  const myBalance = balances.find((b) => b.userId === user?.id);

  // Analytics data
  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of expenses) {
      map.set(exp.category, (map.get(exp.category) || 0) + Number(exp.amount));
    }
    return Array.from(map.entries()).map(([name, value]) => ({
      name,
      value: Math.round(value * 100) / 100,
      color: CATEGORY_COLORS[name as ExpenseCategory] || '#64748B',
    }));
  }, [expenses]);

  const dailyData = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of expenses) {
      const day = format(parseISO(exp.expense_date), 'MMM d');
      map.set(day, (map.get(day) || 0) + Number(exp.amount));
    }
    return Array.from(map.entries())
      .map(([date, amount]) => ({ date, amount }))
      .reverse();
  }, [expenses]);

  const openAddModal = () => {
    setEditingExpense(null);
    setTitle('');
    setAmount('');
    setCategory('Food');
    setPaidBy(user?.id || members[0]?.user_id || '');
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setDescription('');
    setSplitType('equal');
    setSelectedMemberIds(members.map((m) => m.user_id));
    setCustomSplits({});
    setReceiptFile(null);
    setModalOpen(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setTitle(exp.title);
    setAmount(String(exp.amount));
    setCategory(exp.category);
    setPaidBy(exp.paid_by);
    setExpenseDate(exp.expense_date);
    setDescription(exp.description || '');
    setSplitType(exp.split_type);
    const splitUsers = (exp.splits || []).map((s) => s.user_id);
    setSelectedMemberIds(splitUsers.length > 0 ? splitUsers : members.map((m) => m.user_id));
    const map: Record<string, string> = {};
    for (const s of exp.splits || []) {
      map[s.user_id] = exp.split_type === 'percentage' ? String(s.percentage ?? 0) : String(s.amount);
    }
    setCustomSplits(map);
    setReceiptFile(null);
    setModalOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTripId) return;

    const numAmount = parseFloat(amount);
    if (!title.trim() || !Number.isFinite(numAmount) || numAmount <= 0) {
      toast.error('Please enter a valid title and amount.');
      return;
    }

    // Compute splits
    const splitsPayload: Array<{ user_id: string; amount: number; percentage: number | null }> = [];
    const activeIds = members.map((m) => m.user_id);

    if (splitType === 'equal') {
      const equalMap = calculateEqualSplits(numAmount, activeIds);
      for (const uid of activeIds) {
        splitsPayload.push({ user_id: uid, amount: equalMap[uid], percentage: null });
      }
    } else if (splitType === 'selected') {
      if (selectedMemberIds.length === 0) {
        toast.error('Select at least one member to split with.');
        return;
      }
      const equalMap = calculateEqualSplits(numAmount, selectedMemberIds);
      for (const uid of selectedMemberIds) {
        splitsPayload.push({ user_id: uid, amount: equalMap[uid], percentage: null });
      }
    } else if (splitType === 'percentage') {
      let pctSum = 0;
      for (const uid of activeIds) {
        const pct = parseFloat(customSplits[uid] || '0');
        pctSum += pct;
        if (pct > 0) {
          splitsPayload.push({
            user_id: uid,
            amount: Math.round(numAmount * (pct / 100) * 100) / 100,
            percentage: pct,
          });
        }
      }
      if (Math.abs(pctSum - 100) > 0.1) {
        toast.error(`Percentages must sum to 100% (currently ${pctSum.toFixed(1)}%).`);
        return;
      }
    } else {
      // custom / unequal
      let amtSum = 0;
      for (const uid of activeIds) {
        const val = parseFloat(customSplits[uid] || '0');
        amtSum += val;
        if (val > 0) {
          splitsPayload.push({ user_id: uid, amount: Math.round(val * 100) / 100, percentage: null });
        }
      }
      if (Math.abs(amtSum - numAmount) > 0.5) {
        toast.error(
          `Custom split amounts (${formatCurrency(amtSum)}) must equal total (${formatCurrency(
            numAmount
          )}).`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const supabase = createClient();
      let receiptUrl = editingExpense?.receipt_url ?? null;

      if (receiptFile) {
        const path = `${selectedTripId}/${Date.now()}-${receiptFile.name}`;
        const { error: upErr } = await supabase.storage
          .from('receipts')
          .upload(path, receiptFile, { upsert: true });
        if (upErr) {
          toast.error(`Bill upload failed: ${upErr.message}`);
        } else {
          receiptUrl = path;
        }
      }

      let expenseId = editingExpense?.id;
      if (editingExpense) {
        const { error } = await supabase
          .from('expenses')
          .update({
            title: title.trim(),
            amount: numAmount,
            category,
            paid_by: paidBy,
            expense_date: expenseDate,
            description: description.trim() || null,
            split_type: splitType,
            receipt_url: receiptUrl,
            updated_at: new Date().toISOString(),
          })
          .eq('id', editingExpense.id);
        if (error) {
          toast.error(error.message);
          return;
        }
        await supabase.from('expense_splits').delete().eq('expense_id', editingExpense.id);
      } else {
        const { data: inserted, error } = await supabase
          .from('expenses')
          .insert({
            trip_id: selectedTripId,
            title: title.trim(),
            amount: numAmount,
            category,
            paid_by: paidBy,
            expense_date: expenseDate,
            description: description.trim() || null,
            split_type: splitType,
            receipt_url: receiptUrl,
            created_by: user.id,
          })
          .select()
          .single();
        if (error) {
          toast.error(error.message);
          return;
        }
        expenseId = inserted.id;

        // Notify other members
        await sendNotifications({
          userIds: activeIds.filter((id) => id !== user.id),
          tripId: selectedTripId,
          type: 'expense_added',
          title: 'New Expense Added',
          message: `${profile?.full_name || 'A member'} added "${title}" (${formatCurrency(
            numAmount
          )}).`,
          link: `/expenses?tripId=${selectedTripId}`,
        });
      }

      if (expenseId && splitsPayload.length > 0) {
        await supabase.from('expense_splits').insert(
          splitsPayload.map((s) => ({
            expense_id: expenseId,
            ...s,
          }))
        );
      }

      toast.success(editingExpense ? 'Expense updated!' : 'Expense added!');
      setModalOpen(false);
      loadTripExpenses();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExpense = async () => {
    if (!deleteTarget) return;
    const supabase = createClient();
    const { error } = await supabase.from('expenses').delete().eq('id', deleteTarget.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Expense deleted.');
    setDeleteTarget(null);
    loadTripExpenses();
  };

  const handleRecordSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget || !user || !selectedTripId) return;
    const amt = parseFloat(settleAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter a valid settlement amount.');
      return;
    }
    setSettling(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from('settlement_payments').insert({
        trip_id: selectedTripId,
        from_user_id: settleTarget.fromUserId,
        to_user_id: settleTarget.toUserId,
        amount: amt,
        payment_method: settleMethod,
        recorded_by: user.id,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      await sendNotifications({
        userIds: [settleTarget.fromUserId, settleTarget.toUserId].filter((id) => id !== user.id),
        tripId: selectedTripId,
        type: 'settlement_completed',
        title: 'Settlement Recorded',
        message: `${settleTarget.fromProfile?.full_name || 'Member'} paid ${formatCurrency(
          amt
        )} to ${settleTarget.toProfile?.full_name || 'Member'}.`,
        link: `/expenses?tripId=${selectedTripId}`,
      });
      toast.success('Settlement payment recorded!');
      setSettleTarget(null);
      loadTripExpenses();
    } finally {
      setSettling(false);
    }
  };

  const exportCSV = () => {
    const rows = [
      ['Date', 'Title', 'Category', 'Paid By', 'Amount', 'Split Type', 'Description'],
      ...expenses.map((e) => [
        e.expense_date,
        `"${e.title.replace(/"/g, '""')}"`,
        e.category,
        `"${e.payer?.full_name || 'Member'}"`,
        String(e.amount),
        e.split_type,
        `"${(e.description || '').replace(/"/g, '""')}"`,
      ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentTrip?.name || 'tripsync'}-expenses.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(`TripSync Expense Report — ${currentTrip?.name || 'Trip'}`, 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Total Expenditure: ${formatCurrency(totalExpenditure)} | Generated: ${format(
        new Date(),
        'PPP'
      )}`,
      14,
      25
    );

    autoTable(doc, {
      startY: 32,
      head: [['Date', 'Title', 'Category', 'Paid By', 'Amount']],
      body: expenses.map((e) => [
        e.expense_date,
        e.title,
        e.category,
        e.payer?.full_name || 'Member',
        formatCurrency(Number(e.amount)),
      ]),
    });

    doc.save(`${currentTrip?.name || 'tripsync'}-expenses.pdf`);
  };

  const filteredExpenses = expenses.filter((e) => {
    const matchesSearch = e.title.toLowerCase().includes(search.toLowerCase());
    const matchesCat = categoryFilter === 'ALL' || e.category === categoryFilter;
    const matchesMem = memberFilter === 'ALL' || e.paid_by === memberFilter;
    return matchesSearch && matchesCat && matchesMem;
  });

  const budgetPct =
    currentTrip && currentTrip.estimated_budget > 0
      ? Math.round((totalExpenditure / currentTrip.estimated_budget) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header & Trip Selector */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Expense Tracker</h1>
          <p className="text-sm text-muted-foreground">
            Split expenses flexibly, optimize settlements, and analyze trip spending.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {trips.length > 0 && (
            <select
              value={selectedTripId}
              onChange={(e) => setSelectedTripId(e.target.value)}
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm font-medium"
            >
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <Button variant="outline" size="sm" onClick={exportCSV} disabled={expenses.length === 0}>
            <Download className="h-4 w-4" /> CSV
          </Button>
          <Button variant="outline" size="sm" onClick={exportPDF} disabled={expenses.length === 0}>
            <FileText className="h-4 w-4" /> PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCalcOpen(true)}>
            <Calculator className="h-4 w-4" /> Calculator
          </Button>
          <Button onClick={openAddModal} disabled={!selectedTripId}>
            <Plus className="h-4 w-4" /> Add Expense
          </Button>
        </div>
      </div>

      {!selectedTripId ? (
        <EmptyState
          icon={<Wallet className="h-6 w-6" />}
          title="No trips available"
          description="Create or join a trip first to start tracking shared expenses."
        />
      ) : (
        <>
          {/* Summary KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-muted-foreground">Total Expenditure</p>
                <p className="mt-1.5 text-2xl font-bold">{formatCurrency(totalExpenditure)}</p>
                <div className="mt-3 space-y-1">
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Budget ({formatCurrency(currentTrip?.estimated_budget || 0)})</span>
                    <span>{budgetPct}%</span>
                  </div>
                  <Progress value={budgetPct} />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-muted-foreground">Your Contribution</p>
                <p className="mt-1.5 text-2xl font-bold">
                  {formatCurrency(myBalance?.totalPaid ?? 0)}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  Your share: {formatCurrency(myBalance?.totalShare ?? 0)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-muted-foreground">You Owe</p>
                <p className="mt-1.5 text-2xl font-bold text-destructive">
                  {formatCurrency(
                    myBalance && myBalance.netBalance < 0 ? Math.abs(myBalance.netBalance) : 0
                  )}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-muted-foreground">Owed to You</p>
                <p className="mt-1.5 text-2xl font-bold text-accent">
                  {formatCurrency(
                    myBalance && myBalance.netBalance > 0 ? myBalance.netBalance : 0
                  )}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Main Tabs: Expenses, Settlements, Analytics */}
          <Tabs defaultValue="expenses">
            <TabsList>
              <TabsTrigger value="expenses">Expenses ({expenses.length})</TabsTrigger>
              <TabsTrigger value="settlements">
                Settlements ({transfers.length})
              </TabsTrigger>
              <TabsTrigger value="analytics">Analytics</TabsTrigger>
            </TabsList>

            <TabsContent value="expenses" className="space-y-4">
              {/* Filters */}
              <div className="flex flex-wrap gap-3">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search expenses..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="ALL">All Categories</option>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={memberFilter}
                  onChange={(e) => setMemberFilter(e.target.value)}
                  className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="ALL">Paid by Anyone</option>
                  {members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.profile?.full_name || 'Member'}
                    </option>
                  ))}
                </select>
              </div>

              {loading ? (
                <Card className="p-5">
                  <div className="space-y-3">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="flex items-center justify-between gap-4 rounded-xl border p-3.5">
                        <div className="flex items-center gap-3">
                          <Skeleton className="h-9 w-9 rounded-full shrink-0" />
                          <div className="space-y-2">
                            <Skeleton className="h-4 w-40" />
                            <Skeleton className="h-3 w-28" />
                          </div>
                        </div>
                        <Skeleton className="h-5 w-20" />
                      </div>
                    ))}
                  </div>
                </Card>
              ) : filteredExpenses.length === 0 ? (
                <EmptyState
                  icon={<Receipt className="h-6 w-6" />}
                  title="No expenses recorded"
                  description="Add your first trip expense and let TripSync calculate who owes whom."
                  action={<Button onClick={openAddModal}>Add Expense</Button>}
                />
              ) : (
                <Card>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="p-4">Expense</th>
                          <th className="p-4">Category</th>
                          <th className="p-4">Paid By</th>
                          <th className="p-4">Date</th>
                          <th className="p-4">Amount</th>
                          <th className="p-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {filteredExpenses.map((exp) => (
                          <tr key={exp.id} className="hover:bg-muted/30">
                            <td className="p-4">
                              <p className="font-semibold">{exp.title}</p>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground capitalize">
                                <span>Split: {exp.split_type}</span>
                                {exp.receipt_url && (
                                  <button
                                    type="button"
                                    onClick={() => openReceiptPreview(exp)}
                                    className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-600 hover:bg-sky-500/20 dark:text-sky-400"
                                  >
                                    <Receipt className="h-3 w-3" /> Bill attached
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="p-4">
                              <Badge variant="outline">{exp.category}</Badge>
                            </td>
                            <td className="p-4 text-xs font-medium">
                              {exp.payer?.full_name || 'Member'}
                            </td>
                            <td className="p-4 text-xs text-muted-foreground">
                              {format(parseISO(exp.expense_date), 'MMM d, yyyy')}
                            </td>
                            <td className="p-4 font-bold">{formatCurrency(Number(exp.amount))}</td>
                            <td className="p-4 text-right">
                              <div className="inline-flex gap-1">
                                {exp.receipt_url && (
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    onClick={() => openReceiptPreview(exp)}
                                    title="Preview Bill / Receipt"
                                  >
                                    <Eye className="h-4 w-4 text-sky-500" />
                                  </Button>
                                )}
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => openEditModal(exp)}
                                  title="Edit"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="text-destructive"
                                  onClick={() => setDeleteTarget(exp)}
                                  title="Delete"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="settlements" className="space-y-6">
              <div className="grid gap-6 lg:grid-cols-2">
                {/* Optimized Transfers */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Optimized Settlement Plan</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {transfers.length === 0 ? (
                      <div className="flex flex-col items-center py-8 text-center">
                        <CheckCircle2 className="mb-2 h-8 w-8 text-accent" />
                        <p className="text-sm font-semibold">Everyone is settled up!</p>
                      </div>
                    ) : (
                      transfers.map((tr, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5"
                        >
                          <div className="flex items-center gap-2.5 text-sm">
                            <Avatar className="h-8 w-8">
                              <AvatarImage src={tr.fromProfile?.avatar_url ?? undefined} />
                              <AvatarFallback>
                                {getInitials(tr.fromProfile?.full_name)}
                              </AvatarFallback>
                            </Avatar>
                            <span className="font-semibold">
                              {tr.fromProfile?.full_name || 'Member'}
                            </span>
                            <ArrowRight className="h-4 w-4 text-muted-foreground" />
                            <span className="font-semibold">
                              {tr.toProfile?.full_name || 'Member'}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-bold text-primary dark:text-sky">
                              {formatCurrency(tr.amount)}
                            </span>
                            <Button
                              size="sm"
                              variant="accent"
                              onClick={() => {
                                setSettleTarget(tr);
                                setSettleAmount(String(tr.amount));
                              }}
                            >
                              Mark Paid
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* Member Net Balances */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Member Balances</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {balances.map((b) => (
                      <div
                        key={b.userId}
                        className="flex items-center justify-between rounded-xl border p-3"
                      >
                        <div>
                          <p className="text-sm font-semibold">
                            {b.profile?.full_name || 'Member'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Paid {formatCurrency(b.totalPaid)} · Share{' '}
                            {formatCurrency(b.totalShare)}
                          </p>
                        </div>
                        {Math.abs(b.netBalance) < 0.01 ? (
                          <Badge variant="outline">Settled</Badge>
                        ) : b.netBalance > 0 ? (
                          <Badge variant="accent">
                            Receives {formatCurrency(b.netBalance)}
                          </Badge>
                        ) : (
                          <Badge variant="destructive">
                            Owes {formatCurrency(Math.abs(b.netBalance))}
                          </Badge>
                        )}
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>

              {/* Settlement History */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Settlement Payment History</CardTitle>
                </CardHeader>
                <CardContent>
                  {payments.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">
                      No settlement payments recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y">
                      {payments.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between py-3 text-sm"
                        >
                          <div>
                            <span className="font-semibold">
                              {p.from_user?.full_name || 'Member'}
                            </span>{' '}
                            paid{' '}
                            <span className="font-semibold">
                              {p.to_user?.full_name || 'Member'}
                            </span>
                            <span className="ml-2 text-xs text-muted-foreground">
                              ({p.payment_method || 'Cash'})
                            </span>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-accent">{formatCurrency(Number(p.amount))}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {format(parseISO(p.paid_at), 'MMM d, yyyy')}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="analytics" className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Category-wise Expenditure</CardTitle>
                </CardHeader>
                <CardContent className="h-72">
                  {categoryData.length === 0 ? (
                    <p className="py-20 text-center text-xs text-muted-foreground">No data yet</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={90}
                          label={({ name, value }) => `${name}: ₹${value}`}
                        >
                          {categoryData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Daily Expenditure</CardTitle>
                </CardHeader>
                <CardContent className="h-72">
                  {dailyData.length === 0 ? (
                    <p className="py-20 text-center text-xs text-muted-foreground">No data yet</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dailyData}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="date" fontSize={12} />
                        <YAxis fontSize={12} />
                        <RechartsTooltip />
                        <Bar dataKey="amount" fill="#38BDF8" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}

      {/* Add / Edit Expense Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingExpense ? 'Edit Expense' : 'Add Expense'}</DialogTitle>
            <DialogDescription>
              Split costs accurately across trip members.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveExpense} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Title</Label>
                <Input
                  placeholder="Hotel stay / Dinner"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Amount (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="1500"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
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
                  value={paidBy}
                  onChange={(e) => setPaidBy(e.target.value)}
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
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Split Method</Label>
              <select
                value={splitType}
                onChange={(e) => setSplitType(e.target.value as SplitType)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="equal">Equally among all members</option>
                <option value="selected">Select specific members</option>
                <option value="custom">Custom amounts</option>
                <option value="percentage">Percentage-based (%)</option>
                <option value="unequal">Unequal splitting</option>
              </select>
            </div>

            {splitType === 'selected' && (
              <div className="space-y-2 rounded-xl border p-3">
                <p className="text-xs font-semibold text-muted-foreground">Select members</p>
                {members.map((m) => (
                  <label key={m.user_id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedMemberIds.includes(m.user_id)}
                      onChange={(e) => {
                        setSelectedMemberIds((prev) =>
                          e.target.checked
                            ? [...prev, m.user_id]
                            : prev.filter((id) => id !== m.user_id)
                        );
                      }}
                    />
                    <span>{m.profile?.full_name}</span>
                  </label>
                ))}
              </div>
            )}

            {(splitType === 'custom' || splitType === 'unequal' || splitType === 'percentage') && (
              <div className="space-y-2 rounded-xl border p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  Enter {splitType === 'percentage' ? 'percentage (%)' : 'amount (₹)'} per member
                </p>
                {members.map((m) => (
                  <div key={m.user_id} className="flex items-center justify-between gap-3">
                    <span className="text-sm">{m.profile?.full_name}</span>
                    <Input
                      type="number"
                      step="0.01"
                      className="w-28"
                      placeholder={splitType === 'percentage' ? '0%' : '₹0'}
                      value={customSplits[m.user_id] || ''}
                      onChange={(e) =>
                        setCustomSplits((prev) => ({ ...prev, [m.user_id]: e.target.value }))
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
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Receipt / Bill Attachment (optional)</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="file"
                  accept="image/*,application/pdf"
                  className="flex-1 min-w-[200px]"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                />
                {isNativeApp() && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      const captured = await captureOrPickImage('receipt');
                      if (captured) {
                        setReceiptFile(captured);
                        void triggerHaptic('light');
                      }
                    }}
                  >
                    <Camera className="h-4 w-4" /> Camera
                  </Button>
                )}
              </div>
              {receiptFile && receiptPreviewUrl && (
                <div className="relative overflow-hidden rounded-xl border bg-muted/30 p-2.5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="truncate font-medium">{receiptFile.name}</span>
                    <button
                      type="button"
                      onClick={() => setReceiptFile(null)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                  {receiptFile.type === 'application/pdf' ? (
                    <div className="flex items-center gap-2 rounded-lg border bg-background p-3 text-xs text-muted-foreground">
                      <FileText className="h-5 w-5 text-sky-500 shrink-0" />
                      <span>PDF bill ready to upload ({Math.max(1, Math.round(receiptFile.size / 1024))} KB)</span>
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={receiptPreviewUrl}
                      alt="Bill preview"
                      className="max-h-48 w-full rounded-lg object-contain bg-background"
                    />
                  )}
                </div>
              )}
              {!receiptFile && editingExpense?.receipt_url && (
                <div className="flex items-center justify-between rounded-xl border bg-muted/30 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Receipt className="h-4 w-4 text-sky-500" /> Existing bill attached
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openReceiptPreview(editingExpense)}
                  >
                    <Eye className="h-3.5 w-3.5" /> Preview
                  </Button>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingExpense ? 'Update Expense' : 'Save Expense'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bill / Receipt Preview Dialog */}
      <Dialog
        open={Boolean(viewReceiptExp)}
        onOpenChange={(o) => {
          if (!o) {
            setViewReceiptExp(null);
            setViewReceiptSignedUrl(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-sky-500" />
              {viewReceiptExp?.title || 'Bill Preview'}
            </DialogTitle>
            <DialogDescription>
              {viewReceiptExp
                ? `${formatCurrency(Number(viewReceiptExp.amount))} · ${format(
                    parseISO(viewReceiptExp.expense_date),
                    'MMM d, yyyy'
                  )}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          {loadingReceiptUrl ? (
            <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading bill preview...
            </div>
          ) : !viewReceiptSignedUrl ? (
            <div className="rounded-xl border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
              Unable to load bill preview. Make sure the `receipts` storage bucket exists and is accessible.
            </div>
          ) : viewReceiptExp?.receipt_url?.toLowerCase().endsWith('.pdf') ? (
            <div className="space-y-3">
              <iframe
                src={viewReceiptSignedUrl}
                title="Bill PDF Preview"
                className="h-[420px] w-full rounded-xl border bg-background"
              />
              <div className="flex justify-end">
                <Button asChild size="sm" variant="outline">
                  <a href={viewReceiptSignedUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" /> Open PDF in New Tab
                  </a>
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={viewReceiptSignedUrl}
                alt={`Receipt for ${viewReceiptExp?.title}`}
                className="max-h-[460px] w-full rounded-xl border bg-muted/20 object-contain"
              />
              <div className="flex justify-end">
                <Button asChild size="sm" variant="outline">
                  <a href={viewReceiptSignedUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" /> Open Full Image
                  </a>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Mark Settlement Paid Modal */}
      <Dialog open={Boolean(settleTarget)} onOpenChange={(o) => !o && setSettleTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Settlement Payment</DialogTitle>
            <DialogDescription>
              {settleTarget?.fromProfile?.full_name} → {settleTarget?.toProfile?.full_name}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordSettlement} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Amount Paid (₹) — supports partial payments</Label>
              <Input
                type="number"
                step="0.01"
                value={settleAmount}
                onChange={(e) => setSettleAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <Input
                value={settleMethod}
                onChange={(e) => setSettleMethod(e.target.value)}
                placeholder="UPI / Cash / Bank Transfer"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSettleTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" disabled={settling}>
                {settling && <Loader2 className="h-4 w-4 animate-spin" />}
                Record Payment
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Expense?"
        description={`Delete "${deleteTarget?.title}"? Settlements will automatically recalculate.`}
        confirmLabel="Delete"
        onConfirm={handleDeleteExpense}
      />

      <ExpenseCalculatorDialog open={calcOpen} onOpenChange={setCalcOpen} />
    </div>
  );
}
