import Link from "next/link";
import { Assistant } from "../assistant/assistant";
import { IconBasket, IconBox, IconChevron, IconHeart, IconLogo, IconSearch, IconUser, IconWallet } from "../icons";
import { CartLink } from "./cart-link";
import { TabBar } from "./tab-bar";

// Khung chung của Chợ Mẫu – sàn thương mại điện tử MÔ PHỎNG. TuTin là trợ lý của người mua làm việc bên trong sàn:
// nút "Hỏi TuTin" có ở mọi trang. Nhận diện của sàn (xanh ngọc) tách khỏi nhận diện TuTin (xanh dương) để người
// dùng thấy rõ đâu là sàn, đâu là trợ lý đứng về phía mình. Luôn ghi rõ "sàn mô phỏng" và nguồn dữ liệu.

export const SIM_NOTE = "Sàn mô phỏng để thử TuTin: không thanh toán, không giao hàng thật.";

export function ChoMauFrame({
  children,
  back,
  query,
  wide = true,
  source,
  tabs = true,
}: {
  children: React.ReactNode;
  /** Nút quay lại thay cho logo: { href, label }. */
  back?: { href: string; label: string };
  /** Giá trị sẵn trong ô tìm kiếm (trang chủ tự quản lý ô tìm của nó thì truyền false để ẩn). */
  query?: string | false;
  wide?: boolean;
  /** Ngày lấy dữ liệu sản phẩm, hiện ở dải thông báo. */
  source?: string;
  /** Thanh điều hướng dưới đáy trên điện thoại (trang sản phẩm có thanh mua riêng thì tắt). */
  tabs?: boolean;
}) {
  const width = wide ? "max-w-6xl" : "max-w-3xl";
  return (
    <div className="flex min-h-dvh flex-col bg-[#f4f6f5] text-[#16302c]">
      <header className="sticky top-0 z-30 bg-[#0f766e] text-white shadow-[0_1px_0_rgba(0,0,0,0.08)]">
        <div className={`mx-auto flex ${width} flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5`}>
          {back ? (
            <Link href={back.href} className="-ml-1 flex min-h-11 items-center gap-1 rounded-lg pr-2 text-base font-bold">
              <IconChevron className="size-5 rotate-180" /> {back.label}
            </Link>
          ) : (
            <Link href="/" className="flex min-h-11 items-center gap-2 text-xl font-extrabold tracking-[-0.02em]">
              <span className="flex size-9 items-center justify-center rounded-lg bg-white text-[#0f766e]">
                <IconBasket className="size-5" />
              </span>
              Chợ Mẫu
            </Link>
          )}
          {/* Trên điện thoại dải vàng bên dưới đã ghi "sàn mô phỏng", bỏ huy hiệu để đầu trang không xuống dòng. */}
          <span className="hidden rounded-full bg-white/15 px-2.5 py-0.5 text-sm font-bold sm:inline">Sàn mô phỏng</span>
          {query !== false && (
            <form action="/" className="order-last flex w-full items-center rounded-lg bg-white text-[#16302c] md:order-none md:mx-2 md:w-auto md:flex-1">
              <label htmlFor="cm-q" className="sr-only">
                Tìm sản phẩm trên Chợ Mẫu
              </label>
              <IconSearch className="ml-3 size-5 shrink-0 text-[#55625f]" />
              <input id="cm-q" name="q" type="search" defaultValue={query ?? ""} placeholder="Tìm áo thun, tai nghe, nồi cơm điện…" className="min-h-11 w-full min-w-0 bg-transparent px-2.5 text-base outline-none placeholder:text-[#7b8986]" />
            </form>
          )}
          <nav aria-label="Tài khoản" className="ml-auto flex items-center gap-0.5">
            <Link href="/ban-hang" className="hidden min-h-11 items-center gap-2 rounded-lg border border-white/30 px-2.5 text-base font-bold hover:bg-white/10 xl:flex">
              Kênh người bán
            </Link>
            <Link href="/yeu-thich" className="hidden min-h-11 items-center gap-2 rounded-lg px-2 text-base font-bold hover:bg-white/10 lg:flex">
              <IconHeart className="size-5" /> Yêu thích
            </Link>
            <Link href="/ngan-sach" className="hidden min-h-11 items-center gap-2 rounded-lg px-2 text-base font-bold hover:bg-white/10 lg:flex">
              <IconWallet className="size-5" /> Ngân sách
            </Link>
            <Link href="/don" className="hidden min-h-11 items-center gap-2 rounded-lg px-2 text-base font-bold hover:bg-white/10 md:flex">
              <IconBox className="size-5" /> Đơn mua
            </Link>
            <Link href="/ho-so" aria-label="Hồ sơ của tôi" className="hidden size-11 items-center justify-center rounded-lg hover:bg-white/10 md:flex">
              <IconUser className="size-6" />
            </Link>
            <CartLink />
          </nav>
        </div>
      </header>
      <p className="border-b border-[#e8dca5] bg-[#fdf7dc] px-4 py-2 text-center text-sm font-semibold text-[#6b5a10]">
        {SIM_NOTE}
        {source && <span className="font-normal"> Tên, giá, ảnh và đánh giá sản phẩm lấy từ Tiki ngày {source}; tên shop là hư cấu.</span>}
      </p>
      <main className={`mx-auto flex w-full ${width} flex-1 flex-col gap-4 px-4 py-4 md:py-6`}>{children}</main>
      <footer className={`border-t border-[#dfe7e4] bg-white ${tabs ? "pb-20 md:pb-0" : "pb-20 md:pb-0"}`}>
        <div className={`mx-auto grid ${width} gap-4 px-4 py-6 text-sm text-[#55625f] sm:grid-cols-[1fr_auto]`}>
          <div className="flex flex-col gap-1.5">
            <span className="font-bold text-[#16302c]">Chợ Mẫu – sàn thử nghiệm của TuTin, không bán hàng thật.</span>
            <span>Hồ sơ số đo, ngân sách, giỏ hàng và địa chỉ chỉ lưu trên máy bạn.</span>
          </div>
          <nav aria-label="Liên kết TuTin" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link href="/kiem-tra" className="inline-flex min-h-11 items-center gap-2 font-bold text-[#1c4d8d] underline underline-offset-4">
              <IconLogo className="size-5" /> Kiểm link / tin nhắn ngoài sàn
            </Link>
            <Link href="/nguoi-than" className="inline-flex min-h-11 items-center font-semibold text-[#0f766e] underline underline-offset-4">
              Người thân nhận cảnh báo
            </Link>
            <Link href="/ban-hang" className="inline-flex min-h-11 items-center font-semibold text-[#005a9c] underline underline-offset-4">
              Bạn bán hàng trên nhiều sàn? Kênh người bán
            </Link>
          </nav>
        </div>
      </footer>
      {tabs && <TabBar />}
      <Assistant raised={!tabs} />
    </div>
  );
}
