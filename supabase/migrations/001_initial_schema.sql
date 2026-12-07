-- ============================================================================
-- TripSync Database Schema (PostgreSQL / Supabase)
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. PROFILES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  avatar_url TEXT,
  phone TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  theme_preference TEXT DEFAULT 'system' CHECK (theme_preference IN ('light', 'dark', 'system')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. TRIPS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  starting_location TEXT NOT NULL,
  starting_lat DOUBLE PRECISION,
  starting_lng DOUBLE PRECISION,
  destination TEXT NOT NULL,
  destination_lat DOUBLE PRECISION,
  destination_lng DOUBLE PRECISION,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  estimated_budget NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (estimated_budget >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  cover_image_url TEXT,
  visibility TEXT NOT NULL DEFAULT 'invite_only' CHECK (visibility IN ('private', 'invite_only')),
  join_code TEXT NOT NULL UNIQUE,
  require_approval BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_trip_dates CHECK (end_date >= start_date)
);

CREATE INDEX idx_trips_join_code ON public.trips(join_code);
CREATE INDEX idx_trips_created_by ON public.trips(created_by);

-- ============================================================================
-- 3. TRIP MEMBERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trip_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'removed')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(trip_id, user_id)
);

CREATE INDEX idx_trip_members_trip_id ON public.trip_members(trip_id);
CREATE INDEX idx_trip_members_user_id ON public.trip_members(user_id);

-- ============================================================================
-- 4. TRIP INVITATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trip_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_email TEXT,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ
);

CREATE INDEX idx_trip_invitations_trip_id ON public.trip_invitations(trip_id);

-- ============================================================================
-- 5. EXPENSES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  category TEXT NOT NULL CHECK (category IN (
    'Accommodation', 'Food', 'Transportation', 'Shopping',
    'Tickets', 'Fuel', 'Entertainment', 'Other'
  )),
  paid_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  description TEXT,
  receipt_url TEXT,
  split_type TEXT NOT NULL DEFAULT 'equal' CHECK (split_type IN (
    'equal', 'custom', 'percentage', 'unequal', 'selected'
  )),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_expenses_trip_id ON public.expenses(trip_id);
CREATE INDEX idx_expenses_paid_by ON public.expenses(paid_by);
CREATE INDEX idx_expenses_date ON public.expenses(expense_date);

-- ============================================================================
-- 6. EXPENSE SPLITS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.expense_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  percentage NUMERIC(5, 2),
  UNIQUE(expense_id, user_id)
);

CREATE INDEX idx_expense_splits_expense_id ON public.expense_splits(expense_id);
CREATE INDEX idx_expense_splits_user_id ON public.expense_splits(user_id);

-- ============================================================================
-- 7. SETTLEMENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  from_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT different_settlement_users CHECK (from_user_id <> to_user_id)
);

CREATE INDEX idx_settlements_trip_id ON public.settlements(trip_id);

-- ============================================================================
-- 8. SETTLEMENT PAYMENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.settlement_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  settlement_id UUID REFERENCES public.settlements(id) ON DELETE SET NULL,
  from_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT DEFAULT 'UPI / Cash',
  notes TEXT,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE
);

CREATE INDEX idx_settlement_payments_trip_id ON public.settlement_payments(trip_id);

-- ============================================================================
-- 9. DOCUMENTS (TRAVEL VAULT)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  mime_type TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'Flight tickets', 'Train tickets', 'Bus tickets', 'Hotel bookings',
    'ID proofs', 'Travel insurance', 'Attraction tickets',
    'Restaurant reservations', 'Other documents'
  )),
  description TEXT,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_documents_trip_id ON public.documents(trip_id);
CREATE INDEX idx_documents_uploaded_by ON public.documents(uploaded_by);

-- ============================================================================
-- 10. LOCATIONS (LIVE LOCATION SHARING)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  accuracy DOUBLE PRECISION,
  is_sharing BOOLEAN NOT NULL DEFAULT FALSE,
  is_sos BOOLEAN NOT NULL DEFAULT FALSE,
  sharing_expires_at TIMESTAMPTZ,
  separation_threshold_meters INTEGER NOT NULL DEFAULT 500,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(trip_id, user_id)
);

CREATE INDEX idx_locations_trip_id ON public.locations(trip_id);

-- ============================================================================
-- 11. LOCATION HISTORY
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.location_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_location_history_trip_user ON public.location_history(trip_id, user_id, recorded_at DESC);

-- ============================================================================
-- 12. ITINERARIES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.itineraries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  day_number INTEGER NOT NULL CHECK (day_number >= 1),
  date DATE,
  title TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(trip_id, day_number)
);

CREATE INDEX idx_itineraries_trip_id ON public.itineraries(trip_id);

-- ============================================================================
-- 13. ITINERARY ITEMS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.itinerary_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  itinerary_id UUID NOT NULL REFERENCES public.itineraries(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  day_number INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  start_time TIME,
  location_name TEXT NOT NULL,
  address TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  place_id TEXT,
  activity TEXT NOT NULL,
  description TEXT,
  estimated_cost NUMERIC(12, 2) DEFAULT 0,
  travel_duration_minutes INTEGER DEFAULT 0,
  notes TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_itinerary_items_trip_day ON public.itinerary_items(trip_id, day_number, sort_order);

-- ============================================================================
-- 14. PLACE SUGGESTIONS (AND SAVED PLACES)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.place_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  suggested_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  place_id TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT,
  category TEXT,
  rating NUMERIC(3, 2),
  photo_reference TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  suggested_day INTEGER DEFAULT 1,
  suggested_time TIME,
  notes TEXT,
  is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'saved')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_place_suggestions_trip_id ON public.place_suggestions(trip_id);

-- ============================================================================
-- 15. NOTIFICATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN (
    'trip_join', 'invitation', 'expense_added', 'payment_request',
    'settlement_completed', 'document_uploaded', 'place_suggested',
    'itinerary_updated', 'member_separated', 'watch_party_started', 'sos_alert'
  )),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_user_read ON public.notifications(user_id, is_read, created_at DESC);

-- ============================================================================
-- 16. MUSIC ROOMS (WATCH PARTY)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.music_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  room_code TEXT NOT NULL UNIQUE,
  host_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_video_id TEXT,
  current_video_title TEXT,
  current_video_thumbnail TEXT,
  playback_status TEXT NOT NULL DEFAULT 'paused' CHECK (playback_status IN ('playing', 'paused', 'buffering')),
  playback_position DOUBLE PRECISION NOT NULL DEFAULT 0,
  playback_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_music_rooms_code ON public.music_rooms(room_code);
CREATE INDEX idx_music_rooms_trip ON public.music_rooms(trip_id);

-- ============================================================================
-- 17. MUSIC ROOM MEMBERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.music_room_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.music_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(room_id, user_id)
);

-- ============================================================================
-- 18. MUSIC QUEUE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.music_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.music_rooms(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  thumbnail_url TEXT,
  duration TEXT,
  added_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  is_played BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_music_queue_room ON public.music_queue(room_id, position);

-- ============================================================================
-- 19. ROOM MESSAGES (WATCH PARTY CHAT)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.room_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.music_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_room_messages_room ON public.room_messages(room_id, created_at ASC);

-- ============================================================================
-- HELPER FUNCTIONS FOR RLS (PREVENT INFINITE RECURSION)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_trip_member(p_trip_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = p_trip_id
      AND user_id = p_user_id
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_trip_admin(p_trip_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = p_trip_id
      AND user_id = p_user_id
      AND status = 'active'
      AND role IN ('owner', 'admin')
  );
$$;

-- ============================================================================
-- TRIGGER: AUTO-CREATE PROFILE ON AUTH SIGNUP
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itineraries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itinerary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.place_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.music_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.music_room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.music_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_messages ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY "Profiles are viewable by authenticated users" ON public.profiles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

-- Trips
CREATE POLICY "Trip members can view trips" ON public.trips
  FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR public.is_trip_member(id, auth.uid()));
CREATE POLICY "Authenticated users can create trips" ON public.trips
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "Trip admins can update trips" ON public.trips
  FOR UPDATE TO authenticated USING (public.is_trip_admin(id, auth.uid()));
CREATE POLICY "Trip owners can delete trips" ON public.trips
  FOR DELETE TO authenticated USING (created_by = auth.uid());

-- Trip Members
CREATE POLICY "Trip members can view members" ON public.trip_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Users can join or admins can add members" ON public.trip_members
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.is_trip_admin(trip_id, auth.uid()));
CREATE POLICY "Trip admins can update members" ON public.trip_members
  FOR UPDATE TO authenticated USING (public.is_trip_admin(trip_id, auth.uid()));
CREATE POLICY "Trip admins or self can remove members" ON public.trip_members
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_trip_admin(trip_id, auth.uid()));

-- Trip Invitations
CREATE POLICY "Members and invitees can view invitations" ON public.trip_invitations
  FOR SELECT TO authenticated
  USING (public.is_trip_member(trip_id, auth.uid()) OR user_id = auth.uid());
CREATE POLICY "Trip admins can create invitations" ON public.trip_invitations
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_admin(trip_id, auth.uid()));
CREATE POLICY "Admins or invitees can update invitations" ON public.trip_invitations
  FOR UPDATE TO authenticated
  USING (public.is_trip_admin(trip_id, auth.uid()) OR user_id = auth.uid());

-- Expenses
CREATE POLICY "Trip members can view expenses" ON public.expenses
  FOR SELECT TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Trip members can add expenses" ON public.expenses
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Creator or admin can update expenses" ON public.expenses
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.is_trip_admin(trip_id, auth.uid()));
CREATE POLICY "Creator or admin can delete expenses" ON public.expenses
  FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.is_trip_admin(trip_id, auth.uid()));

-- Expense Splits
CREATE POLICY "Trip members can view expense splits" ON public.expense_splits
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.expenses e
    WHERE e.id = expense_id AND public.is_trip_member(e.trip_id, auth.uid())
  ));
CREATE POLICY "Trip members can manage expense splits" ON public.expense_splits
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.expenses e
    WHERE e.id = expense_id AND public.is_trip_member(e.trip_id, auth.uid())
  ));

-- Settlements & Payments
CREATE POLICY "Trip members can view settlements" ON public.settlements
  FOR SELECT TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Trip members can manage settlements" ON public.settlements
  FOR ALL TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));

CREATE POLICY "Trip members can view settlement payments" ON public.settlement_payments
  FOR SELECT TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Trip members can record settlement payments" ON public.settlement_payments
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_member(trip_id, auth.uid()));

-- Documents (Private unless is_shared = true or uploaded_by = auth.uid())
CREATE POLICY "Trip members can view shared or own documents" ON public.documents
  FOR SELECT TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR (is_shared = TRUE AND public.is_trip_member(trip_id, auth.uid()))
  );
CREATE POLICY "Trip members can upload documents" ON public.documents
  FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = auth.uid() AND public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Uploader or admin can update documents" ON public.documents
  FOR UPDATE TO authenticated
  USING (uploaded_by = auth.uid() OR public.is_trip_admin(trip_id, auth.uid()));
CREATE POLICY "Uploader or admin can delete documents" ON public.documents
  FOR DELETE TO authenticated
  USING (uploaded_by = auth.uid() OR public.is_trip_admin(trip_id, auth.uid()));

-- Locations
CREATE POLICY "Trip members can view locations" ON public.locations
  FOR SELECT TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Users can upsert own location" ON public.locations
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.is_trip_member(trip_id, auth.uid()));

CREATE POLICY "Trip members can view location history" ON public.location_history
  FOR SELECT TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Users can insert own location history" ON public.location_history
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_trip_member(trip_id, auth.uid()));

-- Itineraries & Items
CREATE POLICY "Trip members can view itineraries" ON public.itineraries
  FOR SELECT TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Trip members can manage itineraries" ON public.itineraries
  FOR ALL TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));

CREATE POLICY "Trip members can view itinerary items" ON public.itinerary_items
  FOR SELECT TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Trip members can manage itinerary items" ON public.itinerary_items
  FOR ALL TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));

-- Place Suggestions
CREATE POLICY "Trip members can view place suggestions" ON public.place_suggestions
  FOR SELECT TO authenticated USING (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Trip members can suggest/save places" ON public.place_suggestions
  FOR INSERT TO authenticated WITH CHECK (public.is_trip_member(trip_id, auth.uid()));
CREATE POLICY "Admins or suggester can update place suggestions" ON public.place_suggestions
  FOR UPDATE TO authenticated
  USING (suggested_by = auth.uid() OR public.is_trip_admin(trip_id, auth.uid()));
CREATE POLICY "Admins or suggester can delete place suggestions" ON public.place_suggestions
  FOR DELETE TO authenticated
  USING (suggested_by = auth.uid() OR public.is_trip_admin(trip_id, auth.uid()));

-- Notifications
CREATE POLICY "Users can view own notifications" ON public.notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Authenticated users can create notifications" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Users can update own notifications" ON public.notifications
  FOR UPDATE TO authenticated USING (user_id = auth.uid());

-- Music Rooms (Watch Party)
CREATE POLICY "Authenticated users can view active music rooms" ON public.music_rooms
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can create music rooms" ON public.music_rooms
  FOR INSERT TO authenticated WITH CHECK (host_id = auth.uid());
CREATE POLICY "Host or room members can update music room" ON public.music_rooms
  FOR UPDATE TO authenticated USING (
    host_id = auth.uid() OR EXISTS (
      SELECT 1 FROM public.music_room_members m
      WHERE m.room_id = id AND m.user_id = auth.uid()
    )
  );
CREATE POLICY "Host can delete music room" ON public.music_rooms
  FOR DELETE TO authenticated USING (host_id = auth.uid());

CREATE POLICY "Anyone in room can view room members" ON public.music_room_members
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can join/leave music rooms" ON public.music_room_members
  FOR ALL TO authenticated USING (user_id = auth.uid());

CREATE POLICY "Room members can view music queue" ON public.music_queue
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Room members can manage music queue" ON public.music_queue
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.music_room_members m
      WHERE m.room_id = room_id AND m.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.music_rooms r
      WHERE r.id = room_id AND r.host_id = auth.uid()
    )
  );

CREATE POLICY "Room members can view messages" ON public.room_messages
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Room members can send messages" ON public.room_messages
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- ============================================================================
-- REALTIME PUBLICATIONS
-- ============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_members;
ALTER PUBLICATION supabase_realtime ADD TABLE public.expenses;
ALTER PUBLICATION supabase_realtime ADD TABLE public.settlement_payments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.locations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.itinerary_items;
ALTER PUBLICATION supabase_realtime ADD TABLE public.place_suggestions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.music_rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE public.music_room_members;
ALTER PUBLICATION supabase_realtime ADD TABLE public.music_queue;
ALTER PUBLICATION supabase_realtime ADD TABLE public.room_messages;

-- ============================================================================
-- STORAGE BUCKETS
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('avatars', 'avatars', true),
  ('trip-covers', 'trip-covers', true),
  ('receipts', 'receipts', false),
  ('travel-vault', 'travel-vault', false)
ON CONFLICT (id) DO NOTHING;

-- Storage Policies
CREATE POLICY "Public avatar access" ON storage.objects
  FOR SELECT USING (bucket_id IN ('avatars', 'trip-covers'));

CREATE POLICY "Authenticated upload to avatars and covers" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('avatars', 'trip-covers', 'receipts', 'travel-vault'));

CREATE POLICY "Authenticated read for receipts and vault" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('receipts', 'travel-vault'));

CREATE POLICY "Users can delete own uploaded storage objects" ON storage.objects
  FOR DELETE TO authenticated
  USING (auth.uid() = owner);
