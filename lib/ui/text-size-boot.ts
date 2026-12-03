// Chữ lớn: khóa localStorage dùng chung và đoạn script nhỏ chạy trong <head> (app/layout.tsx) trước khi trình duyệt
// vẽ trang. Không có nó, trang đã bật Chữ lớn vẽ ra ở 100% rồi mới nhảy lên 125% khi React nạp xong (lib/ui/text-size.ts).
// File này không có "use client" để layout (server component) đọc được chuỗi script.

export const TEXT_SIZE_KEY = "tutin:chu-lon";

export const TEXT_SIZE_BOOT = `try{if(localStorage.getItem(${JSON.stringify(TEXT_SIZE_KEY)})==="1")document.documentElement.style.fontSize="125%"}catch(e){}`;
