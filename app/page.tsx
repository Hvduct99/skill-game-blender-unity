import { readFile } from "node:fs/promises";
import path from "node:path";
import { Dashboard } from "@/components/Dashboard";
import { parseWorkOrders } from "@/lib/workOrder";

// Đọc lại GIAO_VIEC.md ở mỗi lần tải trang để sửa file là thấy ngay.
export const dynamic = "force-dynamic";

export default async function Page() {
  const markdown = await readFile(path.join(process.cwd(), "GIAO_VIEC.md"), "utf8");
  return <Dashboard parsedOrders={parseWorkOrders(markdown)} />;
}
