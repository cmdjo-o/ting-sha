// ============================================================
//  CHỈ CẦN SỬA FILE NÀY. Thiếu file nào thì web tự dùng đồ tạm.
// ============================================================
const CONFIG = {
  // 6 đường, theo chiều kim đồng hồ bắt đầu từ trên cùng
  roads: ["Cách Mạng Tháng Tám", "Lý Tự Trọng", "Phạm Hồng Thái",
          "Nguyễn Thị Nghĩa", "Nguyễn Trãi", "Lê Thị Riêng"],

  // ---------- SOUND: 7 file trong assets/sounds/ (.wav hay .mp3 đều được) ----------
  roadSounds: ["assets/sounds/1.wav", "assets/sounds/2.wav", "assets/sounds/3.wav",
               "assets/sounds/4.wav", "assets/sounds/5.wav", "assets/sounds/6.wav"],
  alienSound: "assets/sounds/alien.wav",
  roadVolume: 0.5,        // tiếng 6 đường to cỡ nào
  alienVolume: 1.0,
  alienQuiet: 0.5,        // quay lưng lại vẫn nghe được cỡ này, để ai cũng nghe trọn track

  // ---------- WHEEL 3D ----------
  model: "assets/model/wheel.glb",
  modelTurn: 0,           // xoay wheel mấy độ cho đồ vật khớp với tên đường
  modelFlip: false,       // true nếu wheel bị úp ngược
  modelTilt: 0,           // thử 90 hoặc -90 nếu wheel bị dựng đứng

  // Món đang ở ▼ nổi bật lên, để thấy rõ mình đang xoay
  focusSize: 1.3,         // to lên bao nhiêu (1 = không đổi)
  focusFade: 0.6,         // các món khác nhạt đi bao nhiêu (0 = không nhạt)

  // ---------- NHỊP (giây) ----------
  intro: 25,              // chỉ có tiếng đường, chưa có alien
  // Cả lượt dài = intro + độ dài file alien. Tiếng dừng thì có kết quả.

  // ---------- TẤN CÔNG, theo giây của track alien ----------
  attacks: [[17, 26], [32, 41], [46, 61], [71, 80], [85, 94], [100, 121]],
  alienSpeed: [28, 55],   // lúc tấn công nó đuổi nhanh cỡ nào: đợt đầu, đợt cuối (độ mỗi giây)
  restSpeed: 5,           // lúc nghỉ nó trôi chậm
  touch: 38,              // tay nó cách mình bao nhiêu độ thì tính là chạm
  patience: 20,           // bị chạm tổng cộng khoảng mấy giây thì mất sạch đồ. Tăng = dễ hơn

  // ---------- ĐỒ VẬT VỠ VỤN, theo track alien ----------
  // [giây thứ mấy của track, đã mất bao nhiêu phần (0 đến 1)]. Đo từ alien.wav:
  // lạo xạo bắt đầu 0:12, từng đợt 0:17 0:30 1:10 1:23 1:36, hai đợt dài 0:43-1:02 và 1:44-2:02.
  // Né giỏi cỡ nào cũng mất một nửa số này. Bị chạm thì mất thêm.
  taken: [[0, 0], [12, 0], [17, 0.04], [29, 0.14], [42, 0.24], [43, 0.24], [62, 0.46],
          [68, 0.5], [70, 0.5], [81, 0.6], [83, 0.6], [95, 0.7], [104, 0.78], [122, 0.98], [128, 1]],
  dissolve: 8,            // mỗi món vỡ vụn trong khoảng mấy giây
  crackle: 1,             // tiếng lạo xạo làm mảnh vỡ văng mạnh cỡ nào (0 = không, 2 = mạnh)
  bass: 1,                // tiếng trầm làm sáu vòng tròn phập phồng cỡ nào
  fly: 6,                 // bụi bay vào giữa mất mấy giây
  pieces: 24000,          // tổng số hạt bụi
  body: 0.92,             // sáu vòng tròn ở giữa to cỡ nào (1 = chạm vào vòng đồ vật)
  slow: 3,                // màu nền và máy quay đổi chậm cỡ nào (giây). Chấm nền thì đổi ngay

  // ---------- 3 KEYWORDS: [alien ở xa, alien ở gần] ----------
  rhythm:  [0.02, 0.14],  // đồ vật nhảy mạnh cỡ nào theo tiếng
  texture: [700, 12000],  // tiếng alien từ đục tới gắt (Hz)
  grain:   [0.0, 0.16],   // hình nhiễu hạt cỡ nào
  dots: 8,                // chấm in ở nền to cỡ nào (pixel). 0 = tắt chấm nền
  // SPEED là alienSpeed ở trên

  // ---------- MÁY QUAY ----------
  cameraHigh: 90,         // 90 = nhìn thẳng mặt trước wheel
  cameraLow: 72,          // lúc alien gần thì nghiêng đi một chút

  // ---------- CHỮ ---------- (để "" nếu không muốn hiện)
  title: "聽煞",          // \n = xuống dòng. Chữ Hán: chỉ có sẵn 聽 và 煞 trong font chấm
  words: {
    start: "",
    sound: "Click to turn on the sound.",
    near:  "",
    touch: "",
    lost:  "It lost you.",
    found: "It found you.",
    left:  "left",        // ví dụ: 21 left
  },
  // Bảng hướng dẫn ở góc, tự ẩn khi alien xuất hiện. Phím G để mở lại.
  guide: {
    title: "",
    lines: ["Drag to spin.",
            "Bring a road to the top to hear it.",
            "Last until the sound stops."],
  },
};
