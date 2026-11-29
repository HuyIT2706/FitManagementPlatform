/**
 * Joins non-empty CSS class tokens into a single space-delimited string.
 */
export function joinClasses(
  ...classes: Array<string | false | null | undefined>
): string {
  return classes.filter(Boolean).join(' ');
}
