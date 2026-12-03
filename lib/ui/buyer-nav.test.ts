import { describe, expect, it } from "vitest";
import { adviceInput, buyerNav, homeEntry, navItem, sectionFromSearch, sectionHref, stripScroll } from "./buyer-nav";

// Menu trái của người mua (03/12): nhãn, mô tả, link dùng chung cho menu và tiêu đề trang.

describe("buyerNav", () => {
  it("3 nhóm, 8 mục đúng thứ tự khi máy chủ gửi được email; Tư vấn có nhãn AI", () => {
    const nav = buyerNav({ family: true });
    expect(nav.map((g) => g.group)).toEqual(["Mua hàng", "An toàn", "Của tôi"]);
    expect(nav.flatMap((g) => g.items.map((i) => i.key))).toEqual(["kiem", "tu_van", "chuyen_tien", "doi_tra", "nguoi_than", "ho_so", "ngan_sach", "da_kiem"]);
    expect(nav.flatMap((g) => g.items.map((i) => i.href))).toEqual(["/", "/?muc=tu-van", "/?muc=chuyen-tien", "/?muc=doi-tra", "/nguoi-than", "/ho-so", "/ngan-sach", "/tai-khoan?next=/"]);
    expect(navItem("tu_van").ai).toBe(true);
    expect(navItem("kiem").ai).toBeFalsy();
    expect(navItem("kiem")).toMatchObject({ label: "Kiểm một món", desc: "Dán link, gõ tên hoặc gửi ảnh chụp. TuTin xem có nên mua và mua ở đâu rẻ mà uy tín." });
    expect(navItem("da_kiem")).toMatchObject({ label: "Đã kiểm", desc: "Các món bạn đã kiểm khi đăng nhập tài khoản TuTin." });
  });

  it("không gửi được email thì không có mục Người thân", () => {
    const keys = buyerNav({ family: false }).flatMap((g) => g.items.map((i) => i.key));
    expect(keys).not.toContain("nguoi_than");
    expect(keys).toHaveLength(7);
  });
});

describe("mục trên trang chủ", () => {
  it("đọc ?muc=, mọi giá trị khác là Kiểm một món", () => {
    expect(sectionFromSearch("?muc=tu-van")).toBe("tu_van");
    expect(sectionFromSearch("?muc=chuyen-tien")).toBe("chuyen_tien");
    expect(sectionFromSearch("?muc=doi-tra")).toBe("doi_tra");
    expect(sectionFromSearch("")).toBe("kiem");
    expect(sectionFromSearch("?muc=xyz")).toBe("kiem");
    expect(sectionFromSearch("?q=abc")).toBe("kiem");
  });

  it("link của mục", () => {
    expect(sectionHref("kiem")).toBe("/");
    expect(sectionHref("tu_van")).toBe("/?muc=tu-van");
    expect(sectionHref("chuyen_tien")).toBe("/?muc=chuyen-tien");
    expect(sectionHref("doi_tra")).toBe("/?muc=doi-tra");
  });
});

describe("adviceInput", () => {
  it("thêm 'Cần mua' khi câu chưa giống câu tư vấn; giữ nguyên link và câu tư vấn", () => {
    expect(adviceInput("áo khoác cho mẹ")).toBe("Cần mua áo khoác cho mẹ");
    expect(adviceInput("cần mua tai nghe dưới 1 triệu")).toBe("cần mua tai nghe dưới 1 triệu");
    expect(adviceInput("https://tiki.vn/abc.html")).toBe("https://tiki.vn/abc.html");
    expect(adviceInput("tiki.vn/abc-p1.html")).toBe("tiki.vn/abc-p1.html");
    expect(adviceInput("  ")).toBe("");
  });
});

describe("stripScroll (dải menu ngang trên điện thoại)", () => {
  it("mục đang mở nằm ngoài khung nhìn thì cuộn tới, đã thấy thì giữ nguyên", () => {
    // Khung rộng 360px, đang ở đầu dải; mục Hồ sơ ở x=820, rộng 110px.
    expect(stripScroll(0, 360, 820, 110)).toBe(804);
    expect(stripScroll(0, 360, 12, 150)).toBe(0);
    expect(stripScroll(500, 360, 520, 100)).toBe(500);
    expect(stripScroll(500, 360, 100, 100)).toBe(84);
  });
});

describe("homeEntry (mở / quay lại trang chủ)", () => {
  it("?q chạy ngay; ?id lấy lại lượt đang có; còn lại về ô nhập của mục (kể cả khi Next hiện lại trang cũ còn kết quả)", () => {
    expect(homeEntry("?q=Tai%20nghe%20Redmi")).toEqual({ kind: "q", q: "Tai nghe Redmi" });
    expect(homeEntry("?muc=tu-van&id=abc")).toEqual({ kind: "resume", section: "tu_van" });
    expect(homeEntry("?id=abc")).toEqual({ kind: "resume", section: "kiem" });
    expect(homeEntry("?muc=chuyen-tien")).toEqual({ kind: "fresh", section: "chuyen_tien" });
    expect(homeEntry("")).toEqual({ kind: "fresh", section: "kiem" });
    expect(homeEntry("?q=%20%20")).toEqual({ kind: "fresh", section: "kiem" });
  });
});
