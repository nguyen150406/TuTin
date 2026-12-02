import Link from "next/link";
import { IconBasket, IconBox, IconChevron, IconLogo, IconSearch } from "../icons";

// Khung chung của Chợ Mẫu – sàn thương mại điện tử MÔ PHỎNG (bên thứ ba) để thử TuTin làm thay người mua.
// Nhận diện riêng (xanh ngọc, nền ấm) để khác TuTin, và luôn ghi rõ "sàn mô phỏng" cùng nguồn dữ liệu.

export const SIM_NOTE = "Sàn mô phỏng để thử TuTin: không thanh toán, không giao hàng thật.";

export function ChoMauFrame({
  children,
  back,
  query,
  wide = true,
  source,
}: {
  children: React.ReactNode;
  /** Nút quay lại thay cho logo: { href, label }. */
  back?: { href: string; label: string };
  /** Giá trị sẵn trong ô tìm kiếm (trang chủ tự quản lý ô tìm của nó thì bỏ trống và ẩn ô). */
  query?: string | false;
  wide?: boolean;
  /** Ngày lấy dữ liệu sản phẩm, hiện ở dải thông báo. */
  source?: string;
}) {
  const width = wide ? "max-w-6xl" : "max-w-2xl";
  return (
    <div className="flex min-h-dvh flex-col bg-[#f4f6f5] text-[#16302c]">
      <header className="sticky top-0 z-30 bg-[#0f766e] text-white shadow-[0_1px_0_rgba(0,0,0,0.08)]">
        <div className={`mx-auto flex ${width} flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5`}>
          {back ? (
            <Link href={back.href} className="-ml-1 flex min-h-11 items-center gap-1 rounded-lg pr-2 text-base font-bold">
              <IconChevron className="size-5 rotate-90" /> {back.label}
            </Link>
          ) : (
            <Link href="/cho-mau" className="flex min-h-11 items-center gap-2 text-xl font-extrabold tracking-[-0.02em]">
              <span className="flex size-9 items-center justify-center rounded-lg bg-white text-[#0f766e]">
                <IconBasket className="size-5" />
              </span>
              Chợ Mẫu
            </Link>
          )}
          {/* Trên điện thoại dải vàng bên dưới đã ghi "sàn mô phỏng", bỏ huy hiệu để đầu trang không xuống dòng. */}
          <span className="hidden rounded-full bg-white/15 px-2.5 py-0.5 text-sm font-bold sm:inline">Sàn mô phỏng</span>
          {query !== false && (
            <form action="/cho-mau" className="order-last flex w-full items-center rounded-lg bg-white text-[#16302c] md:order-none md:mx-2 md:w-auto md:flex-1">
              <label htmlFor="cm-q" className="sr-only">
                Tìm sản phẩm trên Chợ Mẫu
              </label>
              <IconSearch className="ml-3 size-5 shrink-0 text-[#55625f]" />
              <input id="cm-q" name="q" type="search" defaultValue={query ?? ""} placeholder="Tìm áo thun, tai nghe, nồi chiên…" className="min-h-11 w-full min-w-0 bg-transparent px-2.5 text-base outline-none placeholder:text-[#7b8986]" />
            </form>
          )}
          <Link href="/cho-mau/don" className={`ml-auto ${back?.href === "/cho-mau/don" ? "hidden" : "flex"} min-h-11 items-center gap-2 rounded-lg px-2 text-base font-bold hover:bg-white/10`}>
            <IconBox className="size-5" /> Đơn mua
          </Link>
        </div>
      </header>
      <p className="border-b border-[#e8dca5] bg-[#fdf7dc] px-4 py-2 text-center text-sm font-semibold text-[#6b5a10]">
        {SIM_NOTE}
        {source && <span className="font-normal"> Tên, giá và ảnh sản phẩm lấy từ Tiki ngày {source}; tên shop là hư cấu.</span>}
      </p>
      <main className={`mx-auto flex w-full ${width} flex-1 flex-col gap-4 px-4 py-4 md:py-6`}>{children}</main>
      <footer className="border-t border-[#dfe7e4] bg-white">
        <div className={`mx-auto flex ${width} flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm text-[#55625f]`}>
          <span>Chợ Mẫu là sàn thử nghiệm của TuTin, không bán hàng thật.</span>
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-base font-bold text-[#0f766e] underline underline-offset-4">
            <IconLogo className="size-5" /> Mở TuTin
          </Link>
        </div>
      </footer>
    </div>
  );
}
