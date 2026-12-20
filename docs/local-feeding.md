# Manual feeding on the Granary PLAF103

The pilot supports **one camera-free PLAF103**. Manual dispensing is
**off by default**.

| Capability               | Verification                                                                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local network connection | One physical PLAF103 with saved firmware version 1.1.1 connected to the monitoring link and appeared available in Home Assistant.                                                                                                     |
| Dispensing and receipts  | Web and Android flows tested with simulated hardware. A separate integration test used Home Assistant Core 2026.12.2, Petlibro Local 0.3.0 and a simulated feeder. It covered discovery, full and short output, and duplicate events. |
| Schedule                 | Niblie displays a saved copy. The current onboard plan and its execution have not been independently verified.                                                                                                                        |
| Physical motor           | One supervised empty-hopper test sent one signed command. The feeder reported one cycle after about 20 seconds. This does not establish that food came out. The normal monitoring link still blocks all motor commands.               |
| Mobile builds            | Android and iOS bundles exported. The diagnostic panel still needs testing on physical phones.                                                                                                                                        |

## Before loading food

**The remote lock leaves the feeder’s own timer running.** A saved plan in
Niblie may be out of date. If the food has jammed before or is unsuitable,
keep the feeder out of service and arrange feeding separately. Avoid repeat
dispense attempts.

The [PLAF103 manual](https://image.chewy.com/is/content/catalog/661230_UseAndCareInstructions._V1689172527_.pdf)
specifies dry kibble 2–15 mm in diameter. Size alone cannot establish that
another type of feed will pass through the rotor. Disconnect the adapter and
remove any backup batteries before emptying or cleaning. Keep fingers clear
of the rotor. Follow [PETLIBRO’s blockage guidance](https://designlibro.zendesk.com/hc/en-us/articles/43887317223705-What-should-I-do-if-my-Granary-Smart-Feeder-shows-a-Rotor-Stuck-error-AF103-PLAF103)
and check the outlet before returning the feeder to service.

## How the connection works

Niblie sends a confirmed request to the household's Home Assistant server.
The community [Petlibro Local integration](https://github.com/j4n-e4t/petlibro_local)
communicates with the feeder through local MQTT. The PLAF203 camera bridge
handles video separately. This feature does not use a PETLIBRO Cloud account,
a cloud fallback, camera recognition or automated top-ups.

The [integration's setup notes](https://github.com/j4n-e4t/petlibro_local/tree/29cacbd8d302d7212fd9f6fad78227f81efd7f89)
describe testing on a single PLAF103. Confirm compatibility before relying on
it. The feeder uses plaintext MQTT. Keep the shared broker private and isolate
any feeder-facing connection. Restrict it to the intended device and the
topics it needs. Avoid household-wide DNS changes or exposing an anonymous
listener. If the network cannot isolate the feeder, leave control off.

For a monitored setup, the [optional PLAF103 link](../services/plaf103-link/README.md)
lets the feeder report status and output while blocking motor commands and
schedule changes. This path has been exercised with a synthetic MQTT 3.1
feeder, Mosquitto 2.1.4, Home Assistant 2026.12.2 and Petlibro Local 0.3.0.
The link does not deliver commands to dispense food.

Record the feeding schedule first. Obtain specific approval before any routing
change, restart or physical test. Choose **Acknowledge only** for schedule
requests. The integration's other option clears the onboard plan. Verify the
schedule, independent feeding arrangements and local connectivity before
enabling control. A Wi-Fi entry alone only identifies a network client.

## Camera feeders and shared DNS

The PLAF203 bridge provides live pictures and recordings. The motor uses a
separate connection. The [PLAF203 manual](https://device.report/manual/10399086)
describes one Wi-Fi flash per second as readiness to connect to the app.
The work status light indicates a blockage or motor fault. Check the two
lights separately and confirm that the camera picture is current.
Leave the saved Wi-Fi and feeding plan intact while diagnosing a flashing light.

### What we verified

On a PLAF203 with hardware 1.0.7 and **last recorded firmware 3.1.59**, the
camera remained accessible. The feeder connected to the local server on TCP
8883, requested the PETLIBRO broker hostname and rejected the local server's
certificate during TLS negotiation. The session ended before MQTT sign-in.
No feed command was sent. This result alone cannot tell us which certificate
checks the feeder enforces.

A network-wide DNS override for `mqtt.us.petlibro.com` can affect multiple
PETLIBRO products. The PLAF103 link handles one paired feeder over plaintext
MQTT on 1883. Forwarding port 8883 to 1883 cannot complete a TLS handshake.
Prefer a DNS policy scoped to the intended feeder. Removing an override may
reconnect devices to PETLIBRO.

### Local control options

| Project                                                                                                                                 | Evidence for the PLAF203                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Petlibro Home Assistant](https://github.com/tannerln7/Petlibro-Home-Assistant/blob/f698bee707d9e3c4b56b1ab76cce903766c9e599/README.md) | Tested on 3.1.48 with plaintext MQTT and a service installed on the feeder.                                                                                                                                                                                                                                                                                                                                  |
| [Tower toolkit](https://github.com/rgnv/haos-petlibro-local/blob/994c76bea041c1c4b041d2ff16bfd3fcd409c9bc/docs/01-tower-plaf203.md)     | Adds patches tested on 3.1.54 and requires changes on the feeder. Compatibility with 3.1.59 is unverified.                                                                                                                                                                                                                                                                                                   |
| [Petlibro Local](https://github.com/smcneece/petlibro-local/blob/3e1f7c9610ae74eb3fa9000d906eace3699ee551/docs/devices.md)              | Basic camera feeder support uses [plaintext MQTT](https://github.com/smcneece/petlibro-local/blob/3e1f7c9610ae74eb3fa9000d906eace3699ee551/docs/mqtt-protocol.md).                                                                                                                                                                                                                                           |
| [Petlibro integration for Home Assistant](https://github.com/jjjonesjr33/petlibro/pull/331)                                             | The 3.1.59 report covers local motion detection. [Manual feeding](https://github.com/jjjonesjr33/petlibro/blob/132e68d22898467b6b7da9db46e1d8da056a0d31/custom_components/petlibro/devices/feeders/granary_smart_camera_feeder.py#L491-L496) uses the [vendor cloud API](https://github.com/jjjonesjr33/petlibro/blob/132e68d22898467b6b7da9db46e1d8da056a0d31/custom_components/petlibro/api.py#L204-L210). |

**Schedule risk with Tower.** Its [connection procedure](https://github.com/rgnv/haos-petlibro-local/blob/994c76bea041c1c4b041d2ff16bfd3fcd409c9bc/docs/01-tower-plaf203.md#L58-L59)
sends empty feeding plans. The [State Agent](https://github.com/tannerln7/Petlibro-Home-Assistant/blob/f698bee707d9e3c4b56b1ab76cce903766c9e599/README.md#L70-L73)
runs alongside the factory software, but existing meals may be affected.
Use a spare unit for testing. Check the plan after reconnection and verify
a scheduled feed with the local server offline before relying on it.

The separate [replacement firmware prototype](https://github.com/tannerln7/Petlibro-Home-Assistant/blob/a25ba8e3fc1703d1f26315eaa4df07aa71a581de/firmware/plaf203/README.md)
runs in an emulator. It simulates feeding and lacks physical motor control,
offline scheduling and camera capture at the linked revision.

### Feeding while offline

[PETLIBRO’s PLAF203 guidance](https://designlibro.zendesk.com/hc/en-us/articles/44154385755545-Pre-sale-inquiries-about-the-Granary-Camera-feeder-AF203-PLAF203)
says a powered feeder should follow its stored schedule offline. A cached
next-feed time cannot confirm the current plan or delivery. Check the bowl
at the next scheduled time before adding food manually.

When a portion is due, the [dual-bowl manual](https://ipet.ch/media/file_attachments/attachment/PLAF203-5L-Camera_WIFI_Feeder-Dual_Food_Tray-User_Manual-EN-DE-20221118_compressed.pdf#page=7)
says to hold **Unlock** for five seconds and press **Manual Feeding** once
for one portion. Check that food came out before considering another feed.

## Connect Niblie

1. Apply the web database migrations through `0028_manual_output`. Configure
   a persistent, private `BETTER_AUTH_SECRET` of at least 32 characters.
2. Connect [Home Assistant](home-assistant.md) in **Settings → Household**.
   The server uses this household’s encrypted credentials. The account must
   be able to read services, render the fixed device lookup and call
   [`petlibro_local.feed`](https://github.com/j4n-e4t/petlibro_local/blob/29cacbd8d302d7212fd9f6fad78227f81efd7f89/custom_components/petlibro_local/services.yaml).
3. Verify the physical model and match the device in Home Assistant. Use the
   **Home Assistant registry device ID** from the device page URL. Never use
   a serial number, camera UID, IP address, display name or MQTT credentials
   in the binding. Use the household ID from the authenticated
   `/api/v1/household` response and the Niblie device ID from its page URL.
4. Create a private, server-readable `feeder.local.json` outside the web root.
   Keep it out of Git. Set `LOCAL_FEEDER_FILE` in the server environment to its
   absolute path. For Compose, use `/config/feeder.local.json` inside the
   read-only config mount. Use the exact saved Home Assistant origin, including
   any port, with no trailing slash. Replace the placeholders below.

```json
{
  "enabled": false,
  "householdId": "<Niblie household ID>",
  "deviceId": "<Niblie feeder ID>",
  "homeAssistantOrigin": "https://ha.example.invalid",
  "homeAssistantDeviceId": "<32 lowercase hexadecimal characters>",
  "maxPortions": 1
}
```

5. From `apps/web`, use the same runtime environment and database as the web
   service. Run `bun run feeder:check`. If several PLAF103s exist, append the
   Niblie device ID. This reads the saved configuration, services and event
   directory. It never runs a feeder action. Exit code 2 means control is
   disabled or incomplete, 1 means the check failed and 0 means the connection
   checks passed. A passing check does not prove physical delivery.
6. Keep `enabled` false in a monitoring installation. Changing this flag alone
   cannot enable a motor through the monitoring link. A separate command path
   and explicit approval are required for a supervised trial. Start with
   one portion. The default maximum is one, the supported range is 1–10 and
   this limit applies per request. Only raise it after weighing the output.
   To disable new requests set `enabled` back to false. Niblie reads the file
   for each review and confirmation. A command already sent cannot be recalled.

## Check the connection and schedule

On the feeder page, open **Connection details**. On a phone, find the feeder
on **Home**. Owners and admins can check the local link while dispensing
is switched off.

| What you see       | How to interpret it                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Online             | Home Assistant considers the paired output entity available. Before its first report the entity may have no event value.                         |
| Offline            | The entity is unavailable. Check power, Wi-Fi and the local services.                                                                            |
| Unverified         | The saved pairing or connection could not be verified.                                                                                           |
| Last status check  | When Home Assistant responded to the query. The physical heartbeat time can differ.                                                              |
| Last output report | The last output Home Assistant exposes, with its report time, source and portions when known. The feeder cannot prove which animal ate the food. |

On mobile, open **Home → the feeder → View feeding schedule**. On the web,
the schedule card shows the same copy saved in the device snapshot. The date on
that card is independent of the last status check. Acknowledging a schedule
request preserves the existing plan. It does not download or edit that plan.
See the [schedule acknowledgement implementation](https://github.com/j4n-e4t/petlibro_local/blob/29cacbd8d302d7212fd9f6fad78227f81efd7f89/custom_components/petlibro_local/coordinator.py#L232-L253).

A [scheduled feeding warning](bridge.md#failed-feed-alerts) can come from a
complete local output report even when manual dispensing is locked. A missing
report cannot show whether a planned feed took place.

## Use and verification

On web open **Devices → the feeder → Dispense food**. On mobile find the
feeder on **Home**. Only an owner or admin signed in with two-factor
authentication can review, confirm or clear a hold. Choose the portion count,
check the feeder name and estimated weight, then explicitly confirm. The
estimate comes from the current food and portion calibration. An uncalibrated
portion shows **Weight unknown**. Calibrating food never sends a command.

Each review expires after 60 seconds. The server checks the account, pairing,
previous receipt and calibration again, then records the request before
sending it. The confirmed request is never replayed after a timeout or restart.
A two-minute cooldown also applies after a recent feed.

| Receipt                   | What to do                                                                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Waiting for the feeder    | Wait for the result. Niblie waits up to 45 seconds for an output report after acknowledgement. An interrupted request becomes unconfirmed after 90 seconds. |
| Empty hopper test         | A device-reported cycle with no food loaded. No weight or intake is assigned. A late observation preserves any inspection hold.                             |
| Feeder reported portions  | Check actual output during commissioning. A receipt does not measure what any pet ate.                                                                      |
| Short feed or feed failed | Inspect the bowl, hopper and feeder. Check for a jam or an empty hopper.                                                                                    |
| Delivery unconfirmed      | Food may have been dispensed. Check in person before making another request.                                                                                |

Only a fresh matching manual [grain output event](https://github.com/j4n-e4t/petlibro_local/blob/29cacbd8d302d7212fd9f6fad78227f81efd7f89/custom_components/petlibro_local/event.py)
can report portions. A command acknowledgement alone leaves the result
unconfirmed. The event has no shared request ID with Niblie. Avoid using other
manual controls at the same time, as an identical feed could be mistaken for
the requested one. The app cannot predict a future onboard scheduled feed.

Unresolved results appear on Home and block further manual feeds. After
checking in person, choose **Record bowl check**. This preserves the report
and sends no food. [Phone alerts](bridge.md#failed-feed-alerts) are optional.
Home's timeline records manual requests separately from scheduled feed windows
and pet sightings.
