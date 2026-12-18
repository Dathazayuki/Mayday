# Thiết kế: Giao diện đợt 2 — "Xanh ngọc y khoa" cho Web và Mobile

- **Ngày:** 2026-12-16
- **Trạng thái:** người dùng chọn phương án A qua mockup (A: Xanh ngọc y khoa, B: Chàm đậm, C: Hồng san hô) và yêu cầu triển khai ngay cho tất cả các màn.
- **Mục tiêu:** trải nghiệm thị giác và ấn tượng cho bệnh nhân (Mobile), bác sĩ và quản trị viên (Web).
- **Nguyên tắc giữ từ đợt 1:** chỉ đổi phần nhìn, không đổi luồng, API hay dữ liệu; Web giữ antd 6; một nguồn sự thật cho màu.

## 1. Token

- Bảng màu dùng chung ở `packages/shared/src/design-tokens.ts` (`palette`, `brandGradientStops`). Web (`apps/web/src/theme/tokens.ts`) và Mobile (`apps/mobile/src/theme/index.ts`) đều lấy màu từ đây; nơi khác không viết hex/rgba.
- Màu chính `#0C7C77` (chữ trắng trên nền này 5.0:1). `ink3` đổi `#8B9299` → `#627378` (4.9:1 trên nền trắng), `green` đổi `#4E9A5A` → `#3E8048` (4.8:1) để chữ nhỏ đạt AA.
- Web thêm `gradients.brand` (banner, logo, màn đăng nhập) và bóng `brand`, `button`. Mobile có `radius`, `shadows`, `tones` (cặp chữ/nền theo tông, cùng bộ tông với badge Web).

## 2. Thành phần dùng chung mới

| Nơi | Thành phần | Dùng cho |
|---|---|---|
| shared | `initials`, `vietnamWeekday`, `vietnamGreeting`, `isoDateRange`, `UAS7_SEVERITY_TONES` | avatar, banner chào, biểu đồ UAS7, màu mức độ (Web + Mobile) |
| Web | `BrandMark`, `AuthLayout` | logo; khung màn đăng nhập/quên mật khẩu (nửa thương hiệu + form) |
| Web | `ToneIcon`, `PersonCell`, `EmptyState`, `SectionNav` | icon trong ô màu; avatar + tên trong bảng; trạng thái trống; mục lục dính màn chi tiết bệnh án |
| Web | `charts/BarList`, `charts/DailyBars` | phân bố trạng thái (Tổng quan); điểm UAS7 từng ngày |
| Web | `Panel` thêm `icon` | icon trước tiêu đề mọi panel |
| Mobile | `BrandMark`, `BrandHeader`, `Card`, `AppIcon`, `EmptyNote` | logo vẽ bằng View; đầu màn màu thương hiệu; thẻ có bóng; icon SF/Material qua expo-symbols; trạng thái trống |

## 3. Màn đã làm

- **Web:** đăng nhập, quên mật khẩu, khung (sidebar có logo và vai trò, avatar thương hiệu), Tổng quan (banner chào theo buổi, ô số liệu có icon, phân bố trạng thái, phiên khám có avatar), Bệnh án (thẻ có avatar và icon từng dòng, chấm màu đầu cột), chi tiết bệnh án (ô "Tóm tắt", mục lục dính, icon panel, UAS7 có biểu đồ, lịch sử bấm được), Bệnh nhân, chi tiết bệnh nhân, Người dùng, Vai trò, Cơ sở vật chất (tab có icon, phụ đề), Hồ sơ, Đổi mật khẩu, 404, "đang phát triển", 403.
- **Mobile:** theme cho thanh tiêu đề và thanh tab, Đăng nhập (đầu màn thương hiệu + thẻ nổi), Trang chủ (lời chào, thẻ UAS7 tuần, lối tắt, khối tài khoản), mọi thẻ/ô nhập/nút/badge/banner theo token, trạng thái trống có icon, chi tiết bệnh án có thẻ tóm tắt. Cỡ chữ 18 và nút cao 56 giữ nguyên cho dễ đọc, dễ bấm.

## 4. Ghi chú kỹ thuật

- Icon trang trí trong nút/tab của antd gắn `aria-hidden` để tên nút không đổi (test và trình đọc màn hình dựa vào tên).
- Cột "Tổng ngày" của UAS7 tính bằng `dailyScore(iss7, hss7)`: API hiện trả `total_score` trong khi contract ghi `daily_score`.
- `apps/mobile/src/lib/session-store.web.ts`: chỉ dùng khi chạy `expo start --web` (expo-secure-store không có trên trình duyệt); iOS/Android không đổi.
- Chạy Mobile trên trình duyệt cần `CORS_ORIGINS` có `http://localhost:8081`; gặp lỗi "Requiring unknown module" của chế độ `web.output: "server"` thì chạy lại với `--clear`.
