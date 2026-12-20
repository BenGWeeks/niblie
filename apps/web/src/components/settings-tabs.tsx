import { useTranslate } from "@/components/language";
import Link from "next/link";
export function SettingsTabs({ view }: { view: "settings" | "foods" }) {
  const tr = useTranslate();

  return (
    <nav className="household-sections" aria-label={tr("Household sections")}>
      <Link
        href="/app/settings"
        aria-current={view === "settings" ? "page" : undefined}
      >
        {tr("Household")}
      </Link>
      <Link
        href="/app/foods"
        aria-current={view === "foods" ? "page" : undefined}
      >
        {tr("Food")}
      </Link>
    </nav>
  );
}
