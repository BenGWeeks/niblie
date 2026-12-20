"use client";
import { matchesEvent } from "@/lib/moment-activity";
import { momentAnimalIds } from "@/lib/types";
import { useState } from "react";
import {
  CalendarDays,
  GalleryHorizontalEnd,
  List,
  Filter,
  Film,
} from "lucide-react";
import { useDates } from "./date-preferences";
import { MomentGrid } from "./moment-grid";
import { calendarDay } from "@/lib/calendar-day";
import type { Device, Pet, Recording } from "@/lib/types";
type Mode = "days" | "timeline" | "day-cards";
export function DeviceMoments({
  device,
  recordings,
  pets,
  editable,
  onSaved,
}: {
  device: Device;
  recordings: Recording[];
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const { preferences } = useDates();
  const [mode, setMode] = useState<Mode>("days"),
    [animal, setAnimal] = useState(""),
    [event, setEvent] = useState(""),
    [review, setReview] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const [visible, setVisible] = useState(24);
  const dayKey = (value: string) => calendarDay(value, preferences.timeZone);
  const filtered = recordings.filter((r) => {
    const ids = momentAnimalIds(r);
    const key = dayKey(r.startedAt);
    return (
      (!animal ||
        (animal === "no-animals"
          ? r.animalReview === "none"
          : animal === "unidentified"
            ? !ids.length && matchesEvent(r, "animal")
            : ids.includes(animal))) &&
      (!event || matchesEvent(r, event)) &&
      (!review ||
        (review === "reviewed"
          ? !!r.identityReviewedAt
          : !r.identityReviewedAt)) &&
      (!from || key >= from) &&
      (!to || key <= to)
    );
  });
  return (
    <section className="profile-panel device-moments-panel">
      <div className="moments-section-heading">
        <div>
          <h2>Saved moments</h2>
          <p role="status">
            Showing {Math.min(visible, filtered.length)} of {filtered.length}{" "}
            matching moments · {preferences.timeZone}
          </p>
        </div>
        <div
          className="moment-layout-options"
          role="group"
          aria-label="Moment grouping options"
        >
          {(
            [
              { value: "days", label: "By day", icon: CalendarDays },
              { value: "timeline", label: "Timeline", icon: List },
              {
                value: "day-cards",
                label: "Day cards",
                icon: GalleryHorizontalEnd,
              },
            ] as const
          ).map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="device-moment-filters" onChange={() => setVisible(24)}>
        <span className="moment-filter-label">
          <Filter size={16} /> Filter
        </span>
        <label>
          Animal
          <select
            aria-label="Filter device moments by animal"
            value={animal}
            onChange={(e) => setAnimal(e.target.value)}
          >
            <option value="">All animals</option>
            <option value="unidentified">Unidentified</option>
            <option value="no-animals">No animals</option>
            {pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Event
          <select
            aria-label="Filter device moments by event"
            value={event}
            onChange={(e) => setEvent(e.target.value)}
          >
            <option value="">All events</option>
            <option value="animal">Animal detected</option>
            <option value="person">People</option>
            <option value="vehicle">Vehicles</option>
            <option value="motion">Other movement</option>
            <option value="feed">Scheduled feed windows</option>
          </select>
        </label>
        <label>
          Review
          <select
            aria-label="Filter device moments by review"
            value={review}
            onChange={(e) => setReview(e.target.value)}
          >
            <option value="">All moments</option>
            <option value="needs-review">Needs review</option>
            <option value="reviewed">Reviewed</option>
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            aria-label="Device moments from date"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          To
          <input
            type="date"
            aria-label="Device moments to date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        {(animal || event || review || from || to) && (
          <button
            className="section-link"
            onClick={() => {
              setVisible(24);
              setAnimal("");
              setEvent("");
              setReview("");
              setFrom("");
              setTo("");
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <MomentGrid
        devices={[device]}
        recordings={filtered.slice(0, visible)}
        pets={pets}
        editable={editable}
        onSaved={onSaved}
        mode={mode}
      />
      {filtered.length > visible && (
        <button
          className="button button-outline"
          onClick={() => setVisible((count) => count + 24)}
        >
          Show more moments ({filtered.length - visible} left)
        </button>
      )}
      {!filtered.length && (
        <div className="moment-filter-empty">
          <Film size={30} />
          <h3>No matching moments</h3>
          <p>
            {event === "feed"
              ? "No recordings match these scheduled feed windows. Check the feeding schedule separately."
              : "Try changing or clearing the filters."}
          </p>
        </div>
      )}
    </section>
  );
}
