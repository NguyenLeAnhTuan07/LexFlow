/**
 * grammar_data.js — Structured 12 English Tenses reference (based on NativeX guide,
 * cleaned and typo-fixed) + 72 interactive exercises across 4 types.
 */
(function (global) {
  "use strict";

  const GROUPS = [
    { id: "present", label: "Hiện tại", en: "Present" },
    { id: "past", label: "Quá khứ", en: "Past" },
    { id: "future", label: "Tương lai", en: "Future" }
  ];

  const ASPECTS = [
    { id: "simple", label: "Đơn", en: "Simple" },
    { id: "continuous", label: "Tiếp diễn", en: "Continuous" },
    { id: "perfect", label: "Hoàn thành", en: "Perfect" },
    { id: "perfect_continuous", label: "Hoàn thành tiếp diễn", en: "Perfect Continuous" }
  ];

  const TENSES = [
    {
      id: "present_simple",
      order: 1,
      group: "present",
      aspect: "simple",
      nameVi: "Hiện tại đơn",
      nameEn: "Present Simple",
      shortFormula: "S + V(s/es) / am-is-are",
      summary: "Diễn tả sự thật hiển nhiên, thói quen lặp lại theo chu kỳ, năng lực hoặc lịch trình cố định (tàu, xe, hội nghị).",
      hasToBeSplit: true,
      formulas: {
        verb: {
          pos: "S + V(s/es) + O",
          neg: "S + do / does + not + V_inf + O",
          ques: "Do / Does + S + V_inf + O?",
          exPos: "She gets up at 6 o'clock.",
          exPosVi: "Cô ấy thức dậy lúc 6 giờ.",
          exNeg: "She doesn't eat chocolate.",
          exNegVi: "Cô ấy không ăn sô-cô-la.",
          exQues: "Does she eat pastries?",
          exQuesVi: "Cô ấy có ăn bánh ngọt không?"
        },
        tobe: {
          pos: "S + am / is / are + O",
          neg: "S + am / is / are + not + O",
          ques: "Am / Is / Are + S + O?",
          exPos: "She is a student.",
          exPosVi: "Cô ấy là học sinh.",
          exNeg: "She is not a teacher.",
          exNegVi: "Cô ấy không phải là giáo viên.",
          exQues: "Is she a student?",
          exQuesVi: "Cô ấy có phải là học sinh không?"
        }
      },
      usages: [
        { desc: "Sự thật hiển nhiên, chân lý khoa học.", ex: "Water boils at 100 degrees Celsius.", vi: "Nước sôi ở 100 độ C." },
        { desc: "Thói quen, hành động lặp đi lặp lại ở hiện tại.", ex: "She drinks coffee every morning.", vi: "Cô ấy uống cà phê mỗi sáng." },
        { desc: "Năng lực, khả năng của ai đó.", ex: "He plays badminton very well.", vi: "Anh ấy chơi cầu lông rất giỏi." },
        { desc: "Lịch trình tàu xe, giờ bay, sự kiện đã ấn định.", ex: "The train departs at 8 AM tomorrow.", vi: "Chuyến tàu khởi hành lúc 8 giờ sáng mai." }
      ],
      signals: ["every day / week / month", "always", "usually", "often", "frequently", "sometimes", "occasionally", "seldom / rarely", "never"],
      note: "Thêm -s/-es với chủ ngữ số ít (he, she, it). Trong câu phủ định và nghi vấn với động từ thường, sau do/does/doesn't luôn dùng động từ nguyên mẫu (V_inf).",
      buildSteps: [
        { tag: "1. Thể Đơn", piece: "V", explain: "Thể Đơn dùng trực tiếp động từ chính (hoặc to be), không thêm be + V-ing hay have + V3." },
        { tag: "2. Hiện tại", piece: "V(s/es) / am-is-are", explain: "Thời Hiện tại chia động từ ở V1 (thêm s/es với ngôi thứ 3 số ít)." },
        { tag: "Hoàn chỉnh", piece: "S + V(s/es) + O", explain: "Phủ định / nghi vấn mượn trợ động từ do / does." }
      ]
    },
    {
      id: "present_continuous",
      order: 2,
      group: "present",
      aspect: "continuous",
      nameVi: "Hiện tại tiếp diễn",
      nameEn: "Present Continuous",
      shortFormula: "S + am/is/are + V-ing",
      summary: "Diễn tả hành động đang diễn ra ngay lúc nói, xung quanh thời điểm nói, hoặc kế hoạch cá nhân chắc chắn trong tương lai gần.",
      hasToBeSplit: false,
      formulas: {
        pos: "S + am / is / are + V-ing",
        neg: "S + am / is / are + not + V-ing",
        ques: "Am / Is / Are + S + V-ing?",
        exPos: "She is watching TV now.",
        exPosVi: "Cô ấy đang xem ti vi bây giờ.",
        exNeg: "She is not doing her homework now.",
        exNegVi: "Cô ấy hiện không đang làm bài tập.",
        exQues: "Is she studying English?",
        exQuesVi: "Có phải cô ấy đang học tiếng Anh không?"
      },
      usages: [
        { desc: "Hành động đang xảy ra ngay tại thời điểm nói.", ex: "The children are playing football now.", vi: "Bọn trẻ đang chơi bóng đá bây giờ." },
        { desc: "Thường đi sau câu mệnh lệnh, gây chú ý.", ex: "Look! The child is crying.", vi: "Nhìn kìa! Đứa trẻ đang khóc." },
        { desc: "Phàn nàn hành động lặp lại gây khó chịu (dùng với always).", ex: "She is always borrowing my books and forgetting to return them.", vi: "Cô ấy cứ luôn mượn sách tôi rồi quên trả." },
        { desc: "Kế hoạch đã sắp xếp chắc chắn cho tương lai gần.", ex: "Tomorrow, I am taking the train to visit a relative.", vi: "Ngày mai tôi sẽ đi tàu đến thăm người thân." }
      ],
      signals: ["now", "right now", "at the moment", "at present", "Look!", "Listen!", "Be quiet!", "Watch out!"],
      note: "Không dùng tiếp diễn với Stative Verbs (động từ tri giác/nhận thức/cảm xúc): be, know, understand, like, love, hate, want, see, hear, smell, feel, seem, remember, forget… → hãy chia Hiện tại đơn (vd: This room smells terrible).",
      buildSteps: [
        { tag: "1. Tiếp diễn", piece: "be + V-ing", explain: "Mọi thì Tiếp diễn luôn có cấu trúc to be + V-ing." },
        { tag: "2. Hiện tại", piece: "am/is/are + V-ing", explain: "Thời Hiện tại chia to be thành am / is / are." },
        { tag: "Hoàn chỉnh", piece: "S + am/is/are + V-ing", explain: "Ghép thêm Chủ ngữ S phía trước." }
      ]
    },
    {
      id: "present_perfect",
      order: 3,
      group: "present",
      aspect: "perfect",
      nameVi: "Hiện tại hoàn thành",
      nameEn: "Present Perfect",
      shortFormula: "S + have/has + V3/ed",
      summary: "Diễn tả hành động bắt đầu trong quá khứ kéo dài đến hiện tại, trải nghiệm không rõ thời điểm, hoặc kết quả còn liên hệ đến hiện tại.",
      hasToBeSplit: false,
      formulas: {
        pos: "S + have / has + V3/ed + O",
        neg: "S + have / has + not + V3/ed + O",
        ques: "Have / Has + S + V3/ed + O?",
        exPos: "I have finished my homework.",
        exPosVi: "Tôi đã làm xong bài tập về nhà.",
        exNeg: "She hasn't completed the assigned work.",
        exNegVi: "Cô ấy vẫn chưa hoàn thành công việc được giao.",
        exQues: "Have you ever visited Da Nang?",
        exQuesVi: "Bạn đã từng ghé thăm Đà Nẵng chưa?"
      },
      usages: [
        { desc: "Hành động đã xảy ra (hoặc chưa từng) ở thời điểm không xác định trong quá khứ.", ex: "My grandfather has never flown in an airplane.", vi: "Ông tôi chưa bao giờ đi máy bay." },
        { desc: "Hành động bắt đầu trong quá khứ và kéo dài đến hiện tại (since / for).", ex: "She has lived in Liverpool all her life.", vi: "Cô ấy đã sống ở Liverpool cả đời mình." },
        { desc: "Hành động vừa mới hoàn tất để lại kết quả ở hiện tại.", ex: "David is washing his hands. He has just repaired the TV set.", vi: "David đang rửa tay. Anh ấy vừa mới sửa xong chiếc TV." }
      ],
      signals: ["just", "recently / lately", "already", "not … yet", "ever / never", "since + mốc thời gian", "for + khoảng thời gian", "so far / up to now / until now", "so sánh nhất"],
      note: "Phân biệt kỹ: SINCE + mốc thời gian (since 2020, since Monday, since I was young); FOR + khoảng thời gian (for 3 years, for 4 hours). Nếu có mốc kết thúc trong quá khứ (yesterday, ago, in 2019) → dùng Quá khứ đơn.",
      buildSteps: [
        { tag: "1. Hoàn thành", piece: "have + V3/ed", explain: "Thể Hoàn thành luôn có trợ động từ have và động từ chính ở dạng V3/ed." },
        { tag: "2. Hiện tại", piece: "have/has + V3/ed", explain: "Thời Hiện tại chia have thành have (I/you/we/they) hoặc has (he/she/it)." },
        { tag: "Hoàn chỉnh", piece: "S + have/has + V3/ed + O", explain: "Ghép thêm Chủ ngữ S và Tân ngữ O." }
      ]
    },
    {
      id: "present_perfect_continuous",
      order: 4,
      group: "present",
      aspect: "perfect_continuous",
      nameVi: "Hiện tại hoàn thành tiếp diễn",
      nameEn: "Present Perfect Continuous",
      shortFormula: "S + have/has + been + V-ing",
      summary: "Nhấn mạnh tính liên tục, kéo dài của một hành động bắt đầu từ quá khứ và tiếp diễn đến hiện tại (hoặc vừa kết thúc nhưng còn để lại dấu vết).",
      hasToBeSplit: false,
      formulas: {
        pos: "S + have / has + been + V-ing",
        neg: "S + have / has + not + been + V-ing",
        ques: "Have / Has + S + been + V-ing?",
        exPos: "She has been running all day.",
        exPosVi: "Cô ấy đã chạy liên tục cả ngày nay.",
        exNeg: "She has not been sleeping well lately.",
        exNegVi: "Gần đây cô ấy không ngủ ngon được.",
        exQues: "Has she been studying English for 6 years?",
        exQuesVi: "Cô ấy đã học tiếng Anh liên tục được 6 năm rồi phải không?"
      },
      usages: [
        { desc: "Nhấn mạnh quá trình liên tục của hành động từ quá khứ đến hiện tại.", ex: "She has been learning English for 6 years.", vi: "Cô ấy đã liên tục học tiếng Anh suốt 6 năm." },
        { desc: "Hành động vừa mới dừng lại nhưng hậu quả/dấu hiệu còn rõ ở hiện tại.", ex: "I am exhausted because I have been working all day.", vi: "Tôi kiệt sức vì đã làm việc cả ngày." }
      ],
      signals: ["all day / all week / all month", "since / for", "until now / up to now", "over the past / in recent years", "for the whole + week / year", "recently"],
      note: "Khác với Hiện tại hoàn thành (nhấn mạnh KẾT QUẢ hoặc SỐ LẦN), Hiện tại hoàn thành tiếp diễn nhấn mạnh KHOẢNG THỜI GIAN & QUÁ TRÌNH. Không dùng với động từ trạng thái (know, own, love…).",
      buildSteps: [
        { tag: "1. Tiếp diễn", piece: "V-ing", explain: "Bắt đầu từ bên phải: Thể Tiếp diễn cần to be + V-ing." },
        { tag: "2. Hoàn thành", piece: "been + V-ing", explain: "Thể Hoàn thành yêu cầu have + V3 → to be chuyển về V3 là been." },
        { tag: "3. Hiện tại", piece: "have/has + been + V-ing", explain: "Thời Hiện tại chia trợ động từ thành have / has." },
        { tag: "Hoàn chỉnh", piece: "S + have/has + been + V-ing", explain: "Ghép thêm Chủ ngữ S phía trước." }
      ]
    },
    {
      id: "past_simple",
      order: 5,
      group: "past",
      aspect: "simple",
      nameVi: "Quá khứ đơn",
      nameEn: "Past Simple",
      shortFormula: "S + V2/ed / was-were",
      summary: "Diễn tả hành động đã xảy ra và chấm dứt hoàn toàn tại một mốc thời gian xác định trong quá khứ.",
      hasToBeSplit: true,
      formulas: {
        verb: {
          pos: "S + V2/ed + O",
          neg: "S + did not (didn't) + V_inf + O",
          ques: "Did + S + V_inf + O?",
          exPos: "I saw Peter yesterday.",
          exPosVi: "Tôi đã nhìn thấy Peter ngày hôm qua.",
          exNeg: "I didn't go to school yesterday.",
          exNegVi: "Hôm qua tôi đã không đi học.",
          exQues: "Did you visit Mary last week?",
          exQuesVi: "Tuần trước bạn có đến thăm Mary không?"
        },
        tobe: {
          pos: "S + was / were + O",
          neg: "S + was / were + not + O",
          ques: "Was / Were + S + O?",
          exPos: "I was tired yesterday.",
          exPosVi: "Hôm qua tôi đã rất mệt.",
          exNeg: "The supermarket was not crowded yesterday.",
          exNegVi: "Hôm qua siêu thị không đông.",
          exQues: "Were you absent yesterday?",
          exQuesVi: "Hôm qua bạn vắng mặt phải không?"
        }
      },
      usages: [
        { desc: "Hành động đã xảy ra và kết thúc trong quá khứ.", ex: "Trang wrote that essay yesterday.", vi: "Trang đã viết bài luận đó ngày hôm qua." },
        { desc: "Chuỗi hành động xảy ra nối tiếp nhau trong quá khứ.", ex: "I got up, brushed my teeth, and then had breakfast.", vi: "Tôi thức dậy, đánh răng rồi ăn sáng." },
        { desc: "Thói quen cũ trong quá khứ (thường dùng used to).", ex: "I visited my uncle's home regularly when I was a child.", vi: "Hồi nhỏ tôi thường xuyên đến thăm nhà chú." },
        { desc: "Mệnh đề if trong câu điều kiện loại 2.", ex: "If you studied hard, you could pass the exam.", vi: "Nếu bạn học chăm, bạn đã có thể đậu kỳ thi." }
      ],
      signals: ["yesterday", "last night / week / month / year", "... ago", "in + năm quá khứ (in 2020)", "when I was young"],
      note: "Sai lầm rất hay gặp: sau DID / DIDN'T phải đưa động từ về nguyên mẫu V_inf (sai: 'How did I met', đúng: 'How did I meet'). Với chuỗi hành động quá khứ, mọi động từ đều phải chia V2/ed.",
      buildSteps: [
        { tag: "1. Thể Đơn", piece: "V", explain: "Thể Đơn dùng trực tiếp động từ chính (hoặc to be)." },
        { tag: "2. Quá khứ", piece: "V2/ed / was-were", explain: "Thời Quá khứ chuyển động từ sang cột 2 (V2/ed) hoặc was/were." },
        { tag: "Hoàn chỉnh", piece: "S + V2/ed + O", explain: "Phủ định / nghi vấn mượn trợ động từ did + V_inf." }
      ]
    },
    {
      id: "past_continuous",
      order: 6,
      group: "past",
      aspect: "continuous",
      nameVi: "Quá khứ tiếp diễn",
      nameEn: "Past Continuous",
      shortFormula: "S + was/were + V-ing",
      summary: "Diễn tả hành động đang diễn ra tại một thời điểm cụ thể trong quá khứ, bị hành động khác xen vào, hoặc hai hành động xảy ra song song.",
      hasToBeSplit: false,
      formulas: {
        pos: "S + was / were + V-ing + O",
        neg: "S + was / were + not + V-ing + O",
        ques: "Was / Were + S + V-ing + O?",
        exPos: "She was watching TV at 8 o'clock last night.",
        exPosVi: "Lúc 8 giờ tối qua cô ấy đang xem TV.",
        exNeg: "She wasn't watching TV at 8 o'clock last night.",
        exNegVi: "Lúc 8 giờ tối qua cô ấy không xem TV.",
        exQues: "Was she watching TV at 8 o'clock last night?",
        exQuesVi: "Có phải lúc 8 giờ tối qua cô ấy đang xem TV không?"
      },
      usages: [
        { desc: "Hành động đang diễn ra tại một thời điểm xác định trong quá khứ.", ex: "I was having dinner at 7 o'clock last night.", vi: "Tôi đang ăn tối lúc 7 giờ tối qua." },
        { desc: "Hành động đang diễn ra thì có hành động khác xen vào (xen vào → Quá khứ đơn).", ex: "I was watching TV when she called.", vi: "Tôi đang xem TV thì cô ấy gọi." },
        { desc: "Hai hành động cùng xảy ra song song trong quá khứ (while).", ex: "While Ellen was reading a book, Tom was watching TV.", vi: "Trong khi Ellen đang đọc sách thì Tom đang xem TV." }
      ],
      signals: ["at 5pm yesterday", "at this time last night", "from 4pm to 9pm yesterday", "when / while / as"],
      note: "Cấu trúc kinh điển: While + QKTD, QKD (đang làm A thì B xen vào) hoặc While + QKTD, QKTD (hai việc cùng song song). Cẩn thận chủ ngữ I/he/she/it dùng WAS; you/we/they dùng WERE.",
      buildSteps: [
        { tag: "1. Tiếp diễn", piece: "be + V-ing", explain: "Thể Tiếp diễn luôn cần to be + V-ing." },
        { tag: "2. Quá khứ", piece: "was/were + V-ing", explain: "Thời Quá khứ chia to be thành was hoặc were." },
        { tag: "Hoàn chỉnh", piece: "S + was/were + V-ing", explain: "Ghép thêm Chủ ngữ S phía trước." }
      ]
    },
    {
      id: "past_perfect",
      order: 7,
      group: "past",
      aspect: "perfect",
      nameVi: "Quá khứ hoàn thành",
      nameEn: "Past Perfect",
      shortFormula: "S + had + V3/ed",
      summary: "Diễn tả một hành động đã xảy ra và hoàn tất TRƯỚC một mốc thời gian hoặc trước một hành động khác trong quá khứ.",
      hasToBeSplit: false,
      formulas: {
        pos: "S + had + V3/ed + O",
        neg: "S + had + not (hadn't) + V3/ed + O",
        ques: "Had + S + V3/ed + O?",
        exPos: "By 4 PM yesterday, he had left his house.",
        exPosVi: "Đến 4 giờ chiều hôm qua, anh ấy đã rời khỏi nhà.",
        exNeg: "By 4 PM yesterday, he hadn't left his house.",
        exNegVi: "Đến 4 giờ chiều hôm qua, anh ấy vẫn chưa rời nhà.",
        exQues: "Had he left his house by 4 PM yesterday?",
        exQuesVi: "Anh ấy đã rời nhà trước 4 giờ chiều hôm qua chưa?"
      },
      usages: [
        { desc: "Hành động hoàn thành trước một thời điểm xác định trong quá khứ.", ex: "By 4 PM yesterday, she had finished the report.", vi: "Trước 4 giờ chiều qua, cô ấy đã làm xong báo cáo." },
        { desc: "Hành động xảy ra trước một hành động khác trong quá khứ (xảy ra trước → QKHT, xảy ra sau → QKĐ).", ex: "Before she went to bed, she had done her homework.", vi: "Trước khi đi ngủ, cô ấy đã làm xong bài tập." },
        { desc: "Mệnh đề if trong câu điều kiện loại 3.", ex: "If you had studied hard, you could have passed the exam.", vi: "Nếu bạn đã học chăm, bạn đã có thể đậu kỳ thi." }
      ],
      signals: ["by the time", "prior to that time", "before / after", "as soon as", "by + mốc quá khứ", "until then"],
      note: "Mẹo vàng: Hành động XẢY RA TRƯỚC dùng had + V3/ed; hành động XẢY RA SAU dùng V2/ed (Before + QKĐ, QKHT | After + QKHT, QKĐ). Mọi chủ ngữ đều dùng chung had.",
      buildSteps: [
        { tag: "1. Hoàn thành", piece: "have + V3/ed", explain: "Thể Hoàn thành luôn có have + V3/ed." },
        { tag: "2. Quá khứ", piece: "had + V3/ed", explain: "Thời Quá khứ đưa trợ động từ have về V2 là had." },
        { tag: "Hoàn chỉnh", piece: "S + had + V3/ed + O", explain: "Ghép thêm Chủ ngữ S và Tân ngữ O." }
      ]
    },
    {
      id: "past_perfect_continuous",
      order: 8,
      group: "past",
      aspect: "perfect_continuous",
      nameVi: "Quá khứ hoàn thành tiếp diễn",
      nameEn: "Past Perfect Continuous",
      shortFormula: "S + had + been + V-ing",
      summary: "Nhấn mạnh khoảng thời gian liên tục của một hành động diễn ra trước và kết thúc (hoặc còn đang tiếp diễn) trước một mốc/hành động khác trong quá khứ.",
      hasToBeSplit: false,
      formulas: {
        pos: "S + had + been + V-ing + O",
        neg: "S + had + not + been + V-ing + O",
        ques: "Had + S + been + V-ing + O?",
        exPos: "Sam gained weight because he had been overeating.",
        exPosVi: "Sam tăng cân vì trước đó anh ấy đã ăn quá nhiều liên tục.",
        exNeg: "He hadn't been watching films before I arrived.",
        exNegVi: "Anh ấy không đang xem phim trước khi tôi đến.",
        exQues: "Had they been waiting long when the bus arrived?",
        exQuesVi: "Họ đã đợi lâu chưa khi xe buýt đến?"
      },
      usages: [
        { desc: "Nhấn mạnh độ dài thời gian của hành động xảy ra trước 1 hành động quá khứ khác.", ex: "We had been driving for three hours before we found a gas station.", vi: "Chúng tôi đã lái xe suốt 3 tiếng trước khi tìm thấy trạm xăng." },
        { desc: "Giải thích nguyên nhân kéo dài của một sự việc trong quá khứ.", ex: "Her eyes were red because she had been crying.", vi: "Mắt cô ấy đỏ vì trước đó cô ấy đã khóc." }
      ],
      signals: ["for + khoảng thời gian + before/when", "since", "until then", "before / after", "by the time"],
      note: "Công thức chỉ có 1 dạng duy nhất cho tất cả chủ ngữ: had been + V-ing. Dùng khi muốn nhấn mạnh quá trình/khoảng thời gian trước một mốc quá khứ.",
      buildSteps: [
        { tag: "1. Tiếp diễn", piece: "V-ing", explain: "Viết từ phải sang trái: Thể Tiếp diễn cần to be + V-ing." },
        { tag: "2. Hoàn thành", piece: "been + V-ing", explain: "Thể Hoàn thành cần have/has/had + V3 → to be chuyển thành V3 là been." },
        { tag: "3. Quá khứ", piece: "had + been + V-ing", explain: "Thời Quá khứ đưa trợ động từ have về V2 là had." },
        { tag: "Hoàn chỉnh", piece: "S + had + been + V-ing + O", explain: "Ghép thêm Chủ ngữ (S) và Tân ngữ (O)." }
      ]
    },
    {
      id: "future_simple",
      order: 9,
      group: "future",
      aspect: "simple",
      nameVi: "Tương lai đơn",
      nameEn: "Future Simple",
      shortFormula: "S + will + V_inf",
      summary: "Diễn tả quyết định tự phát ngay lúc nói, dự đoán không có căn cứ chắc chắn, lời hứa, đề nghị hoặc mệnh đề chính câu điều kiện loại 1.",
      hasToBeSplit: false,
      formulas: {
        pos: "S + will / shall + V_inf + O",
        neg: "S + will / shall + not (won't) + V_inf + O",
        ques: "Will / Shall + S + V_inf + O?",
        exPos: "I will bring coffee to you.",
        exPosVi: "Tôi sẽ mang cà phê cho bạn ngay.",
        exNeg: "She won't tell anyone your secret.",
        exNegVi: "Cô ấy sẽ không kể bí mật của bạn cho ai đâu.",
        exQues: "Will you help me with this box?",
        exQuesVi: "Bạn sẽ giúp tôi khiêng cái hộp này chứ?"
      },
      usages: [
        { desc: "Dự đoán chủ quan không có căn cứ cụ thể (I think, probably…).", ex: "I think it will rain tonight.", vi: "Tôi nghĩ tối nay trời sẽ mưa." },
        { desc: "Quyết định tức thời ngay tại thời điểm nói.", ex: "It's cold here. I'll close the window.", vi: "Ở đây lạnh quá. Tôi sẽ đóng cửa sổ." },
        { desc: "Lời hứa, lời đề nghị, ngỏ ý giúp đỡ.", ex: "I will never forget your kindness.", vi: "Tôi sẽ không bao giờ quên lòng tốt của bạn." },
        { desc: "Mệnh đề chính trong câu điều kiện loại 1.", ex: "If you don't hurry, you will be late.", vi: "Nếu bạn không nhanh lên, bạn sẽ bị trễ." }
      ],
      signals: ["tomorrow", "next week / month / year", "in + thời gian (in 5 minutes)", "soon", "I think / suppose / promise", "perhaps / probably"],
      note: "Sau will / won't luôn là động từ nguyên mẫu không 'to' (V_inf). Trong giao tiếp hiện đại, will dùng cho mọi chủ ngữ; shall chủ yếu dùng cho I/we khi đề nghị lịch sự.",
      buildSteps: [
        { tag: "1. Thể Đơn", piece: "V_inf", explain: "Thể Đơn dùng trực tiếp động từ nguyên mẫu." },
        { tag: "2. Tương lai", piece: "will + V_inf", explain: "Thời Tương lai thêm trợ động từ will ngay trước động từ." },
        { tag: "Hoàn chỉnh", piece: "S + will + V_inf + O", explain: "Ghép thêm Chủ ngữ S và Tân ngữ O." }
      ]
    },
    {
      id: "future_continuous",
      order: 10,
      group: "future",
      aspect: "continuous",
      nameVi: "Tương lai tiếp diễn",
      nameEn: "Future Continuous",
      shortFormula: "S + will + be + V-ing",
      summary: "Diễn tả hành động sẽ đang diễn ra tại một thời điểm xác định hoặc kéo dài suốt một khoảng thời gian trong tương lai.",
      hasToBeSplit: false,
      formulas: {
        pos: "S + will + be + V-ing",
        neg: "S + will + not (won't) + be + V-ing",
        ques: "Will + S + be + V-ing?",
        exPos: "She will be climbing the mountain at this time next Saturday.",
        exPosVi: "Vào giờ này thứ Bảy tới, cô ấy sẽ đang leo núi.",
        exNeg: "I won't be working tomorrow afternoon.",
        exNegVi: "Chiều mai tôi sẽ không đang làm việc.",
        exQues: "Will you be waiting for me at the airport?",
        exQuesVi: "Bạn sẽ đang chờ tôi ở sân bay chứ?"
      },
      usages: [
        { desc: "Hành động sẽ đang diễn ra tại một mốc giờ cụ thể trong tương lai.", ex: "At 8 PM tonight, we will be having dinner.", vi: "Lúc 8 giờ tối nay, chúng tôi sẽ đang ăn tối." },
        { desc: "Hành động đang diễn ra trong tương lai khi một hành động khác đến (hành động kia chia Hiện tại đơn).", ex: "When you arrive at the airport, Mary will be waiting for you.", vi: "Khi bạn đến sân bay, Mary sẽ đang đợi bạn." }
      ],
      signals: ["at this time tomorrow / next week", "at + giờ + tomorrow", "in the future", "when + S + V(hiện tại đơn)"],
      note: "Chú ý: Sau các liên từ thời gian when / while / as soon as trong câu tương lai, ta chia Hiện tại đơn chứ KHÔNG dùng will (sai: 'when you will arrive', đúng: 'when you arrive').",
      buildSteps: [
        { tag: "1. Tiếp diễn", piece: "be + V-ing", explain: "Thể Tiếp diễn luôn cần to be + V-ing." },
        { tag: "2. Tương lai", piece: "will + be + V-ing", explain: "Sau will động từ giữ nguyên mẫu nên to be giữ nguyên là be." },
        { tag: "Hoàn chỉnh", piece: "S + will + be + V-ing", explain: "Ghép thêm Chủ ngữ S phía trước." }
      ]
    },
    {
      id: "future_perfect",
      order: 11,
      group: "future",
      aspect: "perfect",
      nameVi: "Tương lai hoàn thành",
      nameEn: "Future Perfect",
      shortFormula: "S + will + have + V3/ed",
      summary: "Diễn tả một hành động sẽ được hoàn tất TRƯỚC một mốc thời gian hoặc trước một hành động khác trong tương lai.",
      hasToBeSplit: false,
      formulas: {
        pos: "S + will + have + V3/ed + O",
        neg: "S + will + not (won't) + have + V3/ed + O",
        ques: "Will + S + have + V3/ed + O?",
        exPos: "I will have finished my homework by 9 o'clock.",
        exPosVi: "Tôi sẽ làm xong bài tập về nhà trước 9 giờ.",
        exNeg: "They will not have built their house by the end of this month.",
        exNegVi: "Trước cuối tháng này, họ vẫn sẽ chưa xây xong ngôi nhà.",
        exQues: "Will you have finished your homework by 9 o'clock?",
        exQuesVi: "Bạn sẽ làm xong bài tập trước 9 giờ chứ?"
      },
      usages: [
        { desc: "Hành động hoàn tất trước một thời điểm cụ thể trong tương lai.", ex: "She will have finished her report before 11 o'clock tonight.", vi: "Cô ấy sẽ hoàn thành báo cáo trước 11 giờ tối nay." },
        { desc: "Hành động hoàn tất trước một hành động khác trong tương lai.", ex: "When you come back, I will have typed this email.", vi: "Khi bạn quay lại, tôi sẽ đã gõ xong email này." }
      ],
      signals: ["by + thời gian tương lai", "before + thời gian tương lai", "by the time + S + V(hiện tại đơn)", "by the end of + tháng/năm"],
      note: "Thứ tự phủ định chuẩn là will NOT have V3/ed (không viết 'will have not'). Trong mệnh đề by the time / when / before đi kèm thì này, động từ chia Hiện tại đơn.",
      buildSteps: [
        { tag: "1. Hoàn thành", piece: "have + V3/ed", explain: "Thể Hoàn thành luôn cần have + V3/ed." },
        { tag: "2. Tương lai", piece: "will + have + V3/ed", explain: "Sau will dùng have nguyên mẫu (không dùng has)." },
        { tag: "Hoàn chỉnh", piece: "S + will + have + V3/ed + O", explain: "Ghép thêm Chủ ngữ S và Tân ngữ O." }
      ]
    },
    {
      id: "future_perfect_continuous",
      order: 12,
      group: "future",
      aspect: "perfect_continuous",
      nameVi: "Tương lai hoàn thành tiếp diễn",
      nameEn: "Future Perfect Continuous",
      shortFormula: "S + will + have + been + V-ing",
      summary: "Nhấn mạnh khoảng thời gian liên tục mà một hành động sẽ kéo dài tính đến một mốc thời gian trong tương lai.",
      hasToBeSplit: false,
      formulas: {
        pos: "S + will + have + been + V-ing",
        neg: "S + will + not (won't) + have + been + V-ing",
        ques: "Will + S + have + been + V-ing?",
        exPos: "We will have been living in this house for 10 years by next month.",
        exPosVi: "Tính đến tháng sau, chúng tôi sẽ đã sống liên tục trong ngôi nhà này được 10 năm.",
        exNeg: "We won't have been living here for 10 years by next month.",
        exNegVi: "Tính đến tháng sau, chúng tôi vẫn chưa sống ở đây đủ 10 năm.",
        exQues: "Will they have been building this bridge for 2 years by December?",
        exQuesVi: "Đến tháng 12 họ sẽ đã xây cây cầu này được tròn 2 năm phải không?"
      },
      usages: [
        { desc: "Nhấn mạnh tổng thời lượng của một hành động kéo dài tới một mốc tương lai.", ex: "I will have been studying English for 10 years by the end of next month.", vi: "Tính đến cuối tháng sau, tôi sẽ đã học tiếng Anh được 10 năm." }
      ],
      signals: ["for + khoảng thời gian + by / before + mốc tương lai", "by the time … for …", "by the end of this month / year", "by then"],
      note: "Công thức khá dài nhưng cực kỳ logic nếu nhớ mẹo ghép từ phải sang trái: V-ing → been + V-ing → have + been + V-ing → will + have + been + V-ing. Không dùng với chủ ngữ/động từ trạng thái (know, be…).",
      buildSteps: [
        { tag: "1. Tiếp diễn", piece: "V-ing", explain: "Từ phải sang trái: Thể Tiếp diễn cần to be + V-ing." },
        { tag: "2. Hoàn thành", piece: "been + V-ing", explain: "Thể Hoàn thành cần have + V3 → to be thành been." },
        { tag: "3. Hoàn thành + Tương lai", piece: "will + have + been + V-ing", explain: "Thời Tương lai thêm will trước have (giữ nguyên mẫu have)." },
        { tag: "Hoàn chỉnh", piece: "S + will + have + been + V-ing", explain: "Ghép thêm Chủ ngữ S phía trước." }
      ]
    }
  ];

  const EXERCISES = [
    // ── 1. IDENTIFY (18 questions — at least 1-2 per tense) ───────────────
    {
      id: "id_ps_1", tenseId: "present_simple", type: "identify",
      prompt: "Water boils at 100 degrees Celsius.",
      choices: ["Hiện tại đơn", "Hiện tại tiếp diễn", "Quá khứ đơn", "Tương lai đơn"],
      answerIndex: 0,
      explain: "Diễn tả sự thật hiển nhiên / chân lý khoa học → Hiện tại đơn (boils)."
    },
    {
      id: "id_ps_2", tenseId: "present_simple", type: "identify",
      prompt: "The bus arrives at 8 AM every weekday.",
      choices: ["Tương lai gần", "Hiện tại tiếp diễn", "Hiện tại đơn", "Hiện tại hoàn thành"],
      answerIndex: 2,
      explain: "Lịch trình cố định và dấu hiệu 'every weekday' → Hiện tại đơn."
    },
    {
      id: "id_pc_1", tenseId: "present_continuous", type: "identify",
      prompt: "Listen! Someone is knocking on the door.",
      choices: ["Hiện tại đơn", "Hiện tại tiếp diễn", "Quá khứ tiếp diễn", "Hiện tại hoàn thành tiếp diễn"],
      answerIndex: 1,
      explain: "Câu mệnh lệnh 'Listen!' + hành động đang xảy ra ngay lúc nói → Hiện tại tiếp diễn (is knocking)."
    },
    {
      id: "id_pc_2", tenseId: "present_continuous", type: "identify",
      prompt: "She is always borrowing my books and losing them.",
      choices: ["Hiện tại đơn", "Quá khứ đơn", "Hiện tại hoàn thành", "Hiện tại tiếp diễn"],
      answerIndex: 3,
      explain: "Phàn nàn hành động lặp lại gây khó chịu dùng 'is always + V-ing' → Hiện tại tiếp diễn."
    },
    {
      id: "id_pp_1", tenseId: "present_perfect", type: "identify",
      prompt: "She has lived in Liverpool all her life.",
      choices: ["Quá khứ đơn", "Hiện tại hoàn thành", "Quá khứ hoàn thành", "Hiện tại đơn"],
      answerIndex: 1,
      explain: "Cấu trúc 'has + V3 (lived)' + 'all her life' (bắt đầu trong quá khứ kéo dài tới hiện tại) → Hiện tại hoàn thành."
    },
    {
      id: "id_ppc_1", tenseId: "present_perfect_continuous", type: "identify",
      prompt: "I am exhausted because I have been working all day.",
      choices: ["Hiện tại hoàn thành", "Hiện tại tiếp diễn", "Hiện tại hoàn thành tiếp diễn", "Quá khứ hoàn thành tiếp diễn"],
      answerIndex: 2,
      explain: "Cấu trúc 'have been + V-ing' nhấn mạnh quá trình làm việc liên tục để lại kết quả mệt mỏi → Hiện tại hoàn thành tiếp diễn."
    },
    {
      id: "id_past_s_1", tenseId: "past_simple", type: "identify",
      prompt: "I got up, brushed my teeth, and then had breakfast.",
      choices: ["Quá khứ đơn", "Quá khứ hoàn thành", "Quá khứ tiếp diễn", "Hiện tại đơn"],
      answerIndex: 0,
      explain: "Chuỗi hành động xảy ra liên tiếp nhau trong quá khứ (got, brushed, had) → Quá khứ đơn."
    },
    {
      id: "id_past_c_1", tenseId: "past_continuous", type: "identify",
      prompt: "While Ellen was reading a book, Tom was watching television.",
      choices: ["Hiện tại tiếp diễn", "Quá khứ đơn", "Quá khứ tiếp diễn", "Quá khứ hoàn thành tiếp diễn"],
      answerIndex: 2,
      explain: "'was/were + V-ing' + 'While' diễn tả 2 hành động song song trong quá khứ → Quá khứ tiếp diễn."
    },
    {
      id: "id_past_p_1", tenseId: "past_perfect", type: "identify",
      prompt: "By 4 PM yesterday, he had left his house.",
      choices: ["Hiện tại hoàn thành", "Quá khứ đơn", "Quá khứ hoàn thành", "Tương lai hoàn thành"],
      answerIndex: 2,
      explain: "'By 4 PM yesterday' + 'had + V3 (left)' → Quá khứ hoàn thành."
    },
    {
      id: "id_past_pc_1", tenseId: "past_perfect_continuous", type: "identify",
      prompt: "Sam gained weight because he had been overeating.",
      choices: ["Quá khứ hoàn thành tiếp diễn", "Quá khứ hoàn thành", "Quá khứ tiếp diễn", "Hiện tại hoàn thành tiếp diễn"],
      answerIndex: 0,
      explain: "'had been + V-ing' giải thích nguyên nhân kéo dài trước một sự việc quá khứ → Quá khứ hoàn thành tiếp diễn."
    },
    {
      id: "id_fs_1", tenseId: "future_simple", type: "identify",
      prompt: "I think it will rain tomorrow afternoon.",
      choices: ["Tương lai tiếp diễn", "Tương lai đơn", "Tương lai hoàn thành", "Hiện tại đơn"],
      answerIndex: 1,
      explain: "Dự đoán chủ quan ('I think') + 'will + V_inf' → Tương lai đơn."
    },
    {
      id: "id_fc_1", tenseId: "future_continuous", type: "identify",
      prompt: "She will be climbing the mountain at this time next Saturday.",
      choices: ["Tương lai đơn", "Tương lai hoàn thành", "Tương lai tiếp diễn", "Hiện tại tiếp diễn"],
      answerIndex: 2,
      explain: "'at this time next Saturday' + 'will be + V-ing' → Tương lai tiếp diễn."
    },
    {
      id: "id_fp_1", tenseId: "future_perfect", type: "identify",
      prompt: "When you come back, I will have typed this email.",
      choices: ["Tương lai hoàn thành", "Tương lai đơn", "Tương lai tiếp diễn", "Hiện tại hoàn thành"],
      answerIndex: 0,
      explain: "'will have + V3 (typed)' hoàn tất trước một hành động tương lai → Tương lai hoàn thành."
    },
    {
      id: "id_fpc_1", tenseId: "future_perfect_continuous", type: "identify",
      prompt: "We will have been living here for 10 years by next month.",
      choices: ["Tương lai hoàn thành", "Tương lai hoàn thành tiếp diễn", "Tương lai tiếp diễn", "Hiện tại hoàn thành tiếp diễn"],
      answerIndex: 1,
      explain: "'will have been + V-ing' + 'for 10 years by next month' → Tương lai hoàn thành tiếp diễn."
    },

    // ── 2. MCQ CONJUGATION (20 questions) ─────────────────────────────────
    {
      id: "mcq_ps_1", tenseId: "present_simple", type: "mcq",
      prompt: "This room ___ (smell) terrible. Please open the window.",
      choices: ["is smelling", "smells", "smelled", "has smelled"],
      answerIndex: 1,
      fullSentence: "This room smells terrible. Please open the window.",
      explain: "'smell' (có mùi) là động từ tri giác/trạng thái (stative verb) nên không chia tiếp diễn → dùng Hiện tại đơn: smells."
    },
    {
      id: "mcq_ps_2", tenseId: "present_simple", type: "mcq",
      prompt: "In all the world, there ___ (be) only 14 mountains that reach above 8,000 meters.",
      choices: ["is", "are", "were", "have been"],
      answerIndex: 1,
      fullSentence: "In all the world, there are only 14 mountains that reach above 8,000 meters.",
      explain: "Sự thật hiển nhiên + danh từ số nhiều '14 mountains' → Hiện tại đơn: are."
    },
    {
      id: "mcq_pc_1", tenseId: "present_continuous", type: "mcq",
      prompt: "Be quiet! The baby ___ (sleep) in the bedroom.",
      choices: ["sleeps", "slept", "is sleeping", "has slept"],
      answerIndex: 2,
      fullSentence: "Be quiet! The baby is sleeping in the bedroom.",
      explain: "Mệnh lệnh 'Be quiet!' chỉ hành động đang diễn ra lúc nói → Hiện tại tiếp diễn: is sleeping."
    },
    {
      id: "mcq_pc_2", tenseId: "present_continuous", type: "mcq",
      prompt: "He ___ (go) on a business trip tomorrow; his tickets are ready.",
      choices: ["went", "is going", "goes", "has gone"],
      answerIndex: 1,
      fullSentence: "He is going on a business trip tomorrow; his tickets are ready.",
      explain: "Kế hoạch đã sắp xếp chắc chắn cho tương lai gần (đã có vé) → Hiện tại tiếp diễn: is going."
    },
    {
      id: "mcq_pp_1", tenseId: "present_perfect", type: "mcq",
      prompt: "My grandfather ___ (never / fly) in an airplane.",
      choices: ["never flew", "is never flying", "has never flown", "had never flown"],
      answerIndex: 2,
      fullSentence: "My grandfather has never flown in an airplane.",
      explain: "Trải nghiệm từ trước đến nay với 'never' → Hiện tại hoàn thành: has never flown (V3 của fly)."
    },
    {
      id: "mcq_pp_2", tenseId: "present_perfect", type: "mcq",
      prompt: "London ___ (change) a lot since we first came to live here.",
      choices: ["changed", "has changed", "had changed", "was changing"],
      answerIndex: 1,
      fullSentence: "London has changed a lot since we first came to live here.",
      explain: "Cấu trúc 'HTHT + since + QKĐ (came)' → has changed."
    },
    {
      id: "mcq_ppc_1", tenseId: "present_perfect_continuous", type: "mcq",
      prompt: "She ___ (learn) English continuously for 6 years.",
      choices: ["learns", "learned", "has been learning", "was learning"],
      answerIndex: 2,
      fullSentence: "She has been learning English continuously for 6 years.",
      explain: "Nhấn mạnh tính liên tục 'continuously for 6 years' đến hiện tại → has been learning."
    },
    {
      id: "mcq_ppc_2", tenseId: "present_perfect_continuous", type: "mcq",
      prompt: "Your clothes are wet! ___ (you / run) in the rain?",
      choices: ["Do you run", "Have you been running", "Did you run", "Will you run"],
      answerIndex: 1,
      fullSentence: "Your clothes are wet! Have you been running in the rain?",
      explain: "Hành động vừa mới kết thúc để lại dấu hiệu rõ ở hiện tại (quần áo ướt) → Hiện tại hoàn thành tiếp diễn."
    },
    {
      id: "mcq_past_s_1", tenseId: "past_simple", type: "mcq",
      prompt: "My dad ___ (take) me to the zoo last weekend.",
      choices: ["takes", "took", "has taken", "was taking"],
      answerIndex: 1,
      fullSentence: "My dad took me to the zoo last weekend.",
      explain: "Dấu hiệu 'last weekend' → Quá khứ đơn, V2 của take là took."
    },
    {
      id: "mcq_past_s_2", tenseId: "past_simple", type: "mcq",
      prompt: "I ___ (visit) my uncle's home regularly when I was a child.",
      choices: ["visited", "have visited", "visit", "had visited"],
      answerIndex: 0,
      fullSentence: "I visited my uncle's home regularly when I was a child.",
      explain: "Thói quen trong quá khứ ('when I was a child') → Quá khứ đơn: visited."
    },
    {
      id: "mcq_past_c_1", tenseId: "past_continuous", type: "mcq",
      prompt: "I ___ (have) dinner at 7 o'clock last night.",
      choices: ["had", "have had", "was having", "am having"],
      answerIndex: 2,
      fullSentence: "I was having dinner at 7 o'clock last night.",
      explain: "Mốc giờ cụ thể trong quá khứ ('at 7 o'clock last night') → Quá khứ tiếp diễn: was having."
    },
    {
      id: "mcq_past_c_2", tenseId: "past_continuous", type: "mcq",
      prompt: "She ___ (watch) TV when the phone rang.",
      choices: ["watched", "was watching", "has watched", "had watched"],
      answerIndex: 1,
      fullSentence: "She was watching TV when the phone rang.",
      explain: "Hành động đang diễn ra (was watching) thì hành động khác xen vào (rang) → Quá khứ tiếp diễn."
    },
    {
      id: "mcq_past_p_1", tenseId: "past_perfect", type: "mcq",
      prompt: "On arriving home, I found that she ___ (just / leave) a few minutes before.",
      choices: ["has just left", "just left", "had just left", "was leaving"],
      answerIndex: 2,
      fullSentence: "On arriving home, I found that she had just left a few minutes before.",
      explain: "Cô ấy rời đi TRƯỚC lúc tôi phát hiện (found) → Quá khứ hoàn thành: had just left."
    },
    {
      id: "mcq_past_p_2", tenseId: "past_perfect", type: "mcq",
      prompt: "If you ___ (study) hard, you could have passed the entrance exam.",
      choices: ["studied", "had studied", "have studied", "were studying"],
      answerIndex: 1,
      fullSentence: "If you had studied hard, you could have passed the entrance exam.",
      explain: "Câu điều kiện loại 3 (giả định trái với quá khứ): If + S + had + V3/ed, S + could have + V3/ed."
    },
    {
      id: "mcq_past_pc_1", tenseId: "past_perfect_continuous", type: "mcq",
      prompt: "I ___ (think) about that idea for weeks before you mentioned it.",
      choices: ["thought", "was thinking", "had been thinking", "have been thinking"],
      answerIndex: 2,
      fullSentence: "I had been thinking about that idea for weeks before you mentioned it.",
      explain: "Nhấn mạnh khoảng thời gian liên tục 'for weeks' trước mốc quá khứ 'before you mentioned it' → had been thinking."
    },
    {
      id: "mcq_fs_1", tenseId: "future_simple", type: "mcq",
      prompt: "If you don't hurry, you ___ (be) late for the meeting.",
      choices: ["are", "will be", "were", "have been"],
      answerIndex: 1,
      fullSentence: "If you don't hurry, you will be late for the meeting.",
      explain: "Mệnh đề chính của câu điều kiện loại 1 → Tương lai đơn: will be."
    },
    {
      id: "mcq_fc_1", tenseId: "future_continuous", type: "mcq",
      prompt: "Tomorrow I'm leaving for home. When I arrive at the airport, Mary ___ (wait) for me.",
      choices: ["waits", "will wait", "will be waiting", "has waited"],
      answerIndex: 2,
      fullSentence: "Tomorrow I'm leaving for home. When I arrive at the airport, Mary will be waiting for me.",
      explain: "Hành động sẽ đang diễn ra đúng lúc tôi đến sân bay → Tương lai tiếp diễn: will be waiting."
    },
    {
      id: "mcq_fp_1", tenseId: "future_perfect", type: "mcq",
      prompt: "The car ___ (be) ready for him by the time he comes tomorrow.",
      choices: ["will have been", "is", "has been", "was"],
      answerIndex: 0,
      fullSentence: "The car will have been ready for him by the time he comes tomorrow.",
      explain: "'by the time + S + V(hiện tại đơn)' ở tương lai → Tương lai hoàn thành: will have been."
    },
    {
      id: "mcq_fpc_1", tenseId: "future_perfect_continuous", type: "mcq",
      prompt: "By next June, she ___ (work) at this company for 5 years.",
      choices: ["will work", "works", "has worked", "will have been working"],
      answerIndex: 3,
      fullSentence: "By next June, she will have been working at this company for 5 years.",
      explain: "'By + mốc tương lai' kết hợp 'for 5 years' nhấn mạnh thời lượng → Tương lai hoàn thành tiếp diễn."
    },
    {
      id: "mcq_fs_2", tenseId: "future_simple", type: "mcq",
      prompt: "Wait a second! I ___ (bring) you a cup of hot coffee.",
      choices: ["will bring", "bring", "brought", "am bringing"],
      answerIndex: 0,
      fullSentence: "Wait a second! I will bring you a cup of hot coffee.",
      explain: "Quyết định tự phát ngay tại thời điểm nói → Tương lai đơn: will bring."
    },

    // ── 3. FILL-IN-THE-BLANK (22 questions — polished from NativeX + 12 tenses) ─
    {
      id: "fill_ps_1", tenseId: "present_simple", type: "fill",
      prompt: "He always ___ (get) up early every morning.",
      answers: ["gets"],
      fullSentence: "He always gets up early every morning.",
      explain: "Thói quen hiện tại + chủ ngữ ngôi 3 số ít 'He' → thêm -s: gets."
    },
    {
      id: "fill_ps_2", tenseId: "present_simple", type: "fill",
      prompt: "She ___ (not / eat) chocolate because she dislikes sweets.",
      answers: ["doesn't eat", "does not eat"],
      fullSentence: "She doesn't eat chocolate because she dislikes sweets.",
      explain: "Phủ định Hiện tại đơn với chủ ngữ 'She' → doesn't eat / does not eat."
    },
    {
      id: "fill_pc_1", tenseId: "present_continuous", type: "fill",
      prompt: "I ___ (do) my homework at the moment.",
      answers: ["am doing", "'m doing"],
      fullSentence: "I am doing my homework at the moment.",
      explain: "Dấu hiệu 'at the moment' → Hiện tại tiếp diễn: am doing."
    },
    {
      id: "fill_pc_2", tenseId: "present_continuous", type: "fill",
      prompt: "They ___ (go) out now.",
      answers: ["are going", "'re going"],
      fullSentence: "They are going out now.",
      explain: "Dấu hiệu 'now' + chủ ngữ số nhiều 'They' → are going."
    },
    {
      id: "fill_pp_1", tenseId: "present_perfect", type: "fill",
      prompt: "David is washing his hands. He ___ (just / repair) the TV set.",
      answers: ["has just repaired", "'s just repaired"],
      fullSentence: "David is washing his hands. He has just repaired the TV set.",
      explain: "Hành động vừa mới hoàn tất để lại kết quả hiện tại → has just repaired."
    },
    {
      id: "fill_pp_2", tenseId: "present_perfect", type: "fill",
      prompt: "I ___ (not / finish) my report yet.",
      answers: ["haven't finished", "have not finished"],
      fullSentence: "I haven't finished my report yet.",
      explain: "Dấu hiệu 'yet' trong câu phủ định → Hiện tại hoàn thành: haven't finished."
    },
    {
      id: "fill_ppc_1", tenseId: "present_perfect_continuous", type: "fill",
      prompt: "She ___ (run) all day, so she is very tired now.",
      answers: ["has been running"],
      fullSentence: "She has been running all day, so she is very tired now.",
      explain: "Dấu hiệu 'all day' nhấn mạnh quá trình liên tục → has been running."
    },
    {
      id: "fill_past_s_1", tenseId: "past_simple", type: "fill",
      prompt: "Trang ___ (write) that essay yesterday.",
      answers: ["wrote"],
      fullSentence: "Trang wrote that essay yesterday.",
      explain: "Dấu hiệu 'yesterday' → Quá khứ đơn, V2 của write là wrote."
    },
    {
      id: "fill_past_s_2", tenseId: "past_simple", type: "fill",
      prompt: "I ___ (not / go) to school yesterday.",
      answers: ["didn't go", "did not go"],
      fullSentence: "I didn't go to school yesterday.",
      explain: "Phủ định Quá khứ đơn dùng didn't + V_inf → didn't go / did not go."
    },
    {
      id: "fill_past_s_3", tenseId: "past_simple", type: "fill",
      prompt: "We ___ (watch) Aquaman on the day it was released.",
      answers: ["watched"],
      fullSentence: "We watched Aquaman on the day it was released.",
      explain: "Sự việc đã kết thúc trong quá khứ ('was released') → Quá khứ đơn: watched."
    },
    {
      id: "fill_past_s_4", tenseId: "past_simple", type: "fill",
      prompt: "Linh ___ (be) a good-looking girl at our college, but now she isn't.",
      answers: ["was"],
      fullSentence: "Linh was a good-looking girl at our college, but now she isn't.",
      explain: "Trạng thái trong quá khứ với chủ ngữ số ít 'Linh' → was."
    },
    {
      id: "fill_past_c_1", tenseId: "past_continuous", type: "fill",
      prompt: "At this time last night, they ___ (study) for the final exam.",
      answers: ["were studying"],
      fullSentence: "At this time last night, they were studying for the final exam.",
      explain: "'At this time last night' + chủ ngữ 'they' → Quá khứ tiếp diễn: were studying."
    },
    {
      id: "fill_past_p_1", tenseId: "past_perfect", type: "fill",
      prompt: "When I came, she ___ (leave) for Nha Trang 10 minutes before.",
      answers: ["had left"],
      fullSentence: "When I came, she had left for Nha Trang 10 minutes before.",
      explain: "Cô ấy rời đi TRƯỚC lúc tôi đến → Quá khứ hoàn thành: had left."
    },
    {
      id: "fill_past_p_2", tenseId: "past_perfect", type: "fill",
      prompt: "Before she went to bed, she ___ (do) her homework.",
      answers: ["had done"],
      fullSentence: "Before she went to bed, she had done her homework.",
      explain: "Before + QKĐ, mệnh đề kia dùng QKHT → had done."
    },
    {
      id: "fill_past_pc_1", tenseId: "past_perfect_continuous", type: "fill",
      prompt: "They ___ (wait) for an hour before the train finally arrived.",
      answers: ["had been waiting"],
      fullSentence: "They had been waiting for an hour before the train finally arrived.",
      explain: "Nhấn mạnh khoảng thời gian liên tục 'for an hour' trước mốc quá khứ 'arrived' → had been waiting."
    },
    {
      id: "fill_fs_1", tenseId: "future_simple", type: "fill",
      prompt: "Don't worry! I ___ (not / forget) to call you tonight.",
      answers: ["won't forget", "will not forget"],
      fullSentence: "Don't worry! I won't forget to call you tonight.",
      explain: "Lời hứa ở tương lai → Tương lai đơn phủ định: won't forget / will not forget."
    },
    {
      id: "fill_fc_1", tenseId: "future_continuous", type: "fill",
      prompt: "At 9 PM tomorrow, I ___ (fly) to Tokyo.",
      answers: ["will be flying", "'ll be flying"],
      fullSentence: "At 9 PM tomorrow, I will be flying to Tokyo.",
      explain: "Mốc giờ xác định trong tương lai ('At 9 PM tomorrow') → will be flying."
    },
    {
      id: "fill_fp_1", tenseId: "future_perfect", type: "fill",
      prompt: "She ___ (finish) her homework before 11 o'clock this evening.",
      answers: ["will have finished", "'ll have finished"],
      fullSentence: "She will have finished her homework before 11 o'clock this evening.",
      explain: "Hoàn thành trước mốc tương lai ('before 11 o'clock this evening') → will have finished."
    },
    {
      id: "fill_fpc_1", tenseId: "future_perfect_continuous", type: "fill",
      prompt: "By the end of next month, I ___ (study) English for 10 years.",
      answers: ["will have been studying", "'ll have been studying"],
      fullSentence: "By the end of next month, I will have been studying English for 10 years.",
      explain: "'By the end of next month' + 'for 10 years' → Tương lai hoàn thành tiếp diễn: will have been studying."
    },

    // ── 4. SPOT & FIX ERROR (12 questions — all 7 NativeX Ex3 + 5 more) ───
    {
      id: "err_past_s_1", tenseId: "past_simple", type: "error",
      segments: [
        { text: "They " },
        { text: "took", opt: "A" },
        { text: " my pencils, " },
        { text: "ripped", opt: "B" },
        { text: " my books and then " },
        { text: "laugh", opt: "C" },
        { text: " at " },
        { text: "me", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "C",
      correction: "laugh → laughed",
      fullSentence: "They took my pencils, ripped my books and then laughed at me.",
      explain: "Chuỗi hành động liên tiếp trong quá khứ (took, ripped) → động từ cuối cũng phải chia Quá khứ đơn: laughed."
    },
    {
      id: "err_past_s_2", tenseId: "past_simple", type: "error",
      segments: [
        { text: "Susie " },
        { text: "goes", opt: "A" },
        { text: " out " },
        { text: "4 hours ago", opt: "B" },
        { text: " and " },
        { text: "hasn't come back", opt: "C" },
        { text: ", I'm " },
        { text: "worried", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "A",
      correction: "goes → went",
      fullSentence: "Susie went out 4 hours ago and hasn't come back, I'm worried.",
      explain: "Dấu hiệu '4 hours ago' bắt buộc chia Quá khứ đơn: went."
    },
    {
      id: "err_ps_1", tenseId: "present_simple", type: "error",
      segments: [
        { text: "Honey, " },
        { text: "have you seen", opt: "A" },
        { text: " my white shirt? Our daughter " },
        { text: "need", opt: "B" },
        { text: " it " },
        { text: "for", opt: "C" },
        { text: " a school " },
        { text: "project", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "B",
      correction: "need → needs",
      fullSentence: "Honey, have you seen my white shirt? Our daughter needs it for a school project.",
      explain: "Chủ ngữ ngôi 3 số ít 'Our daughter' ở Hiện tại đơn → phải thêm -s: needs."
    },
    {
      id: "err_past_c_1", tenseId: "past_continuous", type: "error",
      segments: [
        { text: "We " },
        { text: "were both running", opt: "A" },
        { text: " late for work " },
        { text: "that day", opt: "B" },
        { text: " and then we " },
        { text: "was bumped", opt: "C" },
        { text: " into " },
        { text: "each other", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "C",
      correction: "was bumped → bumped",
      fullSentence: "We were both running late for work that day and then we bumped into each other.",
      explain: "Hành động xen vào mang nghĩa chủ động ở Quá khứ đơn → dùng 'bumped' (không thêm was)."
    },
    {
      id: "err_pc_1", tenseId: "present_continuous", type: "error",
      segments: [
        { text: "Stop! " },
        { text: "You", opt: "A" },
        { text: " " },
        { text: "being hurting", opt: "B" },
        { text: " " },
        { text: "yourself", opt: "C" },
        { text: " " },
        { text: "right now", opt: "D" },
        { text: "!" }
      ],
      wrongOpt: "B",
      correction: "being hurting → are hurting",
      fullSentence: "Stop! You are hurting yourself right now!",
      explain: "Công thức Hiện tại tiếp diễn là 'S + am/is/are + V-ing' → are hurting."
    },
    {
      id: "err_past_p_1", tenseId: "past_perfect", type: "error",
      segments: [
        { text: "By the time I " },
        { text: "came", opt: "A" },
        { text: ", she " },
        { text: "is", opt: "B" },
        { text: " nowhere " },
        { text: "to be seen", opt: "C" },
        { text: " in the " },
        { text: "office", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "B",
      correction: "is → was",
      fullSentence: "By the time I came, she was nowhere to be seen in the office.",
      explain: "Mệnh đề 'By the time I came' đang kể chuyện quá khứ nên phải hòa hợp thì: is → was."
    },
    {
      id: "err_ppc_1", tenseId: "present_perfect_continuous", type: "error",
      segments: [
        { text: "This song " },
        { text: "is", opt: "A" },
        { text: " so good that I " },
        { text: "have been listening", opt: "B" },
        { text: " to it " },
        { text: "since", opt: "C" },
        { text: " " },
        { text: "4 hours", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "C",
      correction: "since → for",
      fullSentence: "This song is so good that I have been listening to it for 4 hours.",
      explain: "'4 hours' là KHOẢNG thời gian nên phải dùng FOR (không dùng SINCE)."
    },
    {
      id: "err_pp_1", tenseId: "present_perfect", type: "error",
      segments: [
        { text: "She " },
        { text: "has", opt: "A" },
        { text: " " },
        { text: "went", opt: "B" },
        { text: " to Japan " },
        { text: "twice", opt: "C" },
        { text: " so " },
        { text: "far", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "B",
      correction: "went → been / gone",
      fullSentence: "She has been to Japan twice so far.",
      explain: "Sau 'has' phải dùng V3 (phân từ 2), không dùng V2 'went'. Chỉ trải nghiệm từng đi rồi về dùng 'been'."
    },
    {
      id: "err_fp_1", tenseId: "future_perfect", type: "error",
      segments: [
        { text: "They " },
        { text: "will have not", opt: "A" },
        { text: " " },
        { text: "built", opt: "B" },
        { text: " their house " },
        { text: "by", opt: "C" },
        { text: " the end of " },
        { text: "this month", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "A",
      correction: "will have not → will not have (won't have)",
      fullSentence: "They will not have built their house by the end of this month.",
      explain: "Thứ tự phủ định chuẩn của Tương lai hoàn thành là 'will NOT have + V3/ed'."
    },
    {
      id: "err_fc_1", tenseId: "future_continuous", type: "error",
      segments: [
        { text: "When you " },
        { text: "will arrive", opt: "A" },
        { text: " tonight, we " },
        { text: "will be having", opt: "B" },
        { text: " dinner " },
        { text: "at", opt: "C" },
        { text: " the " },
        { text: "restaurant", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "A",
      correction: "will arrive → arrive",
      fullSentence: "When you arrive tonight, we will be having dinner at the restaurant.",
      explain: "Trong mệnh đề trạng ngữ chỉ thời gian bắt đầu bằng 'When', dùng Hiện tại đơn thay vì will."
    },
    {
      id: "err_past_pc_1", tenseId: "past_perfect_continuous", type: "error",
      segments: [
        { text: "She " },
        { text: "had been", opt: "A" },
        { text: " " },
        { text: "cook", opt: "B" },
        { text: " for two hours " },
        { text: "before", opt: "C" },
        { text: " her guests " },
        { text: "arrived", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "B",
      correction: "cook → cooking",
      fullSentence: "She had been cooking for two hours before her guests arrived.",
      explain: "Thì Quá khứ hoàn thành tiếp diễn cần dạng V-ing sau 'had been': cooking."
    },
    {
      id: "err_fpc_1", tenseId: "future_perfect_continuous", type: "error",
      segments: [
        { text: "By next month, I " },
        { text: "will has been", opt: "A" },
        { text: " " },
        { text: "living", opt: "B" },
        { text: " here " },
        { text: "for", opt: "C" },
        { text: " ten " },
        { text: "years", opt: "D" },
        { text: "." }
      ],
      wrongOpt: "A",
      correction: "will has been → will have been",
      fullSentence: "By next month, I will have been living here for ten years.",
      explain: "Sau động từ khuyết thiếu 'will' phải dùng nguyên mẫu 'have', không bao giờ dùng 'has'."
    }
  ];

  function getTenseById(id) {
    return TENSES.find((t) => t.id === id) || TENSES[0];
  }

  function getTenseByGroupAspect(group, aspect) {
    return TENSES.find((t) => t.group === group && t.aspect === aspect) || TENSES[0];
  }

  global.LexGrammarData = {
    GROUPS,
    ASPECTS,
    TENSES,
    EXERCISES,
    getTenseById,
    getTenseByGroupAspect
  };
})(window);
