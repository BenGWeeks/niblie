import { translator } from "../../web/src/lib/language";
import { storedLanguage } from "./stored-language";
import { Platform } from "react-native";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import * as Notifications from "expo-notifications";
import {
  AndroidImportance,
  AndroidNotificationVisibility,
} from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { API_URL, ApiError, request } from "./api";
import {
  checkSnapshot,
  nextPhone,
  parseRegistration,
  startPhone,
  type PhoneSnapshot,
  type PhoneRegistration,
} from "./local-notifications-state";

const key = "niblie-local-alerts-v1";
const task = "niblie-local-refresh";
const channel = "local-updates";
const notificationId = "niblie-local-batch";
const subscribers = new Set<() => void>();
export function watchLocalPhone(callback: () => void) {
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}
function changed() {
  for (const callback of subscribers) callback();
}

// Foreground refresh, background work and account changes can overlap. Serialize
// all state changes and invalidate an in-flight check immediately on revocation.
let sequence = Promise.resolve();
let generation = 0;
let active: AbortController | undefined;
let nextCheck = 0;
function exclusive<T>(work: () => Promise<T>) {
  const result = sequence.then(work);
  sequence = result.then(
    () => {},
    () => {},
  );
  return result;
}
async function load() {
  return parseRegistration(await SecureStore.getItemAsync(key));
}
async function store(registration: PhoneRegistration) {
  await SecureStore.setItemAsync(key, JSON.stringify(registration), {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

async function unregister() {
  if (await TaskManager.isTaskRegisteredAsync(task))
    await BackgroundTask.unregisterTaskAsync(task);
}
async function clear() {
  await SecureStore.deleteItemAsync(key);
  nextCheck = 0;
  await Promise.allSettled([
    unregister(),
    Notifications.cancelScheduledNotificationAsync(notificationId),
    Notifications.dismissNotificationAsync(notificationId),
  ]);
  changed();
}
export function disableLocalPhone() {
  generation++;
  active?.abort();
  return exclusive(clear);
}

async function hasPermission() {
  const { granted } = await Notifications.getPermissionsAsync();
  if (!granted) return false;
  if (Platform.OS !== "android" || Platform.Version < 26) return true;
  const current = await Notifications.getNotificationChannelAsync(channel);
  return !!current && current.importance !== AndroidImportance.NONE;
}
async function registerBackground() {
  if (
    !(await TaskManager.isAvailableAsync()) ||
    (await BackgroundTask.getStatusAsync()) !==
      BackgroundTask.BackgroundTaskStatus.Available
  )
    return;
  if (!(await TaskManager.isTaskRegisteredAsync(task)))
    await BackgroundTask.registerTaskAsync(task, { minimumInterval: 15 });
}

export async function localPhoneStatus() {
  const saved = await load();
  if (!saved || saved.server !== API_URL) {
    const permission = await Notifications.getPermissionsAsync();
    return !permission.granted && !permission.canAskAgain ? "denied" : "off";
  }
  if (!(await hasPermission())) return "blocked";
  const background = await Promise.all([
    TaskManager.isTaskRegisteredAsync(task),
    BackgroundTask.getStatusAsync(),
  ])
    .then(
      ([registered, status]) =>
        registered && status === BackgroundTask.BackgroundTaskStatus.Available,
    )
    .catch(() => false);
  return background ? "on" : "foreground";
}

async function snapshot() {
  const controller = new AbortController();
  active = controller;
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    return checkSnapshot(
      await request<PhoneSnapshot>("/api/v1/notifications/phone", {
        signal: controller.signal,
      }),
    );
  } finally {
    clearTimeout(timeout);
    active = undefined;
  }
}

export function enableLocalPhone() {
  const current = generation;
  return exclusive(async () => {
    if (current !== generation || !API_URL) return;
    if (Platform.OS === "android")
      await Notifications.setNotificationChannelAsync(channel, {
        name: "Niblie updates",
        importance: AndroidImportance.DEFAULT,
        lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
      });
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain)
      await Notifications.requestPermissionsAsync();
    if (!(await hasPermission())) return "blocked";
    if (current !== generation) return;
    const report = await snapshot();
    if (current !== generation) return;
    if (!report.enabled) return "empty";
    await store(startPhone(API_URL, report));
    nextCheck = Date.now() + 60000;
    // Background refresh is an optional capability. Foreground checks work
    // even if the platform or the current build restricts background tasks.
    await registerBackground().catch(() => {});
    changed();
    return "enabled";
  });
}

export function checkLocalPhone() {
  const current = generation;
  return exclusive(async () => {
    if (current !== generation || Date.now() < nextCheck) return;
    const saved = await load();
    if (!saved) return;
    if (!API_URL || saved.server !== API_URL || !(await hasPermission())) {
      await clear();
      return;
    }
    nextCheck = Date.now() + 60000;
    let report: PhoneSnapshot;
    try {
      report = await snapshot();
    } catch (error) {
      if (current !== generation) return;
      if (error instanceof ApiError && [401, 403, 409].includes(error.status)) {
        await clear();
        return;
      }
      throw error;
    }
    if (current !== generation) return;
    const update = nextPhone(saved, API_URL, report);
    if (!update) {
      await clear();
      return;
    }
    // Persist before scheduling: a retry or process restart cannot alert twice.
    await store(update.registration);
    if (current !== generation || !update.notify) return;
    const tr = translator(storedLanguage());
    await Notifications.scheduleNotificationAsync({
      identifier: notificationId,
      content: {
        title: "Niblie",
        body: tr("You have new updates. Open Niblie to review them."),
        data: {
          screen: "notifications",
          ...(update.tap ? { tap: update.tap } : {}),
        },
        sound: "default",
      },
      trigger: Platform.OS === "android" ? { channelId: channel } : null,
    });
  });
}

if (!TaskManager.isTaskDefined(task))
  TaskManager.defineTask(task, async () => {
    try {
      await checkLocalPhone();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
