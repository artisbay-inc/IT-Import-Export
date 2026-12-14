export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <rect x="3" y="14" width="13" height="5" rx="1.5" transform="rotate(-40 9 16)" fill="#f39a63" />
      <rect x="11" y="4" width="11" height="6" rx="1.5" transform="rotate(-40 16 7)" fill="currentColor" />
      <rect x="2" y="21" width="14" height="3" rx="1" fill="currentColor" />
    </svg>
  );
}

export function Brand({ name = "Start-Auction" }: { name?: string }) {
  const [a, ...rest] = name.split("-");
  return (
    <span className="brand">
      <Logo />
      {rest.length ? (
        <span>
          {a}-<b>{rest.join("-")}</b>
        </span>
      ) : (
        <span>{name}</span>
      )}
    </span>
  );
}
