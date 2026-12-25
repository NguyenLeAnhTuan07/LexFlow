<div align="center">

# ⚡ LexFlow Web

**Ứng dụng học từ vựng phản xạ 4 bước, ôn tập ngắt quãng SRS, trắc nghiệm A/B/C/D và luyện đồng/trái nghĩa — 100% Thuần Web Offline.**

![HTML5](https://img.shields.io/badge/HTML5-CSS3-orange?style=flat-square)
![Vanilla JS](https://img.shields.io/badge/JavaScript-100%25%20Pure-yellow?style=flat-square)
![Offline](https://img.shields.io/badge/Offline-Zero%20Backend-brightgreen?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-purple?style=flat-square)

*Chúc mọi người học tốt 🚀 — Tác giả: Nguyễn Lê Anh Tuấn*

</div>

---

## ✨ Điểm nổi bật

* **Không cần cài đặt (Zero Setup):** Chạy trực tiếp trên trình duyệt (Windows, Linux, macOS) chỉ bằng cách mở file `index.html`, không cần Python hay Node.js.
* **Riêng tư 100% & Offline hoàn toàn:** Toàn bộ thư viện đọc Excel (`.xlsx`), Anki (`.apkg`) và SQLite đã được đóng gói sẵn trong [`libs/`](libs/).
* **4 Tab gọn gàng tích hợp sẵn trình tạo & sửa file trực tiếp:**
  1. **`📚 Từ vựng`** *(Flashcard lật 3D + Trắc nghiệm + Gõ phản xạ)*
  2. **`📝 Trắc nghiệm`** *(Hỗ trợ nạp & gộp nhiều file A/B/C/D cùng lúc)*
  3. **`🔗 Đồng / Trái nghĩa`** *(SRS, Mistakes, Mục tiêu ngày riêng & Nhớ phiên học dở)*
  4. **`📊 Thống kê & Log`** *(Biểu đồ 7 ngày & Nhật ký phiên học)*
* **🎨 Cá nhân hóa toàn diện:** Đổi 6 giao diện màu, chọn màu nhấn, tải ảnh nền cá nhân (Wallpaper + Blur/Overlay), cỡ chữ, phông chữ, giọng đọc phát âm (US/UK), âm thanh phản hồi.
* **💾 Lưu & Khôi phục Log (`.json`):** Tự động lưu liên tục vào `IndexedDB` trình duyệt, kèm nút **`💾 Lưu Log`** / **`📂 Nạp Log`** để sao lưu ra file `.json` mang sang máy khác.

---

## 🚀 Hướng dẫn Cài đặt & Mở ứng dụng

### 1. Tải mã nguồn
```bash
git clone https://github.com/NguyenLeAnhTuan07/LexFlow.git
cd LexFlow_Web_Clean
```
*(Hoặc bấm **Code ➔ Download ZIP** trên GitHub rồi giải nén).*

### 2. Mở ứng dụng (1 chạm)
* **Trên Web (khuyên dùng):** Truy cập trực tiếp bản đã deploy (Vercel / GitHub Pages).
* **Mọi hệ điều hành (Offline):** Click đúp mở trực tiếp file **`index.html`** bằng trình duyệt (Firefox, Chrome, Edge, Brave, Safari...).

* **Điện thoại / máy tính bảng:** mở bản web đã deploy rồi chọn **Thêm vào màn hình chính**. Sau lần mở đầu tiên, app chạy được khi mất mạng.

> **Mẹo:** Bạn có thể **kéo & thả** trực tiếp file `.csv`, `.xlsx`, `.apkg` hoặc file sao lưu `lexflow_log_*.json` vào màn hình trình duyệt để nạp nhanh.

---

## 📚 1. Tab Từ vựng — Lộ trình Phản xạ 4 bước & SRS

### Lộ trình phản xạ 4 bước
1. **Bước 1 — Flashcard lật 3D:** Xem từ mới & ví dụ, bấm `Space` hoặc click thẻ để lật xem nghĩa tiếng Việt; bấm `R` để nghe phát âm tiếng Anh.
2. **Bước 2 — Trắc nghiệm (Anh ➔ Việt):** Chọn 1 trong 4 đáp án bằng chuột hoặc phím `1`–`4`.
3. **Bước 3 — Gõ phản xạ (Việt ➔ Anh):** Tự gõ từ tiếng Anh tương ứng để rèn phản xạ ghi nhớ chủ động.
4. **Bước 4 — Nghe & gõ lại:** Nghe phát âm rồi gõ lại từ. **Phải qua bước 4 thì từ mới được xếp lịch:** từ mới chỉ vào mốc 30 phút khi gõ đúng; từ đang ôn mà sai ở bước 4 thì nằm yên ở mốc cũ, vẫn đến hạn để ôn lại.

Mỗi bước đều tự đọc từ một lần; riêng bước 3 đọc sau khi trả lời để không lộ đáp án. Phiên ôn SRS bỏ qua bước 1.

### Lịch ôn SRS + FSRS-6
* **Tới 7 ngày — SRS mốc cố định:** 30 phút ➔ 1 ngày ➔ 3 ngày ➔ 7 ngày. *Khó* thì giữ mốc, *Quên* thì ôn lại sau 10 phút và lùi một mốc.
* **Trên 7 ngày — [FSRS-6](https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm#fsrs-6):** khoảng ôn tính theo **độ bền trí nhớ** và **độ khó** của từng từ, từ 8 ngày đến 1 năm. Quên mà khoảng ôn tụt xuống còn 7 ngày trở xuống thì từ quay về mốc SRS.
* App tự chấm: đúng ngay = *Nhớ*, cần gợi ý hoặc sửa lỗi gõ = *Khó*, sai hoặc mở quá nửa số chữ cái = *Quên*.
* Bấm **`Ôn tập ➔ Ôn hôm nay`** để ôn các từ đến hạn, 20 từ mỗi lượt, từ dễ quên nhất trước.
* Chỉnh **Mức nhớ mục tiêu** (80–95%) cho phần FSRS trong **Cài đặt giao diện & Học**.
* Dữ liệu 4 mốc cũ (30 phút / 1 / 3 / 7 ngày) được tự động chuyển sang, giữ nguyên mốc và hạn ôn, kể cả khi nạp file Log cũ.

### Nghe & gõ lại
* **`Ôn tập ➔ Nghe & gõ lại`**: nghe phát âm rồi gõ từ. `Ctrl + Space` nghe lại, `Tab` gợi ý chữ cái. Bài này không ảnh hưởng lịch ôn.
* **Giọng đọc:** âm thanh trong bộ Anki ➔ giọng Google Dịch (US/UK, cần mạng, từ/câu được gửi tới Google) ➔ giọng cài trong máy ➔ âm thanh từ điển.
* File `.apkg` có sẵn âm thanh/ảnh của từ thì app dùng luôn. Media lưu trong trình duyệt, **không** nằm trong file Log `.json`; sang máy khác hãy mở lại file `.apkg`.

> Bộ từ mẫu 3.000 từ IELTS được tích hợp sẵn ở trạng thái mới tinh (`0%`) và lưu bản mẫu tại [`samples/3000_vocabularies_for_IELTS.csv`](samples/3000_vocabularies_for_IELTS.csv).

---

## 📝 2. Tab Trắc nghiệm A / B / C / D

* **Định dạng file (`.csv`, `.xlsx`):** 6 cột `question, answer (A/B/C/D), A, B, C, D` (xem [`samples/sample_quiz.csv`](samples/sample_quiz.csv)).
* **Hỗ trợ nhiều file cùng lúc:** Chọn nhiều file để tích gộp thành một bài thi tổng hợp.
* **Tính năng:** Chọn số câu, bật/tắt đồng hồ đếm ngược, đảo vị trí nội dung A/B/C/D, ôn lại `⚠️ Câu sai`.
* Bấm **`➕ Thêm / Tạo file câu hỏi`** để tạo bộ đề mới và thêm câu hỏi trực tiếp trên web.

---

## 🔗 3. Tab Đồng / Trái nghĩa (SRS & Mistakes riêng)

Hệ thống của tab này **tách biệt hoàn toàn** với phần Từ vựng: có lịch ôn SRS + FSRS riêng, Mistakes riêng, chọn mục tiêu số câu mỗi ngày riêng (`⚙️ N câu/ngày`) và **nhớ phiên đang học dở** (`⏯️ Tiếp tục học dở`).

### Chế độ `🟢 Đồng nghĩa (Synonyms)`
* **File đầu vào:** Mỗi dòng là một nhóm các từ đồng nghĩa (xem [`samples/sample_synonyms.csv`](samples/sample_synonyms.csv)).
  ```csv
  happy,joyful,cheerful,glad
  big,large,huge,enormous
  ```
* **Thuật toán:** **Mỗi từ trên dòng đều được hỏi 1 lần** (không bỏ sót từ nào); 3 đáp án nhiễu chọn từ **3 dòng khác nhau**.

### Chế độ `🔴 Trái nghĩa (Antonyms)`
* **File đầu vào:** **Cột 1** là từ gốc, **các cột sau (Cột 2+)** là các từ trái nghĩa của nó (xem [`samples/sample_antonyms.csv`](samples/sample_antonyms.csv)).
  ```csv
  hot,cold,freezing,chilly
  happy,sad,unhappy,miserable
  ```
* **Thuật toán:** **Mỗi từ ở các cột sau (khác Cột 1)** được tách thành 1 câu hỏi riêng để tìm từ trái nghĩa ở Cột 1; 3 đáp án nhiễu bốc ngẫu nhiên từ **Cột 1 của các dòng khác**.

* Bạn cũng có thể bấm **`✏️ Thêm / Tạo file`** ngay trong tab để tạo file đồng/trái nghĩa mới và nhập trực tiếp trên web.

---

## 💾 4. Lưu & Khôi phục Log (Cách B)

* **Tự động lưu trong trình duyệt:** Mọi tiến độ được lưu tự động vào `IndexedDB` (`LexFlowWebDB`), F5 hay tắt trình duyệt không bị mất.
* **Xuất file sao lưu (`💾 Lưu Log`):** Tải về file `lexflow_log_YYYY-MM-DD_HHmm.json` chứa toàn bộ bộ từ, tiến độ ngày, mốc giờ SRS, đồng/trái nghĩa, mistakes, thống kê và cài đặt cá nhân hóa.
* **Khôi phục (`📂 Nạp Log`):** Chọn hoặc kéo-thả file `.json` vào web để ghi đè vào `IndexedDB` và học tiếp ngay trên máy/trình duyệt mới.

---

## 🗂️ Cấu trúc thư mục

```text
LexFlow_Web/
├── index.html                   # Giao diện chính (click đúp để mở)
├── manifest.webmanifest, sw.js  # Cài như ứng dụng & mở offline (khi chạy qua http/https)
├── css/styles.css               # Giao diện đa theme, Flashcard 3D & Responsive
├── js/
│   ├── fsrs.js                  # Lịch SRS 7 ngày + FSRS-6, chuyển dữ liệu 4 mốc cũ
│   ├── storage.js               # IndexedDB + Xuất/Nạp Log (.json)
│   ├── parsers.js               # Đọc .csv, .xlsx/.xls, .apkg/.txt, đồng/trái nghĩa
│   ├── srs.js                   # Lịch ôn, phiên học 4 bước, thống kê (Từ vựng + Đồng/Trái nghĩa)
│   └── app.js                   # Điều khiển giao diện, phím tắt, âm thanh & cá nhân hóa
├── libs/                        # Thư viện JS chạy 100% offline (JSZip, fzstd, sql.js, SheetJS)
├── data/
│   └── initial_state.js         # Dữ liệu khởi tạo sạch (bộ 3000 từ mẫu ở mức 0%)
├── samples/                     # Các file CSV mẫu cho Từ vựng, Quiz, Đồng/Trái nghĩa
├── assets/icon.png
├── .gitignore
├── LICENSE
└── README.md
```

---

## ☕ Ủng hộ tác giả

Nếu dự án này giúp ích cho việc học của bạn, hãy bấm sao ⭐ trên GitHub hoặc mời tác giả một ly cà phê nhé!

* **👨‍💻 Tác giả:** Nguyễn Lê Anh Tuấn
* **📱 MOMO:** `0835787489`
* **🏦 MBbank:** `240120076868`
