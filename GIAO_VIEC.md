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

## Blender Photoreal Hub

- **Vai trò:** Dựng cảnh, tối ưu và render ảnh chân thực bằng Cycles
- **Input:** Thông số dựng cảnh, prompt, hoặc file .blend/.glb (nhận từ: Claude Workshop)
- **Output:** Ảnh PNG 16-bit và file .glb (giao cho: CMD / Optimizer)
- **Mục tiêu:** Ra ảnh sắc nét và mô hình nhẹ từ mỗi prompt
- **Tiêu chí xong:** Có đủ ảnh PNG và file .glb trong public/renders, ảnh đúng vật thể đã mô tả

### Việc cần làm

- [ ] Cài Blender 4.2 trở lên và kiểm tra đường dẫn trong config/localTools.ts
- [ ] Render thử ở mức Preview để duyệt bố cục
- [ ] Render bản chính ở mức Photoreal 4K

## Script Farm

- **Vai trò:** Đọc yêu cầu và ảnh tham chiếu, viết kịch bản dựng cảnh bằng AI giá rẻ
- **Input:** Prompt và ảnh tham chiếu
- **Output:** Kịch bản: hình khối, máy ảnh, ánh sáng, vật liệu (giao cho: Claude Workshop)
- **Mục tiêu:** Mô tả vật thể đủ rõ để Claude Workshop tính được thông số
- **Tiêu chí xong:** Kịch bản có kích thước thật, đủ bộ phận và bám đúng vai trò của từng ảnh tham chiếu

### Việc cần làm

- [ ] Thêm key Gemini hoặc DeepSeek vào Kho API key và kiểm tra kết nối
- [ ] Chuẩn bị ảnh tham chiếu về hình dáng, chất liệu, ánh sáng và góc máy

## Claude Workshop

- **Vai trò:** Biến kịch bản thành thông số chính xác cho Blender
- **Input:** Kịch bản và ảnh tham chiếu (nhận từ: Script Farm)
- **Output:** Thông số dựng cảnh (giao cho: Blender Photoreal Hub)
- **Mục tiêu:** Dựng đúng hình dáng và chất liệu trong ảnh tham chiếu
- **Tiêu chí xong:** Blender dựng đủ bộ phận, không có bộ phận nào bị bỏ qua trong nhật ký

### Việc cần làm

- [ ] Thêm key Claude vào Kho API key và kiểm tra kết nối
- [ ] Chạy một lượt ở mức Preview rồi mở khung so sánh với ảnh mẫu

## CMD / Optimizer

- **Vai trò:** Kiểm tra các file .glb đã xuất trước khi giao đi
- **Input:** File .glb (nhận từ: Blender Photoreal Hub)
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
