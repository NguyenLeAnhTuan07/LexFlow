/**
 * irregular_verbs.js — 600+ real English irregular verbs (core + classic + prefixed/compound)
 * Programmatically derives V1/V2/V3/V-ing from verified root entries to prevent conjugation typos.
 * Supports reverse lookup from any inflected form, common-only filter, and regular verb conjugation.
 */
(function (global) {
  "use strict";

  // [v1, v2, v3, ving, vi, common]
  const CORE_RAW = [
    ["abide", "abode / abided", "abode / abided", "abiding", "tuân theo, chịu đựng", false],
    ["alight", "alit / alighted", "alit / alighted", "alighting", "bước xuống, đậu xuống", false],
    ["arise", "arose", "arisen", "arising", "phát sinh, nảy sinh", true],
    ["awake", "awoke", "awoken", "awaking", "thức tỉnh, đánh thức", true],
    ["be", "was / were", "been", "being", "thì, là, ở", true],
    ["bear", "bore", "borne / born", "bearing", "chịu đựng, sinh ra", true],
    ["beat", "beat", "beaten", "beating", "đánh, đánh bại", true],
    ["become", "became", "become", "becoming", "trở nên", true],
    ["befall", "befell", "befallen", "befalling", "xảy đến với", false],
    ["beget", "begot", "begotten / begot", "begetting", "sinh ra, gây ra", false],
    ["begin", "began", "begun", "beginning", "bắt đầu", true],
    ["behold", "beheld", "beheld", "beholding", "nhìn thấy, chiêm ngưỡng", false],
    ["bend", "bent", "bent", "bending", "uốn cong", true],
    ["bereave", "bereft / bereaved", "bereft / bereaved", "bereaving", "cướp đi, làm mất người thân", false],
    ["beseech", "besought / beseeched", "besought / beseeched", "beseeching", "khẩn cầu", false],
    ["beset", "beset", "beset", "besetting", "bủa vây, vây quanh", false],
    ["bespeak", "bespoke", "bespoken", "bespeaking", "chứng tỏ, đặt trước", false],
    ["bestrew", "bestrewed", "bestrewn / bestrewed", "bestrewing", "rải rác khắp", false],
    ["bestride", "bestrode", "bestridden", "bestriding", "cưỡi, bước dạng chân qua", false],
    ["bet", "bet", "bet", "betting", "đánh cược", true],
    ["betake", "betook", "betaken", "betaking", "đi đến, tìm đến", false],
    ["bethink", "bethought", "bethought", "bethinking", "tự nghĩ lại, nhớ lại", false],
    ["bid", "bid", "bid", "bidding", "đấu giá, trả giá", true],
    ["bide", "bode / bided", "bided", "biding", "chờ đợi, ở lại", false],
    ["bind", "bound", "bound", "binding", "trói, ràng buộc", true],
    ["bite", "bit", "bitten", "biting", "cắn", true],
    ["bleed", "bled", "bled", "bleeding", "chảy máu", true],
    ["bless", "blessed / blest", "blessed / blest", "blessing", "ban phước", false],
    ["blow", "blew", "blown", "blowing", "thổi", true],
    ["break", "broke", "broken", "breaking", "làm vỡ, gãy", true],
    ["breed", "bred", "bred", "breeding", "nuôi dưỡng, gây giống", true],
    ["bring", "brought", "brought", "bringing", "mang đến", true],
    ["broadcast", "broadcast", "broadcast", "broadcasting", "phát sóng", true],
    ["build", "built", "built", "building", "xây dựng", true],
    ["burn", "burned / burnt", "burned / burnt", "burning", "đốt cháy", true],
    ["burst", "burst", "burst", "bursting", "nổ tung, vỡ òa", true],
    ["bust", "bust / busted", "bust / busted", "busting", "làm vỡ, phá sản", false],
    ["buy", "bought", "bought", "buying", "mua", true],
    ["cast", "cast", "cast", "casting", "ném, phân vai", true],
    ["catch", "caught", "caught", "catching", "bắt, đón", true],
    ["chide", "chid / chided", "chidden / chid / chided", "chiding", "quở trách", false],
    ["choose", "chose", "chosen", "choosing", "lựa chọn", true],
    ["clap", "clapped / clapt", "clapped / clapt", "clapping", "vỗ tay", false],
    ["cleave", "clove / cleft", "cloven / cleft", "cleaving", "chẻ, tách đôi", false],
    ["cling", "clung", "clung", "clinging", "bám chặt", true],
    ["clothe", "clad / clothed", "clad / clothed", "clothing", "mặc quần áo", false],
    ["come", "came", "come", "coming", "đến", true],
    ["cost", "cost", "cost", "costing", "trị giá, tốn kém", true],
    ["creep", "crept", "crept", "creeping", "bò, trườn", true],
    ["crow", "crowed / crew", "crowed", "crowing", "gáy (gà), khoe khoang", false],
    ["cut", "cut", "cut", "cutting", "cắt", true],
    ["dare", "dared / durst", "dared", "daring", "dám", false],
    ["deal", "dealt", "dealt", "dealing", "giải quyết, giao dịch", true],
    ["dig", "dug", "dug", "digging", "đào", true],
    ["dive", "dived / dove", "dived", "diving", "lặn", true],
    ["do", "did", "done", "doing", "làm", true],
    ["draw", "drew", "drawn", "drawing", "vẽ, kéo", true],
    ["dream", "dreamed / dreamt", "dreamed / dreamt", "dreaming", "mơ", true],
    ["drink", "drank", "drunk", "drinking", "uống", true],
    ["drive", "drove", "driven", "driving", "lái xe", true],
    ["dwell", "dwelt / dwelled", "dwelt / dwelled", "dwelling", "cư ngụ, ở", false],
    ["eat", "ate", "eaten", "eating", "ăn", true],
    ["fall", "fell", "fallen", "falling", "ngã, rơi", true],
    ["feed", "fed", "fed", "feeding", "cho ăn", true],
    ["feel", "felt", "felt", "feeling", "cảm thấy", true],
    ["fight", "fought", "fought", "fighting", "chiến đấu", true],
    ["find", "found", "found", "finding", "tìm thấy", true],
    ["fit", "fit / fitted", "fit / fitted", "fitting", "vừa vặn", true],
    ["flee", "fled", "fled", "fleeing", "bỏ trốn", true],
    ["fling", "flung", "flung", "flinging", "quăng, ném mạnh", true],
    ["fly", "flew", "flown", "flying", "bay", true],
    ["forbear", "forbore", "forborne", "forbearing", "kiềm chế, nhịn", false],
    ["forbid", "forbade", "forbidden", "forbidding", "cấm", true],
    ["forecast", "forecast", "forecast", "forecasting", "dự báo", true],
    ["foresee", "foresaw", "foreseen", "foreseeing", "dự đoán trước", true],
    ["forget", "forgot", "forgotten / forgot", "forgetting", "quên", true],
    ["forgive", "forgave", "forgiven", "forgiving", "tha thứ", true],
    ["forgo", "forwent", "forgone", "forgoing", "từ bỏ, nhịn", false],
    ["forsake", "forsook", "forsaken", "forsaking", "từ bỏ", true],
    ["freeze", "froze", "frozen", "freezing", "đóng băng", true],
    ["get", "got", "gotten / got", "getting", "có được, nhận được", true],
    ["gild", "gilt / gilded", "gilt / gilded", "gilding", "mạ vàng", false],
    ["gird", "girt / girded", "girt / girded", "girding", "thắt đai, bao quanh", false],
    ["give", "gave", "given", "giving", "cho, đưa", true],
    ["go", "went", "gone", "going", "đi", true],
    ["grind", "ground", "ground", "grinding", "xay, nghiền", true],
    ["grow", "grew", "grown", "growing", "lớn lên, trồng", true],
    ["hang", "hung", "hung", "hanging", "treo, móc", true],
    ["have", "had", "had", "having", "có", true],
    ["hear", "heard", "heard", "hearing", "nghe thấy", true],
    ["heave", "heaved / hove", "heaved / hove", "heaving", "nhấc nặng, thở dốc", false],
    ["hew", "hewed", "hewn / hewed", "hewing", "đẽo, chặt", false],
    ["hide", "hid", "hidden", "hiding", "trốn, giấu", true],
    ["hit", "hit", "hit", "hitting", "đánh, va chạm", true],
    ["hold", "held", "held", "holding", "cầm, nắm, tổ chức", true],
    ["hurt", "hurt", "hurt", "hurting", "làm đau, tổn thương", true],
    ["input", "input", "input", "inputting", "nhập dữ liệu", true],
    ["keep", "kept", "kept", "keeping", "giữ", true],
    ["kneel", "knelt / kneeled", "knelt / kneeled", "kneeling", "quỳ", true],
    ["knit", "knit / knitted", "knit / knitted", "knitting", "đan (len)", true],
    ["know", "knew", "known", "knowing", "biết", true],
    ["lade", "laded", "laden / laded", "lading", "chất hàng (tàu)", false],
    ["lay", "laid", "laid", "laying", "đặt, để, đẻ trứng", true],
    ["lead", "led", "led", "leading", "dẫn dắt, lãnh đạo", true],
    ["lean", "leaned / leant", "leaned / leant", "leaning", "tựa, nghiêng", true],
    ["leap", "leaped / leapt", "leaped / leapt", "leaping", "nhảy vọt", true],
    ["learn", "learned / learnt", "learned / learnt", "learning", "học", true],
    ["leave", "left", "left", "leaving", "rời đi, để lại", true],
    ["lend", "lent", "lent", "lending", "cho mượn", true],
    ["let", "let", "let", "letting", "để cho, cho phép", true],
    ["lie", "lay", "lain", "lying", "nằm (nói dối: lied)", true],
    ["light", "lit / lighted", "lit / lighted", "lighting", "thắp sáng", true],
    ["lose", "lost", "lost", "losing", "mất, thua", true],
    ["make", "made", "made", "making", "làm, tạo ra", true],
    ["mean", "meant", "meant", "meaning", "có nghĩa là", true],
    ["meet", "met", "met", "meeting", "gặp gỡ", true],
    ["melt", "melted", "melted / molten", "melting", "tan chảy, nung chảy", false],
    ["mow", "mowed", "mown / mowed", "mowing", "cắt cỏ", true],
    ["pay", "paid", "paid", "paying", "trả tiền", true],
    ["pen", "pent / penned", "pent / penned", "penning", "nhốt vào chuồng", false],
    ["plead", "pleaded / pled", "pleaded / pled", "pleading", "cầu xin, biện hộ", true],
    ["prove", "proved", "proven / proved", "proving", "chứng minh", true],
    ["put", "put", "put", "putting", "đặt, để", true],
    ["quit", "quit / quitted", "quit / quitted", "quitting", "từ bỏ, nghỉ việc", true],
    ["read", "read", "read", "reading", "đọc (/red/ ở V2/V3)", true],
    ["rend", "rent", "rent", "rending", "xé toạc", false],
    ["rid", "rid", "rid", "ridding", "loại bỏ", true],
    ["ride", "rode", "ridden", "riding", "cưỡi, đạp (xe)", true],
    ["ring", "rang", "rung", "ringing", "reo, rung chuông", true],
    ["rise", "rose", "risen", "rising", "mọc, tăng lên", true],
    ["rive", "rived", "riven / rived", "riving", "xé rách, tách đôi", false],
    ["run", "ran", "run", "running", "chạy, vận hành", true],
    ["saw", "sawed", "sawn / sawed", "sawing", "cưa", true],
    ["say", "said", "said", "saying", "nói", true],
    ["see", "saw", "seen", "seeing", "nhìn thấy", true],
    ["seek", "sought", "sought", "seeking", "tìm kiếm", true],
    ["sell", "sold", "sold", "selling", "bán", true],
    ["send", "sent", "sent", "sending", "gửi", true],
    ["set", "set", "set", "setting", "thiết lập, đặt", true],
    ["sew", "sewed", "sewn / sewed", "sewing", "khâu, may", true],
    ["shake", "shook", "shaken", "shaking", "lắc, rung", true],
    ["shave", "shaved", "shaved / shaven", "shaving", "cạo râu", false],
    ["shear", "sheared / shore", "shorn / sheared", "shearing", "xén lông (cừu)", false],
    ["shed", "shed", "shed", "shedding", "rơi, trút bỏ", true],
    ["shine", "shone / shined", "shone / shined", "shining", "chiếu sáng", true],
    ["shit", "shit / shat", "shit / shat", "shitting", "đi ngoài (thô tục)", false],
    ["shoe", "shod / shoed", "shod / shoed", "shoeing", "đóng móng ngựa", false],
    ["shoot", "shot", "shot", "shooting", "bắn, quay phim", true],
    ["show", "showed", "shown / showed", "showing", "cho xem, chỉ ra", true],
    ["shred", "shred / shredded", "shred / shredded", "shredding", "xé vụn", false],
    ["shrink", "shrank", "shrunk", "shrinking", "co lại", true],
    ["shrive", "shrove / shrived", "shriven / shrived", "shriving", "xưng tội (cổ)", false],
    ["shut", "shut", "shut", "shutting", "đóng lại", true],
    ["sing", "sang", "sung", "singing", "hát", true],
    ["sink", "sank", "sunk", "sinking", "chìm", true],
    ["sit", "sat", "sat", "sitting", "ngồi", true],
    ["slay", "slew", "slain", "slaying", "giết hại", true],
    ["sleep", "slept", "slept", "sleeping", "ngủ", true],
    ["slide", "slid", "slid", "sliding", "trượt", true],
    ["sling", "slung", "slung", "slinging", "ném, treo", true],
    ["slink", "slunk", "slunk", "slinking", "lẻn đi", false],
    ["slit", "slit", "slit", "slitting", "rạch, xẻ", true],
    ["smell", "smelled / smelt", "smelled / smelt", "smelling", "ngửi, có mùi", true],
    ["smite", "smote", "smitten", "smiting", "đập mạnh, làm say mê", false],
    ["sneak", "sneaked / snuck", "sneaked / snuck", "sneaking", "lén lút", false],
    ["sow", "sowed", "sown / sowed", "sowing", "gieo (hạt)", true],
    ["speak", "spoke", "spoken", "speaking", "nói", true],
    ["speed", "sped / speeded", "sped / speeded", "speeding", "tăng tốc", true],
    ["spell", "spelled / spelt", "spelled / spelt", "spelling", "đánh vần", true],
    ["spend", "spent", "spent", "spending", "chi tiêu, dành (thời gian)", true],
    ["spill", "spilled / spilt", "spilled / spilt", "spilling", "làm đổ, tràn", true],
    ["spin", "spun", "spun", "spinning", "quay, xoay", true],
    ["spit", "spat / spit", "spat / spit", "spitting", "nhổ", true],
    ["split", "split", "split", "splitting", "chia, tách", true],
    ["spoil", "spoiled / spoilt", "spoiled / spoilt", "spoiling", "làm hỏng, chiều hư", true],
    ["spread", "spread", "spread", "spreading", "lan rộng, trải ra", true],
    ["spring", "sprang", "sprung", "springing", "nhảy lên, bật ra", true],
    ["stand", "stood", "stood", "standing", "đứng, chịu đựng", true],
    ["stave", "stove / staved", "stove / staved", "staving", "đập thủng, đẩy lùi", false],
    ["steal", "stole", "stolen", "stealing", "ăn trộm", true],
    ["stick", "stuck", "stuck", "sticking", "dán, mắc kẹt", true],
    ["sting", "stung", "stung", "stinging", "chích, đốt", true],
    ["stink", "stank", "stunk", "stinking", "bốc mùi hôi", true],
    ["strew", "strewed", "strewn / strewed", "strewing", "rải rác", false],
    ["stride", "strode", "stridden", "striding", "bước dài", true],
    ["strike", "struck", "struck / stricken", "striking", "đánh, đình công", true],
    ["string", "strung", "strung", "stringing", "xâu chuỗi", true],
    ["strive", "strove / strived", "striven / strived", "striving", "phấn đấu, nỗ lực", true],
    ["swear", "swore", "sworn", "swearing", "thề, chửi thề", true],
    ["sweat", "sweat / sweated", "sweat / sweated", "sweating", "đổ mồ hôi", false],
    ["sweep", "swept", "swept", "sweeping", "quét", true],
    ["swell", "swelled", "swollen / swelled", "swelling", "sưng phồng", true],
    ["swim", "swam", "swum", "swimming", "bơi", true],
    ["swing", "swung", "swung", "swinging", "đung đưa", true],
    ["take", "took", "taken", "taking", "lấy, cầm, mất (thời gian)", true],
    ["teach", "taught", "taught", "teaching", "dạy", true],
    ["tear", "tore", "torn", "tearing", "xé, làm rách", true],
    ["tell", "told", "told", "telling", "kể, bảo", true],
    ["think", "thought", "thought", "thinking", "suy nghĩ", true],
    ["thrive", "throve / thrived", "thriven / thrived", "thriving", "phát triển mạnh", true],
    ["throw", "threw", "thrown", "throwing", "ném", true],
    ["thrust", "thrust", "thrust", "thrusting", "đẩy mạnh", true],
    ["tread", "trod", "trodden / trod", "treading", "giẫm, bước", true],
    ["wake", "woke / waked", "woken / waked", "waking", "thức dậy", true],
    ["wear", "wore", "worn", "wearing", "mặc, đeo", true],
    ["weave", "wove", "woven", "weaving", "dệt", true],
    ["wed", "wed / wedded", "wed / wedded", "wedding", "kết hôn", false],
    ["weep", "wept", "wept", "weeping", "khóc than", true],
    ["wet", "wet / wetted", "wet / wetted", "wetting", "làm ướt", true],
    ["win", "won", "won", "winning", "chiến thắng", true],
    ["wind", "wound", "wound", "winding", "quấn, lên dây cót", true],
    ["wring", "wrung", "wrung", "wringing", "vắt, xoắn", true],
    ["write", "wrote", "written", "writing", "viết", true]
  ];

  // Build root map for exact prefix/compound derivation
  const _rootMap = new Map();
  for (const row of CORE_RAW) {
    _rootMap.set(row[0], { v1: row[0], v2: row[1], v3: row[2], ving: row[3], vi: row[4], common: row[5] });
  }

  // Genuine prefixed & compound English irregular verbs:
  // [prefix, rootV1, viMeaning, joiner (default ""), common (default false)]
  const COMPOUND_DEFS = [
    ["baby", "sit", "trông trẻ", "", true],
    ["back", "bite", "nói xấu sau lưng", "", false],
    ["back", "slide", "tái phạm, sa sút lại", "", false],
    ["belly", "slide", "trượt bằng bụng", "", false],
    ["bottle", "feed", "cho bú bình", "-", false],
    ["breast", "feed", "cho bú sữa mẹ", "-", false],
    ["brow", "beat", "bắt nạt, dọa nạt", "", false],
    ["chock", "hold", "chèn giữ chắc", "-", false],
    ["clear", "cut", "đốn sạch rừng", "-", false],
    ["co", "lead", "đồng dẫn dắt", "-", false],
    ["co", "make", "đồng chế tạo", "-", false],
    ["co", "write", "đồng sáng tác", "-", false],
    ["cold", "shoe", "đóng móng nguội", "-", false],
    ["counter", "bid", "đấu giá ngược", "-", false],
    ["counter", "sink", "khoan loe lỗ", "", false],
    ["counter", "strike", "phản công", "", false],
    ["crash", "dive", "lặn khẩn cấp", "-", false],
    ["cross", "breed", "lai giống", "-", false],
    ["cross", "cut", "cắt ngang", "-", false],
    ["cross", "sell", "bán chéo sản phẩm", "-", false],
    ["cross", "strew", "rải chéo", "-", false],
    ["cross", "write", "viết chéo lên văn bản", "-", false],
    ["custom", "build", "đóng/lắp theo yêu cầu", "-", false],
    ["custom", "make", "làm theo đặt hàng", "-", false],
    ["day", "dream", "mơ mộng ban ngày", "", false],
    ["deep", "freeze", "cấp đông sâu", "-", false],
    ["dis", "prove", "bác bỏ, chứng minh sai", "", false],
    ["down", "cast", "gục xuống, buồn bã", "", false],
    ["down", "slide", "trượt dốc, suy giảm", "", false],
    ["down", "swing", "giảm sút, đi xuống", "", false],
    ["drip", "feed", "truyền nhỏ giọt", "-", false],
    ["en", "grind", "nghiền vào trong", "", false],
    ["en", "weave", "đan xen vào", "", false],
    ["en", "wind", "cuộn quanh", "", false],
    ["fine", "draw", "vá mạng tinh xảo", "-", false],
    ["flash", "freeze", "đông lạnh nhanh", "-", false],
    ["flood", "light", "chiếu đèn pha", "", false],
    ["fly", "blow", "làm hỏng do ruồi", "", false],
    ["force", "feed", "ép ăn, nhồi nhét", "-", false],
    ["fore", "do", "hủy hoại, giết hại (cổ)", "", false],
    ["fore", "go", "từ bỏ, đi trước", "", false],
    ["fore", "know", "biết trước", "", false],
    ["fore", "run", "báo trước, đi trước", "", false],
    ["fore", "show", "báo hiệu trước", "", false],
    ["fore", "speak", "nói trước, dự ngôn", "", false],
    ["fore", "spend", "tiêu hết trước", "", false],
    ["fore", "tell", "tiên đoán, báo trước", "", false],
    ["free", "fall", "rơi tự do", "-", false],
    ["frost", "bite", "làm tê cóng, bỏng lạnh", "", false],
    ["full", "grow", "trưởng thành hoàn toàn", "-", false],
    ["gain", "say", "phủ nhận, bác bỏ", "", false],
    ["ghost", "write", "viết thuê ẩn danh", "", false],
    ["ham", "string", "cắt gân, làm tê liệt", "", false],
    ["hand", "feed", "đút tận tay", "-", false],
    ["hand", "knit", "đan tay", "-", false],
    ["hand", "set", "sắp chữ thủ công", "-", false],
    ["hand", "sew", "khâu tay", "-", false],
    ["hand", "spin", "kéo sợi bằng tay", "-", false],
    ["hand", "weave", "dệt tay", "-", false],
    ["hand", "write", "viết tay", "", false],
    ["hard", "set", "đông cứng", "-", false],
    ["heart", "break", "làm tan nát lòng", "-", false],
    ["home", "make", "tự làm tại nhà", "-", false],
    ["house", "break", "huấn luyện thú ở trong nhà", "", false],
    ["house", "sit", "trông nhà giúp", "-", false],
    ["in", "breed", "giao phối cận huyết", "", false],
    ["in", "cast", "đúc vào trong", "", false],
    ["in", "cut", "cắt khía vào trong", "", false],
    ["in", "lay", "khảm, dát", "", false],
    ["in", "set", "chèn vào, gắn vào", "", false],
    ["in", "weave", "dệt lồng vào", "", false],
    ["in", "wind", "cuộn vào trong", "", false],
    ["inter", "breed", "lai chéo, giao phối khác giống", "", false],
    ["inter", "cut", "cắt xen kẽ (phim)", "", false],
    ["inter", "grow", "mọc xen lẫn", "", false],
    ["inter", "knit", "đan xen chặt chẽ", "", false],
    ["inter", "lay", "lót xen kẽ", "", false],
    ["inter", "lead", "dẫn xen kẽ", "", false],
    ["inter", "leave", "xen kẽ (lá/trang)", "", false],
    ["inter", "set", "đặt xen kẽ", "", false],
    ["inter", "spread", "lan xen kẽ", "", false],
    ["inter", "weave", "dệt xen, đan xen", "", false],
    ["inter", "wind", "cuốn xen vào nhau", "", false],
    ["jerry", "build", "xây ẩu, xây tạm bợ", "-", false],
    ["lip", "read", "đọc khẩu hình miệng", "-", false],
    ["machine", "knit", "đan bằng máy", "-", false],
    ["mass", "build", "xây dựng hàng loạt", "-", false],
    ["mis", "become", "không hợp với", "", false],
    ["mis", "behold", "nhìn nhầm", "", false],
    ["mis", "breed", "nuôi sai cách", "", false],
    ["mis", "cast", "phân vai nhầm, đúc lỗi", "", false],
    ["mis", "choose", "chọn nhầm", "", false],
    ["mis", "deal", "chia bài sai, đối xử tệ", "", false],
    ["mis", "do", "làm sai", "", false],
    ["mis", "draw", "vẽ sai", "", false],
    ["mis", "drive", "lái sai hướng", "", false],
    ["mis", "feed", "cho ăn sai", "", false],
    ["mis", "fit", "lắp không vừa", "", false],
    ["mis", "get", "nhận nhầm", "", false],
    ["mis", "give", "làm nản lòng, nghi ngại", "", false],
    ["mis", "hear", "nghe nhầm", "", false],
    ["mis", "hit", "đánh trượt", "", false],
    ["mis", "hold", "cầm/giữ sai", "", false],
    ["mis", "keep", "giữ nhầm chỗ", "", false],
    ["mis", "know", "hiểu sai về", "", false],
    ["mis", "lay", "để thất lạc", "", false],
    ["mis", "lead", "làm hiểu lầm, dẫn sai", "", true],
    ["mis", "learn", "học sai", "", false],
    ["mis", "make", "làm hỏng, chế sai", "", false],
    ["mis", "pay", "trả nhầm", "", false],
    ["mis", "put", "đặt nhầm chỗ", "", false],
    ["mis", "read", "đọc sai, hiểu nhầm", "", false],
    ["mis", "run", "chạy nhầm", "", false],
    ["mis", "say", "nói nhầm", "", false],
    ["mis", "see", "nhìn nhầm", "", false],
    ["mis", "sell", "bán nhầm", "", false],
    ["mis", "send", "gửi nhầm", "", false],
    ["mis", "set", "đặt sai, cài đặt nhầm", "", false],
    ["mis", "show", "chỉ nhầm", "", false],
    ["mis", "speak", "nói lỡ lời, nói sai", "", false],
    ["mis", "spell", "đánh vần sai", "", false],
    ["mis", "spend", "tiêu xài phung phí", "", false],
    ["mis", "spill", "làm đổ nhầm", "", false],
    ["mis", "split", "tách sai", "", false],
    ["mis", "stand", "hiểu sai (cổ)", "", false],
    ["mis", "strike", "đánh trượt", "", false],
    ["mis", "swear", "thề dối", "", false],
    ["mis", "take", "nhầm lẫn", "", true],
    ["mis", "teach", "dạy sai", "", false],
    ["mis", "tell", "kể sai", "", false],
    ["mis", "think", "nghĩ sai", "", false],
    ["mis", "throw", "ném trượt", "", false],
    ["mis", "tread", "bước sai, giẫm nhầm", "", false],
    ["misunder", "stand", "hiểu nhầm", "", true],
    ["mis", "wear", "mặc sai", "", false],
    ["mis", "wed", "kết hôn nhầm", "", false],
    ["mis", "write", "viết sai", "", false],
    ["off", "cast", "gạt bỏ, loại ra", "", false],
    ["off", "set", "bù đắp", "", true],
    ["off", "shoot", "phân nhánh", "", false],
    ["out", "bid", "trả giá cao hơn", "", false],
    ["out", "blow", "thổi mạnh hơn", "", false],
    ["out", "breed", "sinh sản vượt trội", "", false],
    ["out", "build", "xây vượt", "", false],
    ["out", "burn", "cháy lâu hơn", "", false],
    ["out", "buy", "mua vượt trội", "", false],
    ["out", "cast", "ruồng bỏ, loại trừ", "", false],
    ["out", "do", "làm giỏi hơn, vượt trội", "", true],
    ["out", "draw", "rút/vẽ vượt trội", "", false],
    ["out", "drink", "uống nhiều hơn", "", false],
    ["out", "drive", "lái nhanh/xa hơn", "", false],
    ["out", "eat", "ăn nhiều hơn", "", false],
    ["out", "fight", "đánh thắng, chiến đấu giỏi hơn", "", false],
    ["out", "fly", "bay nhanh/xa hơn", "", false],
    ["out", "give", "cho nhiều hơn", "", false],
    ["out", "go", "đi xa hơn, vượt qua", "", false],
    ["out", "grow", "lớn nhanh hơn, mặc chật", "", false],
    ["out", "hear", "nghe rõ hơn", "", false],
    ["out", "hit", "đánh tốt hơn", "", false],
    ["out", "hold", "giữ lâu hơn", "", false],
    ["out", "keep", "giữ lâu hơn", "", false],
    ["out", "lay", "chi tiêu, bố trí", "", false],
    ["out", "leap", "nhảy xa/cao hơn", "", false],
    ["out", "learn", "học nhanh hơn", "", false],
    ["out", "let", "cho thuê lại", "", false],
    ["out", "lie", "nằm lâu hơn", "", false],
    ["out", "make", "sản xuất nhiều hơn", "", false],
    ["out", "pay", "trả nhiều hơn", "", false],
    ["out", "put", "xuất dữ liệu, sản lượng", "", false],
    ["out", "read", "đọc nhiều hơn", "", false],
    ["out", "ride", "cưỡi/chạy nhanh hơn", "", false],
    ["out", "ring", "reo vang hơn", "", false],
    ["out", "run", "chạy nhanh hơn, vượt mặt", "", false],
    ["out", "say", "nói vượt hơn", "", false],
    ["out", "see", "nhìn xa hơn", "", false],
    ["out", "seek", "tìm ra nhiều hơn", "", false],
    ["out", "sell", "bán chạy hơn", "", false],
    ["out", "shine", "tỏa sáng hơn, vượt trội", "", false],
    ["out", "shoot", "bắn giỏi hơn", "", false],
    ["out", "sing", "hát hay hơn", "", false],
    ["out", "sit", "ngồi lâu hơn", "", false],
    ["out", "sleep", "ngủ lâu hơn", "", false],
    ["out", "smell", "đánh hơi giỏi hơn", "", false],
    ["out", "speak", "nói mạnh bạo hơn", "", false],
    ["out", "speed", "chạy nhanh hơn", "", false],
    ["out", "spell", "đánh vần giỏi hơn", "", false],
    ["out", "spend", "chi tiêu nhiều hơn", "", false],
    ["out", "spin", "kéo/quay nhanh hơn", "", false],
    ["out", "spread", "trải rộng hơn", "", false],
    ["out", "spring", "bật xa hơn", "", false],
    ["out", "stand", "chịu đựng giỏi hơn", "", false],
    ["out", "stride", "bước vượt qua", "", false],
    ["out", "strike", "đánh mạnh hơn", "", false],
    ["out", "swear", "chửi/thề hơn", "", false],
    ["out", "sweep", "quét sạch hơn", "", false],
    ["out", "swim", "bơi giỏi hơn", "", false],
    ["out", "swing", "vung mạnh hơn", "", false],
    ["out", "take", "lấy vượt trội", "", false],
    ["out", "teach", "dạy giỏi hơn", "", false],
    ["out", "tell", "kể vượt trội", "", false],
    ["out", "think", "mưu trí hơn, qua mặt", "", false],
    ["out", "throw", "ném xa hơn", "", false],
    ["out", "wear", "bền hơn, làm mòn", "", false],
    ["out", "weep", "khóc nhiều hơn", "", false],
    ["out", "win", "thắng vượt trội", "", false],
    ["out", "wind", "cuốn vượt qua", "", false],
    ["out", "write", "viết giỏi/nhiều hơn", "", false],
    ["over", "bear", "chế ngự, áp đảo", "", false],
    ["over", "beat", "đánh quá mạnh", "", false],
    ["over", "bend", "uốn quá mức", "", false],
    ["over", "bid", "trả giá quá cao", "", false],
    ["over", "blow", "thổi bay, thổi mạnh", "", false],
    ["over", "breed", "nuôi sinh sản quá mức", "", false],
    ["over", "build", "xây dựng quá nhiều", "", false],
    ["over", "burn", "cháy quá mức", "", false],
    ["over", "buy", "mua quá nhiều", "", false],
    ["over", "cast", "u ám, phủ mây", "", false],
    ["over", "come", "vượt qua", "", true],
    ["over", "cost", "tốn quá mức", "", false],
    ["over", "cut", "cắt quá sâu", "", false],
    ["over", "do", "làm quá mức", "", true],
    ["over", "draw", "rút quá số dư, phóng đại", "", false],
    ["over", "drink", "uống quá nhiều", "", false],
    ["over", "drive", "lái/làm việc quá sức", "", false],
    ["over", "eat", "ăn quá nhiều", "", true],
    ["over", "feed", "cho ăn quá nhiều", "", false],
    ["over", "fight", "đánh quá sức", "", false],
    ["over", "find", "tìm ra quá nhiều", "", false],
    ["over", "fly", "bay qua", "", false],
    ["over", "freeze", "đông đá bề mặt", "", false],
    ["over", "get", "vượt qua (hiếm)", "", false],
    ["over", "give", "cho quá mức", "", false],
    ["over", "go", "vượt quá giới hạn", "", false],
    ["over", "grind", "nghiền quá mịn", "", false],
    ["over", "grow", "mọc um tùm, phát triển quá", "", false],
    ["over", "hang", "nhô ra, treo lơ lửng", "", false],
    ["over", "hear", "nghe lỏm", "", true],
    ["over", "hit", "đánh quá mạnh", "", false],
    ["over", "hold", "giữ quá chặt", "", false],
    ["over", "keep", "giữ quá lâu", "", false],
    ["over", "lay", "phủ lên, đè lên", "", false],
    ["over", "lead", "dẫn quá xa", "", false],
    ["over", "lean", "nghiêng quá mức", "", false],
    ["over", "leap", "nhảy qua, bỏ qua", "", false],
    ["over", "learn", "học quá kỹ", "", false],
    ["over", "lend", "cho vay quá mức", "", false],
    ["over", "lie", "nằm lên trên", "", false],
    ["over", "light", "chiếu sáng quá mức", "", false],
    ["over", "make", "chế tạo quá mức", "", false],
    ["over", "mean", "mang nghĩa quá sâu", "", false],
    ["over", "pay", "trả quá nhiều tiền", "", false],
    ["over", "prove", "chứng minh thừa", "", false],
    ["over", "put", "đặt quá nhiều", "", false],
    ["over", "read", "đọc quá mức", "", false],
    ["over", "ride", "ghi đè, bác bỏ", "", true],
    ["over", "ring", "rung quá nhiều", "", false],
    ["over", "rise", "dâng tràn", "", false],
    ["over", "run", "tràn qua, lấn át, chạy quá", "", false],
    ["over", "see", "giám sát, trông coi", "", true],
    ["over", "sell", "bán quá số lượng có", "", false],
    ["over", "send", "gửi thừa", "", false],
    ["over", "set", "làm đảo lộn, lật ngược", "", false],
    ["over", "sew", "khâu viền", "", false],
    ["over", "shake", "lắc quá mạnh", "", false],
    ["over", "shine", "chiếu sáng chói", "", false],
    ["over", "shoot", "bắn trượt qua đích", "", false],
    ["over", "show", "khoe quá mức", "", false],
    ["over", "shrink", "co lại quá mức", "", false],
    ["over", "sit", "ngồi quá lâu", "", false],
    ["over", "sleep", "ngủ quên", "", true],
    ["over", "slide", "trượt qua", "", false],
    ["over", "smell", "có mùi quá nồng", "", false],
    ["over", "sow", "gieo quá dày", "", false],
    ["over", "speak", "nói quá đà", "", false],
    ["over", "speed", "chạy quá tốc độ", "", false],
    ["over", "spend", "tiêu xài quá tay", "", false],
    ["over", "spill", "tràn đổ ra ngoài", "", false],
    ["over", "spin", "quay quá nhanh", "", false],
    ["over", "split", "tách quá mức", "", false],
    ["over", "spoil", "chiều hư quá mức", "", false],
    ["over", "spread", "phủ kín, trải rộng", "", false],
    ["over", "spring", "bật nhảy qua", "", false],
    ["over", "stand", "chịu đựng vượt mức", "", false],
    ["over", "strew", "rải đầy", "", false],
    ["over", "stride", "bước qua", "", false],
    ["over", "strike", "đánh quá mạnh", "", false],
    ["over", "string", "căng quá mức", "", false],
    ["over", "strive", "nỗ lực quá sức", "", false],
    ["over", "sweep", "quét qua, tràn ngập", "", false],
    ["over", "swell", "sưng to quá mức", "", false],
    ["over", "swim", "bơi vượt qua", "", false],
    ["over", "swing", "vung quá đà", "", false],
    ["over", "take", "vượt mặt, đuổi kịp", "", true],
    ["over", "teach", "dạy quá tải", "", false],
    ["over", "tear", "xé quá mức", "", false],
    ["over", "think", "suy nghĩ quá nhiều", "", false],
    ["over", "throw", "lật đổ", "", true],
    ["over", "tread", "giẫm lên", "", false],
    ["over", "wear", "mặc quá nhiều", "", false],
    ["over", "weave", "dệt phủ lên", "", false],
    ["over", "wet", "làm quá ướt", "", false],
    ["over", "win", "thắng vang dội", "", false],
    ["over", "wind", "lên dây cót quá chặt", "", false],
    ["over", "write", "ghi đè dữ liệu", "", false],
    ["par", "take", "tham gia, cùng hưởng", "", false],
    ["pinch", "hit", "đánh thay thế", "-", false],
    ["pre", "build", "xây sẵn", "", false],
    ["pre", "cast", "đúc sẵn", "", false],
    ["pre", "cut", "cắt sẵn", "", false],
    ["pre", "do", "làm trước", "", false],
    ["pre", "make", "chế tạo trước", "", false],
    ["pre", "pay", "trả tiền trước", "", false],
    ["pre", "read", "đọc trước", "", false],
    ["pre", "sell", "bán trước", "", false],
    ["pre", "set", "cài đặt sẵn", "", false],
    ["pre", "shrink", "co trước (vải)", "", false],
    ["pre", "split", "tách trước", "", false],
    ["pre", "teach", "dạy trước", "", false],
    ["proof", "read", "đọc soát lỗi", "", false],
    ["quick", "freeze", "cấp đông nhanh", "-", false],
    ["re", "awake", "thức tỉnh lại", "", false],
    ["re", "bear", "chịu đựng lại", "", false],
    ["re", "beat", "đánh bại lại", "", false],
    ["re", "bend", "uốn lại", "", false],
    ["re", "bid", "đấu giá lại", "", false],
    ["re", "bind", "buộc/đóng gáy lại", "", false],
    ["re", "blow", "thổi lại", "", false],
    ["re", "break", "làm vỡ lại", "", false],
    ["re", "breed", "gây giống lại", "", false],
    ["re", "bring", "mang lại", "", false],
    ["re", "broadcast", "phát sóng lại", "", false],
    ["re", "build", "xây dựng lại", "", true],
    ["re", "burn", "đốt lại", "", false],
    ["re", "buy", "mua lại", "", false],
    ["re", "cast", "đúc lại, phân vai lại", "", false],
    ["re", "catch", "bắt lại", "", false],
    ["re", "choose", "chọn lại", "", false],
    ["re", "cut", "cắt lại", "", false],
    ["re", "deal", "chia bài lại, thỏa thuận lại", "", false],
    ["re", "dig", "đào lại", "", false],
    ["re", "do", "làm lại", "", false],
    ["re", "draw", "vẽ lại", "", false],
    ["re", "dream", "mơ lại", "", false],
    ["re", "drink", "uống lại", "", false],
    ["re", "drive", "lái lại", "", false],
    ["re", "eat", "ăn lại", "", false],
    ["re", "feed", "cho ăn lại", "", false],
    ["re", "feel", "cảm thấy lại", "", false],
    ["re", "fight", "chiến đấu lại", "", false],
    ["re", "find", "tìm lại", "", false],
    ["re", "fit", "lắp lại cho vừa", "", false],
    ["re", "fly", "bay lại", "", false],
    ["re", "freeze", "đóng băng lại", "", false],
    ["re", "get", "có lại", "", false],
    ["re", "give", "đưa lại", "", false],
    ["re", "go", "đi lại", "", false],
    ["re", "grind", "nghiền lại", "", false],
    ["re", "grow", "trồng/mọc lại", "", false],
    ["re", "hang", "treo lại", "", false],
    ["re", "have", "có lại", "", false],
    ["re", "hear", "nghe lại, xét xử lại", "", false],
    ["re", "hide", "giấu lại", "", false],
    ["re", "hit", "đánh lại", "", false],
    ["re", "hold", "tổ chức lại, giữ lại", "", false],
    ["re", "keep", "giữ lại", "", false],
    ["re", "knit", "đan lại", "", false],
    ["re", "lay", "đặt lại, chuyển tiếp", "", false],
    ["re", "lead", "dẫn lại", "", false],
    ["re", "learn", "học lại", "", false],
    ["re", "leave", "rời lại", "", false],
    ["re", "lend", "cho vay lại", "", false],
    ["re", "let", "cho thuê lại", "", false],
    ["re", "light", "thắp sáng lại", "", false],
    ["re", "make", "làm lại, tái chế", "", false],
    ["re", "meet", "gặp lại", "", false],
    ["re", "mow", "cắt cỏ lại", "", false],
    ["re", "pay", "hoàn trả", "", true],
    ["re", "prove", "chứng minh lại", "", false],
    ["re", "put", "đặt lại", "", false],
    ["re", "read", "đọc lại", "", false],
    ["re", "ride", "cưỡi/đạp lại", "", false],
    ["re", "ring", "gọi/rung lại", "", false],
    ["re", "rise", "dậy/tăng lại", "", false],
    ["re", "run", "chạy lại", "", false],
    ["re", "say", "nói lại", "", false],
    ["re", "see", "nhìn lại", "", false],
    ["re", "seek", "tìm kiếm lại", "", false],
    ["re", "sell", "bán lại", "", false],
    ["re", "send", "gửi lại", "", false],
    ["re", "set", "đặt lại, thiết lập lại", "", true],
    ["re", "sew", "khâu lại", "", false],
    ["re", "shake", "lắc lại", "", false],
    ["re", "shine", "đánh bóng lại", "", false],
    ["re", "shoot", "quay/bắn lại", "", false],
    ["re", "show", "chiếu/chỉ lại", "", false],
    ["re", "shrink", "co lại nữa", "", false],
    ["re", "shut", "đóng lại nữa", "", false],
    ["re", "sing", "hát lại", "", false],
    ["re", "sit", "ngồi lại", "", false],
    ["re", "sleep", "ngủ lại", "", false],
    ["re", "sow", "gieo lại", "", false],
    ["re", "speak", "nói lại", "", false],
    ["re", "spell", "đánh vần lại", "", false],
    ["re", "spend", "chi tiêu lại", "", false],
    ["re", "spin", "quay lại", "", false],
    ["re", "split", "chia tách lại", "", false],
    ["re", "spread", "trải lại", "", false],
    ["re", "spring", "bật lại", "", false],
    ["re", "stand", "đứng lại", "", false],
    ["re", "steal", "đánh cắp lại", "", false],
    ["re", "stick", "dán lại", "", false],
    ["re", "strike", "đánh lại", "", false],
    ["re", "string", "xâu lại dây", "", false],
    ["re", "sweep", "quét lại", "", false],
    ["re", "swim", "bơi lại", "", false],
    ["re", "swing", "đung đưa lại", "", false],
    ["re", "take", "lấy lại, thi lại", "", false],
    ["re", "teach", "dạy lại", "", false],
    ["re", "tear", "xé lại", "", false],
    ["re", "tell", "kể lại", "", false],
    ["re", "think", "suy nghĩ lại", "", false],
    ["re", "throw", "ném lại", "", false],
    ["re", "tread", "bước lại, đắp lốp", "", false],
    ["re", "wake", "đánh thức lại", "", false],
    ["re", "wear", "mặc lại", "", false],
    ["re", "weave", "dệt lại", "", false],
    ["re", "wed", "tái hôn", "", false],
    ["re", "wet", "làm ướt lại", "", false],
    ["re", "win", "giành lại chiến thắng", "", false],
    ["re", "wind", "tua lại", "", false],
    ["re", "wring", "vắt lại", "", false],
    ["re", "write", "viết lại", "", true],
    ["rough", "cast", "trát nhám, đúc thô", "", false],
    ["sand", "cast", "đúc khuôn cát", "-", false],
    ["self", "feed", "tự ăn, tự cấp phôi", "-", false],
    ["self", "sow", "tự gieo hạt", "-", false],
    ["short", "sell", "bán khống (tài chính)", "-", false],
    ["sight", "read", "đọc/chơi bản nhạc ngay", "-", false],
    ["sight", "see", "tham quan thắng cảnh", "", false],
    ["simul", "cast", "phát sóng đồng thời", "", false],
    ["sky", "write", "viết chữ trên bầu trời", "", false],
    ["sooth", "say", "bói toán, tiên tri", "", false],
    ["spell", "bind", "mê hoặc, thôi miên", "", false],
    ["spoon", "feed", "đút thìa, mớm sẵn", "-", false],
    ["spot", "light", "chiếu rọi tâm điểm", "", false],
    ["sub", "let", "cho thuê lại", "", false],
    ["sun", "burn", "làm cháy nắng", "", false],
    ["tele", "cast", "phát sóng truyền hình", "", false],
    ["test", "drive", "lái thử xe", "-", false],
    ["test", "fly", "bay thử nghiệm", "-", false],
    ["trouble", "shoot", "khắc phục sự cố", "", false],
    ["type", "cast", "đóng khung vai diễn", "", false],
    ["type", "set", "sắp chữ in ấn", "", false],
    ["type", "write", "đánh máy", "", false],
    ["un", "bear", "không chịu nổi (hiếm)", "", false],
    ["un", "bend", "duỗi thẳng, thư giãn", "", false],
    ["un", "bind", "cởi trói, tháo buộc", "", false],
    ["un", "build", "tháo dỡ", "", false],
    ["un", "clothe", "cởi bỏ quần áo", "", false],
    ["under", "bid", "trả giá thấp hơn", "", false],
    ["under", "buy", "mua rẻ hơn", "", false],
    ["under", "cut", "cắt giá thấp hơn", "", false],
    ["under", "do", "làm chưa đủ mức", "", false],
    ["under", "feed", "cho ăn thiếu chất", "", false],
    ["under", "go", "trải qua", "", true],
    ["under", "lay", "lót bên dưới", "", false],
    ["under", "let", "cho thuê giá rẻ hơn", "", false],
    ["under", "lie", "nằm bên dưới, làm nền tảng", "", false],
    ["under", "pay", "trả lương thấp", "", false],
    ["under", "run", "chạy thấp hơn mức", "", false],
    ["under", "sell", "bán rẻ hơn đối thủ", "", false],
    ["under", "shoot", "bắn thiếu tầm", "", false],
    ["under", "spend", "chi tiêu ít hơn dự toán", "", false],
    ["under", "stand", "hiểu", "", true],
    ["under", "take", "đảm nhận, thực hiện", "", true],
    ["under", "thrust", "hút chìm kiến tạo", "", false],
    ["under", "wear", "mặc lót (hiếm dùng đt)", "", false],
    ["under", "write", "bảo lãnh phát hành", "", false],
    ["un", "do", "hoàn tác, tháo gỡ", "", true],
    ["un", "draw", "rút lui, mở màn", "", false],
    ["un", "freeze", "rã đông, gỡ phong tỏa", "", false],
    ["un", "hang", "tháo xuống", "", false],
    ["un", "hide", "bỏ ẩn, hiển thị lại", "", false],
    ["un", "hold", "thả ra", "", false],
    ["un", "knit", "tháo len đan", "", false],
    ["un", "lade", "dỡ hàng xuống", "", false],
    ["un", "lay", "mở xoắn dây", "", false],
    ["un", "learn", "quên đi điều đã học", "", false],
    ["un", "make", "phá hủy, hoàn tác", "", false],
    ["un", "pay", "hoàn bỏ thanh toán", "", false],
    ["un", "read", "đánh dấu chưa đọc", "", false],
    ["un", "say", "rút lại lời nói", "", false],
    ["un", "sell", "hủy bán", "", false],
    ["un", "sew", "tháo chỉ khâu", "", false],
    ["un", "sling", "tháo dây treo", "", false],
    ["un", "speak", "thu hồi lời nói", "", false],
    ["un", "spin", "tháo sợi xoắn", "", false],
    ["un", "stick", "gỡ dính", "", false],
    ["un", "string", "tháo dây đàn/hạt", "", false],
    ["un", "swear", "rút lại lời thề", "", false],
    ["un", "teach", "xóa bỏ kiến thức sai", "", false],
    ["un", "tell", "giữ lại không kể", "", false],
    ["un", "think", "quên nghĩ tới", "", false],
    ["un", "tread", "lùi bước", "", false],
    ["un", "weave", "tháo vải dệt", "", false],
    ["un", "wind", "thư giãn, tháo cuộn", "", false],
    ["un", "write", "xóa bỏ đoạn viết", "", false],
    ["up", "build", "xây dựng lên", "", false],
    ["up", "hold", "duy trì, ủng hộ", "", false],
    ["up", "rise", "trỗi dậy, nổi dậy", "", false],
    ["up", "set", "làm buồn, làm lật", "", true],
    ["up", "swing", "tăng mạnh lên", "", false],
    ["way", "lay", "phục kích, chặn đường", "", false],
    ["web", "cast", "phát sóng trực tuyến", "", false],
    ["with", "draw", "rút lui, rút tiền", "", true],
    ["with", "hold", "giữ lại, từ chối đưa", "", true],
    ["with", "stand", "chống chọi, chịu đựng", "", true]
  ];

  // Skip placeholder/non-irregular tuples and build deduplicated sorted list
  const _seenV1 = new Set();
  const IRREGULAR_VERBS = [];

  function prefixForms(formStr, pre) {
    return String(formStr)
      .split("/")
      .map((f) => pre + f.trim())
      .join(" / ");
  }

  for (const row of CORE_RAW) {
    const v1 = row[0];
    if (_seenV1.has(v1)) continue;
    _seenV1.add(v1);
    IRREGULAR_VERBS.push({
      v1,
      v2: row[1],
      v3: row[2],
      ving: row[3],
      vi: row[4],
      common: Boolean(row[5])
    });
  }

  for (const def of COMPOUND_DEFS) {
    const [prefix, rootV1, vi, joiner = "", common = false] = def;
    if (!rootV1 || !_rootMap.has(rootV1)) continue;
    const root = _rootMap.get(rootV1);
    const fullPre = prefix + joiner;
    const v1 = fullPre + root.v1;
    if (_seenV1.has(v1)) continue;
    _seenV1.add(v1);
    IRREGULAR_VERBS.push({
      v1,
      v2: prefixForms(root.v2, fullPre),
      v3: prefixForms(root.v3, fullPre),
      ving: fullPre + root.ving,
      vi,
      common: Boolean(common)
    });
  }

  IRREGULAR_VERBS.sort((a, b) => a.v1.localeCompare(b.v1));

  // Reverse lookup index: form -> { entry, matchedForm }
  const _byForm = new Map();

  function addMapping(form, entry, matchedForm) {
    const key = String(form || "").trim().toLowerCase();
    if (!key) return;
    if (!_byForm.has(key)) {
      _byForm.set(key, { entry, matchedForm });
    }
    if (key.includes("-")) {
      const noDash = key.replace(/-/g, "");
      if (!_byForm.has(noDash)) _byForm.set(noDash, { entry, matchedForm });
    }
  }

  for (const entry of IRREGULAR_VERBS) {
    addMapping(entry.v1, entry, "v1");
    for (const f of entry.v2.split("/")) addMapping(f, entry, "v2");
    for (const f of entry.v3.split("/")) addMapping(f, entry, "v3");
    addMapping(entry.ving, entry, "ving");
    if (entry.v1.endsWith("s") || entry.v1.endsWith("x") || entry.v1.endsWith("z") || entry.v1.endsWith("ch") || entry.v1.endsWith("sh") || entry.v1.endsWith("o")) {
      addMapping(entry.v1 + "es", entry, "v1");
    } else if (/[^aeiou]y$/.test(entry.v1)) {
      addMapping(entry.v1.slice(0, -1) + "ies", entry, "v1");
    } else {
      addMapping(entry.v1 + "s", entry, "v1");
    }
  }

  // Special auxiliary mappings
  const beEntry = IRREGULAR_VERBS.find((v) => v.v1 === "be");
  if (beEntry) {
    addMapping("am", beEntry, "v1");
    addMapping("is", beEntry, "v1");
    addMapping("are", beEntry, "v1");
  }
  const haveEntry = IRREGULAR_VERBS.find((v) => v.v1 === "have");
  if (haveEntry) addMapping("has", haveEntry, "v1");
  const doEntry = IRREGULAR_VERBS.find((v) => v.v1 === "do");
  if (doEntry) addMapping("does", doEntry, "v1");

  const DOUBLE_FINAL_SET = new Set([
    "stop", "plan", "drop", "shop", "chat", "slip", "clap", "grab", "hug", "rob",
    "rub", "jog", "nod", "beg", "ban", "fit", "tap", "tip", "hop", "pop", "mop",
    "nap", "rip", "sip", "zip", "pat", "pet", "sob", "pin", "sin", "tin", "win",
    "occur", "prefer", "refer", "admit", "commit", "permit", "regret", "control",
    "travel", "cancel", "compel", "submit", "transfer", "equip", "omit", "patrol"
  ]);

  function shouldDoubleConsonant(word) {
    if (DOUBLE_FINAL_SET.has(word)) return true;
    if (!/^[a-z]{3,5}$/.test(word)) return false;
    const m = word.match(/^[^aeiou]+[aeiou]([bcdfghjklmnpqrstvz])$/);
    return Boolean(m);
  }

  function conjugateRegularVerb(rawBase) {
    const base = String(rawBase || "").trim().toLowerCase();
    if (!/^[a-z]{2,}$/.test(base)) return null;

    let ed;
    if (base.endsWith("e")) {
      ed = base + "d";
    } else if (/[^aeiou]y$/.test(base)) {
      ed = base.slice(0, -1) + "ied";
    } else if (base.endsWith("ic")) {
      ed = base + "ked";
    } else if (shouldDoubleConsonant(base)) {
      ed = base + base.slice(-1) + "ed";
    } else {
      ed = base + "ed";
    }

    let ving;
    if (base.endsWith("ie")) {
      ving = base.slice(0, -2) + "ying";
    } else if (base.endsWith("ic")) {
      ving = base + "king";
    } else if (base.endsWith("e") && !/(ee|ye|oe)$/.test(base) && base !== "be") {
      ving = base.slice(0, -1) + "ing";
    } else if (shouldDoubleConsonant(base)) {
      ving = base + base.slice(-1) + "ing";
    } else {
      ving = base + "ing";
    }

    return {
      v1: base,
      v2: ed,
      v3: ed,
      ving,
      vi: "",
      irregular: false,
      matchedForm: "v1"
    };
  }

  function getAll() {
    return IRREGULAR_VERBS;
  }

  function getCommonCount() {
    return IRREGULAR_VERBS.filter((v) => v.common).length;
  }

  function lookupVerbForms(rawWord, isKnownVerb = false) {
    const low = String(rawWord || "").trim().toLowerCase().replace(/^[^a-z-]+|[^a-z-]+$/g, "");
    if (!low || /\s/.test(low)) return null;

    const hit = _byForm.get(low);
    if (hit) {
      return {
        ...hit.entry,
        irregular: true,
        matchedForm: hit.matchedForm,
        query: low
      };
    }

    if (isKnownVerb && /^[a-z]{2,}$/.test(low)) {
      return conjugateRegularVerb(low);
    }
    return null;
  }

  function searchIrregular(query, onlyCommon = false) {
    const base = onlyCommon ? IRREGULAR_VERBS.filter((v) => v.common) : IRREGULAR_VERBS;
    const q = String(query || "").trim().toLowerCase();
    if (!q) return base;
    return base.filter((v) =>
      v.v1.toLowerCase().includes(q) ||
      v.v2.toLowerCase().includes(q) ||
      v.v3.toLowerCase().includes(q) ||
      v.ving.toLowerCase().includes(q) ||
      v.vi.toLowerCase().includes(q)
    );
  }

  global.LexVerbs = {
    getAll,
    getCommonCount,
    lookupVerbForms,
    searchIrregular,
    conjugateRegularVerb
  };
})(window);
