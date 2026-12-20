import {
  Wifi,
  ChartNoAxesGantt,
  ChevronLeft,
  ChevronRight,
  Clock3,
  PawPrint,
  Sparkles,
} from "lucide-react";
import type { LaneMode } from "@/lib/activity-lanes";
import { Button } from "./ui/button";
import styles from "./activity-timeline.module.css";

type Controls = {
  mode: LaneMode;
  onMode?: (mode: LaneMode) => void;
  zoom: number;
  range: string;
  timeZone: string;
  onZoom: (level: number) => void;
  onPan: (direction: number) => void;
  earlier: boolean;
  later: boolean;
  rolling: boolean;
  suggested: boolean;
  grouped: boolean;
};

export function TimelineControls({
  mode,
  onMode,
  zoom,
  range,
  timeZone,
  onZoom,
  onPan,
  earlier,
  later,
  rolling,
  suggested,
  grouped,
}: Controls) {
  return (
    <div className={`timeline-controls ${styles.controls}`}>
      <h2>
        <ChartNoAxesGantt size={22} aria-hidden /> Activity timeline
      </h2>
      {onMode && (
        <div
          role="group"
          aria-label="Group activity by"
          className={styles.switcher}
        >
          <button
            type="button"
            aria-pressed={mode === "pets"}
            onClick={() => onMode("pets")}
          >
            <PawPrint size={17} />
            Pets
          </button>
          <button
            type="button"
            aria-pressed={mode === "cameras"}
            onClick={() => onMode("cameras")}
          >
            <Wifi size={17} />
            Devices
          </button>
        </div>
      )}
      <div role="group" aria-label="Timeline range" className={styles.ranges}>
        {[rolling ? "24 hours" : "Full day", "6 hours", "1 hour", "15 min"].map(
          (label, level) => (
            <button
              key={label}
              type="button"
              aria-pressed={zoom === level}
              onClick={() => {
                if (level !== zoom) onZoom(level);
              }}
            >
              {label}
            </button>
          ),
        )}
      </div>
      <div className={styles.meta}>
        {zoom > 0 ? (
          <div className={`timeline-window ${styles.window}`}>
            <Button
              variant="outline"
              size="icon"
              aria-label="Earlier"
              disabled={!earlier}
              onClick={() => onPan(-1)}
            >
              <ChevronLeft size={18} />
            </Button>
            <span aria-live="polite">{range}</span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Later"
              disabled={!later}
              onClick={() => onPan(1)}
            >
              <ChevronRight size={18} />
            </Button>
          </div>
        ) : (
          <span>
            <Clock3 size={14} />
            {timeZone}
          </span>
        )}
        {(suggested || grouped) && (
          <div className={styles.legend}>
            {suggested && (
              <span>
                <Sparkles size={14} />
                AI suggestion
              </span>
            )}
            {grouped && (
              <span>
                <b>2</b> Grouped moments
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
