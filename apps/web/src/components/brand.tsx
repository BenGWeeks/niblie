import Image from "next/image";

export function BrandLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`brand-logo ${className}`} role="img" aria-label="Niblie">
      <Image src="/brand/niblie-cat-ginger.png" alt="" width={1254} height={1254} className="brand-cat" priority />
      <svg className="brand-lettering" viewBox="810 170 1260 430" aria-hidden="true">
        <image href="/brand/niblie-logo.png" width="2172" height="724" />
      </svg>
    </span>
  );
}
