'use client';

import React, { useState } from 'react';
import { Calculator, Percent, Users, Fuel, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ExpenseCalculatorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ExpenseCalculatorDialog({ open, onOpenChange }: ExpenseCalculatorDialogProps) {
  // 1. Standard Calculator
  const [display, setDisplay] = useState('0');
  const [prevVal, setPrevVal] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [resetNext, setResetNext] = useState(false);

  // 2. GST Calculator
  const [gstAmount, setGstAmount] = useState('1000');
  const [gstRate, setGstRate] = useState(18);
  const [gstMode, setGstMode] = useState<'exclusive' | 'inclusive'>('exclusive');

  // 3. Tip & Split Calculator
  const [billAmount, setBillAmount] = useState('1200');
  const [tipPercent, setTipPercent] = useState('10');
  const [splitPeople, setSplitPeople] = useState('4');

  // 4. Fuel Cost Calculator
  const [distanceKm, setDistanceKm] = useState('250');
  const [mileage, setMileage] = useState('18');
  const [fuelPrice, setFuelPrice] = useState('102');
  const [fuelPassengers, setFuelPassengers] = useState('4');

  const handleDigit = (d: string) => {
    if (resetNext || display === '0') {
      setDisplay(d === '.' ? '0.' : d);
      setResetNext(false);
    } else {
      if (d === '.' && display.includes('.')) return;
      setDisplay(display + d);
    }
  };

  const compute = (a: number, b: number, operator: string) => {
    switch (operator) {
      case '+':
        return a + b;
      case '-':
        return a - b;
      case '×':
        return a * b;
      case '÷':
        return b === 0 ? 0 : a / b;
      default:
        return b;
    }
  };

  const handleOperator = (nextOp: string) => {
    const current = parseFloat(display) || 0;
    if (prevVal !== null && op && !resetNext) {
      const res = compute(prevVal, current, op);
      setDisplay(String(Math.round(res * 10000) / 10000));
      setPrevVal(res);
    } else {
      setPrevVal(current);
    }
    setOp(nextOp);
    setResetNext(true);
  };

  const handleEquals = () => {
    if (prevVal === null || !op) return;
    const current = parseFloat(display) || 0;
    const res = compute(prevVal, current, op);
    setDisplay(String(Math.round(res * 10000) / 10000));
    setPrevVal(null);
    setOp(null);
    setResetNext(true);
  };

  const handlePercent = () => {
    const current = parseFloat(display) || 0;
    setDisplay(String(current / 100));
    setResetNext(true);
  };

  const copyValue = (val: number) => {
    const rounded = Math.round(val * 100) / 100;
    navigator.clipboard.writeText(String(rounded));
    toast.success(`Copied ${formatCurrency(rounded)}`);
  };

  // GST math
  const gstInputNum = parseFloat(gstAmount) || 0;
  const baseAmt =
    gstMode === 'exclusive' ? gstInputNum : gstInputNum / (1 + gstRate / 100);
  const totalGst =
    gstMode === 'exclusive' ? (gstInputNum * gstRate) / 100 : gstInputNum - baseAmt;
  const finalGstTotal = gstMode === 'exclusive' ? gstInputNum + totalGst : gstInputNum;

  // Tip & Split math
  const billNum = parseFloat(billAmount) || 0;
  const tipNum = (billNum * (parseFloat(tipPercent) || 0)) / 100;
  const billTotal = billNum + tipNum;
  const peopleNum = Math.max(1, parseInt(splitPeople, 10) || 1);

  // Fuel math
  const distNum = parseFloat(distanceKm) || 0;
  const milNum = Math.max(0.1, parseFloat(mileage) || 1);
  const priceNum = parseFloat(fuelPrice) || 0;
  const passNum = Math.max(1, parseInt(fuelPassengers, 10) || 1);
  const litersNeeded = distNum / milNum;
  const totalFuelCost = litersNeeded * priceNum;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-sky" /> Travel Calculators
          </DialogTitle>
          <DialogDescription>
            Quick arithmetic, GST, tip &amp; bill split, and fuel cost calculators.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="standard">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="standard" className="text-xs">
              Calc
            </TabsTrigger>
            <TabsTrigger value="gst" className="text-xs">
              GST
            </TabsTrigger>
            <TabsTrigger value="tip" className="text-xs">
              Tip/Split
            </TabsTrigger>
            <TabsTrigger value="fuel" className="text-xs">
              Fuel
            </TabsTrigger>
          </TabsList>

          {/* Standard Calculator */}
          <TabsContent value="standard" className="space-y-3 pt-2">
            <div className="flex items-center justify-between rounded-xl border bg-muted/40 px-4 py-3">
              <span className="text-xs text-muted-foreground">{op ? `${prevVal ?? ''} ${op}` : ''}</span>
              <span className="font-mono text-2xl font-bold tracking-tight">{display}</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {['C', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+'].map(
                (btn) => (
                  <Button
                    key={btn}
                    type="button"
                    variant={['÷', '×', '-', '+'].includes(btn) ? 'secondary' : 'outline'}
                    className="h-11 font-mono text-base font-semibold"
                    onClick={() => {
                      if (btn === 'C') {
                        setDisplay('0');
                        setPrevVal(null);
                        setOp(null);
                      } else if (btn === '⌫') {
                        setDisplay((d) => (d.length > 1 ? d.slice(0, -1) : '0'));
                      } else if (btn === '%') {
                        handlePercent();
                      } else if (['÷', '×', '-', '+'].includes(btn)) {
                        handleOperator(btn);
                      } else {
                        handleDigit(btn);
                      }
                    }}
                  >
                    {btn}
                  </Button>
                )
              )}
              <Button
                type="button"
                variant="outline"
                className="col-span-2 h-11 font-mono text-base font-semibold"
                onClick={() => handleDigit('0')}
              >
                0
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 font-mono text-base font-semibold"
                onClick={() => handleDigit('.')}
              >
                .
              </Button>
              <Button
                type="button"
                className="h-11 font-mono text-base font-semibold"
                onClick={handleEquals}
              >
                =
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full text-xs"
              onClick={() => copyValue(parseFloat(display) || 0)}
            >
              <Copy className="h-3.5 w-3.5" /> Copy Result
            </Button>
          </TabsContent>

          {/* GST Calculator */}
          <TabsContent value="gst" className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Amount (₹)</Label>
              <Input
                type="number"
                value={gstAmount}
                onChange={(e) => setGstAmount(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">GST Slab (%)</Label>
              <div className="flex gap-2">
                {[5, 12, 18, 28].map((rate) => (
                  <Button
                    key={rate}
                    type="button"
                    size="sm"
                    variant={gstRate === rate ? 'default' : 'outline'}
                    onClick={() => setGstRate(rate)}
                    className="flex-1"
                  >
                    {rate}%
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={gstMode === 'exclusive' ? 'secondary' : 'outline'}
                onClick={() => setGstMode('exclusive')}
                className="flex-1 text-xs"
              >
                Exclusive (+GST)
              </Button>
              <Button
                type="button"
                size="sm"
                variant={gstMode === 'inclusive' ? 'secondary' : 'outline'}
                onClick={() => setGstMode('inclusive')}
                className="flex-1 text-xs"
              >
                Inclusive (Extract)
              </Button>
            </div>

            <div className="space-y-2 rounded-xl border bg-muted/40 p-3.5 text-sm">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Base Amount</span>
                <span>{formatCurrency(baseAmt)}</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>CGST ({gstRate / 2}%) + SGST ({gstRate / 2}%)</span>
                <span>{formatCurrency(totalGst)}</span>
              </div>
              <div className="flex items-center justify-between border-t pt-2 font-bold">
                <span className="flex items-center gap-1.5">
                  <Percent className="h-4 w-4 text-emerald" /> Final Total
                </span>
                <span>{formatCurrency(finalGstTotal)}</span>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => copyValue(finalGstTotal)}
            >
              <Copy className="h-3.5 w-3.5" /> Copy Final Total
            </Button>
          </TabsContent>

          {/* Tip & Quick Split Calculator */}
          <TabsContent value="tip" className="space-y-4 pt-2">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Bill (₹)</Label>
                <Input
                  type="number"
                  value={billAmount}
                  onChange={(e) => setBillAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tip (%)</Label>
                <Input
                  type="number"
                  value={tipPercent}
                  onChange={(e) => setTipPercent(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">People</Label>
                <Input
                  type="number"
                  min={1}
                  value={splitPeople}
                  onChange={(e) => setSplitPeople(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border bg-muted/40 p-3.5 text-sm">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Tip Amount</span>
                <span>{formatCurrency(tipNum)}</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Total Bill + Tip</span>
                <span>{formatCurrency(billTotal)}</span>
              </div>
              <div className="flex items-center justify-between border-t pt-2 font-bold">
                <span className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-sky" /> Per Person
                </span>
                <span className="text-emerald">{formatCurrency(billTotal / peopleNum)}</span>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => copyValue(billTotal / peopleNum)}
            >
              <Copy className="h-3.5 w-3.5" /> Copy Per-Person Share
            </Button>
          </TabsContent>

          {/* Fuel Cost Calculator */}
          <TabsContent value="fuel" className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Distance (km)</Label>
                <Input
                  type="number"
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Mileage (km/L)</Label>
                <Input
                  type="number"
                  value={mileage}
                  onChange={(e) => setMileage(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Fuel Price (₹/L)</Label>
                <Input
                  type="number"
                  value={fuelPrice}
                  onChange={(e) => setFuelPrice(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Passengers</Label>
                <Input
                  type="number"
                  min={1}
                  value={fuelPassengers}
                  onChange={(e) => setFuelPassengers(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border bg-muted/40 p-3.5 text-sm">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Fuel Needed</span>
                <span>{litersNeeded.toFixed(1)} L</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Total Fuel Cost</span>
                <span>{formatCurrency(totalFuelCost)}</span>
              </div>
              <div className="flex items-center justify-between border-t pt-2 font-bold">
                <span className="flex items-center gap-1.5">
                  <Fuel className="h-4 w-4 text-amber-500" /> Per Person
                </span>
                <span className="text-emerald">{formatCurrency(totalFuelCost / passNum)}</span>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => copyValue(totalFuelCost)}
            >
              <Copy className="h-3.5 w-3.5" /> Copy Total Fuel Cost
            </Button>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
