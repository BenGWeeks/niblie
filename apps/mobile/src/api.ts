import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";
import { expoClient } from "@better-auth/expo/client";
import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";
import { reloadAppAsync } from "expo";

export const API_URL: string = (
  SecureStore.getItem("niblie-server-url") ?? process.env.EXPO_PUBLIC_API_URL ?? "https://pets.example.com"
).replace(/\/$/, "");
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [
    twoFactorClient(),
    expoClient({
      scheme: "niblie",
      storagePrefix: "niblie-"+Array.from(API_URL).map(c=>c.charCodeAt(0).toString(16).padStart(2,"0")).join(""),
      storage: SecureStore,
    }),
  ],
});
export async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(API_URL + path, {
    ...options,
    headers: { ...options.headers, Cookie: await authClient.getCookie() },
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error ?? "Could not load your household.");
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
  streamKey?: string;
};
export type Recording = {
  id: string;
  petId?: string;
  deviceId: string;
  startedAt: string;
  durationSeconds: number;
  estimatedGrams?: number;
  confidence?: number;
};

export async function configureServer(value: string) {
  const url=new URL(value.includes("://")?value:"https://"+value);
  if(url.username||url.password||url.search||url.hash||url.pathname!=="/")throw new Error("Enter only your server address, without a path or login details.");
  if(url.protocol!=="https:" && !(url.protocol==="http:"&&Constants.expoConfig?.extra?.allowInsecureServer===true))throw new Error("Use an HTTPS server address.");
  const response=await fetch(url.origin+"/api/health",{signal:AbortSignal.timeout(6000)}).catch(()=>null);
  if(!response?.ok)throw new Error("Could not reach that server. Check the address and your connection.");
  const health=await response.json();if(health.app!=="Niblie"||health.apiVersion!==1)throw new Error("That address does not identify a compatible Niblie server.");
  await SecureStore.setItemAsync("niblie-server-url",url.origin);await reloadAppAsync("Niblie server changed");
}
