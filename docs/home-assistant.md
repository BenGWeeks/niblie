# Home Assistant cameras and local feeding

Home Assistant is optional. In **Settings → Household**, connect its origin URL
and a Long-Lived Access Token. Prefer a dedicated Home Assistant user. Niblie
checks access before saving. A failed replacement preserves the working connection.
Only household owners/admins may configure it or discover cameras.

Tokens are encrypted with AES-256-GCM using a per-household key derived from the
persistent BETTER_AUTH_SECRET. They are not returned through the API, embedded in
camera URLs or stored in source. Back up the database and server secret together.
Changing that secret requires reconnecting. Deleting a household deletes its
connection. Disconnecting preserves imported device records but stops their images.

## Optional local feeding

[Manual PLAF103 feeding](local-feeding.md) uses this connection only when a
server operator separately binds the device. Adding a camera or signing in to
Home Assistant leaves dispensing off. Removing or replacing the connection
invalidates pending feed reviews.

## Cameras and rooms

Use **Choose cameras** on the Home Assistant card or select **Home Assistant**
in **Devices → Add device**. Choose a camera and review its name. Niblie copies
the assigned Home Assistant area when you add the camera. Each camera can be
added once per household. Other households cannot view its snapshots.

For an existing camera, open **Devices → Edit device → Location**. When the
location is blank, owners and admins see the area assigned to the camera or
its parent device. The picker marks that room with **Home Assistant**. Choose
a room and save it to share the label with your household. Saved labels stay
in Niblie and take precedence over later changes in Home Assistant.

Niblie uses a fixed read-only template to retrieve [Home Assistant areas](https://www.home-assistant.io/template-functions/areas/).
If that lookup fails, Niblie uses area names from camera states where available.
You can type a location when no rooms are available.

## Camera battery levels

Owners and admins see the last reported percentage and time when selecting
a camera, on its device card and in Device details. Niblie uses the existing
Home Assistant camera directory. A camera must have exactly one percentage
sensor with the battery device class on the same registered device. Cameras
without a matching sensor show no battery indicator. A missing value or
report time is marked unavailable.

The directory refreshes about once a minute while a matching reading is on
screen. This reads Home Assistant’s stored states. It does not request a
snapshot, start a stream or store a battery history. The timestamp is the
Home Assistant report time. Hardware can report less often.
[Live previews and frequent snapshots can keep battery cameras awake](https://www.home-assistant.io/integrations/reolink/#tested-battery-powered-models).
Consider this before enabling automatic sighting capture.

## Animal sightings

The preview refreshes through an authenticated image proxy. To capture animal
activity in the background, enable **Save animal sightings** when adding or
editing each camera. This is off by default and works with the browser closed.

Run the [local recognition service](recognition.md) and its worker
(`bun services/recognition/worker.ts`) with FFmpeg, bridge access and shared
recording storage. On cameras that expose a compatible live stream, the server
requests short video segments from Home Assistant over the local network. The
worker samples the video about once a second to look for activity. When a
segment qualifies, it re-encodes the video as a silent clip at up to 720p and
15 frames per second. Keep the Home Assistant and Niblie clocks in sync.
This can use more bandwidth, storage and processing time than snapshots.
Temporary stream addresses stay on the server.

For live cameras without a compatible stream the worker checks ten snapshots
about one second apart and makes a silent preview from those images. If a
stream fails, the worker uses snapshots temporarily and retries streaming.
Previous snapshot previews keep their original frame rate. Very brief visits
and activity during connection failures may be missed.

For doorways, select **Include other motion** as well, or **All motion** under
**Save moments** on the phone. This also saves movement such as people and
vehicles. The worker checks recent Home Assistant motion and detection
sensors associated with that camera’s device. For supported sensor names,
Niblie labels the event as animal, person or vehicle. A camera’s animal
detection alone gives no pet identity. A custom motion sensor with the motion
device class can provide a general motion event. Independent frame comparison
also checks for sustained changes using the household motion sensitivity.
Lighting changes can trigger clips.

Some cameras expose the latest recorded event through Home Assistant.
For supported completed motion events, Niblie samples a short, silent preview
from that recording. The preview can arrive late and its duration can differ
from the original event. It is labelled as a recording. Home Assistant history
helps classify recent activity. Niblie does not import an archive or need a
Frigate server, Frigate credentials or a particular network address.

All household members can see saved moments. The same recording retention
period applies. Choose **Live only** to stop new capture and keep previews
available. Each member can filter camera notifications by activity type
without affecting capture or anyone else’s preferences.

Turn off **Save animal sightings** to stop capture for a camera. Disconnecting
Home Assistant stops all new snapshots and sightings from that connection.
Niblie leaves Home Assistant assignments and feeder settings unchanged.

The connection intentionally permits operator-configured LAN Home Assistant hosts.
Use an appropriate deployment network policy for outbound access. Requests use only
fixed Home Assistant API paths and do not follow redirects with the token.

See the [Home Assistant REST API](https://developers.home-assistant.io/docs/api/rest/)
and [authentication documentation](https://developers.home-assistant.io/docs/auth_api/).
