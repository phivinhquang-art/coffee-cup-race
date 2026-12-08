# ☕ Coffee Cup Race — Hôm nay ai mời cà phê?

Web app chọn **2 người trả tiền cà phê** bằng một cuộc đua cốc cà phê có hoạt cảnh, sau đó **chia hoá đơn Starbucks chính xác từng đồng**. Sếp trả cố định 500.000 ₫.

> HTML / CSS / JavaScript thuần (ES modules) · không framework, không build · deploy trên Netlify

---

## ✅ Đối chiếu yêu cầu đề bài

| Yêu cầu | Cách app đáp ứng |
|---|---|
| Deploy bằng Vercel / Netlify / Railway | Deploy trên **Netlify**. `netlify.toml` cấu hình sẵn: publish thư mục gốc, không cần build. |
| Lưu code trên GitHub | Repo chứa toàn bộ mã nguồn, test và README này. |
| Sếp trả 500.000 ₫ (cố định) | Mặc định 500.000 ₫, chỉnh được. Nếu hoá đơn nhỏ hơn, sếp chỉ trả đúng tổng và app báo phần dư. |
| Menu: Starbucks ở Hà Nội | 25 món theo menu Starbucks Việt Nam 2026, đủ 3 size Tall / Grande / Venti ([js/menu.js](js/menu.js)). Giá sửa được để khớp hoá đơn thật. |
| **Có trò chơi nhỏ chọn 2 người trả tiền** | 🏁 **Coffee Grand Prix**: mỗi cốc lái 1 xe F1, **2 xe về đích cuối cùng trả tiền**. 28 giây (hoặc chế độ nhanh 13 giây), đèn xuất phát F1, sếp đứng ở vạch đích ném vỏ chuối phá đám, lội ngược dòng, photo finish quay chậm, bảng xếp hạng trực tiếp, bình luận viên. |
| **Có chức năng tính toán** | Cộng tiền theo món và size, món thêm, nhập tổng hoá đơn thực tế, chia tiền sếp / 2 người thua. |
| **Kết quả tính phải đúng** | Tính hoàn toàn bằng số nguyên VND, làm tròn 1.000 ₫, người về bét gánh phần lẻ → **tổng luôn khớp tuyệt đối**. Có dòng tự kiểm tra `500.000 + A + B = Tổng ✅`. Đã fuzz-test với 5.000 hoá đơn ngẫu nhiên. |
| **Đẹp và dễ dùng** | 4 bước có thanh tiến trình, cốc SVG vẽ tay theo màu từng người, hoá đơn kiểu giấy in, bục vinh quang, sáng/tối, responsive cho điện thoại, đường đua tự co cho vừa màn hình laptop / máy chiếu, 3 ngôn ngữ (mặc định tiếng Anh, đổi sang VI/KO bằng 1 cú bấm). |

---

## 🎮 Cách chơi

1. **👥 Người chơi:** tick ai có mặt. 👑 đánh dấu sếp (Kim): sếp trả phần cố định, không phải đua.
2. **🧾 Gọi món:** chọn đồ uống và size, giá tự điền. 🎲 random món cho người còn phân vân.
3. **🏁 Đua cốc:** chọn **🎬 Kịch tính (28s)** hoặc **⚡ Nhanh (13s)**, bấm nút **BẮT ĐẦU** nằm ngay trên đường đua (hoặc phím **Space**). Xong cuộc đua là thấy luôn 2 người trả tiền và số tiền mỗi người. Có nút ⛶ toàn màn hình để chiếu lên máy chiếu.
4. **💰 Tính tiền:** xem hoá đơn, số tiền từng người, 🖼️ **tải ảnh kết quả** (trên điện thoại mở thẳng bảng chia sẻ để gửi Zalo/Messenger), 📋 copy kết quả dạng chữ, 💾 lưu lịch sử.

### Kịch tính trong cuộc đua
- 🚦 **Đèn xuất phát F1:** 5 cặp đèn đỏ sáng dần, động cơ gầm, tắt đèn sau một khoảng ngẫu nhiên → xuất phát. Cả đoạn chỉ khoảng 2 giây.
- 🍌 **Sếp phá đám:** sếp 👑 (không phải đua) đứng ở vạch đích, chạy lên xuống dọc vạch và **ném vỏ chuối** vào xe sắp bị tụt hạng. Vỏ chuối bay vòng cung, rơi trúng xe, xe xoay vòng (chỉ là hiệu ứng cho vui; thứ hạng đã bốc thăm từ trước). Gần về đích sếp "chuồn" để nhường vạch đích.
- 🏎️ **Rất nhiều pha vượt:** thứ hạng xáo trộn ở 11 mốc, hơn 150 lần đổi vị trí mỗi trận (đo bằng test).
- 🔥 **Lội ngược dòng:** người về nhất **đứng bét** ở 64–80% chặng rồi bứt tốc vượt cả đoàn.
- 💥 **Cú ngã định mệnh:** người dẫn đầu giữa trận dính vỏ chuối của sếp và về bét.
- 🚀 turbo · 💸 **vùng nguy hiểm** tô đỏ 2 làn cuối theo thời gian thực. Không có chữ to che đường đua, mọi bình luận nằm ở dòng chữ chạy bên dưới.
- ⏱️ **Bảng xếp hạng trực tiếp** kiểu truyền hình F1: các dòng trượt lên xuống khi vượt nhau, có khoảng cách +giây với người dẫn đầu.
- 📸 **Photo finish:** quay chậm, đèn flash ở pha tranh suất an toàn cuối cùng.
- 🎙️ **Bình luận viên đọc to bằng tiếng Anh** (Web Speech API, giọng có sẵn của trình duyệt): đọc các pha ném vỏ chuối, lội ngược dòng, photo finish và công bố 2 người trả tiền. Câu quan trọng được ưu tiên, câu cũ bị bỏ qua để giọng đọc luôn khớp với đường đua; tiếng động cơ tự nhỏ lại khi bình luận viên nói. Nút 🎙️ để bật/tắt.
- 🔊 **Âm thanh F1 tổng hợp bằng Web Audio** (không cần file nhạc): tiếng động cơ thay đổi theo tốc độ, sang số, tiếng vút khi vượt, tiếng khán giả, tiếng ném và tiếng còi trượt khi dính vỏ chuối. Có confetti và mưa 💸.

---

## 🔒 Công bằng có thể kiểm chứng (commit–reveal)

1. Thứ hạng được bốc thăm bằng `crypto.getRandomValues` (Fisher–Yates) **trước** khi cuộc đua bắt đầu.
2. App hiện ngay **mã niêm phong** `SHA-256(muối | thứ tự về đích)` trên đường đua, *trước* khi xuất phát.
3. Hoạt cảnh được dựng sao cho về đích **đúng** thứ tự đã bốc. Các pha lội ngược dòng là kịch bản, không đổi kết quả.
4. Sau trận, mục **"Kiểm chứng công bằng"** công bố muối + thứ tự. Bấm *Kiểm tra lại* để băm lại và đối chiếu với mã đã hiện.

→ Không ai, kể cả người làm app, có thể đổi kết quả giữa chừng.

---

## 🧮 Thuật toán chia tiền ([js/calc.js](js/calc.js))

```
bossPays  = min(total, bossCap)            // sếp trả tối đa 500.000
remaining = total − bossPays
payer1    = min(remaining, ceil(remaining / 2 / 1000) × 1000)   // người về bét
payer2    = remaining − payer1                                    // người áp chót
⇒ bossPays + payer1 + payer2 === total   (luôn đúng, kiểm bằng test)
```

Ví dụ: hoá đơn 735.000 ₫ → sếp 500.000 ₫, về bét 118.000 ₫, áp chót 117.000 ₫.

---

## 🧪 Kiểm thử

Mở **`/tests.html`** trên trang đã deploy. 27 test chạy ngay trên trình duyệt:

- Chia tiền: các ca biên (dưới / đúng / trên 500k, lẻ 1.000 ₫, input rác) và **fuzz 5.000 hoá đơn ngẫu nhiên**: tổng luôn khớp, chênh lệch ≤ 1.000 ₫.
- Menu: giá đúng bảng, mỗi size tăng đúng 12k.
- Đường đua: **300 cuộc đua ngẫu nhiên** về đích đúng thứ tự đã bốc; xe không bao giờ chạy lùi; người lội ngược dòng đứng bét ở 80% nhưng vẫn thắng; tỉ lệ thua phân bố đều (công bằng thống kê).
- Thời lượng: đèn xuất phát tắt trong tối đa 2,4 s; cuộc đua dài đúng 28 s / 13 s (đã tính cả đoạn quay chậm); sếp ném vỏ chuối không bị dồn hàng kể cả ở chế độ 13 s, cú vỏ chuối lớn luôn bay đúng lúc; xe dính vỏ chuối đúng là xe bị tụt hạng ngay sau đó, cú vỏ chuối lớn trúng đúng người dẫn đầu, sếp ném xong và rời vạch trước khi xe đầu tiên về đích; trận 11 người có đủ nhiều pha vượt.
- Niêm phong: SHA-256 khớp vector chuẩn; phát hiện được kết quả bị sửa.

---

## 🗂️ Cấu trúc mã

```
index.html        khung trang
css/style.css     giao diện (design tokens, sáng/tối, responsive, giảm chuyển động)
js/app.js         trạng thái + 4 bước (event delegation, localStorage)
js/calc.js        tính tiền — hàm thuần, có test
js/race.js        engine đua: bốc thăm, kịch bản, nội suy Fritsch–Carlson, hoạt cảnh
js/seal.js        niêm phong SHA-256 (commit–reveal)
js/menu.js        menu & giá Starbucks VN
js/cup.js         cốc SVG theo màu từng người & loại đồ uống
js/i18n.js        VI / EN / KO
js/sound.js       âm thanh Web Audio: động cơ F1, khán giả, hiệu ứng
js/voice.js       bình luận viên đọc to (Web Speech API, hàng đợi theo mức ưu tiên)
js/share.js       vẽ ảnh kết quả PNG bằng canvas để tải về / chia sẻ
js/confetti.js    confetti / mưa 💸
tests.html        trang chạy test
netlify.toml      cấu hình Netlify
```

**Chất lượng:** không phụ thuộc thư viện ngoài; mọi tên người dùng được escape trước khi chèn HTML; có `aria-label`, `aria-live` cho bình luận, điều khiển bằng bàn phím, tôn trọng `prefers-reduced-motion`; lưu trạng thái để tải lại trang không mất dữ liệu.

## ▶️ Chạy trên máy

Vì dùng ES modules nên cần mở qua web server, không mở trực tiếp file `index.html`. Ví dụ dùng **Live Server** trong VS Code, hoặc `npx serve .`

---

*Giá menu là giá tham khảo từ bảng giá Starbucks Việt Nam công bố năm 2026; có thể sửa trực tiếp trong app nếu hoá đơn thực tế khác.*
