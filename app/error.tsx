"use client";

import { useEffect } from "react";
import { MessagePage } from "@/components/message-page";
import { btn } from "@/components/ui";

// Lỗi khi hiển thị trang (SAA-45): không để màn trắng; ghi log ra console để xem trong trình duyệt.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <MessagePage
      title="Có lỗi phía TuTin, không phải do bạn."
      action={
        <button type="button" onClick={reset} className={btn.primary}>
          Thử lại
        </button>
      }
    >
      Bạn bấm Thử lại nhé. Nếu vẫn lỗi, bạn về trang chủ và dán lại link.
    </MessagePage>
  );
}
