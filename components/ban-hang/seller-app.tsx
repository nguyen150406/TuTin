"use client";

import { BarChart3, Bot, FileSpreadsheet, Scale } from "lucide-react";
import { useAccount, type Account } from "@/lib/ui/account";
import { AppHeader } from "../app-header";
import { AuthPanel } from "../auth-panel";
import { SellerCenter } from "./center";
import { Spinner } from "./ui";

// Kênh người bán (/ban-hang). Cùng đầu trang, cùng tài khoản TuTin, cùng nút Chữ lớn với bên mua (spec khung chung).
// Chưa đăng nhập → giới thiệu ngắn + khung đăng nhập dùng chung (có "Dùng thử với shop mẫu").

export type { Account };

export function SellerApp() {
  const account = useAccount();
  return (
    <div className="tm flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
        Bỏ qua điều hướng
      </a>
      <div className="z-30 bg-hero shadow-[0_6px_20px_-12px_rgba(15,40,84,.6)] lg:sticky lg:top-0">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
          <AppHeader mode="ban" tone="dark" />
        </div>
      </div>
      {/* Thanh điều hướng dưới (điện thoại) chỉ có khi đã vào shop → chỉ khi đó mới chừa chỗ cho nó ở cuối trang. */}
      <main id="main" className={`mx-auto w-full max-w-7xl flex-1 px-4 pt-6 sm:px-6 lg:pb-10 ${account ? "pb-28" : "pb-10"}`}>
        {account === undefined ? <Spinner /> : account ? <SellerCenter account={account} /> : <Welcome />}
      </main>
      <footer className={`border-t border-line bg-white lg:pb-0 ${account ? "pb-20" : ""}`}>
        <p className="mx-auto max-w-7xl px-4 py-4 text-base text-ink-mute sm:px-6">
          TuTin Kênh người bán · Tên sàn (Shopee, TikTok Shop, Lazada, Tiki) chỉ dùng để bạn gắn nhãn dữ liệu của chính mình; TuTin không liên kết với các sàn này.
        </p>
      </footer>
    </div>
  );
}

const FEATURES = [
  { Icon: FileSpreadsheet, title: "Gom số liệu mọi sàn", text: "Tải file đơn hàng, quyết toán xuất từ trang quản lý của từng sàn. TuTin tự nhận ra các cột, dù mỗi sàn một kiểu." },
  { Icon: BarChart3, title: "Doanh thu, phí, lãi từng sàn", text: "Sàn nào bán nhiều, sàn nào thu phí cao, sản phẩm nào lãi thật sau phí và giá vốn." },
  { Icon: Bot, title: "Trợ lý làm giúp", text: "Hỏi “vì sao tháng này giảm”, “cần nhập bao nhiêu” – trợ lý tra số liệu của shop rồi mới trả lời." },
  { Icon: Scale, title: "Nhập hàng & tồn kho", text: "Dự báo theo tốc độ bán gộp mọi sàn: món nào sắp hết, nhập bao nhiêu, tiền vốn cần chuẩn bị." },
];

function Welcome() {
  const features = (
    <ul className="grid gap-3 sm:grid-cols-2">
      {FEATURES.map(({ Icon, title, text }) => (
        <li key={title} className="flex gap-3 rounded-lg bg-white p-4 shadow-card">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
            <Icon size={20} aria-hidden />
          </span>
          <span>
            <b className="text-lg leading-snug">{title}</b>
            <span className="mt-0.5 block text-base leading-relaxed text-ink-soft">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
  // Điện thoại: tiêu đề → khung vào shop → các tính năng (nút chính không bị đẩy xuống cuối trang).
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-start">
        <section className="flex flex-col gap-5">
          <div>
            <h1 className="text-[2rem] font-extrabold leading-[1.15] tracking-[-0.035em] lg:text-[2.75rem]">Một nơi xem hết Shopee, TikTok Shop, Lazada, Tiki</h1>
            <p className="mt-3 max-w-[52ch] text-lg leading-relaxed text-ink-soft">
              Không phải mở 4 trang quản lý rồi chép số ra Excel. Tải file các sàn cho xuất sẵn, TuTin gom lại, tính doanh thu, phí, lãi, tồn kho từng sàn và gợi ý việc nên làm.
            </p>
          </div>
          <div className="hidden lg:block">{features}</div>
        </section>
        <section className="card flex flex-col gap-4 p-5 sm:p-7" aria-labelledby="auth-title">
          <div>
            <h2 id="auth-title" className="text-[1.5rem] font-extrabold tracking-[-0.02em]">
              Vào shop của bạn
            </h2>
            <p className="mt-1 text-base leading-relaxed text-ink-soft">Dùng chung tài khoản TuTin với phần kiểm hàng. Chưa có shop? Bấm dùng thử với shop mẫu.</p>
          </div>
          <AuthPanel showDemo />
        </section>
      </div>
      <div className="lg:hidden">{features}</div>
    </div>
  );
}
