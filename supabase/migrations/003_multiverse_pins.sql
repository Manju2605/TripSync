-- ============================================================================
-- TripSync Multiverse (Experimental Phase 3): Shared Destination Pins
-- Additive, reversible migration. Does not modify any existing production table.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.multiverse_pins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  destination_name TEXT,
  category TEXT NOT NULL DEFAULT 'spot'
    CHECK (category IN ('spot', 'stay', 'food', 'viewpoint', 'activity')),
  lat DOUBLE PRECISION NOT NULL CHECK (lat >= -90 AND lat <= 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng >= -180 AND lng <= 180),
  color TEXT NOT NULL DEFAULT '#22d3ee',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_multiverse_pins_trip_created
  ON public.multiverse_pins(trip_id, created_at DESC);

ALTER TABLE public.multiverse_pins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view multiverse pins" ON public.multiverse_pins;
CREATE POLICY "Trip members can view multiverse pins"
  ON public.multiverse_pins
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id, auth.uid()));

DROP POLICY IF EXISTS "Trip members can create multiverse pins" ON public.multiverse_pins;
CREATE POLICY "Trip members can create multiverse pins"
  ON public.multiverse_pins
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.is_trip_member(trip_id, auth.uid())
  );

DROP POLICY IF EXISTS "Creators or trip admins can update multiverse pins" ON public.multiverse_pins;
CREATE POLICY "Creators or trip admins can update multiverse pins"
  ON public.multiverse_pins
  FOR UPDATE TO authenticated
  USING (
    public.is_trip_member(trip_id, auth.uid())
    AND (
      created_by = auth.uid()
      OR public.is_trip_admin(trip_id, auth.uid())
    )
  )
  WITH CHECK (
    public.is_trip_member(trip_id, auth.uid())
    AND (
      created_by = auth.uid()
      OR public.is_trip_admin(trip_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "Creators or trip admins can delete multiverse pins" ON public.multiverse_pins;
CREATE POLICY "Creators or trip admins can delete multiverse pins"
  ON public.multiverse_pins
  FOR DELETE TO authenticated
  USING (
    public.is_trip_member(trip_id, auth.uid())
    AND (
      created_by = auth.uid()
      OR public.is_trip_admin(trip_id, auth.uid())
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'multiverse_pins'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.multiverse_pins;
  END IF;
END
$$;

-- ============================================================================
-- ROLLBACK (if removing the experimental Multiverse pins table):
--   ALTER PUBLICATION supabase_realtime DROP TABLE IF EXISTS public.multiverse_pins;
--   DROP TABLE IF EXISTS public.multiverse_pins;
-- ============================================================================
