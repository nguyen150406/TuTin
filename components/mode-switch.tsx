import Link from "next/link";

// Công tắc hai chế độ của TuTin: Người mua (/) và Người bán (/ban-hang). Là hai link thật (đổi trang), không phải tab.
// `light`: đặt trên nền xanh đậm (đầu trang chủ, đầu kênh người bán).

const MODES = [
  { id: "mua", label: "Người mua", href: "/" },
  { id: "ban", label: "Người bán", href: "/ban-hang" },
] as const;

export function ModeSwitch({ mode, light = false }: { mode: "mua" | "ban"; light?: boolean }) {
  return (
    <nav
      aria-label="Chọn chế độ"
      className={`grid grid-cols-2 gap-1 rounded-full p-1 ${light ? "border border-sky/30 bg-white/10" : "bg-surface-alt"}`}
    >
      {MODES.map((m) => {
        const on = m.id === mode;
        return (
          <Link
            key={m.id}
            href={m.href}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-12 items-center justify-center whitespace-nowrap rounded-full px-4 text-base font-bold transition-colors ${
              on
                ? light
                  ? "bg-sky text-navy"
                  : "bg-navy text-white"
                : light
                  ? "text-white/85 hover:bg-white/10 hover:text-white"
                  : "text-ink-2 hover:bg-line hover:text-ink"
            }`}
          >
            {m.label}
          </Link>
        );
      })}
    </nav>
  );
}
