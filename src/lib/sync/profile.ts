import { supabase } from '@/lib/supabase';
import { getMonthStart, saveMonthStart } from '@/store/monthStart';

/** Keeps profiles.month_start_day and this device in step; the later change wins. */
export async function syncMonthStart(userId: string): Promise<void> {
  const local = getMonthStart();
  const { data, error } = await supabase.from('profiles').select('month_start_day, updated_at').eq('id', userId).maybeSingle();
  if (error || !data) return; // a preference: never fail a sync over it, the next one tries again
  const remoteAt = new Date(data.updated_at).toISOString();
  if (local && local.updatedAt > remoteAt) {
    await supabase.from('profiles').update({ month_start_day: local.day, updated_at: local.updatedAt }).eq('id', userId);
  } else if (data.month_start_day !== (local?.day ?? 1)) {
    saveMonthStart(data.month_start_day, remoteAt);
  }
}
