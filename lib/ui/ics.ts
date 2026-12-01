// Nhắc hạn đổi trả bằng file lịch .ics (Architecture mục 4.4 Deadline & Warranty). Người dùng tự bấm thêm vào lịch
// của mình – không cần server lưu email / lịch (human-in-the-loop, tối thiểu dữ liệu).

const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");

/** Sự kiện cả ngày vào ngày hạn, nhắc trước 1 ngày. date: YYYY-MM-DD. */
export function deadlineIcs(date: string, title: string, description: string, now = new Date()): string {
  const d = date.replace(/-/g, "");
  const next = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TuTin//Nhac han doi tra//VI",
    "BEGIN:VEVENT",
    `UID:${d}-${Math.random().toString(36).slice(2)}@tutin`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${d}`,
    `DTEND;VALUE=DATE:${next}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(description)}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
