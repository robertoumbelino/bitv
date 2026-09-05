import Link from "@/lib/navigation";
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Bitv — Início">
      <svg
        width="31"
        height="35"
        viewBox="0 0 31 35"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M4 3L26 15.5C29 17.2 29 20.8 26 22.5L4 35V25L19 17.5L4 10V3Z"
          fill="currentColor"
        />
        <path
          d="M4 12L12 16.5V20L4 24.5V12Z"
          fill="currentColor"
          opacity=".55"
        />
      </svg>
      <span>Bitv</span>
    </Link>
  );
}
