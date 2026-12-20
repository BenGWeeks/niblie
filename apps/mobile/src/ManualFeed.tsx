import { useTranslate } from "./language";
import { useEffect, useState } from "react";
import { Alert, AppState, Pressable, Text, View } from "react-native";
import type {
  FeedControls,
  FeedReceipt,
  FeedReview,
} from "../../web/src/lib/manual-feed";
import { ApiError, request } from "./api";
import { useResource, useSubmission } from "./resource";
import { Action, ui } from "./ui";
import type { DateFormats } from "./dates";

export function ManualFeed({
  deviceId,
  formats,
  onUpdate,
}: {
  deviceId: string;
  formats: DateFormats;
  onUpdate: () => void;
}) {
  const tr = useTranslate();

  const path = "/api/v1/devices/" + deviceId + "/dispense";
  const { data, error, refresh } = useResource<FeedControls>(path);
  const { busy, begin, finish } = useSubmission();
  const [showLink, setShowLink] = useState(false);
  const [portions, setPortions] = useState(1);
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  const current = data?.history[0];
  const count = Math.min(portions, data?.maxPortions || 1);

  useEffect(() => {
    const update = () => {
      if (AppState.currentState === "active") void refresh();
    };
    const sub = AppState.addEventListener("change", update);
    const timer = setInterval(
      update,
      current?.status === "sending" ? 3000 : 30000,
    );
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [refresh, current?.status]);

  function post<T>(body: object) {
    return request<T>(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }
  async function submit(review?: FeedReview, check?: FeedReceipt) {
    try {
      const body = review
        ? {
            action: "confirm",
            id: review.id,
            portions: review.portions,
            expires: review.expires,
            proof: review.proof,
          }
        : { action: "checked", id: check?.id, bowlChecked: true };
      const result = await post<FeedReceipt>(body);
      setMessage(
        check
          ? tr("Bowl check recorded. No food was requested.")
          : result.summary,
      );
      setPortions(1);
    } catch (e) {
      setProblem(
        e instanceof ApiError && e.status < 500
          ? e.message
          : check
            ? tr("Couldn’t save this check.")
            : tr(
                "Delivery unconfirmed. Check the bowl before sending more food.",
              ),
      );
    } finally {
      onUpdate();
      await refresh();
      finish();
    }
  }
  async function reviewFeed(check?: FeedReceipt) {
    if (!begin()) return;
    setProblem("");
    setMessage("");
    try {
      if (check) {
        Alert.alert(
          tr("Have you checked the bowl?"),
          tr(
            "Check the bowl, hopper and feeder in person. This clears the hold without sending food or changing the report.",
          ),
          [
            { text: tr("Cancel"), style: "cancel", onPress: finish },
            {
              text: tr("I checked the bowl"),
              onPress: () => void submit(undefined, check),
            },
          ],
          { cancelable: false },
        );
        return;
      }
      const review = await post<FeedReview>({
        action: "review",
        portions: count,
      });
      if (AppState.currentState !== "active") {
        finish();
        return;
      }
      Alert.alert(
        review.emptyHopper
          ? tr("Run the motor once?")
          : tr("Dispense food now?"),
        review.deviceName +
          "\n" +
          review.description +
          (review.emptyHopper
            ? "\n\n" +
              tr(
                "This sends a real one-portion command. Any food left in the feeder may come out.",
              )
            : "\n\n" + tr("This won’t change the feeding schedule.")),
        [
          { text: tr("Cancel"), style: "cancel", onPress: finish },
          {
            text: review.emptyHopper
              ? tr("Run motor once")
              : tr("Dispense") +
                " " +
                review.portions +
                (review.portions === 1
                  ? " " + tr("portion")
                  : " " + tr("portions")),
            onPress: () => void submit(review),
          },
        ],
        { cancelable: false },
      );
    } catch (e) {
      setProblem(
        e instanceof ApiError
          ? e.message
          : tr("Couldn’t review this feed. No request sent."),
      );
      finish();
      await refresh();
    }
  }

  return (
    <View style={ui.stack}>
      <Text style={ui.link}>{tr("Dispense food")}</Text>
      {error ? (
        <Text style={ui.error}>{tr("Feeder controls unavailable.")}</Text>
      ) : !data ? (
        <Text style={ui.muted}>{tr("Checking local control…")}</Text>
      ) : data.ready ? (
        <>
          {!!data.supervisedUntil && (
            <Text style={ui.muted}>
              {data.emptyHopper
                ? tr(
                    "Empty hopper test · Check that the hopper is empty before you run the motor.",
                  )
                : tr(
                    "Supervised test · One request only. Check the bowl after dispensing.",
                  )}
            </Text>
          )}
          <View style={ui.row}>
            {data.maxPortions > 1 && (
              <Action
                label={tr("Remove one portion")}
                title="−"
                disabled={busy || count <= 1}
                onPress={() => setPortions(count - 1)}
              />
            )}
            <Text>
              {data.emptyHopper
                ? tr("One motor cycle")
                : count +
                  (count === 1 ? " " + tr("portion") : " " + tr("portions"))}
            </Text>
            {data.maxPortions > 1 && (
              <Action
                label={tr("Add one portion")}
                title="+"
                disabled={busy || count >= data.maxPortions}
                onPress={() => setPortions(count + 1)}
              />
            )}
            <Text style={ui.muted}>
              {data.gramsPerPortion === null
                ? data.emptyHopper
                  ? tr("No food loaded")
                  : tr("Weight unknown")
                : tr("About") +
                  " " +
                  Number((count * data.gramsPerPortion).toFixed(2)) +
                  " g"}
            </Text>
          </View>
          <Action
            title={
              busy
                ? tr("Please wait…")
                : data.emptyHopper
                  ? tr("Review motor test")
                  : tr("Review feed")
            }
            primary
            disabled={busy}
            onPress={() => void reviewFeed()}
          />
        </>
      ) : (
        <Text style={ui.muted}>{data.reason}</Text>
      )}
      {!error && !!data?.link && (
        <View style={ui.stack}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showLink }}
            onPress={() => setShowLink((prev) => !prev)}
            style={({ pressed }) => [
              ui.row,
              { minHeight: 44, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Text style={ui.link}>
              {showLink
                ? tr("Hide connection details")
                : tr("Connection details")}
            </Text>
            <Text style={data.link.state === "offline" ? ui.error : ui.muted}>
              {data.link.state === "online"
                ? tr("Online")
                : data.link.state === "offline"
                  ? tr("Offline")
                  : tr("Unverified")}
            </Text>
          </Pressable>
          {showLink && (
            <View style={ui.stack}>
              <Text style={ui.muted}>
                Home Assistant ·{" "}
                {data.link.checkedAt
                  ? tr("Checked") + " " + formats.dateTime(data.link.checkedAt)
                  : tr("Check unavailable")}
              </Text>
              <Text style={ui.muted}>
                {tr("Last output report ·")}{" "}
                {data.link.lastOutput
                  ? data.link.lastOutput.summary +
                    " · " +
                    formats.dateTime(data.link.lastOutput.at)
                  : data.link.state === "online"
                    ? tr("No output reported yet")
                    : tr("Report unavailable")}
              </Text>
            </View>
          )}
        </View>
      )}
      {!!problem && (
        <Text accessibilityRole="alert" style={ui.error}>
          {problem}
        </Text>
      )}
      {!!message && message !== current?.summary && (
        <Text accessibilityLiveRegion="polite">{message}</Text>
      )}
      {!!current && (
        <Text style={current.needsCheck ? ui.error : ui.muted}>
          {formats.dateTime(current.requestedAt)} · {current.summary}
          {current.purpose === "empty-test" ? " " + tr("· No food loaded") : ""}
          {current.checkedAt ? " " + tr("· Bowl checked") : ""}
        </Text>
      )}
      {current?.needsCheck && (
        <Action
          title={tr("Record bowl check")}
          disabled={busy}
          onPress={() => void reviewFeed(current)}
        />
      )}
      {(error || (data && !data.ready)) && (
        <Action
          title={tr("Refresh feeder status")}
          disabled={busy}
          onPress={() => void refresh()}
        />
      )}
    </View>
  );
}
