// Tạo ảnh sản phẩm cho shop mẫu "Gốm Lam Hà – Bát Tràng" bằng Gemini (model tạo ảnh) → public/ban-hang/demo/gom/<sku>.jpg
//
//   node scripts/gen-demo-images.mjs            # chỉ tạo ảnh còn thiếu
//   node scripts/gen-demo-images.mjs --force    # tạo lại tất cả
//   node scripts/gen-demo-images.mjs BT-COCHB   # chỉ một vài SKU
//
// Cần GEMINI_API_KEY (đọc từ .env.local nếu chưa có trong môi trường) và tài khoản Gemini ĐÃ BẬT THANH TOÁN:
// khóa miễn phí trả lỗi 429 với model tạo ảnh. Đổi model bằng GEMINI_IMAGE_MODEL (mặc định gemini-2.5-flash-image).
// Ảnh do AI tạo minh họa cho dữ liệu mẫu, không phải ảnh sản phẩm của xưởng thật nào.
// Hiện thư mục đã có sẵn ảnh thật giấy phép mở (xem public/ban-hang/demo/gom/NGUON-ANH.md); không có --force thì script bỏ qua ảnh đã có.
// Nếu dùng --force để thay bằng ảnh AI, nhớ cập nhật lại NGUON-ANH.md.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "ban-hang", "demo", "gom");

function loadEnv() {
  const f = join(root, ".env.local");
  if (!existsSync(f)) return;
  for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] == null) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const STYLE =
  "Professional e-commerce product photograph for a Vietnamese online ceramics shop. Handmade Bát Tràng (Vietnam) pottery. Soft natural window light, warm neutral linen or light wood surface, shallow depth of field, clean uncluttered background, true-to-life glaze colours and texture, no text, no logo, no watermark, no people, square composition with the product centred and fully visible.";

const PRODUCTS = {
  "BT-AMLAM": "a traditional teapot with six small handleless cups, white porcelain hand-painted with cobalt blue lotus and bamboo motifs, arranged on a round tray",
  "BT-AMRAN": "an antique-style teapot set with six cups in ivory crackle glaze with fine brown craquelure lines and a dark brown rim",
  "BT-AMHB": "a teapot and cup set in flambé (transmutation) glaze flowing from deep red to purple and turquoise, glossy and variegated",
  "BT-BINHSEN": "a 30 cm tall porcelain vase hand-painted in cobalt blue with lotus flowers and leaves on white glaze",
  "BT-LUCBINH": "a matching pair of tall 60 cm baluster vases in beige crackle glaze with raised relief decoration of dragons and clouds, standing side by side",
  "BT-BINHTRON": "a round-bellied flower vase in soft celadon jade-green glaze with a short neck, holding a few white flowers",
  "BT-BATLAM": "a neat stack of ten rice bowls, white porcelain with simple cobalt blue rim bands and a small blue flower motif",
  "BT-DIATRON": "a set of six 27 cm round dinner plates in creamy off-white matte glaze, fanned out slightly",
  "BT-BODOAN": "a 23-piece dinnerware set in blue-and-white glaze: plates, bowls, a soup tureen, spoons and a sauce dish, neatly arranged on a table",
  "BT-COCHB": "a 350 ml ceramic mug with handle in flambé glaze that drips from deep blue at the rim to rust orange at the base, steam rising from coffee",
  "BT-COCDOI": "a pair of couple mugs in white crackle glaze with small hand-engraved hearts, placed close together",
  "BT-LYTRA": "a set of six small handleless tea cups, white porcelain with hand-painted cobalt blue bamboo leaves, on a bamboo tray",
  "BT-DIATT": "a 35 cm decorative porcelain plate on a wooden stand, hand-painted with a Vietnamese countryside landscape of rice fields, a river and a pagoda in blue and soft colours",
  "BT-TUONGDI": "a 25 cm ceramic statue of a smiling laughing Buddha (Maitreya) in glossy golden-yellow glaze, sitting",
  "BT-CHAUCAY": "a 20 cm round plant pot in rich emerald-green glossy glaze with a small succulent planted in it",
  "BT-HUGAO": "a large lidded ceramic rice jar (10 kg) with cobalt blue painted floral motifs on white glaze, a wooden scoop beside it",
  "BT-DENXONG": "an essential-oil burner lamp made of crackle-glazed ceramic with cut-out patterns, a warm glow inside and soft light pattern",
  "BT-HOPQUA": "a Lunar New Year (Tết) gift box in red and gold, opened to show a blue-and-white teapot set and a tin of tea nestled in silk lining",
};

function loadSharp() {
  try {
    const req = createRequire(import.meta.url);
    return req(req.resolve("sharp", { paths: [dirname(req.resolve("next/package.json"))] }));
  } catch {
    return null;
  }
}

async function main() {
  loadEnv();
  const key = process.env.GEMINI_API_KEY || (process.env.GEMINI_API_KEYS ?? "").split(",")[0]?.trim();
  if (!key) {
    console.error("Thiếu GEMINI_API_KEY (đặt trong .env.local).");
    process.exitCode = 1;
    return;
  }
  const model = process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const only = args.filter((a) => !a.startsWith("--")).map((a) => a.toUpperCase());
  const skus = Object.keys(PRODUCTS).filter((s) => !only.length || only.includes(s));
  const sharp = loadSharp();
  if (!sharp) console.warn("Không tìm thấy sharp – ảnh sẽ lưu nguyên định dạng model trả về (vẫn hiển thị được).");
  mkdirSync(outDir, { recursive: true });
  const ai = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: "v1beta" } });
  let made = 0;
  for (const sku of skus) {
    const file = join(outDir, `${sku.toLowerCase()}.jpg`);
    if (existsSync(file) && !force) {
      console.log(`· ${sku}: đã có, bỏ qua`);
      continue;
    }
    process.stdout.write(`… ${sku}: đang tạo `);
    try {
      const res = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: `${STYLE}\nProduct: ${PRODUCTS[sku]}.` }] }],
        config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } },
      });
      const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!part) throw new Error("model không trả ảnh");
      let buf = Buffer.from(part.inlineData.data, "base64");
      if (sharp) buf = await sharp(buf).resize(900, 900, { fit: "cover" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
      writeFileSync(file, buf);
      made++;
      console.log(`✓ ${(buf.length / 1024).toFixed(0)} KB`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.log("✗");
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        console.error(`\nGemini báo hết hạn mức (429) với ${model}. Model tạo ảnh cần tài khoản đã bật thanh toán:\nhttps://aistudio.google.com → Get API key → Set up billing cho project của khóa, rồi chạy lại.`);
        process.exitCode = 2;
        return;
      }
      console.error(`  ${msg.slice(0, 300)}`);
    }
  }
  console.log(`\nXong: tạo ${made} ảnh trong ${outDir}`);
}

main();
