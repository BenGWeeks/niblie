"use client";
import { useTranslate } from "@/components/language";

import { useState } from "react";
import { TopbarMenu } from "./topbar-menu";
import Image from "next/image";
import Link from "next/link";
import { signOutAndReset } from "@/lib/sign-out";
import useSWR from "swr";
import { ChevronDown, UserRound, Bell, LogOut } from "lucide-react";
export function AccountMenu({
  userId,
  name,
}: {
  userId: string;
  name: string;
}) {
  const tr = useTranslate();

  const { data } = useSWR<{
    name: string;
    email: string;
    image: string | null;
  }>(["account-profile", userId], async () => {
    const r = await fetch("/api/v1/profile");
    if (!r.ok) throw new Error(tr("Profile unavailable"));
    return r.json();
  });
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const initials = (data?.name ?? name)
    .trim()
    .split(/\s+/)
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <TopbarMenu className="account-menu">
      <summary aria-label={tr("Your account")}>
        <span className="account-avatar">
          {data?.image && data.image !== failedPhoto ? (
            <Image
              src={data.image}
              alt=""
              onError={() => setFailedPhoto(data.image)}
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
          <UserRound size={16} /> {tr("My profile")}
        </Link>
        <Link href="/app/notifications">
          <Bell size={16} /> {tr("Notifications")}
        </Link>
        <button
          onClick={async () => {
            await signOutAndReset();
          }}
        >
          <LogOut size={16} /> {tr("Sign out")}
        </button>
      </div>
    </TopbarMenu>
  );
}
