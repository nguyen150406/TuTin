// Trang tạm cho SAA-12. Trang chủ thật làm ở SAA-39 theo docs/03-ux.md.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-3xl font-semibold">TuTin</h1>
      <p className="text-lg text-zinc-700 dark:text-zinc-300">
        Dán link sản phẩm, TuTin kiểm tra giúp bạn có nên mua không và mua ở
        đâu rẻ mà uy tín.
      </p>
      <p className="text-sm text-zinc-500">Đang xây dựng.</p>
    </main>
  );
}
