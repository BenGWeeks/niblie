"use client";
import { authClient } from "./auth-client";
export async function signOutAndReset() {
  const result = await authClient.signOut();
  if (result.error) {
    window.alert(
      "Could not sign out. Please check your connection and try again.",
    );
    return;
  }
  // A full navigation destroys all cached private data before another account signs in.
  window.location.replace("/login");
}
