import Image from "next/image";
import wordmark from "../../public/brand/niblie-logo.png";
import initial from "../../public/brand/niblie-cat-icon.png";

export function BrandLogo({
  compactSidebar = false,
}: {
  compactSidebar?: boolean;
}) {
  return (
    <span className="brand-logo" role="img" aria-label="Niblie">
      {compactSidebar && (
        <Image className="brand-initial" src={initial} alt="" sizes="46px" />
      )}
      <Image
        className="brand-wordmark"
        src={wordmark}
        alt=""
        sizes="194px"
        loading="eager"
      />
    </span>
  );
}
