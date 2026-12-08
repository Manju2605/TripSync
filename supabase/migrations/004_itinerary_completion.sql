-- Add optional completion tracking for itinerary items
ALTER TABLE public.itinerary_items
ADD COLUMN IF NOT EXISTS is_completed BOOLEAN NOT NULL DEFAULT FALSE;
