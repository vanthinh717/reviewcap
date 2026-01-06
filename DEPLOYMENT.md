# Hướng Dẫn Deploy (Đưa Phần Mềm Lên Web) - Miễn Phí với Vercel

Cách tốt nhất để deploy ứng dụng Next.js là sử dụng **Vercel** (nền tảng của chính đội ngũ phát triển Next.js).
Gói **Hobby (Miễn phí)** của Vercel thoải mái cho các dự án cá nhân và cung cấp sẵn tên miền miễn phí (đuôi `.vercel.app`).

---

## Bước 1: Đẩy Mã Nguồn Lên GitHub

Bạn cần có tài khoản GitHub và đẩy code hiện tại lên đó.

1.  **Tạo Repository Mới:**
    *   Đăng nhập [GitHub](https://github.com).
    *   Bấm dấu **+** (góc phải trên) -> **New repository**.
    *   Đặt tên (ví dụ: `review-truyen-editor`). Chọn **Public** hoặc **Private** tùy ý.
    *   Bấm **Create repository**.

2.  **Đẩy Code Từ Máy Bạn:**
    Mở Terminal (VS Code -> Terminal -> New Terminal) và gõ lần lượt các lệnh sau:

    ```bash
    # (Nếu chưa từng kết nối git)
    git init
    git add .
    git commit -m "Deploy version 1.0"
    
    # (Thay link bên dưới bằng link repository bạn vừa tạo)
    git branch -M main
    git remote add origin https://github.com/USERNAME/review-truyen-editor.git
    git push -u origin main
    ```

---

## Bước 2: Kết Nối Vercel

1.  Truy cập [Vercel.com](https://vercel.com/signup) và chọn **Continue with GitHub**.
2.  Sau khi đăng nhập, tại Dashboard bấm **Add New...** -> **Project**.
3.  Ở mục **Import Git Repository**, bạn sẽ thấy `review-truyen-editor`. Bấm nút **Import**.

## Bước 3: Cấu Hình & Deploy

1.  Tại màn hình **Configure Project**:
    *   **Framework Preset:** Next.js (Mặc định).
    *   **Root Directory:** `./` (Mặc định).
    *   **Environment Variables:** Không cần (trừ khi bạn muốn thêm).
    
2.  **Quan Trọng:** Bấm **Deploy**.

3.  Chờ khoảng 1-2 phút để Vercel build. Sau khi xong, màn hình sẽ hiện **Congratulations!**.

## Bước 4: Hoàn Tất

*   Bạn sẽ nhận được tên miền miễn phí dạng: `https://review-truyen-editor.vercel.app`.
*   Truy cập link đó và chia sẻ cho mọi người.

---

### Lưu Ý Về Kỹ Thuật (FFmpeg WASM)
Dự án này sử dụng công nghệ xử lý video **FFmpeg WebAssembly**. Công nghệ này yêu cầu trình duyệt bật chế độ bảo mật cao (`SharedArrayBuffer`).

Tôi đã cấu hình sẵn file `next.config.ts` với các headers bắt buộc:
*   `Cross-Origin-Embedder-Policy: require-corp`
*   `Cross-Origin-Opener-Policy: same-origin`

Vercel hỗ trợ hoàn toàn các headers này nên ứng dụng sẽ chạy mượt mà ngay lập tức mà không cần cấu hình server gì thêm.
