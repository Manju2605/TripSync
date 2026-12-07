import type { DocumentCategory, ExpenseCategory } from '@/types/database';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Accommodation',
  'Food',
  'Transportation',
  'Shopping',
  'Tickets',
  'Fuel',
  'Entertainment',
  'Other',
];

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  Accommodation: '#172554',
  Food: '#10B981',
  Transportation: '#38BDF8',
  Shopping: '#F59E0B',
  Tickets: '#8B5CF6',
  Fuel: '#EF4444',
  Entertainment: '#EC4899',
  Other: '#64748B',
};

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Flight tickets',
  'Train tickets',
  'Bus tickets',
  'Hotel bookings',
  'ID proofs',
  'Travel insurance',
  'Attraction tickets',
  'Restaurant reservations',
  'Other documents',
];

export const PLACE_DISCOVERY_CATEGORIES = [
  { id: 'tourist_attraction', label: 'Attractions' },
  { id: 'hindu_temple,place_of_worship', label: 'Temples & Shrines' },
  { id: 'restaurant', label: 'Restaurants' },
  { id: 'lodging', label: 'Hotels' },
  { id: 'shopping_mall', label: 'Shopping' },
  { id: 'park', label: 'Parks' },
  { id: 'museum', label: 'Historical & Museums' },
  { id: 'amusement_park,night_club', label: 'Entertainment' },
];

export const SIDEBAR_NAV_ITEMS = [
  { label: 'Dashboard', href: '/dashboard', icon: 'LayoutDashboard' },
  { label: 'My Trips', href: '/trips', icon: 'Compass' },
  { label: 'Join a Trip', href: '/trips/join', icon: 'Ticket' },
  { label: 'Expenses', href: '/expenses', icon: 'Wallet' },
  { label: 'Group Chat', href: '/chat', icon: 'MessageCircle' },
  { label: 'Itinerary', href: '/itinerary', icon: 'CalendarDays' },
  { label: 'Explore Nearby', href: '/explore', icon: 'Sparkles' },
  { label: 'Live Map', href: '/map', icon: 'MapPin' },
  { label: 'Travel Vault', href: '/vault', icon: 'FolderLock' },
  { label: 'Watch Party', href: '/watch-party', icon: 'Music' },
  { label: 'Notifications', href: '/notifications', icon: 'Bell' },
  { label: 'Settings', href: '/settings', icon: 'Settings' },
] as const;

export const MAX_FILE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
];
