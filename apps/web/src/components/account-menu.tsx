"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import {
  ChevronDown,
  UserRound,
  Bell,
  LogOut,
  ExternalLink,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
export function AccountMenu({
  userId,
  name,
}: {
  userId: string;
  name: string;
}) {
  const router = useRouter();
  const { data } = useSWR<{
    name: string;
    email: string;
    image: string | null;
    nostrUrl: string | null;
  }>(["account-profile", userId], async () => {
    const r = await fetch("/api/v1/profile");
    if (!r.ok) throw new Error("Profile unavailable");
    return r.json();
  });
  const initials = (data?.name ?? name)
    .trim()
    .split(/\s+/)
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <details className="account-menu">
      <summary aria-label="Your account">
        <span className="account-avatar">
          {data?.image ? (
            <Image
              src={data.image}
              alt="Your profile"
              width={36}
              height={36}
              unoptimized
              referrerPolicy="no-referrer"
            />
          ) : (
            initials
          )}
        </span>
        <ChevronDown size={14} />
      </summary>
      <div className="account-dropdown">
        <strong>{data?.name ?? name}</strong>
        <small>{data?.email}</small>
        <Link href="/app/profile">
          <UserRound size={16} /> My profile
        </Link>
        <Link href="/app/notifications">
          <Bell size={16} /> Notifications
        </Link>
        {data?.nostrUrl && (
          <a href={data.nostrUrl} target="_blank" rel="noreferrer">
            <ExternalLink size={16} /> Nostr profile
          </a>
        )}
        <button
          onClick={async () => {
            await authClient.signOut();
            router.push("/login");
          }}
        >
          <LogOut size={16} /> Log out
        </button>
      </div>
    </details>
  );
}
