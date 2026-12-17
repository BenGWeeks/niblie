"use client";
import { useDates } from "./date-preferences";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import useSWR from "swr";
import { useRouter } from "next/navigation";
import {
  ArrowDownToLine,
  ArrowRight,
  Camera,
  ChevronRight,
  CircleHelp,
  Clock3,
  Droplets,
  Film,
  Heart,
  Home,
  Leaf,
  LogOut,
  Monitor,
  Plus,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sprout,
  Video,
  Wifi,
  Wheat,
  X,
} from "lucide-react";
import type { Device, Household, Pet, Recording } from "@/lib/types";
import { demoDevices, demoPets, demoRecordings } from "@/lib/demo";
import { authClient } from "@/lib/auth-client";
import { BrandLogo } from "./brand";
import { Button } from "./ui/button";
import { LiveCamera } from "./live-camera";
import { ActivityChart } from "./activity-chart";
import { FountainReading } from "./fountain-reading";
import { FamilyPanel } from "./family-panel";
import { PetPortrait } from "./pet-portrait";
import { RecordingSettings } from "./recording-settings";
import { DeviceHelp } from "./device-help";
import { AccountMenu } from "./account-menu";
import { RecordingPlayer } from "./recording-player";
import { MomentAnimals } from "./moment-animals";
import Image from "next/image";

type View =
  | "overview"
  | "foods"
  | "devices"
  | "cameras"
  | "pets"
  | "recordings"
  | "settings"
  | "tv";
const nav = [
  { key: "overview", label: "At a glance", icon: Home },
  { key: "devices", label: "Devices", icon: Wifi },
  { key: "cameras", label: "Live cameras", icon: Camera },
  { key: "foods", label: "Food", icon: Wheat },
  { key: "pets", label: "Our animals", icon: Heart },
  { key: "recordings", label: "Little moments", icon: Film },
  { key: "settings", label: "Household", icon: Settings },
] as const;
const emoji = (species: string) =>
  /goat/i.test(species)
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
  const {dateTime}=useDates();
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [form, setForm] = useState<"pet" | "device" | null>(null);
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
    { revalidateOnFocus: true, shouldRetryOnError: false, refreshInterval: 15000 },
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
  const shownRecordings = candidateRecordings.filter(r => !momentType || (momentType === "animal" ? (r.source === "animal-camera" || !!r.petId || !!r.petIds?.length) && r.animalReview !== "none" : momentType === "motion" ? r.source === "motion-camera" : momentType === "none" ? r.animalReview === "none" : r.source === "scheduled-feed"));
  const home: Household | null = demo
    ? { id: "demo", name: "Clover Cottage", role: "owner" }
    : (data?.home ?? null);
  const error = loadError instanceof Error ? loadError.message : "";
  const loading = !demo && (sessionPending || isLoading);
  const load = async () => {
    await mutate();
  };
  const prefix = demo ? "/demo" : "/app";
  const tv = view === "tv";
  useEffect(() => {
    if (!tv) return;
    function move(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setCamera(null);
        return;
      }
      if (
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
      )
        return;
      const elements = [
        ...document.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled]), input",
        ),
      ].filter((e) => e.offsetWidth && e.offsetHeight);
      const current = document.activeElement as HTMLElement;
      const origin = current?.getBoundingClientRect();
      if (!origin || !elements.includes(current)) {
        elements[0]?.focus();
        return;
      }
      const horizontal =
        event.key === "ArrowLeft" || event.key === "ArrowRight";
      const positive = event.key === "ArrowRight" || event.key === "ArrowDown";
      const ranked = elements
        .filter((e) => e !== current)
        .map((e) => {
          const b = e.getBoundingClientRect();
          const dx = b.x + b.width / 2 - origin.x - origin.width / 2;
          const dy = b.y + b.height / 2 - origin.y - origin.height / 2;
          const main = horizontal ? dx : dy;
          return {
            e,
            main,
            score: Math.abs(main) + 2 * Math.abs(horizontal ? dy : dx),
          };
        })
        .filter((x) => (positive ? x.main > 4 : x.main < -4))
        .sort((a, b) => a.score - b.score);
      if (ranked[0]) {
        event.preventDefault();
        ranked[0].e.focus();
      }
    }
    window.addEventListener("keydown", move);
    return () => window.removeEventListener("keydown", move);
  }, [tv]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (demo) {
      setMessage(
        "This is a sample household. Create an account to add your own animals and devices.",
      );
      return;
    }
    const fields = new FormData(event.currentTarget);
    const data = Object.fromEntries(fields.entries());
    delete data.photo;
    delete data.addReference;
    try {
      const saved = await api<{ pet?: Pet }>(
        form === "pet" ? "/api/v1/pets" : "/api/v1/devices",
        {
          method: "POST",
          body: JSON.stringify(data),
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
    }
  }
  function openCamera(device: Device) {
    if (demo)
      setMessage(
        "This is an illustrated demo. A connected household opens its real camera here.",
      );
    else setCamera(device);
  }
  const title =
    view === "overview"
      ? "A good day to check in."
      : view === "cameras"
        ? "A window into their world."
        : view === "pets"
          ? "Everyone, in one place."
          : view === "recordings"
            ? "The moments you missed."
            : view === "tv"
              ? "Life at home, live."
              : "Make yourself at home.";
  const shownDevices =
    view === "cameras" || tv
      ? devices.filter((d) => d.kind.includes("camera"))
      : devices;
  return (
    <div className={`app-shell ${tv ? "tv-mode" : ""}`}>
      <aside className="sidebar">
        <Link className="wordmark" href={prefix}>
          <BrandLogo />
        </Link>
        <Link className="home-switch" href={`${prefix}/settings`}>
          <span className="home-badge">
            <Leaf size={20} />
          </span>
          <span>
            <small>YOUR LITTLE WORLD</small>
            <strong>{home?.name ?? "Your household"}</strong>
          </span>
          <ChevronRight size={15} />
        </Link>
        <span className="nav-label">MAKE YOURSELF AT HOME</span>
        <nav>
          {nav.map((item) => (
            <Link
              key={item.key}
              className={view === item.key ? "active" : ""}
              href={item.key === "overview" ? prefix : `${prefix}/${item.key}`}
            >
              <item.icon size={19} />
              {item.label}
              {item.key === "cameras" && (
                <span className="nav-count">
                  {devices.filter((d) => d.streamKey).length}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note">
            <ShieldCheck size={21} />
            <strong>
              Close to them.
              <br />
              Private to you.
            </strong>
            <p>Your home, your data.</p>
          </div>
          <Link href={`${prefix}/tv`} className="tv-link">
            <Monitor size={18} /> Settle into TV view <ArrowRight size={16} />
          </Link>
          {!demo && (
            <button
              className="sign-out"
              onClick={async () => {
                await authClient.signOut();
                router.push("/login");
              }}
            >
              <LogOut size={16} /> Sign out
            </button>
          )}
          <span className="sidebar-caption">A little closer, every day.</span>
        </div>
      </aside>
      <div className="app-body">
        <header className="topbar">
          <div>
            <Sprout size={16} />
            <span>{home?.name ?? "Your household"}</span>
            <span className="topbar-divider">/</span>
            <span>{nav.find((i) => i.key === view)?.label ?? "TV view"}</span>
          </div>
          <div className="actions">
            {demo ? (
              <Link className="demo-pill" href="/register">
                SAMPLE HOUSEHOLD <ArrowRight size={13} />
              </Link>
            ) : (
              <span className="secure-label">
                <ShieldCheck size={15} /> Two-factor protected
              </span>
            )}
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
          {children ? (
            children
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    {tv
                      ? "PAWS, HOOVES & HAPPY HOMES"
                      : "THE LITTLE THINGS MATTER"}
                  </div>
                  <h1>{title}</h1>
                  <p>
                    {view === "overview"
                      ? "A little reassurance. A few familiar faces. Everyone’s day, together."
                      : view === "pets"
                        ? "Every personality deserves a place, from the sofa to the barn."
                        : view === "recordings"
                          ? "Feeding visits, curious noses and all the in-between bits."
                          : view === "settings"
                            ? "Manage your household and connect the devices you already own."
                            : "Drop in, say hello, and let them get on with being themselves."}
                  </p>
                </div>
                <div className="actions">
                  {tv ? (
                    <Button asChild variant="outline">
                      <Link href={prefix}>
                        <Monitor size={16} /> Exit TV view
                      </Link>
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setMessage("");
                        setForm(view === "pets" ? "pet" : "device");
                      }}
                    >
                      <Plus size={17} />
                      {view === "pets" ? "Add an animal" : "Add a device"}
                    </Button>
                  )}
                </div>
              </div>
              {demo && (
                <div className="demo-banner">
                  <span>✦</span> You’re looking around a sample home. Cameras,
                  animals and estimates shown here are illustrative.
                  <Link href="/register">
                    Create your own <ArrowRight size={14} />
                  </Link>
                </div>
              )}
              {error && (
                <div className="notice" role="status">
                  {error}
                </div>
              )}
              {message && (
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
              {loading && <div className="loading-note">Opening the gate…</div>}
              {view === "settings" || (!home && !loading) ? (
                <div className="settings-grid">
                  <div className="settings-column">
                    <section className="panel">
                      <div className="section-title">
                        <h2>
                          <Home size={20} /> Your household
                        </h2>
                      </div>
                      {home ? (
                        <>
                          <h3>{home.name}</h3>
                          <p className="muted">
                            Your role: {home.role}. Household membership
                            protects every animal, camera and recording.
                          </p>
                        </>
                      ) : (
                        <form
                          onSubmit={async (event) => {
                            event.preventDefault();
                            try {
                              const name = String(
                                new FormData(event.currentTarget).get("name"),
                              );
                              await api("/api/v1/household", {
                                method: "POST",
                                body: JSON.stringify({ name }),
                              });
                              await load();
                            } catch (e) {
                              setMessage(
                                e instanceof Error
                                  ? e.message
                                  : "Could not create household.",
                              );
                            }
                          }}
                        >
                          <label>
                            Household name
                            <input
                              name="name"
                              required
                              maxLength={100}
                              placeholder="Our little homestead"
                            />
                          </label>
                          <Button>
                            Create household <ArrowRight size={16} />
                          </Button>
                        </form>
                      )}
                    </section>
                    <section className="panel">
                      <div className="section-title">
                        <h2>
                          <Camera size={20} /> Connect your devices
                        </h2>
                      </div>
                      <p className="muted">
                        {devices.length} devices registered ·{" "}
                        {devices.filter((d) => d.streamKey).length} camera
                        connected. Get help setting up a compatible camera and
                        choosing its stream key.
                      </p>
                      <div className="actions">
                        <DeviceHelp />
                        <Button
                          variant="outline"
                          onClick={() => setForm("device")}
                        >
                          <Plus size={16} /> Add device
                        </Button>
                      </div>
                    </section>
                  </div>
                  <div className="settings-column">
                    <FamilyPanel householdId={home?.id} demo={demo} />
                    {!demo && home && <RecordingSettings editable={["owner","admin"].includes(home.role)}/>}
                    <section className="panel">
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
                            await authClient.signOut();
                            router.push("/login");
                          }
                        }}
                      >
                        <LogOut size={16} /> Sign out
                      </Button>
                    </section>
                  </div>
                </div>
              ) : (
                <>
                  {(view === "overview" || tv) && (
                    <div className="stats-grid">
                      <Link
                        className="stat-card"
                        href={`${prefix}/pets`}
                        aria-label="View your animals"
                      >
                        <span className="stat-icon sage">
                          <Heart />
                        </span>
                        <div>
                          <small>Familiar faces</small>
                          <strong>
                            {pets.length}
                            <span>animals at home</span>
                          </strong>
                        </div>
                        <span className="stat-doodle">♡</span>
                      </Link>
                      <Link
                        className="stat-card"
                        href={`${prefix}/cameras`}
                        aria-label="View your cameras"
                      >
                        <span className="stat-icon peach">
                          <Video />
                        </span>
                        <div>
                          <small>A little look-in</small>
                          <strong>
                            {devices.filter((d) => d.streamKey).length}
                            <span>cameras configured</span>
                          </strong>
                        </div>
                      </Link>
                      <Link
                        className="stat-card"
                        href={`${prefix}/recordings`}
                        aria-label="View your recordings"
                      >
                        <span className="stat-icon lavender">
                          <Film />
                        </span>
                        <div>
                          <small>Worth a replay</small>
                          <strong>
                            {recordings.length}
                            <span>recorded moments</span>
                          </strong>
                        </div>
                      </Link>
                      <Link
                        className="stat-card"
                        href={`${prefix}/settings`}
                        aria-label="View household and security settings"
                      >
                        <span className="stat-icon butter">
                          <ShieldCheck />
                        </span>
                        <div>
                          <small>Peace of mind</small>
                          <strong>
                            Yours<span>private household access</span>
                          </strong>
                        </div>
                      </Link>
                    </div>
                  )}
                  {view === "overview" && (
                    <ActivityChart demo={demo} householdId={home?.id} />
                  )}
                  {(view === "overview" ||
                    view === "devices" ||
                    view === "cameras" ||
                    tv) && (
                    <section className="device-section">
                      <div className="section-title">
                        <div>
                          <h2>
                            {view === "overview" || view === "devices"
                              ? "Devices"
                              : "Your live cameras"}
                            <span className="count-badge">
                              {shownDevices.length}
                            </span>
                          </h2>
                          <p>Little windows into their everyday.</p>
                        </div>
                        {view === "overview" && (
                          <Link
                            href={`${prefix}/cameras`}
                            className="section-link"
                          >
                            All devices <ArrowRight size={15} />
                          </Link>
                        )}
                      </div>
                      <div className="devices-grid">
                        {shownDevices.map((d) => (
                          <article
                            className={`device-card ${d.kind === "fountain" ? "fountain-card" : ""}`}
                            key={d.id}
                          >
                            {d.kind.includes("camera") ? (
                              <button
                                className={`camera-preview ${demo ? "illustrated-camera" : ""}`}
                                onClick={() => openCamera(d)}
                                aria-label={`Watch ${d.name}`}
                              >
                                {demo ? (
                                  <>
                                    <div className="demo-window" />
                                    <div className="demo-floor" />
                                    <div className="demo-cat">🐈</div>
                                    <div className="demo-bowl" />
                                    <span className="camera-time">
                                      ILLUSTRATED PREVIEW
                                    </span>
                                    <span className="camera-play">
                                      <Video size={23} />
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <img
                                      src={`/api/v1/devices/${d.id}/snapshot`}
                                      alt={`Latest view from ${d.name}`}
                                      onError={(e) => {
                                        e.currentTarget.style.display = "none";
                                      }}
                                    />
                                    <span className="camera-play">
                                      <Camera size={23} />
                                    </span>
                                    <span className="camera-time">
                                      OPEN LIVE VIEW
                                    </span>
                                  </>
                                )}
                              </button>
                            ) : (
                              <div
                                className={`device-illustration ${d.kind === "fountain" ? "water-illustration" : "barn-illustration"}`}
                              >
                                {d.kind === "fountain" ? (
                                  <Image
                                    src="/devices/petlibro-dockstream-2-black.png"
                                    alt="PETLIBRO Dockstream 2 fountain product photo"
                                    width={800}
                                    height={854}
                                    className="device-product-photo"
                                  />
                                ) : (
                                  <Image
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
                                {d.location || "At home"}
                                <span className="configured-pill">
                                  {demo
                                    ? "DEMO"
                                    : d.streamKey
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
                              {d.kind === "fountain" && (
                                <FountainReading
                                  deviceId={d.id}
                                  householdId={home?.id}
                                  demo={demo}
                                />
                              )}
                              <div className="device-footer">
                                <span>
                                  <Wifi size={13} />
                                  {d.kind === "fountain"
                                    ? "Water readings from PETLIBRO cloud"
                                    : d.streamKey
                                      ? "Local camera bridge"
                                      : "Device registered"}
                                </span>
                                {d.streamKey && (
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
                          onClick={() => setForm("device")}
                        />
                      )}
                    </section>
                  )}
                  {(view === "overview" || view === "pets") && (
                    <section className="pets-section">
                      <div className="section-title">
                        <div>
                          <h2>
                            The home team{" "}
                            <span className="count-badge">{pets.length}</span>
                          </h2>
                          <p>Big personalities, familiar faces.</p>
                        </div>
                        <Button variant="ghost" onClick={() => setForm("pet")}>
                          <Plus size={16} /> Add an animal
                        </Button>
                      </div>
                      <div className="pets-grid">
                        {pets.map((pet) => (
                          <article className="pet-card" key={pet.id}>
                            {demo ? (
                              <PetPortrait pet={pet} />
                            ) : (
                              <Link
                                href={`/app/pets/${pet.id}`}
                                aria-label={`Open ${pet.name}'s profile`}
                                className="pet-profile-link"
                              >
                                <PetPortrait pet={pet} />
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
                              <p>{pet.breed || "One of a kind"}</p>
                              {view === "pets" && (
                                <>
                                  <p className="pet-notes">
                                    {pet.notes || "Their story starts here."}
                                  </p>
                                  {pet.weightKg && (
                                    <span className="weight-label">
                                      {(pet.weightKg / 1000).toLocaleString()}{" "}
                                      kg
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                            <Heart className="pet-heart" size={17} />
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
                  {(view === "overview" || view === "recordings") && (
                    <section className="moments-section">
                      <div className="section-title">
                        <div>
                          <h2>Little moments</h2>
                          <p>A second look at the good bits.</p>
                        </div>
                        {view === "overview" ? (
                          <Link
                            className="section-link"
                            href={`${prefix}/recordings`}
                          >
                            All recordings <ArrowRight size={15} />
                          </Link>
                        ) : (
                          <span className="filter-label">
                            <SlidersHorizontal size={15} /> Latest 100
                            recordings
                          </span>
                        )}
                      </div>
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
                        <label>Moment type<select aria-label="Filter moments by type" value={momentType} onChange={e=>setMomentType(e.target.value)}><option value="">All moment types</option><option value="animal">Animal detected</option><option value="motion">Other movement</option><option value="none">Confirmed no animals</option><option value="feed">Scheduled feed</option></select></label>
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
                                  {r.animalReview === "none" ? "No animals in this moment" : pet
                                    ? `${pet.name} stopped by`
                                    : r.source === "animal-camera" ? "Animal detected" : r.source === "motion-camera" ? "Motion detected" : "Camera recording"}
                                </h3>
                                <p>
                                  <Clock3 size={12} />
                                  {devices.find((d) => d.id === r.deviceId)
                                    ?.name ?? "Device"}{" "}
                                  ·{" "}
                                  {dateTime(r.startedAt)}{" "}
                                  · {Math.floor(r.durationSeconds / 60)}m{" "}
                                  {r.durationSeconds % 60}s ·{" "}
                                  {r.source === "demo"
                                    ? "Sample recording"
                                    : r.source === "animal-camera" ? "Animal detected" : r.source === "motion-camera" ? "Movement" : "Saved locally"}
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
                                    ? r.animalReview === "none" ? "No animals confirmed" : "Animal confirmed"
                                    : "Needs review"}
                              </span>
                              {!demo && <MomentAnimals recording={r} pets={pets} editable={["owner", "admin", "editor"].includes(home?.role ?? "")} onSaved={mutate} />}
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
      {camera && <LiveCamera device={camera} onClose={() => setCamera(null)} />}{" "}
      {clip && <RecordingPlayer recording={clip} onClose={()=>setClip(null)}/>}

      {form && (
        <div className="modal-backdrop">
          <section
            className="form-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="form-title"
          >
            <header>
              <div>
                <span className="eyebrow">GROW YOUR LITTLE WORLD</span>
                <h2 id="form-title">
                  {form === "pet"
                    ? "Someone new to meet."
                    : "Another little window."}
                </h2>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setForm(null);
                  setMessage("");
                }}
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
                  </label><label>Sex<select name="sex" defaultValue="unknown"><option value="unknown">Unknown</option><option value="female">Female</option><option value="male">Male</option></select></label>
                  <label>
                    Breed
                    <input
                      name="breed"
                      maxLength={100}
                      placeholder="One of a kind"
                    />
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
                  <label>
                    Device type
                    <select name="kind">
                      <option value="camera-feeder">Camera feeder</option>
                      <option value="fountain">Water fountain</option>
                      <option value="feeder">Feeder without camera</option>
                      <option value="camera">Camera</option>
                    </select>
                  </label>
                  <label>
                    Location
                    <input
                      name="location"
                      maxLength={100}
                      placeholder="Kitchen, barn, favourite corner…"
                    />
                  </label>
                  <label>
                    Model
                    <input
                      name="model"
                      maxLength={80}
                      placeholder="e.g. PLAF203"
                    />
                  </label>
                  <label>
                    Camera stream key
                    <input
                      name="streamKey"
                      maxLength={80}
                      pattern="[a-zA-Z0-9_-]+"
                      placeholder="Matches your local bridge configuration"
                    />
                  </label>
                  <p className="muted">
                    For devices without cameras, leave the stream key blank.
                    Device credentials belong on your private bridge.
                  </p>
                </>
              )}
              {message && (
                <div className="notice" role="alert">
                  {message}
                </div>
              )}
              <Button type="submit">
                {form === "pet" ? "Welcome them home" : "Add device"}
                <ArrowRight size={16} />
              </Button>
            </form>
          </section>
        </div>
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
