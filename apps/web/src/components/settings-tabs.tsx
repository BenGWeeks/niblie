import Link from "next/link";
export function SettingsTabs({ view }: { view: "settings" | "foods" }) {
  return (
    <nav className="household-sections" aria-label="Household sections">
      <Link
        href="/app/settings"
        aria-current={view === "settings" ? "page" : undefined}
      >
        Household
      </Link>
      <Link
        href="/app/foods"
        aria-current={view === "foods" ? "page" : undefined}
      >
        Food
      </Link>
    </nav>
  );
}
