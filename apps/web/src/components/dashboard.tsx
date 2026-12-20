"use client";
import { isGoat } from "@/lib/animal-species";
import { cameraSubjects } from "@/lib/camera-events";
import { matchesEvent } from "@/lib/moment-activity";
import { useDates } from "./date-preferences";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import useSWR from "swr";
import { signOutAndReset } from "@/lib/sign-out";
import {
  ArrowDownToLine,
  ArrowRight,
  Camera,
  CircleHelp,
  Clock3,
  Droplets,
  Film,
  Heart,
  Home,
  Images,
  Leaf,
  LogOut,
  Monitor,
  Plus,
  Settings,
  Scale,
  ShieldCheck,
  Sprout,
  Sparkles,
  Target,
  Video,
  Wifi,
  X,
} from "lucide-react";
import type { Device, Household, Pet, Recording } from "@/lib/types";
import { demoDevices, demoPets, demoRecordings } from "@/lib/demo";
import { authClient } from "@/lib/auth-client";
import { BrandLogo } from "./brand";
import { Button } from "./ui/button";
import { CameraTile, hasCamera } from "./camera-tile";
import { LiveCamera } from "./live-camera";
import { TvView } from "./tv-view";
import { ModalDialog } from "./modal-dialog";
import { FountainReading } from "./fountain-reading";
import { FamilyPanel } from "./family-panel";
import { PetPortrait } from "./pet-portrait";
import { RecordingSettings } from "./recording-settings";
import { DeviceHelp } from "./device-help";
import { AccountMenu } from "./account-menu";
import { SettingsTabs } from "./settings-tabs";
import { TodayDashboard } from "./today-dashboard";
import { FeedingWarnings } from "./feeding-warnings";
import { HomeAssistantSettings } from "./home-assistant-settings";
import {
  CameraBattery,
  CameraRoom,
  DeviceConnectionFields,
} from "./device-connection-fields";
import { HouseholdSwitcher } from "./household-switcher";
import { RecordingPlayer } from "./recording-player";
import { MomentAnimals } from "./moment-animals";
import Image from "next/image";

type View =
  | "overview"
  | "training"
  | "foods"
  | "devices"
  | "cameras"
  | "pets"
  | "recordings"
  | "settings"
  | "tv";
const nav = [
  { key: "overview", label: "Home", icon: Home },
  { key: "devices", label: "Devices", icon: Wifi },
  { key: "pets", label: "Pets", icon: Heart },
  { key: "training", label: "AI Training", icon: Sparkles },
  { key: "settings", label: "Settings", icon: Settings },
] as const;
const emoji = (species: string) =>
  isGoat(species)
    ? "🐐"
    : /cat/i.test(species)
      ? "🐈"
      : /dog/i.test(species)
        ? "🐕"
        : "🌿";
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error ?? "Please try again.");
  return d;
}
export function Dashboard({
  view = "overview",
  demo = false,
  children,
}: {
  view?: View;
  demo?: boolean;
  children?: ReactNode;
}) {
  const { dateTime } = useDates();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [deviceSource, setDeviceSource] = useState<"manual" | "home-assistant">(
    "manual",
  );
  const [form, setForm] = useState<"pet" | "device" | null>(null);
  const [saving, setSaving] = useState(false);
  const [camera, setCamera] = useState<Device | null>(null);
  const [clip, setClip] = useState<Recording | null>(null);
  const [message, setMessage] = useState("");
  const [momentDevice, setMomentDevice] = useState("");
  const [momentPet, setMomentPet] = useState("");
  const [momentType, setMomentType] = useState("animal");
  const {
    data,
    error: loadError,
    isLoading,
    mutate,
  } = useSWR(
    demo || !session?.user.id ? null : ["household-dashboard", session.user.id],
    async () => {
      const home = await api<Household>("/api/v1/household");
      const [p, d, r] = await Promise.all([
        api<{ pets: Pet[] }>("/api/v1/pets"),
        api<{ devices: Device[] }>("/api/v1/devices"),
        api<{ recordings: Recording[] }>("/api/v1/recordings"),
      ]);
      return {
        home,
        pets: p.pets,
        devices: d.devices,
        recordings: r.recordings,
      };
    },
    {
      revalidateOnFocus: true,
      shouldRetryOnError: false,
      refreshInterval: 15000,
    },
  );
  const pets = demo ? demoPets : (data?.pets ?? []);
  const devices = demo ? demoDevices : (data?.devices ?? []);
  const recordings = demo ? demoRecordings : (data?.recordings ?? []);
  const filterQuery = new URLSearchParams();
  if (momentDevice) filterQuery.set("deviceId", momentDevice);
  if (momentPet) filterQuery.set("petId", momentPet);
  const {
    data: filteredClips,
    error: filterError,
    isLoading: filtering,
  } = useSWR(
    !demo && session?.user.id && (momentDevice || momentPet)
      ? ["filtered-moments", session.user.id, filterQuery.toString()]
      : null,
    async ([, , query]: string[]) =>
      api<{ recordings: Recording[] }>(`/api/v1/recordings?${query}`),
    { shouldRetryOnError: false },
  );
  const candidateRecordings = demo
    ? recordings.filter(
        (r) =>
          (!momentDevice || r.deviceId === momentDevice) &&
          (!momentPet ||
            (momentPet === "unidentified" ? !r.petId : r.petId === momentPet)),
      )
    : momentDevice || momentPet
      ? (filteredClips?.recordings ?? [])
      : recordings;
  const shownRecordings = candidateRecordings.filter(
    (r) =>
      !momentType ||
      (momentType === "none"
        ? r.animalReview === "none"
        : matchesEvent(r, momentType)),
  );
  const home: Household | null = demo
    ? { id: "demo", name: "Clover Cottage", role: "owner" }
    : (data?.home ?? null);
  const error = loadError instanceof Error ? loadError.message : "";
  const loading = !demo && (sessionPending || isLoading);
  const load = async () => {
    await mutate();
  };
  const prefix = demo ? "/demo" : "/app";
  function closeForm() {
    setForm(null);
    setMessage("");
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (demo) {
      setMessage(
        "This is a sample household. Sign in to manage your family’s animals and devices.",
      );
      return;
    }
    setSaving(true);
    setMessage("");
    const fields = new FormData(event.currentTarget);
    const data = Object.fromEntries(fields.entries());
    delete data.photo;
    delete data.addReference;
    try {
      const saved = await api<{ pet?: Pet }>(
        form === "pet" ? "/api/v1/pets" : "/api/v1/devices",
        {
          method: "POST",
          body: JSON.stringify(
            fields.has("recordSightings")
              ? {
                  ...data,
                  recordSightings: true,
                  recordMotion: fields.has("recordMotion"),
                }
              : data,
          ),
        },
      );
      const photo = fields.get("photo");
      if (saved.pet && photo instanceof File && photo.size) {
        const upload = new FormData();
        upload.set("photo", photo);
        const response = await fetch(`/api/v1/pets/${saved.pet.id}/photo`, {
          method: "POST",
          body: upload,
        });
        if (!response.ok)
          setMessage(
            "Animal added. The profile photo could not be saved; open their profile to try again.",
          );
        if (fields.get("addReference")) {
          const reference = await fetch(
            `/api/v1/pets/${saved.pet.id}/references`,
            { method: "POST", body: upload },
          );
          if (!reference.ok)
            setMessage(
              "Animal added. The reference photo could not be saved; add it from their profile.",
            );
        }
      }
      setForm(null);
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }
  function openCamera(device: Device) {
    if (demo)
      setMessage(
        "This is an illustrated demo. A connected household opens its real camera here.",
      );
    else setCamera(device);
  }
  if (view === "tv" && home) {
    return (
      <TvView
        demo={demo}
        devices={devices}
        pets={pets.length}
        recordings={recordings.length}
      />
    );
  }
  const title = {
    overview: "Home",
    devices: "Devices",
    cameras: "Cameras",
    pets: "Pets",
    recordings: "Recordings",
    settings: "Settings",
    training: "AI Training",
    foods: "Food",
    tv: "TV view",
  }[view];
  const activeView =
    view === "foods" ? "settings" : view === "cameras" ? "devices" : view;
  const shownDevices = view === "cameras" ? devices.filter(hasCamera) : devices;
  const cameraCount = devices.filter(
    (d) => d.streamKey || d.homeAssistantEntityId,
  ).length;
  const pageContent =
    children || (view === "overview" ? <TodayDashboard demo={demo} /> : null);
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link
          className="wordmark"
          aria-label="Niblie Home"
          title="Home"
          href={prefix}
        >
          <BrandLogo compactSidebar />
        </Link>
        <nav aria-label="Main navigation">
          {nav
            .filter((item) => !demo || item.key !== "training")
            .map((item) => (
              <Link
                key={item.key}
                className={item.key === activeView ? "active" : undefined}
                aria-current={item.key === activeView ? "page" : undefined}
                aria-label={item.label}
                href={
                  item.key === "overview" ? prefix : `${prefix}/${item.key}`
                }
              >
                <item.icon size={19} />
                <span className="nav-label">{item.label}</span>
              </Link>
            ))}
        </nav>
      </aside>
      <div className="app-body">
        <header className="topbar">
          <div>
            {view === "overview" ? <Home size={16} /> : <Sprout size={16} />}
            <span>{view === "foods" ? "Settings / Food" : title}</span>
          </div>
          <div className="actions">
            {demo ? (
              <Link className="demo-pill" href="/demo/about">
                SAMPLE HOUSEHOLD <ArrowRight size={13} />
              </Link>
            ) : session?.user ? (
              <HouseholdSwitcher home={home} userId={session.user.id} />
            ) : null}
            {!demo && session?.user ? (
              <AccountMenu userId={session.user.id} name={session.user.name} />
            ) : (
              <Link
                href={`${prefix}/settings`}
                className="account-avatar"
                aria-label="Household settings"
              >
                {home?.name.charAt(0) ?? "H"}
              </Link>
            )}
          </div>
        </header>
        <main className="dashboard">
          {pageContent ? (
            pageContent
          ) : !home ? (
            loading ? (
              <p className="loading-note" role="status">
                Loading your household…
              </p>
            ) : (
              <section className="panel">
                <h1>Household access</h1>
                <p role="alert">
                  {error ||
                    "Open your family’s invitation link to join their household."}
                </p>
                <div className="actions">
                  <Button onClick={load}>Try again</Button>
                  <Button variant="outline" onClick={signOutAndReset}>
                    Sign out
                  </Button>
                </div>
              </section>
            )
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <h1>{title}</h1>
                  {view === "settings" && (
                    <p>Manage your household, devices and access.</p>
                  )}
                  {view === "pets" && (
                    <p>
                      {pets.length} {pets.length === 1 ? "pet" : "pets"} in this
                      household
                    </p>
                  )}
                  {(view === "devices" || view === "cameras") && (
                    <p>
                      {shownDevices.length}{" "}
                      {shownDevices.length === 1 ? "device" : "devices"} ·{" "}
                      {cameraCount} {cameraCount === 1 ? "camera" : "cameras"}{" "}
                      configured
                    </p>
                  )}
                </div>
                {view !== "recordings" && (
                  <div className="actions">
                    {view === "devices" && (
                      <Button asChild variant="outline">
                        <Link href={prefix + "/tv"}>
                          <Monitor size={16} /> TV view
                        </Link>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => {
                        setMessage("");
                        setDeviceSource("manual");
                        setForm(view === "pets" ? "pet" : "device");
                      }}
                    >
                      <Plus size={17} />
                      {view === "pets" ? "Add an animal" : "Add a device"}
                    </Button>
                  </div>
                )}
              </div>
              {!demo && view === "settings" && (
                <>
                  <SettingsTabs view="settings" />
                  <nav
                    className="settings-shortcuts"
                    aria-label="Jump to settings"
                  >
                    <a href="#family">Family &amp; sharing</a>
                    <a href="#recording">Recording settings</a>
                    <a href="#account-security">Account security</a>
                  </nav>
                </>
              )}
              {demo && (
                <div className="demo-banner">
                  <span>✦</span> You’re looking around a sample home. Cameras,
                  animals and estimates shown here are illustrative.
                  <Link href="/login">
                    Sign in <ArrowRight size={14} />
                  </Link>
                </div>
              )}
              {error && (
                <div className="notice" role="status">
                  {error}
                </div>
              )}
              {message && !form && (
                <div className="notice" role="status">
                  {message}
                  <button
                    aria-label="Dismiss message"
                    onClick={() => setMessage("")}
                  >
                    <X size={15} />
                  </button>
                </div>
              )}
              {view === "settings" ? (
                <div className="settings-grid">
                  <div className="settings-column">
                    <section className="panel">
                      <div className="section-title">
                        <h2>
                          <Home size={20} /> Your household
                        </h2>
                      </div>
                      <h3>{home.name}</h3>
                      <p className="muted">
                        Your role: {home.role}. Household membership protects
                        every animal, camera and recording.
                      </p>
                    </section>
                    <section className="panel">
                      <div className="section-title">
                        <h2>
                          <Camera size={20} /> Connect your devices
                        </h2>
                      </div>
                      <p className="muted">
                        Get help connecting a camera or choosing a stream key.
                      </p>
                      <div className="actions">
                        <DeviceHelp />
                      </div>
                    </section>
                    {!demo && home && (
                      <HomeAssistantSettings
                        onAdd={() => {
                          setDeviceSource("home-assistant");
                          setForm("device");
                        }}
                      />
                    )}
                    <section
                      className="panel"
                      id="account-security"
                      tabIndex={-1}
                    >
                      <h2>
                        <ShieldCheck size={20} /> Account security
                      </h2>
                      <p className="muted">
                        Authenticator-app verification is required for access to
                        your household. Keep your recovery codes somewhere safe.
                      </p>
                      <Button
                        variant="outline"
                        onClick={async () => {
                          if (demo)
                            setMessage(
                              "Demo account: no security settings are changed.",
                            );
                          else {
                            await signOutAndReset();
                          }
                        }}
                      >
                        <LogOut size={16} /> Sign out
                      </Button>
                    </section>
                  </div>
                  <div className="settings-column">
                    <FamilyPanel householdId={home?.id} demo={demo} />
                    {!demo && home && (
                      <RecordingSettings
                        editable={["owner", "admin"].includes(home.role)}
                      />
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {(view === "devices" || view === "cameras") && (
                    <section className="device-section" aria-label={title}>
                      {!demo && view === "devices" && <FeedingWarnings />}
                      <div className="devices-grid">
                        {shownDevices.map((d, index) => (
                          <article
                            className={`device-card ${d.kind === "fountain" ? "fountain-card" : ""}`}
                            key={d.id}
                          >
                            {hasCamera(d) ? (
                              <CameraTile
                                device={d}
                                demo={demo}
                                suspended={!!camera}
                                onOpen={openCamera}
                              />
                            ) : (
                              <div
                                className={`device-illustration ${d.kind === "fountain" ? "water-illustration" : "barn-illustration"}`}
                              >
                                {d.kind === "fountain" ? (
                                  <Image
                                    loading={index < 3 ? "eager" : "lazy"}
                                    src="/devices/petlibro-dockstream-2-black.png"
                                    alt="PETLIBRO Dockstream 2 fountain product photo"
                                    width={800}
                                    height={854}
                                    className="device-product-photo"
                                  />
                                ) : (
                                  <Image
                                    loading={index < 3 ? "eager" : "lazy"}
                                    src="/devices/petlibro-granary-white.png"
                                    alt="White PETLIBRO Granary feeder"
                                    width={800}
                                    height={854}
                                    className="device-product-photo"
                                  />
                                )}
                                <small>
                                  {d.kind === "fountain"
                                    ? "A fresh little pause."
                                    : "Good things grow here."}
                                </small>
                              </div>
                            )}
                            <div className="device-card-body">
                              <div className="device-kind">
                                {d.kind === "fountain" ? (
                                  <Droplets size={14} />
                                ) : d.kind.includes("camera") ? (
                                  <Camera size={14} />
                                ) : (
                                  <Leaf size={14} />
                                )}{" "}
                                {d.location || (
                                  <CameraRoom
                                    entityId={
                                      !demo &&
                                      ["owner", "admin"].includes(
                                        home?.role ?? "",
                                      )
                                        ? d.homeAssistantEntityId
                                        : null
                                    }
                                    fallback="At home"
                                  />
                                )}
                                <span className="configured-pill">
                                  {demo
                                    ? "DEMO"
                                    : d.streamKey || d.homeAssistantEntityId
                                      ? "CONFIGURED"
                                      : "NO CAMERA"}
                                </span>
                              </div>
                              <h3>
                                {demo ? (
                                  d.name
                                ) : (
                                  <Link href={`/app/devices/${d.id}`}>
                                    {d.name}
                                  </Link>
                                )}
                              </h3>
                              <p>{d.model || d.kind}</p>
                              {!demo &&
                                d.homeAssistantEntityId &&
                                ["owner", "admin"].includes(
                                  home?.role ?? "",
                                ) && (
                                  <CameraBattery
                                    entityId={d.homeAssistantEntityId}
                                  />
                                )}
                              {d.kind === "fountain" && (
                                <FountainReading
                                  compact
                                  deviceId={d.id}
                                  householdId={home?.id}
                                  demo={demo}
                                />
                              )}
                              <div className="device-footer">
                                <span>
                                  <Wifi size={13} />
                                  {d.kind === "fountain"
                                    ? "PETLIBRO cloud"
                                    : d.homeAssistantEntityId
                                      ? "Home Assistant"
                                      : d.streamKey
                                        ? "Local camera bridge"
                                        : "Device registered"}
                                </span>
                                {d.enabled &&
                                  (d.streamKey || d.homeAssistantEntityId) && (
                                    <button
                                      onClick={() => openCamera(d)}
                                      aria-label={`Open ${d.name}`}
                                    >
                                      <ArrowRight size={17} />
                                    </button>
                                  )}
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                      {!shownDevices.length && (
                        <Empty
                          icon="camera"
                          title="A little window, waiting to open."
                          text="Connect your first camera to drop in on everyday life."
                          action="Add a device"
                          onClick={() => {
                            setDeviceSource("manual");
                            setForm("device");
                          }}
                        />
                      )}
                    </section>
                  )}
                  {view === "pets" && (
                    <section
                      className="pets-section pets-section--detailed"
                      aria-label="Pets"
                    >
                      <div className="pets-grid">
                        {pets.map((pet, index) => (
                          <article className="pet-card" key={pet.id}>
                            {demo ? (
                              <PetPortrait pet={pet} eager={index === 0} />
                            ) : (
                              <Link
                                href={`/app/pets/${pet.id}`}
                                aria-label={`Open ${pet.name}'s profile`}
                                className="pet-profile-link"
                              >
                                <PetPortrait pet={pet} eager={index === 0} />
                              </Link>
                            )}
                            <div className="pet-card-info">
                              <span className="pet-species">{pet.species}</span>
                              <h3>
                                {demo ? (
                                  pet.name
                                ) : (
                                  <Link href={`/app/pets/${pet.id}`}>
                                    {pet.name}
                                  </Link>
                                )}
                              </h3>
                              {pet.breed && <p>{pet.breed}</p>}
                              {pet.notes && (
                                <p className="pet-notes">{pet.notes}</p>
                              )}
                              <dl
                                className="pet-card-stats"
                                aria-label={`${pet.name}'s stats`}
                              >
                                <div>
                                  <dt>
                                    <Images size={16} aria-hidden="true" />{" "}
                                    Gallery photos
                                  </dt>
                                  <dd>
                                    {pet.stats?.galleryCount?.toLocaleString() ??
                                      "—"}
                                  </dd>
                                </div>
                                <div>
                                  <dt>
                                    <Film size={16} aria-hidden="true" /> Tagged
                                    moments
                                  </dt>
                                  <dd>
                                    {pet.stats?.taggedMomentCount?.toLocaleString() ??
                                      "—"}
                                  </dd>
                                </div>
                                <div>
                                  <dt>
                                    <Scale size={16} aria-hidden="true" />{" "}
                                    Latest weight
                                  </dt>
                                  <dd>
                                    {(pet.stats?.latestWeightGrams ??
                                      pet.weightKg) != null
                                      ? `${((pet.stats?.latestWeightGrams ?? pet.weightKg)! / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 })} kg`
                                      : "Not recorded"}
                                  </dd>
                                </div>
                                <div>
                                  <dt>
                                    <Target size={16} aria-hidden="true" />{" "}
                                    Target weight
                                  </dt>
                                  <dd>
                                    {pet.targetWeightGrams != null
                                      ? `${(pet.targetWeightGrams / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 })} kg`
                                      : "Not set"}
                                  </dd>
                                </div>
                              </dl>
                            </div>
                          </article>
                        ))}
                      </div>
                      {!pets.length && (
                        <Empty
                          icon="heart"
                          title="There’s room for everyone."
                          text="Add your cats, goats and every other member of the family."
                          action="Add an animal"
                          onClick={() => setForm("pet")}
                        />
                      )}
                    </section>
                  )}
                  {view === "recordings" && (
                    <section
                      className="moments-section"
                      aria-label="Recordings"
                    >
                      <div className="moment-filters">
                        <label>
                          Device
                          <select
                            aria-label="Filter moments by device"
                            value={momentDevice}
                            onChange={(e) => setMomentDevice(e.target.value)}
                          >
                            <option value="">All devices</option>
                            {devices.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Animal
                          <select
                            aria-label="Filter moments by animal"
                            value={momentPet}
                            onChange={(e) => setMomentPet(e.target.value)}
                          >
                            <option value="">All animals</option>
                            <option value="unidentified">Unidentified</option>
                            <option value="no-animals">No animals</option>
                            {pets.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Moment type
                          <select
                            aria-label="Filter moments by type"
                            value={momentType}
                            onChange={(e) => setMomentType(e.target.value)}
                          >
                            <option value="">All moment types</option>
                            <option value="animal">Animal detected</option>
                            <option value="person">People</option>
                            <option value="vehicle">Vehicles</option>
                            <option value="motion">Other movement</option>
                            <option value="none">Confirmed no animals</option>
                            <option value="feed">Scheduled feed</option>
                          </select>
                        </label>
                        {(momentDevice || momentPet || momentType) && (
                          <button
                            className="secondary-button"
                            onClick={() => {
                              setMomentDevice("");
                              setMomentPet("");
                              setMomentType("");
                            }}
                          >
                            Clear filters
                          </button>
                        )}
                      </div>
                      {filtering && <p role="status">Finding moments…</p>}
                      {filterError && (
                        <p role="alert">
                          Could not load filtered moments. Please try again.
                        </p>
                      )}
                      <div className="recordings-list">
                        {shownRecordings.map((r) => {
                          const pet = pets.find((p) => p.id === r.petId);
                          return (
                            <article className="recording-row" key={r.id}>
                              <button
                                className="recording-thumb"
                                onClick={() =>
                                  demo
                                    ? setMessage(
                                        "This is an example moment, not a playable recording.",
                                      )
                                    : setClip(r)
                                }
                                aria-label={`Play ${pet?.name ?? "animal"} recording`}
                              >
                                {!demo ? (
                                  <Image
                                    src={`/api/v1/recordings/${r.id}/thumbnail`}
                                    alt="Frame from this recording"
                                    width={160}
                                    height={90}
                                    unoptimized
                                    onError={(event) => {
                                      event.currentTarget.style.visibility =
                                        "hidden";
                                    }}
                                  />
                                ) : (
                                  <span>{pet ? emoji(pet.species) : "🎞️"}</span>
                                )}
                                <Video size={14} />
                              </button>
                              <div className="recording-copy">
                                <h3>
                                  {r.animalReview === "none"
                                    ? "No animals in this moment"
                                    : pet
                                      ? `${pet.name} stopped by`
                                      : matchesEvent(r, "animal")
                                        ? "Animal detected"
                                        : r.source === "motion-camera"
                                          ? "Motion detected"
                                          : "Camera recording"}
                                </h3>
                                <p>
                                  <Clock3 size={12} />
                                  {devices.find((d) => d.id === r.deviceId)
                                    ?.name ?? "Device"}{" "}
                                  · {dateTime(r.startedAt)} ·{" "}
                                  {Math.floor(r.durationSeconds / 60)}m{" "}
                                  {r.durationSeconds % 60}s ·{" "}
                                  {r.source === "demo"
                                    ? "Sample recording"
                                    : cameraSubjects(r) ||
                                      (matchesEvent(r, "animal")
                                        ? "Animal detected"
                                        : r.source === "motion-camera"
                                          ? "Movement"
                                          : "Saved locally")}
                                </p>
                              </div>
                              <div className="estimate-label">
                                {r.estimatedGrams != null ? (
                                  <>
                                    <strong>~{r.estimatedGrams} g</strong>
                                    <small>
                                      estimate · {r.confidence ?? "—"}%
                                      confidence
                                    </small>
                                  </>
                                ) : (
                                  <small>Intake not estimated</small>
                                )}
                              </div>
                              <span
                                className={`review-pill ${r.reviewed ? "reviewed" : ""}`}
                              >
                                {r.reviewed
                                  ? "Reviewed"
                                  : r.identityReviewedAt
                                    ? r.animalReview === "none"
                                      ? "No animals confirmed"
                                      : "Animal confirmed"
                                    : "Needs review"}
                              </span>
                              {!demo && (
                                <MomentAnimals
                                  recording={r}
                                  pets={pets}
                                  editable={[
                                    "owner",
                                    "admin",
                                    "editor",
                                  ].includes(home?.role ?? "")}
                                  onSaved={mutate}
                                />
                              )}
                              {!demo && (
                                <a
                                  className="download-link"
                                  href={`/api/v1/recordings/${r.id}/media`}
                                  download
                                  aria-label="Download recording"
                                >
                                  <ArrowDownToLine size={18} />
                                </a>
                              )}
                            </article>
                          );
                        })}
                      </div>
                      {!shownRecordings.length &&
                        !filtering &&
                        !filterError && (
                          <Empty
                            icon="film"
                            title={
                              momentDevice || momentPet
                                ? "No matching moments yet."
                                : "Their story is just beginning."
                            }
                            text={
                              momentDevice || momentPet
                                ? "Try another device or animal, or clear the filters."
                                : "Recorded visits will appear here after you connect your local recorder."
                            }
                          />
                        )}
                      <div className="estimate-note">
                        <CircleHelp size={15} />
                        <span>
                          Food estimates are approximate and need calibration. A
                          feeding visit doesn’t tell us how many grams were
                          eaten.
                        </span>
                      </div>
                    </section>
                  )}
                </>
              )}
              <footer className="dashboard-footer">
                <span>
                  <Leaf size={14} /> A little closer, every day.
                </span>
                <span>Made for the whole home. Cats, goats and all.</span>
              </footer>
            </>
          )}
        </main>
      </div>
      {camera && <LiveCamera device={camera} onClose={() => setCamera(null)} />}
      {clip && (
        <RecordingPlayer recording={clip} onClose={() => setClip(null)} />
      )}

      {form && (
        <ModalDialog
          className="form-modal"
          aria-labelledby="form-title"
          busy={saving}
          onClose={closeForm}
        >
          <header>
            <div>
              <h2 id="form-title">
                {form === "pet"
                  ? "Add an animal"
                  : deviceSource === "home-assistant"
                    ? "Choose a camera"
                    : "Add a device"}
              </h2>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={closeForm}
              disabled={saving}
              aria-label="Close form"
            >
              <X />
            </Button>
          </header>
          <form onSubmit={save}>
            <label>
              {form === "pet" ? "Name" : "Device name"}
              <input
                name="name"
                required
                maxLength={80}
                placeholder={
                  form === "pet"
                    ? "What do you call them?"
                    : "The breakfast nook"
                }
              />
            </label>
            {form === "pet" ? (
              <>
                <label>
                  Species
                  <select name="species">
                    <option>Cat</option>
                    <option>Goat</option>
                    <option>Dog</option>
                    <option>Rabbit</option>
                    <option>Horse</option>
                    <option>Bird</option>
                    <option>Other</option>
                  </select>
                </label>
                <label>
                  Sex
                  <select name="sex" defaultValue="unknown">
                    <option value="unknown">Unknown</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                  </select>
                </label>
                <label>
                  Breed
                  <input name="breed" maxLength={100} placeholder="Optional" />
                </label>
                <label>
                  Personality & notes
                  <textarea
                    name="notes"
                    maxLength={2000}
                    placeholder="The little things that make them, them."
                  />
                </label>
                <label>
                  Profile colour
                  <input type="color" name="color" defaultValue="#b6c8a5" />
                </label>
                <label>
                  Photo (optional)
                  <input
                    type="file"
                    name="photo"
                    accept="image/jpeg,image/png,image/webp"
                  />
                </label>
                <label className="photo-reference-choice">
                  <input type="checkbox" name="addReference" defaultChecked />{" "}
                  Keep the original in their training-reference gallery
                </label>
              </>
            ) : (
              <>
                <DeviceConnectionFields initialSource={deviceSource} />
              </>
            )}
            {message && (
              <div className="notice" role="alert">
                {message}
              </div>
            )}
            <Button type="submit" disabled={saving}>
              {saving
                ? "Saving…"
                : form === "pet"
                  ? "Add animal"
                  : "Add device"}
              <ArrowRight size={16} />
            </Button>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}
function Empty({
  icon,
  title,
  text,
  action,
  onClick,
}: {
  icon: "camera" | "heart" | "film";
  title: string;
  text: string;
  action?: string;
  onClick?: () => void;
}) {
  const Icon = icon === "camera" ? Camera : icon === "heart" ? Heart : Film;
  return (
    <div className="empty-state">
      <span>
        <Icon size={27} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {action && (
        <Button variant="outline" onClick={onClick}>
          <Plus size={15} />
          {action}
        </Button>
      )}
    </div>
  );
}
