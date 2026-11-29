/**
 * Half-hour time slot options from 00:00 to 23:30 for PT schedule selection.
 */
export const TIME_OPTIONS: readonly string[] = Array.from(
  { length: 48 },
  (_, i) => {
    const hour = Math.floor(i / 2)
      .toString()
      .padStart(2, '0');
    const minute = i % 2 === 0 ? '00' : '30';
    return `${hour}:${minute}`;
  },
);

/**
 * Converts an HH:mm time string into total minutes from midnight.
 */
export const timeToMinutes = (t: string): number => {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/**
 * Converts total minutes from midnight back into a clamped HH:mm time string.
 */
export const minutesToTime = (mins: number): string => {
  const safeMins = Math.max(0, Math.min(mins, 23 * 60 + 30));
  const h = String(Math.floor(safeMins / 60)).padStart(2, '0');
  const m = String(safeMins % 60).padStart(2, '0');
  return `${h}:${m}`;
};

/**
 * Computes the default end time one hour after the given start time.
 */
export const getDefaultEndTime = (startTime: string): string => {
  const startHour = parseInt(startTime.split(':')[0] || '8', 10);
  const endHourStr = (startHour + 1).toString().padStart(2, '0');
  return `${endHourStr}:00`;
};

/**
 * Formats a zero-indexed calendar month/day into a YYYY-MM-DD ISO string.
 */
export const formatCalendarCellISO = (
  year: number,
  month: number,
  day: number,
): string => {
  const monthStr = (month + 1).toString().padStart(2, '0');
  const dayStr = day.toString().padStart(2, '0');
  return `${year}-${monthStr}-${dayStr}`;
};
