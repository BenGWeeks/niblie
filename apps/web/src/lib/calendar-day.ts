export function calendarDay(value: Date | number | string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const part = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
/** Keep a date-only measurement on the account’s day, even when the
 * browser and the household use different time zones. Today must never
 * become a future weight, so use the actual instant for a current entry. */
export function weightTimestamp(
  day: string,
  timeZone: string,
  now = new Date(),
) {
  const today = calendarDay(now, timeZone);
  const noon = Date.parse(day + "T12:00:00Z");
  if (
    !Number.isFinite(noon) ||
    new Date(noon).toISOString().slice(0, 10) !== day ||
    day > today
  )
    throw new Error("Choose a valid measurement date up to today.");
  if (day === today) return now.toISOString();

  const time = new Intl.DateTimeFormat("en-GB", {
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
  let instant = new Date(noon);
  // A second pass resolves any clock change between UTC and local noon.
  for (let pass = 0; pass < 2; pass++) {
    const wall =
      calendarDay(instant, timeZone) + "T" + time.format(instant) + ":00Z";
    instant = new Date(instant.getTime() + noon - Date.parse(wall));
  }
  if (calendarDay(instant, timeZone) !== day)
    throw new Error("This date doesn’t exist in the selected time zone.");
  return instant.toISOString();
}
