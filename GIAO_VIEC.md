# Phiếu giao việc: Nông Trại Agent

Mỗi mục bên dưới là phiếu việc của một farm (agent). Giao diện đọc thẳng file này, nên sửa ở đây rồi tải lại trang là thấy.

**Cách dùng**

1. Sửa mục tiêu, tiêu chí và danh sách việc của từng farm.
2. Copy nguyên mục của farm rồi gửi cho agent (hoặc người) phụ trách.
3. Xong việc nào thì đổi `[ ]` thành `[x]`.

**Quy ước để giao diện đọc được**

- Tiêu đề `##` phải trùng tên farm trên giao diện.
- Giữ nguyên các nhãn in đậm như "Mục tiêu" và "Tiêu chí xong", mỗi nhãn một dòng.
- Mỗi việc là một dòng bắt đầu bằng `- [ ]`.

**Quy tắc chung cho mọi agent**

- Chỉ dùng đúng input được giao. Thiếu dữ liệu thì báo lại, không tự bịa.
- Trả output đúng định dạng đã ghi, vì farm phía sau dùng thẳng kết quả đó.
- Làm hết việc và đạt tiêu chí thì mới chuyển trạng thái sang Completed.

## Blender Hub

- **Vai trò:** Dựng cảnh, tối ưu và render ảnh chân thực bằng Cycles
- **Input:** Prompt, hoặc file .blend/.glb (nhận từ: Claude Desktop)
- **Output:** Ảnh PNG 16-bit và file .glb (giao cho: CMD / Optimizer)
- **Mục tiêu:** Ra ảnh sắc nét và mô hình nhẹ từ mỗi prompt
- **Tiêu chí xong:** Có đủ ảnh PNG và file .glb trong public/renders, ảnh đúng vật thể đã mô tả

### Việc cần làm

- [ ] Cài Blender 4.2 trở lên và kiểm tra đường dẫn trong config/localTools.ts
- [ ] Render thử ở mức Nhanh để duyệt bố cục
- [ ] Render bản chính ở mức Chân thực 4K

## Claude Desktop

- **Vai trò:** Nghĩ ý tưởng và viết prompt cho Blender Hub
- **Input:** Yêu cầu của người dùng
- **Output:** Prompt mô tả vật thể (giao cho: Blender Hub)
- **Mục tiêu:** Viết prompt mà script Blender hiểu được
- **Tiêu chí xong:** Prompt có vật thể, màu, chất liệu và ánh sáng nằm trong bảng từ khoá của script

### Việc cần làm

- [ ] Chốt vật thể cần dựng
- [ ] Viết 3 prompt khác nhau về màu và ánh sáng

## CMD / Optimizer

- **Vai trò:** Kiểm tra các file .glb đã xuất trước khi giao đi
- **Input:** File .glb (nhận từ: Blender Hub)
- **Output:** File .glb đã kiểm tra (giao cho: Unity Factory)
- **Mục tiêu:** Không để file quá nặng lọt sang Unity
- **Tiêu chí xong:** File .glb mở được trong khung xem 3D và nhẹ hơn 5 MB

### Việc cần làm

- [ ] Xem danh sách file .glb mới xuất
- [ ] Mở thử từng file trong khung xem 3D

## Unity Factory

- **Vai trò:** Đưa mô hình vào game và đóng gói
- **Input:** File .glb đã kiểm tra (nhận từ: CMD / Optimizer)
- **Output:** Bản build game
- **Mục tiêu:** Mô hình hiển thị đúng trong scene Unity
- **Tiêu chí xong:** Mở scene không có lỗi, vật liệu và tỉ lệ đúng như ảnh render

### Việc cần làm

- [ ] Điền unity.projectPath trong config/localTools.ts
- [ ] Cài package glTFast và Draco for Unity để đọc file .glb nén
- [ ] Chép file .glb vào thư mục Assets và kiểm tra vật liệu
