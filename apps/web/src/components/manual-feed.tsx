"use client";
import { useTranslate } from "@/components/language";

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
  const tr = useTranslate();

  const { dateTime, time } = useDates();
  if (!items.length) return null;
  return (
    <section aria-label={tr("Manual feeds")} className={css.history}>
      <h3>
        <History size={17} aria-hidden />
        {tr("Manual feeds")}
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
                    ? tr("No food loaded")
                    : item.requestedPortions === 1
                      ? tr("1 portion requested")
                      : tr("{0} portions requested", item.requestedPortions)}
                  {item.reportedAt &&
                    " " + tr("· Reported") + " " + time(item.reportedAt)}
                  {item.estimatedGrams != null &&
                    " " +
                      tr("· about") +
                      " " +
                      Number(item.estimatedGrams.toFixed(2)) +
                      " g"}
                  {item.checkedAt && " " + tr("· Bowl checked")}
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
  const tr = useTranslate();

  const { dateTime } = useDates();
  const report = link.lastOutput;
  return (
    <details className={css.connection}>
      <summary>
        <ChevronRight size={16} aria-hidden />
        {tr("Connection details")}
        <span data-state={link.state}>
          {link.state === "online"
            ? tr("Online")
            : link.state === "offline"
              ? tr("Offline")
              : tr("Unverified")}
        </span>
      </summary>
      <dl>
        <div>
          <dt>{tr("Local connection")}</dt>
          <dd>Home Assistant</dd>
        </div>
        <div>
          <dt>{tr("Last status check")}</dt>
          <dd>
            {link.checkedAt ? (
              <time dateTime={link.checkedAt}>{dateTime(link.checkedAt)}</time>
            ) : (
              tr("Check unavailable")
            )}
          </dd>
        </div>
        <div>
          <dt>{tr("Last output report")}</dt>
          <dd>
            {report ? (
              <>
                {report.summary}
                <time dateTime={report.at}>{dateTime(report.at)}</time>
              </>
            ) : link.state === "online" ? (
              tr("No output reported yet")
            ) : (
              tr("Report unavailable")
            )}
          </dd>
        </div>
      </dl>
    </details>
  );
}

export function ManualFeed({ id, name }: { id: string; name: string }) {
  const tr = useTranslate();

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
          ? tr("Bowl check recorded. No food was requested.")
          : report.summary,
      );
      setAmount(1);
    } catch (e) {
      setProblem(
        action === "confirm"
          ? tr(
              "No confirmed result. Check the feeder and the latest report before sending more food.",
            )
          : e instanceof Error
            ? e.message
            : tr("Couldn’t check the feeder."),
      );
    } finally {
      if (action !== "review") close();
      if (action !== "review") await mutate().catch(() => {});
      setBusy(false);
      lock.current = false;
    }
  }

  return (
    <section aria-label={tr("Manual dispensing")} className={css.control}>
      <h3>
        <Utensils size={18} aria-hidden />
        {tr("Dispense food")}
      </h3>
      {error ? (
        <p role="alert">{tr("Couldn’t load the feeder controls.")}</p>
      ) : !data ? (
        <p role="status">{tr("Checking local control…")}</p>
      ) : data.ready ? (
        <div className={css.options}>
          {data.maxPortions > 1 ? (
            <label>
              {tr("Portions")}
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
                ? tr("Empty hopper test")
                : data.supervisedUntil
                  ? tr("Supervised test · 1 portion")
                  : tr("1 portion")}
            </strong>
          )}
          <p>
            {data.emptyHopper
              ? tr("Check that the hopper is empty. The motor will run once.")
              : data.gramsPerPortion === null
                ? tr("Weight unknown · no portion calibration")
                : tr("About") +
                  " " +
                  Number((data.gramsPerPortion * count).toFixed(2)) +
                  " g"}
          </p>
          {data.supervisedUntil && (
            <p className={css.trial}>
              {data.emptyHopper
                ? tr("One test only.")
                : tr("One request only. Check the bowl after dispensing.")}{" "}
              {tr("Available until")}{" "}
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
            {data.emptyHopper ? tr("Review motor test") : tr("Review feed")}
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
          {tr("Record bowl check")}
        </Button>
      )}
      {(error || !data?.ready) && (
        <button
          type="button"
          className="section-link"
          disabled={busy}
          onClick={() => void mutate()}
        >
          {tr("Refresh status")}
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
          aria-label={
            review ? tr("Confirm manual feed") : tr("Record bowl check")
          }
          initialFocus="[data-cancel]"
          busy={busy}
          onClose={close}
        >
          <h2>
            {review?.emptyHopper
              ? tr("Run the motor once?")
              : review
                ? tr("Dispense food now?")
                : tr("Have you checked the bowl?")}
          </h2>
          <div className={css.summary}>
            <strong>{review?.deviceName ?? name}</strong>
            <span>{review?.description ?? check?.summary}</span>
          </div>
          <p>
            {review?.emptyHopper
              ? tr(
                  "This sends a real one-portion command. Any food left in the feeder may come out.",
                )
              : review
                ? tr(
                    "This sends one request now. It won’t change the feeding schedule.",
                  )
                : tr(
                    "Check the bowl, hopper and feeder in person. This clears the hold without sending food or changing the original report.",
                  )}
          </p>
          {busy && (
            <p role="status">
              {check
                ? tr("Saving check…")
                : tr("Waiting for a report. Don’t send another portion.")}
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
              {tr("Cancel")}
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
                    ? tr("Run motor once")
                    : review.portions === 1
                      ? tr("Dispense 1 portion")
                      : tr("Dispense {0} portions", review.portions)}
                </>
              ) : (
                <>
                  <CircleAlert size={16} aria-hidden />
                  {tr("I checked the bowl")}
                </>
              )}
            </Button>
          </div>
        </ModalDialog>
      )}
    </section>
  );
}
