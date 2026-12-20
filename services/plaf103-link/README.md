# Commissioning the PLAF103 link

This optional service connects **one** camera-free PLAF103 to an isolated MQTT listener. It relays the device reports that [Petlibro Local 0.3.0](https://github.com/j4n-e4t/petlibro_local/tree/29cacbd8d302d7212fd9f6fad78227f81efd7f89) uses in Home Assistant. Install it separately from the web app. It is absent from the default Compose stack.

**Monitoring by default.** The normal entry point rejects commands to operate the motor, reboot, change settings or write a feeding plan. It only passes a status query and fresh replies to pending events and time requests. A schedule reply containing `plans`, even an empty list, is discarded. A connection loss clears outstanding replies. This entry point cannot deliver a manual feed, even if someone enables a binding in Niblie.

## Before connecting hardware

1. Record the existing schedule and provide a way to feed independently during the trial. Confirm the device identity, firmware, network address reservation and Home Assistant time zone. Do not reset the feeder to test connectivity.
2. Register only the intended device with **Petlibro Local**. Select **Acknowledge only**, disable the **Feed** and **Reboot** buttons in Home Assistant and keep the [Niblie binding](../../docs/local-feeding.md) disabled. Home Assistant still registers its actions independently of the buttons.
3. Restrict the listener to a protected private interface and the intended feeder at the firewall. The firmware uses plaintext MQTT 3.1 with a shared login. The IP and client ID checks prevent accidental pairing but provide no cryptographic proof of identity. Use a dedicated network or equivalent isolation. Keep the upstream broker on an internal network. Never expose either broker to the Internet.
4. Give the link a dedicated private broker identity. Under the single device prefix `dl/PLAF103/<serial>/device/`, grant write access to `heart/post`, `ntp/post`, `event/post` and `service/post`, and read access to `event/sub`, `ntp/sub` and `service/sub`. Grant no other topics. Keep existing clients' rights unchanged. Use a protected local connection to the broker, which also uses port 1883.
5. Check the actual hostname used by the feeder before routing. [Upstream](https://github.com/j4n-e4t/petlibro_local#setup) documents `mqtt.us.petlibro.com` on one unit. The mobile app and the feeder can use different hosts. Prefer a rule scoped to this device. A shared rule can disconnect other PETLIBRO products from their remote controls and status reports. Obtain approval for the scope, retain the original DNS settings and prepare rollback. Test both A and AAAA responses and check that other names resolve normally. A DNS forwarder must never send requests back to a router that depends on it.

## Private configuration

Set `PLAF103_CONFIG` to the absolute path of an owner-only JSON file outside the web root, mounted read-only and readable by the service user. Use permissions `0600` or `0400`. The following placeholders deliberately fail validation.

```json
{
  "model": "PLAF103",
  "serial": "<feeder serial>",
  "bindAddress": "<private IPv4 on the protected interface>",
  "feederAddress": "<reserved private IPv4 of the feeder>",
  "brokerHost": "<private broker address>",
  "brokerUser": "<restricted broker identity>",
  "brokerPassword": "<unique random secret at least 24 characters long>"
}
```

The current pilot requires a 17-character alphanumeric MQTT client ID matching the serial, a single private /24 for the feeder and listener and a separate private broker subnet. The broker host may also be the internal service name `mosquitto`. Leave debug logging off. No device credentials belong in the upstream broker account.

## Supervised commissioning

The optional `supervised-start.ts` entry point is separate from `bun run start`.
Only use it for an explicitly authorised physical test with someone at the
feeder. Leave the installation in monitoring mode for ordinary operation.

A private `PLAF103_TRIAL_FILE` binds the registered serial and Home Assistant
device ID to one short-lived trial. A matching server binding must set
`maxPortions` to one. Its private trial object contains an independent random
32-byte hex key and start and expiry times in milliseconds, no more than ten
minutes apart. Keep trial material outside the repository and UI.
`PLAF103_TRIAL_STATE` is a persistent service-owned directory with mode 0700.
The runner checks the signature, clock, device heartbeat and recent output.
It consumes the one-use marker on disk before releasing the command and
never retries it. Preserve spent markers across restarts.

The optional web binding field `emptyHopper: true` labels an authorised test
and suppresses weight estimates. **The motor still runs.** Check the hopper
before confirming. Record food delivery separately from a motor report.
After the test, disable the web binding, restore the monitoring entry point,
remove expired trial material and verify the monitoring heartbeat. Avoid
changing the schedule or restarting the feeder.

## Verification

Use Bun for dependencies and Node 22.23.3 or a recent Node 24 for execution. From this directory, run `bun install --frozen-lockfile --ignore-scripts` and `bun run check`. The tests use synthetic identities and loopback sockets. No live device, DNS change or credential is needed.

Once the network safeguards are in place, run `bun run start` as an unprivileged service account. Check for the private broker connection, then a feeder heartbeat and an available output event in Home Assistant. Run `bun run feeder:check` from `apps/web`. A disabled binding should still produce exit code 2. Verify the next scheduled output in person. A reported portion cannot establish how much an animal ate.

If anything is unexpected, restore the original device route or DNS configuration and stop the link. Keep the saved feeding plan intact. DNS caches and existing MQTT sessions can delay the switch. Restoring a route may reconnect a device to PETLIBRO. Do not power-cycle equipment, manually dispense or change the schedule without separate permission.
