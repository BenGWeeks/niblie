import { nip19, SimplePool, verifyEvent } from "nostr-tools";
export async function nostrProfile(npub: string) {
  const decoded = nip19.decode(npub);
  if (decoded.type !== "npub")
    throw new Error("Enter a public npub identifier.");
  const relays = [
      "wss://relay.damus.io",
      "wss://nos.lol",
      "wss://relay.primal.net",
    ],
    pool = new SimplePool();
  try {
    const event = await pool.get(relays, {
      kinds: [0],
      authors: [decoded.data],
    });
    if (!event || !verifyEvent(event))
      throw new Error("Could not verify this Nostr profile.");
    const data = JSON.parse(event.content);
    let image: string | undefined;
    if (typeof data.picture === "string") {
      const url = new URL(data.picture);
      if (url.protocol === "https:" && !url.username && !url.password)
        image = url.href;
    }
    return { url: `https://primal.net/p/${npub}`, image };
  } finally {
    pool.close(relays);
  }
}
