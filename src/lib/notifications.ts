import { createClient } from '@/lib/supabase/client';
import type { NotificationType } from '@/types/database';

interface NotifyParams {
  userIds: string[];
  tripId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
}

/**
 * Inserts in-app notifications for target users (excluding empty arrays).
 * Supabase Realtime delivers these instantaneously to subscribed clients.
 */
export async function sendNotifications({
  userIds,
  tripId = null,
  type,
  title,
  message,
  link,
}: NotifyParams) {
  const uniqueIds = Array.from(new Set(userIds)).filter(Boolean);
  if (uniqueIds.length === 0) return;

  const supabase = createClient();
  const rows = uniqueIds.map((user_id) => ({
    user_id,
    trip_id: tripId,
    type,
    title,
    message,
    link: link ?? null,
    is_read: false,
  }));

  await supabase.from('notifications').insert(rows);
}
