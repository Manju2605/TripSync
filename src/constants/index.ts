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

export const COLOR_THEMES = [
  { id: 'apple', name: 'Apple Graphite', tag: 'macOS / iOS Grey', primary: '#1C1C1E', accent: '#0A84FF' },
  { id: 'cream', name: 'Warm Cream', tag: 'Editorial Paper', primary: '#FAF6EE', accent: '#B48458' },
  { id: 'charcoal', name: 'Minimal Grey', tag: 'Linear / Notion', primary: '#18181B', accent: '#A1A1AA' },
  { id: 'obsidian', name: 'Pure Black', tag: 'OLED Monochrome', primary: '#000000', accent: '#F4F4F5' },
  { id: 'stone', name: 'Nordic Stone', tag: 'Warm Concrete', primary: '#292524', accent: '#D6D3D1' },
  { id: 'indigo', name: 'Stripe Slate', tag: 'Modern SaaS', primary: '#111827', accent: '#635BFF' },
  { id: 'forest', name: 'Botanical Sage', tag: 'Muted Forest', primary: '#14241E', accent: '#34D399' },
  { id: 'ocean', name: 'Ocean Navy', tag: 'TripSync Classic', primary: '#172554', accent: '#38BDF8' },
] as const;

export type ColorThemeId = (typeof COLOR_THEMES)[number]['id'];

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
