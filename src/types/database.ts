export type ThemePreference = 'light' | 'dark' | 'system';

export type TripRole = 'owner' | 'admin' | 'member';
export type MemberStatus = 'active' | 'pending' | 'removed';

export type ExpenseCategory =
  | 'Accommodation'
  | 'Food'
  | 'Transportation'
  | 'Shopping'
  | 'Tickets'
  | 'Fuel'
  | 'Entertainment'
  | 'Other';

export type SplitType = 'equal' | 'custom' | 'percentage' | 'unequal' | 'selected';

export type DocumentCategory =
  | 'Flight tickets'
  | 'Train tickets'
  | 'Bus tickets'
  | 'Hotel bookings'
  | 'ID proofs'
  | 'Travel insurance'
  | 'Attraction tickets'
  | 'Restaurant reservations'
  | 'Other documents';

export type NotificationType =
  | 'trip_join'
  | 'invitation'
  | 'expense_added'
  | 'payment_request'
  | 'settlement_completed'
  | 'document_uploaded'
  | 'place_suggested'
  | 'itinerary_updated'
  | 'member_separated'
  | 'watch_party_started'
  | 'sos_alert';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  phone: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  theme_preference: ThemePreference;
  created_at: string;
  updated_at: string;
}

export interface Trip {
  id: string;
  name: string;
  description: string | null;
  starting_location: string;
  starting_lat: number | null;
  starting_lng: number | null;
  destination: string;
  destination_lat: number | null;
  destination_lng: number | null;
  start_date: string;
  end_date: string;
  estimated_budget: number;
  currency: string;
  cover_image_url: string | null;
  visibility: 'private' | 'invite_only';
  join_code: string;
  require_approval: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface TripMember {
  id: string;
  trip_id: string;
  user_id: string;
  role: TripRole;
  status: MemberStatus;
  joined_at: string;
  profile?: Profile;
}

export interface TripWithMembers extends Trip {
  trip_members?: TripMember[];
  member_count?: number;
  total_spent?: number;
}

export interface ExpenseSplit {
  id: string;
  expense_id: string;
  user_id: string;
  amount: number;
  percentage: number | null;
  profile?: Profile;
}

export interface Expense {
  id: string;
  trip_id: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  paid_by: string;
  expense_date: string;
  description: string | null;
  receipt_url: string | null;
  split_type: SplitType;
  created_by: string;
  created_at: string;
  updated_at: string;
  payer?: Profile;
  splits?: ExpenseSplit[];
}

export interface Settlement {
  id: string;
  trip_id: string;
  from_user_id: string;
  to_user_id: string;
  amount: number;
  status: 'pending' | 'partial' | 'paid';
  updated_at: string;
  from_user?: Profile;
  to_user?: Profile;
}

export interface SettlementPayment {
  id: string;
  trip_id: string;
  settlement_id: string | null;
  from_user_id: string;
  to_user_id: string;
  amount: number;
  payment_method: string | null;
  notes: string | null;
  paid_at: string;
  recorded_by: string;
  from_user?: Profile;
  to_user?: Profile;
}

export interface TravelDocument {
  id: string;
  trip_id: string;
  uploaded_by: string;
  title: string;
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  category: DocumentCategory;
  description: string | null;
  is_shared: boolean;
  created_at: string;
  updated_at: string;
  uploader?: Profile;
}

export interface MemberLocation {
  id: string;
  trip_id: string;
  user_id: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  is_sharing: boolean;
  is_sos: boolean;
  sharing_expires_at: string | null;
  separation_threshold_meters: number;
  updated_at: string;
  profile?: Profile;
}

export interface Itinerary {
  id: string;
  trip_id: string;
  day_number: number;
  date: string | null;
  title: string | null;
  notes: string | null;
  created_at: string;
}

export interface ItineraryItem {
  id: string;
  itinerary_id: string;
  trip_id: string;
  day_number: number;
  sort_order: number;
  start_time: string | null;
  location_name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  place_id: string | null;
  activity: string;
  description: string | null;
  estimated_cost: number;
  travel_duration_minutes: number;
  notes: string | null;
  is_completed?: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface PlaceSuggestion {
  id: string;
  trip_id: string;
  suggested_by: string;
  place_id: string;
  name: string;
  address: string | null;
  category: string | null;
  rating: number | null;
  photo_reference: string | null;
  latitude: number;
  longitude: number;
  suggested_day: number;
  suggested_time: string | null;
  notes: string | null;
  is_favorite: boolean;
  status: 'pending' | 'approved' | 'rejected' | 'saved';
  reviewed_by: string | null;
  created_at: string;
  suggester?: Profile;
}

export interface AppNotification {
  id: string;
  user_id: string;
  trip_id: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface MusicRoom {
  id: string;
  trip_id: string | null;
  name: string;
  room_code: string;
  host_id: string;
  current_video_id: string | null;
  current_video_title: string | null;
  current_video_thumbnail: string | null;
  playback_status: 'playing' | 'paused' | 'buffering';
  playback_position: number;
  playback_updated_at: string;
  is_active: boolean;
  created_at: string;
  host?: Profile;
}

export interface MusicRoomMember {
  id: string;
  room_id: string;
  user_id: string;
  joined_at: string;
  profile?: Profile;
}

export interface MusicQueueItem {
  id: string;
  room_id: string;
  video_id: string;
  title: string;
  thumbnail_url: string | null;
  duration: string | null;
  added_by: string;
  position: number;
  is_played: boolean;
  created_at: string;
  adder?: Profile;
}

export interface RoomMessage {
  id: string;
  room_id: string;
  user_id: string;
  message: string;
  created_at: string;
  profile?: Profile;
}
