/** "2 days 4 h left" style countdown to an ISO date. */
export function countdown(iso: string | null) {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Past due';
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5);
  return d >= 1 ? `${d} day${d > 1 ? 's' : ''} ${h} h left` : `${h} h ${Math.floor((ms % 36e5) / 6e4)} min left`;
}
