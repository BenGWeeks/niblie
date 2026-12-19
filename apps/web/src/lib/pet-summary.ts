import { calendarDay } from "./calendar-day";

type Measurement = { measuredAt: Date; grams: number; datePrecision: string };
type Observation = { date: string; note: string };

function displayDate(day: string, precision = "day") {
  return new Intl.DateTimeFormat("en-GB", {
    day: precision === "day" ? "numeric" : undefined,
    month: precision === "year" ? undefined : "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(day + "T00:00:00Z"));
}

// Keep measurements and dates together. The language model never writes either.
export function weightSummary(weights: Measurement[], zone: string) {
  const [latest, previous] = weights;
  if (!latest) return "No weight has been recorded yet.";
  const reading = (w: Measurement) => {
    const date = displayDate(calendarDay(w.measuredAt, zone), w.datePrecision);
    return `${w.grams / 1000} kg ${w.datePrecision === "day" ? "on" : "in"} ${date}`;
  };
  const change = previous ? `, compared with ${reading(previous)}` : "";
  return `The latest weight was ${reading(latest)}${change}.`;
}

export function activitySummary(
  clips: { at: Date; deviceId: string }[],
  day: string,
  zone: string,
) {
  const today = clips.filter((c) => calendarDay(c.at, zone) === day);
  const cameras = new Set(today.map((c) => c.deviceId)).size;
  const count = today.length;
  if (!clips.length) return "No confirmed sightings in the last seven days.";
  const daily = count
    ? `${count} confirmed sighting${count === 1 ? "" : "s"} today on ${cameras} camera${cameras === 1 ? "" : "s"}.`
    : "No confirmed sightings today.";
  const week =
    clips.length === 1
      ? "1 confirmed sighting"
      : `${clips.length} confirmed sightings`;
  return `${daily} There ${clips.length === 1 ? "was" : "were"} ${week} over the last seven days.`;
}

// Use extractive summaries. Only whole observations can be selected, so the
// model cannot silently change a date, reverse a negation or invent an amount.
export function noteHighlights(notes: Observation[]) {
  const sentences = new Intl.Segmenter("en-GB", { granularity: "sentence" });
  return notes.flatMap(({ date, note }) =>
    Array.from(sentences.segment(note), ({ segment }) => segment.trim())
      .filter((text) => text.length > 0 && text.length <= 220)
      .slice(0, 8)
      .map((text) => ({ date, text })),
  );
}

type Highlight = {
  date: string;
  text: string;
  category?: "activity" | "health";
};

export function selectedObservation(
  observations: Highlight[],
  index: number | undefined,
  category: "activity" | "health",
  day: string,
) {
  const entry = index === undefined ? undefined : observations[index];
  if (!entry || (category === "activity" && entry.date !== day)) return null;
  if (entry.category) return entry.category === category ? entry.text : null;
  return `Note from ${displayDate(entry.date)} · “${entry.text}”`;
}

export function summaryHighlights(
  notes: Observation[],
  latestClip: { at: Date; camera: string } | undefined,
  latestWeight: Measurement | undefined,
  target: number | null,
  day: string,
  zone: string,
) {
  const highlights: Highlight[] = noteHighlights(notes);
  if (latestClip && calendarDay(latestClip.at, zone) === day) {
    const at = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(latestClip.at);
    highlights.push({
      category: "activity",
      date: day,
      text: `The latest confirmed sighting was at ${at} on ${latestClip.camera}.`,
    });
  }
  if (latestWeight && target) {
    const difference = latestWeight.grams - target;
    const relation = difference
      ? `${Math.abs(difference) / 1000} kg ${difference < 0 ? "below" : "above"}`
      : "the same as";
    highlights.push({
      category: "health",
      date: calendarDay(latestWeight.measuredAt, zone),
      text: `The latest reading was ${relation} the saved target of ${target / 1000} kg.`,
    });
  }
  return highlights;
}
