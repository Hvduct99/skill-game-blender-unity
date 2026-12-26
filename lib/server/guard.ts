/**
 * Các route này giữ key và chạy chương trình trên máy, nên chỉ nhận yêu cầu từ chính máy này.
 * Kiểm tra Host chặn máy khác trong mạng và DNS rebinding, kiểm tra Origin chặn trang web lạ
 * đang mở trong cùng trình duyệt.
 */
export function isLocal(request: Request): boolean {
  const host = request.headers.get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
  const origin = request.headers.get("origin");
  return !origin || origin === `http://${host}`;
}

export const forbidden = () =>
  Response.json({ message: "Chỉ dùng được trên chính máy đang chạy server (localhost)." }, { status: 403 });

/** Lỗi do người dùng sửa được, nội dung hiện thẳng lên giao diện. */
export class SetupError extends Error {}

export const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T => {
  if (allowed.includes(value as T)) return value as T;
  throw new SetupError(`Giá trị không hợp lệ: ${String(value)}`);
};

/** Trả lỗi 400: lỗi người dùng sửa được thì nói rõ, còn lại chỉ báo chung. */
export const badRequest = (error: unknown) =>
  Response.json(
    { message: error instanceof SetupError ? error.message : "Yêu cầu không đọc được." },
    { status: 400 },
  );
