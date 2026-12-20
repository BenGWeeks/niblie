export type Preferences = {
  dateFormat: "uk" | "us" | "iso";
  clock: "24" | "12";
  timeZone: string;
};

export function validDay(day: string) {
  const d = new Date(day + "T00:00:00Z");
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === day
  );
}

export function moveDay(day: string, delta: number) {
  return new Date(Date.parse(day + "T12:00:00Z") + delta * 86400000)
    .toISOString()
    .slice(0, 10);
}

export function createFormats(
  { dateFormat, clock, timeZone }: Preferences,
  displayLocale?: string,
) {
  const locale = displayLocale ?? (dateFormat === "us" ? "en-US" : "en-GB");
  const dateParts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const timeFormat = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: clock === "12" ? "h12" : "h23",
  });
  function isoDay(d: Date) {
    const parts = dateParts.formatToParts(d);
    return ["year", "month", "day"]
      .map((name) => parts.find((p) => p.type === name)?.value)
      .join("-");
  }
  function date(value: string) {
    const day = validDay(value)
      ? value
      : Number.isFinite(Date.parse(value))
        ? isoDay(new Date(value))
        : "";
    if (!day) return "—";
    const [y, m, d] = day.split("-");
    return dateFormat === "iso"
      ? day
      : dateFormat === "us"
        ? [m, d, y].join("/")
        : [d, m, y].join("/");
  }
  // Feed schedules and quiet hours are wall times in their own zone.
  // Preserve them as reported, applying only the user's clock preference.
  function wallTime(value: string) {
    if (clock === "24" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
      return value;
    const [h, m] = value.split(":");
    return (Number(h) % 12 || 12) + ":" + m + (Number(h) < 12 ? " am" : " pm");
  }
  function dateTime(value: string) {
    return Number.isFinite(Date.parse(value))
      ? date(value) + ", " + timeFormat.format(new Date(value))
      : "—";
  }
  // A weight is an instant on the selected calendar day. Anchor past entries
  // at noon in the account zone, even across changes in daylight saving time.
  function measurement(day: string, now = new Date()) {
    if (!validDay(day) || day > isoDay(now))
      throw Error("Enter a real date up to today.");
    if (day === isoDay(now)) return now.toISOString();
    const noon = Date.parse(day + "T12:00:00Z");
    const wallClock = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    let instant = new Date(noon);
    for (let i = 0; i < 2; i++) {
      const at = Date.parse(
        isoDay(instant) + "T" + wallClock.format(instant) + ":00Z",
      );
      instant = new Date(instant.getTime() + noon - at);
    }
    if (!Number.isFinite(instant.getTime()) || isoDay(instant) !== day)
      throw Error("Check the measurement date.");
    return instant.toISOString();
  }
  return {
    date,
    dateTime,
    time: (value: string) => timeFormat.format(new Date(value)),
    clock,
    wallTime,
    timeZone,
    measurement,
    currentDay: () => isoDay(new Date()),
    today: isoDay(new Date()),
  };
}
