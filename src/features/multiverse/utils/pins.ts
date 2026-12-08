import type {
  MultiverseActiveMember,
  MultiversePin,
  MultiversePinCategory,
  MultiversePinDraft,
} from '@/features/multiverse/types';

export const PIN_CATEGORY_META: Record<
  MultiversePinCategory,
  { label: string; color: string }
> = {
  spot: { label: 'Pin Spot', color: '#22d3ee' },
  viewpoint: { label: 'Viewpoint', color: '#a78bfa' },
  food: { label: 'Dining & Cafe', color: '#fbbf24' },
  stay: { label: 'Stay / Base', color: '#34d399' },
  activity: { label: 'Activity', color: '#fb7185' },
};

/**
 * Checks whether the current user is authorized to remove a shared pin.
 * Mirrors PostgreSQL RLS: creator OR active trip owner/admin.
 */
export function canDeletePin(
  pin: Pick<MultiversePin, 'created_by'>,
  userId: string | undefined,
  activeMembers: MultiverseActiveMember[]
): boolean {
  if (!userId) return false;
  if (pin.created_by === userId) return true;
  const selfMember = activeMembers.find((m) => m.user_id === userId && m.status === 'active');
  return selfMember?.role === 'owner' || selfMember?.role === 'admin';
}

/**
 * Validates and clamps a user-submitted pin draft prior to persistence/broadcast.
 */
export function normalizePinDraft(
  draft: MultiversePinDraft
): { ok: true; value: Required<MultiversePinDraft> } | { ok: false; error: string } {
  const title = draft.title.trim().slice(0, 80);
  if (!title) {
    return { ok: false, error: 'Give this shared pin a short title.' };
  }

  const description = (draft.description || '').trim().slice(0, 500);
  const lat = Number(draft.lat);
  const lng = Number(draft.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { ok: false, error: 'Pin latitude must be between -90 and 90.' };
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { ok: false, error: 'Pin longitude must be between -180 and 180.' };
  }

  const category: MultiversePinCategory =
    draft.category && draft.category in PIN_CATEGORY_META ? draft.category : 'spot';
  const color = draft.color || PIN_CATEGORY_META[category].color;

  return {
    ok: true,
    value: {
      title,
      description,
      destination_name: draft.destination_name?.trim() || null,
      category,
      lat: Math.round(lat * 10000) / 10000,
      lng: Math.round(lng * 10000) / 10000,
      color,
    },
  };
}

/**
 * Detects whether a Supabase/PostgREST error indicates the optional
 * experimental `multiverse_pins` migration has not yet been applied.
 */
export function isMissingMultiverseTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string; details?: string };
  const msg = `${e.message || ''} ${e.details || ''}`.toLowerCase();
  return (
    e.code === '42P01' ||
    e.code === 'PGRST205' ||
    msg.includes('multiverse_pins') && (msg.includes('does not exist') || msg.includes('schema cache'))
  );
}
