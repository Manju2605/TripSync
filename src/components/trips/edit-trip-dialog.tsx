'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Upload, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Trip } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface EditTripDialogProps {
  trip: Trip | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: () => void;
}

export function EditTripDialog({ trip, open, onOpenChange, onUpdated }: EditTripDialogProps) {
  const [name, setName] = useState('');
  const [startingLocation, setStartingLocation] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [estimatedBudget, setEstimatedBudget] = useState('0');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (trip) {
      setName(trip.name || '');
      setStartingLocation(trip.starting_location || '');
      setDestination(trip.destination || '');
      setStartDate(trip.start_date || '');
      setEndDate(trip.end_date || '');
      setEstimatedBudget(String(trip.estimated_budget ?? 0));
      setDescription(trip.description || '');
      setCoverUrl(trip.cover_image_url || null);
      setCoverFile(null);
    }
  }, [trip]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trip || !name.trim()) return;
    if (endDate < startDate) {
      toast.error('End date must be on or after start date.');
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      let nextCoverUrl = coverUrl;

      if (coverFile) {
        const ext = coverFile.name.split('.').pop();
        const path = `${trip.created_by}/${trip.id}-${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('trip-covers')
          .upload(path, coverFile, { upsert: true });
        if (upErr) {
          toast.error(`Image upload failed: ${upErr.message}`);
          return;
        }
        nextCoverUrl = supabase.storage.from('trip-covers').getPublicUrl(path).data.publicUrl;
      }

      const { error } = await supabase
        .from('trips')
        .update({
          name: name.trim(),
          starting_location: startingLocation.trim(),
          destination: destination.trim(),
          start_date: startDate,
          end_date: endDate,
          estimated_budget: parseFloat(estimatedBudget) || 0,
          description: description.trim() || null,
          cover_image_url: nextCoverUrl,
          updated_at: new Date().toISOString(),
        })
        .eq('id', trip.id);

      if (error) {
        toast.error(error.message);
        return;
      }

      toast.success('Trip updated!');
      onOpenChange(false);
      onUpdated();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Trip</DialogTitle>
          <DialogDescription>
            Update trip name, cover image, dates, or budget.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Trip Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Starting Location</Label>
              <Input
                value={startingLocation}
                onChange={(e) => setStartingLocation(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Destination</Label>
              <Input
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Start Date</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>End Date</Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Budget (₹)</Label>
              <Input
                type="number"
                value={estimatedBudget}
                onChange={(e) => setEstimatedBudget(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Cover Image</Label>
            {coverUrl && !coverFile && (
              <div className="relative h-28 overflow-hidden rounded-xl border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={coverUrl} alt="Current cover" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setCoverUrl(null)}
                  className="absolute right-2 top-2 rounded-lg bg-black/60 p-1.5 text-white hover:bg-black/80"
                  title="Remove cover image"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-xs text-muted-foreground hover:bg-muted/50">
              <Upload className="h-4 w-4" />
              <span>{coverFile ? coverFile.name : 'Upload new cover image'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <Label>Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Trip notes..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
