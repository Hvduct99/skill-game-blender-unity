import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

/**
 * ĐƯỜNG DẪN CÁC PHẦN MỀM TRÊN MÁY NÀY. Chỉ cần sửa file này, một lần.
 *
 * Viết đường dẫn Windows bằng dấu gạch chéo xuôi, ví dụ:
 *   "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"
 *
 * Chỉ máy chủ đọc file này, trình duyệt không thấy.
 */
export const localTools = {
  blender: {
    // ▼▼▼ DÁN ĐƯỜNG DẪN blender.exe VÀO ĐÂY ▼▼▼
    // Để trống thì tự tìm trong C:/Program Files/Blender Foundation (lấy bản mới nhất).
    path: "",
    // Quá số phút này mà chưa render xong thì dừng Blender.
    timeoutMinutes: 60,
  },

  unity: {
    path: "C:/Program Files/Unity/Hub/Editor/6000.5.8f1/Editor/Unity.exe",
    // Thư mục dự án Unity muốn mở (thư mục có chứa Assets). Để trống thì nút Unity bị khoá.
    projectPath: "",
  },

  claudeDesktop: {
    // Bản Claude cài từ Microsoft Store mở qua mã ứng dụng, không có file .exe để trỏ tới.
    // Xem mã trên máy khác bằng PowerShell: Get-StartApps Claude
    appId: "Claude_pzs8sxrjxfjjc!Claude",
  },

  cmd: {
    // Lệnh CỐ ĐỊNH chạy khi bấm nút của CMD / Optimizer. Prompt không bao giờ được ghép vào đây,
    // vì ghép chữ người dùng gõ vào cmd.exe là mở cửa cho lệnh lạ chạy trên máy.
    // Mặc định: liệt kê các file .glb đã xuất, file mới nhất nằm trên cùng.
    args: ["/d", "/c", "dir", "/o-d", "public\\renders\\*.glb"],
  },

  mcpCli: {
    // File .exe của một MCP client dòng lệnh. Để trống là tắt.
    // Công cụ cài bằng npm: đặt path là node.exe và đưa file .js vào args.
    path: "",
    // "{prompt}" được thay bằng prompt và truyền nguyên thành một tham số, không qua shell.
    args: ["--prompt", "{prompt}"],
  },
};

/** Trả về blender.exe sẽ dùng, hoặc null nếu máy chưa có. */
export function findBlender(): string | null {
  const chosen = process.env.BLENDER_PATH || localTools.blender.path;
  if (chosen) return existsSync(chosen) ? chosen : null;

  const root = "C:/Program Files/Blender Foundation";
  if (!existsSync(root)) return null;
  const newestFirst = readdirSync(root).sort((a, b) =>
    b.localeCompare(a, undefined, { numeric: true }),
  );
  return newestFirst.map((dir) => path.posix.join(root, dir, "blender.exe")).find(existsSync) ?? null;
}
