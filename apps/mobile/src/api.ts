import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";
import { expoClient } from "@better-auth/expo/client";
import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";
import { reloadAppAsync } from "expo";

import { initialServer, serverOrigin } from "./server-url";

const allowHttp = Constants.expoConfig?.extra?.allowInsecureServer === true;
export const API_URL = initialServer(
  SecureStore.getItem("niblie-server-url"),
  process.env.EXPO_PUBLIC_API_URL,
  allowHttp,
  __DEV__,
);
const client = API_URL
  ? createAuthClient({
      baseURL: API_URL,
      plugins: [
        twoFactorClient(),
        expoClient({
          scheme: "niblie",
          storagePrefix:
            "niblie-" +
            Array.from(API_URL)
              .map((c) => c.charCodeAt(0).toString(16).padStart(2, "0"))
              .join(""),
          storage: SecureStore,
        }),
      ],
    })
  : null;
export function getAuthClient() {
  if (!client) throw new Error("Connect to a Niblie server first.");
  return client;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(API_URL + path, {
    ...options,
    headers: { ...options.headers, Cookie: await getAuthClient().getCookie() },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new ApiError(
      response.status,
      data?.error ?? "Could not load your household.",
    );
  if (data == null) throw Error("The server returned an unreadable response.");
  return data;
}
export type Pet = {
  id: string;
  name: string;
  species: string;
  breed?: string;
  color: string;
  notes?: string;
  photoFilename?: string | null;
  dateOfBirth?: string | null;
};
export type Device = {
  id: string;
  name: string;
  kind: string;
  location?: string;
  streamKey?: string | null;
  homeAssistantEntityId?: string | null;
  localFeeding?: { supported: boolean; note: string | null };
  model?: string | null;
  enabled: boolean;
};
export type Recording = {
  id: string;
  petId?: string | null;
  petIds?: string[];
  animalReview?: "unidentified" | "animals" | "none";
  identityReviewedAt?: string | null;
  recognition?: {
    referenceVersion?: string;
    status: "matched" | "uncertain";
    matches: { petId: string }[];
  } | null;
  deviceId: string;
  startedAt: string;
  durationSeconds: number;
  estimatedGrams?: number;
  confidence?: number;
};

export async function configureServer(value: string) {
  const server = serverOrigin(value, allowHttp);
  const response = await fetch(server + "/api/health", {
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!response?.ok)
    throw new Error(
      "Could not reach that server. Check the address and your connection.",
    );
  const health = await response.json().catch(() => null);
  if (health?.app !== "Niblie" || health.apiVersion !== 1)
    throw new Error(
      "That address does not identify a compatible Niblie server.",
    );
  await SecureStore.setItemAsync("niblie-server-url", server);
  await reloadAppAsync("Niblie server changed");
}
