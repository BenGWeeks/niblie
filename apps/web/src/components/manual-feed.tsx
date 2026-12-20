"use client";

import { useRef, useState } from "react";
import useSWR from "swr";
import {
  ChevronRight,
  CircleAlert,
  CircleCheck,
  History,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import {
  type FeedControls,
  type FeedLink,
  type FeedReceipt,
  type FeedReview,
  portionLabel,
} from "@/lib/manual-feed";
import { useDates } from "./date-preferences";
import { ModalDialog } from "./modal-dialog";
import { Button } from "./ui/button";
import css from "./manual-feed.module.css";

async function request<T>(url: string, data?: object): Promise<T> {
  const response = await fetch(
    url,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    if (response.status < 500 && error?.error) throw new Error(error.error);
    throw new Error("Couldn’t reach the feeder controls.");
  }
  return response.json();
}

export function FeedHistory({
  items,
  devices,
}: {
  items: FeedReceipt[];
  devices?: { id: string; name: string }[];
}) {
  const { dateTime, time } = useDates();
  if (!items.length) return null;
  return (
    <section aria-label="Manual feeds" className={css.history}>
      <h3>
        <History size={17} aria-hidden />
        Manual feeds
      </h3>
      <ul>
        {items.map((item) => {
          const device = devices?.find((d) => d.id === item.deviceId);
          return (
            <li key={item.id}>
              <time dateTime={item.requestedAt}>
                {devices ? time(item.requestedAt) : dateTime(item.requestedAt)}
              </time>
              <div>
                {device && (
                  <Link href={"/app/devices/" + device.id}>{device.name}</Link>
                )}
                <strong data-warning={item.needsCheck}>{item.summary}</strong>
                <small>
                  {item.purpose === "empty-test"
                    ? "No food loaded"
                    : portionLabel(item.requestedPortions) + " requested"}
                  {item.reportedAt && " · Reported " + time(item.reportedAt)}
                  {item.estimatedGrams != null &&
                    " · about " + Number(item.estimatedGrams.toFixed(2)) + " g"}
                  {item.checkedAt && " · Bowl checked"}
                </small>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ConnectionDetails({ link }: { link: FeedLink }) {
  const { dateTime } = useDates();
  const report = link.lastOutput;
  return (
    <details className={css.connection}>
      <summary>
        <ChevronRight size={16} aria-hidden />
        Connection details
        <span data-state={link.state}>
          {link.state === "online"
            ? "Online"
            : link.state === "offline"
              ? "Offline"
              : "Unverified"}
        </span>
      </summary>
      <dl>
        <div>
          <dt>Local connection</dt>
          <dd>Home Assistant</dd>
        </div>
        <div>
          <dt>Last status check</dt>
          <dd>
            {link.checkedAt ? (
              <time dateTime={link.checkedAt}>{dateTime(link.checkedAt)}</time>
            ) : (
              "Check unavailable"
            )}
          </dd>
        </div>
        <div>
          <dt>Last output report</dt>
          <dd>
            {report ? (
              <>
                {report.summary}
                <time dateTime={report.at}>{dateTime(report.at)}</time>
              </>
            ) : link.state === "online" ? (
              "No output reported yet"
            ) : (
              "Report unavailable"
            )}
          </dd>
        </div>
      </dl>
    </details>
  );
}

export function ManualFeed({ id, name }: { id: string; name: string }) {
  const url = "/api/v1/devices/" + id + "/dispense";
  const { time } = useDates();
  const { data, error, mutate } = useSWR<FeedControls>(
    url,
    (u) => request<FeedControls>(u),
    {
      refreshInterval: (state) =>
        state?.history?.[0]?.status === "sending"
          ? 3000
          : state?.link || state?.history?.length
            ? 30000
            : 0,
    },
  );
  const [amount, setAmount] = useState(1);
  const [review, setReview] = useState<FeedReview>();
  const [check, setCheck] = useState<FeedReceipt>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const lock = useRef(false);
  const current = data?.history[0];
  const count = Math.min(amount, data?.maxPortions || 1);

  function close() {
    setReview(undefined);
    setCheck(undefined);
  }
  async function perform(action: "review" | "confirm" | "checked") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    setProblem("");
    try {
      if (action === "review") {
        setReview(await request<FeedReview>(url, { action, portions: count }));
        return;
      }
      const body =
        action === "confirm" && review
          ? {
              action,
              id: review.id,
              portions: review.portions,
              expires: review.expires,
              proof: review.proof,
            }
          : { action, id: check?.id, bowlChecked: true };
      const report = await request<FeedReceipt>(url, body);
      setNotice(
        action === "checked"
          ? "Bowl check recorded. No food was requested."
          : report.summary,
      );
      setAmount(1);
    } catch (e) {
      setProblem(
        action === "confirm"
          ? "No confirmed result. Check the feeder and the latest report before sending more food."
          : e instanceof Error
            ? e.message
            : "Couldn’t check the feeder.",
      );
    } finally {
      if (action !== "review") close();
      if (action !== "review") await mutate().catch(() => {});
      setBusy(false);
      lock.current = false;
    }
  }

  return (
    <section aria-label="Manual dispensing" className={css.control}>
      <h3>
        <Utensils size={18} aria-hidden />
        Dispense food
      </h3>
      {error ? (
        <p role="alert">Couldn’t load the feeder controls.</p>
      ) : !data ? (
        <p role="status">Checking local control…</p>
      ) : data.ready ? (
        <div className={css.options}>
          {data.maxPortions > 1 ? (
            <label>
              Portions
              <select
                value={count}
                disabled={busy}
                onChange={(e) => {
                  setAmount(Number(e.target.value));
                  setNotice("");
                }}
              >
                {Array.from({ length: data.maxPortions }, (_, i) => (
                  <option value={i + 1} key={i}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <strong>
              {data.emptyHopper
                ? "Empty hopper test"
                : data.supervisedUntil
                  ? "Supervised test · 1 portion"
                  : "1 portion"}
            </strong>
          )}
          <p>
            {data.emptyHopper
              ? "Check that the hopper is empty. The motor will run once."
              : data.gramsPerPortion === null
                ? "Weight unknown · no portion calibration"
                : "About " +
                  Number((data.gramsPerPortion * count).toFixed(2)) +
                  " g"}
          </p>
          {data.supervisedUntil && (
            <p className={css.trial}>
              {data.emptyHopper
                ? "One test only."
                : "One request only. Check the bowl after dispensing."}{" "}
              Available until{" "}
              <time dateTime={data.supervisedUntil}>
                {time(data.supervisedUntil)}
              </time>
              .
            </p>
          )}
          <Button
            type="button"
            disabled={busy}
            onClick={() => void perform("review")}
          >
            {data.emptyHopper ? "Review motor test" : "Review feed"}
          </Button>
        </div>
      ) : (
        <p>{data.reason}</p>
      )}
      {!error && data?.link && <ConnectionDetails link={data.link} />}
      {current?.needsCheck && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => setCheck(current)}
        >
          Record bowl check
        </Button>
      )}
      {(error || !data?.ready) && (
        <button
          type="button"
          className="section-link"
          disabled={busy}
          onClick={() => void mutate()}
        >
          Refresh status
        </button>
      )}
      {problem && (
        <p role="alert" className={css.alert}>
          {problem}
        </p>
      )}
      {notice && notice !== current?.summary && (
        <p role="status" className={css.message}>
          {current?.status === "reported" && (
            <CircleCheck size={17} aria-hidden />
          )}
          {notice}
        </p>
      )}
      {!!data && <FeedHistory items={data.history} />}
      {(review || check) && (
        <ModalDialog
          className={css.dialog}
          aria-label={review ? "Confirm manual feed" : "Record bowl check"}
          initialFocus="[data-cancel]"
          busy={busy}
          onClose={close}
        >
          <h2>
            {review?.emptyHopper
              ? "Run the motor once?"
              : review
                ? "Dispense food now?"
                : "Have you checked the bowl?"}
          </h2>
          <div className={css.summary}>
            <strong>{review?.deviceName ?? name}</strong>
            <span>{review?.description ?? check?.summary}</span>
          </div>
          <p>
            {review?.emptyHopper
              ? "This sends a real one-portion command. Any food left in the feeder may come out."
              : review
                ? "This sends one request now. It won’t change the feeding schedule."
                : "Check the bowl, hopper and feeder in person. This clears the hold without sending food or changing the original report."}
          </p>
          {busy && (
            <p role="status">
              {check
                ? "Saving check…"
                : "Waiting for a report. Don’t send another portion."}
            </p>
          )}
          <div className={css.actions}>
            <Button
              type="button"
              variant="outline"
              data-cancel
              disabled={busy}
              onClick={close}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void perform(review ? "confirm" : "checked")}
            >
              {review ? (
                <>
                  <Utensils size={16} aria-hidden />
                  {review.emptyHopper
                    ? "Run motor once"
                    : "Dispense " + portionLabel(review.portions)}
                </>
              ) : (
                <>
                  <CircleAlert size={16} aria-hidden />I checked the bowl
                </>
              )}
            </Button>
          </div>
        </ModalDialog>
      )}
    </section>
  );
}
