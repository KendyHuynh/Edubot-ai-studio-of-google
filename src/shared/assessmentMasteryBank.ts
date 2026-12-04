import { AssessmentExercise } from './types';

/**
 * Mastery Bank (96 brand-new advanced exercises: 48 L5 + 48 L6)
 * Covers all 24 official competencies of Circular 02/2025/TT-BGDĐT (2 L5 + 2 L6 per competency).
 * - L5 (Thủ lĩnh Số): unlocks at Level 4+ (`unlockMinLevel: 4`)
 * - L6 (Đại sứ Công dân Số): unlocks at Level 5+ (`unlockMinLevel: 5`)
 * Combined with 96 core + 48 expansion = 240 total unique interactive challenges!
 */

const L5_MASTERY_48: AssessmentExercise[] = [
  // ==================== DOMAIN 1: KHAI THÁC DỮ LIỆU (1.1 - 1.3) ====================
  {
    id: 'ex-l5-1.1-a',
    competencyId: '1.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Tìm kiếm chuyên sâu',
    prompt:
      'Nhóm em cần tìm đúng văn bản PDF chính thức của Bộ GD&ĐT về Thông tư 02/2025 mà không bị lẫn bài blog quảng cáo. Chuỗi truy vấn nào tối ưu nhất?',
    options: [
      '"Thông tư 02/2025" filetype:pdf site:moet.gov.vn',
      'thong tu 02 2025 pdf mien phi khong quang cao',
      'Thông tư 02/2025 +blog +review',
      'tải nhanh thông tư mới nhất 2025',
    ],
    correctOption: '"Thông tư 02/2025" filetype:pdf site:moet.gov.vn',
    hint: 'Kết hợp dấu ngoặc kép cho cụm từ chính xác, filetype: cho định dạng và site: cho tên miền cơ quan nhà nước.',
    explanation:
      'Toán tử tìm kiếm nâng cao ("...", filetype:pdf, site:gov.vn) giúp lọc chính xác văn bản gốc từ cổng thông tin chính thống, loại bỏ hoàn toàn nguồn rác.',
  },
  {
    id: 'ex-l5-1.1-b',
    competencyId: '1.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'order_steps',
    contextBadge: 'L5 · Chiến lược truy vấn',
    prompt:
      'Sắp xếp quy trình tìm kiếm học thuật chuẩn khi chuẩn bị báo cáo khoa học cấp trường:',
    steps: [
      'Xác định câu hỏi nghiên cứu và tách từ khóa chính/từ đồng nghĩa',
      'Áp dụng toán tử lọc (site:, filetype:, mốc thời gian) để khoanh vùng nguồn tin cậy',
      'Đối chiếu ít nhất 2 nguồn độc lập và lưu đường dẫn trích dẫn ngay lập tức',
      'Tổng hợp bảng dữ liệu kèm ngày truy cập và nguồn gốc rõ ràng',
    ],
    hint: 'Bắt đầu từ xác định mục tiêu & từ khóa, sau đó lọc nguồn, kiểm chứng chéo rồi mới tổng hợp.',
    explanation:
      'Quy trình tìm kiếm có hệ thống giúp tiết kiệm thời gian, tránh nhiễu thông tin và đảm bảo tính khoa học khi trích dẫn.',
  },
  {
    id: 'ex-l5-1.2-a',
    competencyId: '1.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'classify',
    contextBadge: 'L5 · Soi tin giả & ngụy tạo',
    prompt:
      'Phân loại các dấu hiệu sau thành "Nguồn đáng kiểm chứng/tin cậy" hoặc "Dấu hiệu tin giả / thao túng":',
    categoryLabels: { safe: 'Dấu hiệu tin cậy', risk: 'Dấu hiệu tin giả / thao túng' },
    classifyItems: [
      { id: 'c1', text: 'Có trích dẫn số liệu gốc, tên tác giả và đường dẫn cơ quan phát hành', category: 'safe' },
      { id: 'c2', text: 'Tiêu đề viết HOA toàn bộ, giục "chia sẻ gấp trước khi bị xóa"', category: 'risk' },
      { id: 'c3', text: 'Ảnh chụp màn hình cắt mất ngày đăng và không tìm thấy trên báo chính thống', category: 'risk' },
      { id: 'c4', text: 'Bài viết công khai phương pháp khảo sát và cập nhật đính chính nếu có sai sót', category: 'safe' },
    ],
    hint: 'Tin giả thường kích động cảm xúc khẩn cấp và che giấu nguồn gốc/thời điểm.',
    explanation:
      'Đánh giá phản biện giúp phát hiện kỹ thuật giật tít, cắt ghép ngữ cảnh và kiểm chứng tính minh bạch của nguồn tin.',
  },
  {
    id: 'ex-l5-1.2-b',
    competencyId: '1.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Kiểm chứng video AI',
    prompt:
      'Một video lan truyền cảnh "hiệu trưởng trường em thông báo nghỉ học đột xuất 1 tuần" nhưng khẩu hình hơi lệch và không có trên website hay Zalo chính thức của trường. Em xử lý thế nào?',
    options: [
      'Không chia sẻ, kiểm tra kênh chính thức của trường và báo giáo viên chủ nhiệm xác minh nghi vấn deepfake',
      'Đăng lại lên story hỏi bạn bè xem có thật không cho nhanh',
      'Nhắn vào nhóm lớp bảo các bạn cứ nghỉ học trước',
      'Tải video về chỉnh sửa thêm chữ rồi gửi sang lớp khác',
    ],
    correctOption:
      'Không chia sẻ, kiểm tra kênh chính thức của trường và báo giáo viên chủ nhiệm xác minh nghi vấn deepfake',
    hint: 'Nguyên tắc vàng với nghi vấn deepfake: dừng lan truyền -> kiểm tra kênh chính thức -> báo người có trách nhiệm.',
    explanation:
      'Chia sẻ lại để "hỏi xem có thật không" vô tình khuếch đại tin giả; cần đối chiếu kênh chính thức của nhà trường ngay.',
  },
  {
    id: 'ex-l5-1.3-a',
    competencyId: '1.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Sao lưu 3-2-1',
    prompt:
      'Nhóm em sắp nộp sản phẩm dự thi Tin học trẻ gồm mã nguồn, video và báo cáo. Cách áp dụng quy tắc sao lưu 3-2-1 đúng nhất là gì?',
    options: [
      'Giữ 3 bản sao (máy tính nhóm, USB/ổ cứng rời và lưu trữ đám mây) đặt tên theo ngày phiên bản',
      'Lưu 3 bản cùng một thư mục trên màn hình Desktop của 1 máy duy nhất',
      'Chỉ gửi qua tin nhắn chat để khi nào cần thì kéo lên tải lại',
      'Nén thành 1 file duy nhất rồi xóa toàn bộ file gốc cho nhẹ máy',
    ],
    correctOption:
      'Giữ 3 bản sao (máy tính nhóm, USB/ổ cứng rời và lưu trữ đám mây) đặt tên theo ngày phiên bản',
    hint: '3-2-1 nghĩa là: 3 bản sao, trên ít nhất 2 loại phương tiện khác nhau, trong đó 1 bản lưu ngoài thiết bị (đám mây).',
    explanation:
      'Quy tắc 3-2-1 bảo vệ dự án trước mọi rủi ro hỏng ổ cứng, mất USB hoặc lỗi mạng vào phút chót.',
  },
  {
    id: 'ex-l5-1.3-b',
    competencyId: '1.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Quản trị dữ liệu dự án',
    prompt: 'Đánh giá nhận định về quy ước đặt tên tệp dự án nhóm:',
    statement:
      'Đặt tên tệp theo cấu trúc YYYYMMDD_TenDuAn_PhanViec_v2.pdf (không dấu, không khoảng trắng) giúp sắp xếp tự động theo thời gian và tránh lỗi đường dẫn trên mọi hệ điều hành.',
    isTrue: true,
    hint: 'Định dạng năm-tháng-ngày ở đầu tên tệp luôn sắp xếp đúng thứ tự thời gian theo bảng chữ cái.',
    explanation:
      'Chính xác! Quy chuẩn đặt tên không dấu kèm ngày YYYYMMDD và số phiên bản v1/v2 là kỹ năng quản lý dữ liệu chuyên nghiệp.',
  },

  // ==================== DOMAIN 2: GIAO TIẾP & HỢP TÁC (2.1 - 2.6) ====================
  {
    id: 'ex-l5-2.1-a',
    competencyId: '2.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'match_pairs',
    contextBadge: 'L5 · Chọn kênh tương tác',
    prompt: 'Ghép mỗi tình huống học tập với kênh giao tiếp số phù hợp nhất:',
    pairs: [
      { id: 'p1', left: 'Gửi đơn xin phép chính thức kèm minh chứng cho Ban Giám hiệu', right: 'Email học tập có tiêu đề rõ ràng & đính kèm PDF' },
      { id: 'p2', left: 'Thảo luận nhanh phân công trực nhật trong 5 phút', right: 'Nhóm chat lớp có ghim thông báo' },
      { id: 'p3', left: 'Cùng góp ý từng đoạn văn trong bài thuyết trình chung', right: 'Chế độ Nhận xét (Comment/Suggest) trên tài liệu đám mây' },
    ],
    hint: 'Phân biệt giữa giao tiếp trang trọng lưu vết, trao đổi tức thời và cộng tác trực tiếp trên nội dung.',
    explanation:
      'Lựa chọn đúng kênh tương tác giúp thông điệp rõ ràng, tôn trọng người nhận và dễ tra cứu lại sau này.',
  },
  {
    id: 'ex-l5-2.1-b',
    competencyId: '2.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Văn hóa tương tác số',
    prompt: 'Đánh giá thói quen gửi tin nhắn học tập:',
    statement:
      'Nhắn riêng hỏi bài thầy/cô lúc 23h30 bằng nhiều tin nhắn rời rạc "Thầy ơi", "Alo", "???" là cách tương tác số lịch sự và hiệu quả.',
    isTrue: false,
    hint: 'Hãy nghĩ đến khung giờ tôn trọng sự riêng tư và cách trình bày trọn vẹn 1 tin nhắn rõ ý.',
    explanation:
      'Sai! Giao tiếp số văn minh cần tôn trọng giờ nghỉ ngơi và gom đủ lời chào, danh tính, câu hỏi cụ thể trong một tin nhắn gọn gàng.',
  },
  {
    id: 'ex-l5-2.2-a',
    competencyId: '2.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Chia sẻ tệp an toàn',
    prompt:
      'Em muốn chia sẻ bài thuyết trình của nhóm trên Google Drive cho cả lớp xem tham khảo nhưng không muốn người lạ chỉnh sửa hoặc xóa nhầm slide. Em chọn quyền nào?',
    options: [
      'Người xem (Viewer) — chỉ cho phép xem, giới hạn trong danh sách lớp hoặc đường link chỉ xem',
      'Người chỉnh sửa (Editor) cho bất kỳ ai có đường liên kết',
      'Công khai mật khẩu tài khoản Drive của nhóm cho cả lớp đăng nhập',
      'Gửi quyền Chủ sở hữu (Owner) cho tất cả mọi người',
    ],
    correctOption:
      'Người xem (Viewer) — chỉ cho phép xem, giới hạn trong danh sách lớp hoặc đường link chỉ xem',
    hint: 'Áp dụng nguyên tắc "quyền tối thiểu" (Least Privilege) khi chia sẻ tài liệu.',
    explanation:
      'Cấp quyền Người xem (Viewer) vừa đảm bảo minh bạch chia sẻ tri thức vừa bảo vệ nguyên vẹn sản phẩm của nhóm.',
  },
  {
    id: 'ex-l5-2.2-b',
    competencyId: '2.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'classify',
    contextBadge: 'L5 · Ranh giới chia sẻ',
    prompt: 'Phân loại nội dung "Nên chia sẻ cho cộng đồng học tập" và "Không được tự ý chia sẻ":',
    categoryLabels: { safe: 'Nên chia sẻ có kiểm chứng', risk: 'Không tự ý chia sẻ' },
    classifyItems: [
      { id: 'c1', text: 'Sơ đồ tư duy môn Khoa học tự làm có ghi nguồn sách giáo khoa', category: 'safe' },
      { id: 'c2', text: 'Bảng điểm và số điện thoại phụ huynh của các bạn trong lớp', category: 'risk' },
      { id: 'c3', text: 'Ảnh chụp trộm bạn đang ngủ gật trong lớp để trêu đùa lên mạng', category: 'risk' },
      { id: 'c4', text: 'Hướng dẫn cách phòng tránh link lừa đảo từ nguồn Cục An toàn Thông tin', category: 'safe' },
    ],
    hint: 'Tuyệt đối không phát tán dữ liệu cá nhân hay hình ảnh chưa được bạn đồng ý.',
    explanation:
      'Chia sẻ có trách nhiệm là lan tỏa tri thức hữu ích và tuyệt đối tôn trọng quyền riêng tư, nhân phẩm của người khác.',
  },
  {
    id: 'ex-l5-2.3-a',
    competencyId: '2.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Trách nhiệm công dân số',
    prompt:
      'Trên diễn đàn học sinh có một bình luận xúc phạm ngoại hình của một bạn mới chuyển trường, nhiều tài khoản hùa theo. Với vai trò Thủ lĩnh Số, em hành động thế nào?',
    options: [
      'Chụp bằng chứng, báo cáo (Report) bình luận vi phạm, nhắn tin động viên bạn và báo giáo viên/người lớn hỗ trợ',
      'Chửi lại thật gay gắt các tài khoản kia để bênh bạn ngay trên phần bình luận',
      'Lờ đi vì chuyện trên mạng không liên quan tới mình',
      'Bấm thả "Haha" cho vui rồi thoát ra',
    ],
    correctOption:
      'Chụp bằng chứng, báo cáo (Report) bình luận vi phạm, nhắn tin động viên bạn và báo giáo viên/người lớn hỗ trợ',
    hint: 'Người chứng kiến tích cực (Upstander) biết bảo vệ nạn nhân, lưu chứng cứ và dùng công cụ báo cáo văn minh thay vì đổ dầu vào lửa.',
    explanation:
      'Hành động văn minh, lưu bằng chứng và báo cáo kịp thời giúp chấm dứt bắt nạt trực tuyến mà không leo thang xung đột.',
  },
  {
    id: 'ex-l5-2.3-b',
    competencyId: '2.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Dịch vụ công & cộng đồng số',
    prompt: 'Đánh giá nhận định về tham gia cộng đồng số tích cực:',
    statement:
      'Học sinh có thể vận dụng công nghệ số để tham gia chiến dịch xanh, phản ánh điểm rác thải tự phát qua ứng dụng đô thị thông minh hoặc lan tỏa dự án đọc sách của trường.',
    isTrue: true,
    hint: 'Công dân số không chỉ tránh rủi ro mà còn chủ động đóng góp tích cực cho xã hội.',
    explanation:
      'Chính xác! Dùng nền tảng số phục vụ cộng đồng là biểu hiện cao của năng lực Trách nhiệm Công dân số.',
  },
  {
    id: 'ex-l5-2.4-a',
    competencyId: '2.4',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'order_steps',
    contextBadge: 'L5 · Điều phối dự án nhóm số',
    prompt: 'Sắp xếp quy trình điều phối nhóm 5 bạn làm dự án trực tuyến trong 1 tuần:',
    steps: [
      'Thống nhất mục tiêu, chia đầu việc rõ người phụ trách và hạn chót trên bảng công việc chung',
      'Mỗi thành viên cập nhật tiến độ trên tài liệu đám mây dùng chung (không gửi file rời rạc)',
      'Họp ngắn giữa tuần rà soát chéo, góp ý bằng tính năng Nhận xét và hỗ trợ phần bị chậm',
      'Tổng duyệt sản phẩm, kiểm tra nguồn trích dẫn và lưu phiên bản nộp bài cuối cùng',
    ],
    hint: 'Lập kế hoạch -> Thực thi minh bạch -> Rà soát giữa chặng -> Hoàn thiện & chốt bản cuối.',
    explanation:
      'Hợp tác số bài bản loại bỏ tình trạng "nước đến chân mới nhảy" hoặc làm đè bài của nhau.',
  },
  {
    id: 'ex-l5-2.4-b',
    competencyId: '2.4',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Xử lý xung đột phiên bản',
    prompt:
      'Trong lúc làm bài trên Google Docs, một bạn vô tình xóa mất 2 trang nội dung quan trọng của cả nhóm. Em xử lý nhanh nhất bằng cách nào?',
    options: [
      'Mở Lịch sử phiên bản (Version History) để khôi phục lại bản ngay trước lúc bị xóa',
      'Yêu cầu bạn đó tự gõ lại toàn bộ 2 trang từ đầu ngay lập tức',
      'Xóa luôn tệp tài liệu và tạo tệp mới làm lại',
      'Đổ lỗi cho nhau trong nhóm chat đến hết giờ',
    ],
    correctOption:
      'Mở Lịch sử phiên bản (Version History) để khôi phục lại bản ngay trước lúc bị xóa',
    hint: 'Các công cụ cộng tác đám mây luôn tự động lưu lại lịch sử chỉnh sửa theo từng phút.',
    explanation:
      'Lịch sử phiên bản (Version History) giúp khôi phục dữ liệu trong vài giây và giữ hòa khí hợp tác nhóm.',
  },
  {
    id: 'ex-l5-2.5-a',
    competencyId: '2.5',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Tranh luận văn minh',
    prompt:
      'Bạn cùng lớp viết quan điểm khác em trong phần bình luận bài thảo luận trực tuyến. Cách phản hồi thể hiện quy tắc ứng xử số (Netiquette) chuẩn mực là gì?',
    options: [
      'Ghi nhận điểm hợp lý của bạn, sau đó trình bày góc nhìn của mình kèm dẫn chứng cụ thể bằng giọng điệu tôn trọng',
      'Chụp màn hình câu trả lời của bạn đăng lên trang cá nhân để mọi người cùng chế giễu',
      'Bình luận "Sai bét rồi, chẳng hiểu gì cả!" bằng chữ in hoa',
      'Rủ bạn thân vào báo cáo khóa tài khoản của bạn đó',
    ],
    correctOption:
      'Ghi nhận điểm hợp lý của bạn, sau đó trình bày góc nhìn của mình kèm dẫn chứng cụ thể bằng giọng điệu tôn trọng',
    hint: 'Tranh luận vào luận điểm và dẫn chứng — tuyệt đối không công kích cá nhân.',
    explanation:
      'Phản biện dựa trên chứng cứ và thái độ tôn trọng giúp tập thể cùng tiến bộ và xây dựng môi trường số lành mạnh.',
  },
  {
    id: 'ex-l5-2.5-b',
    competencyId: '2.5',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Quy tắc ứng xử lớp học trực tuyến',
    prompt: 'Đánh giá hành vi trong buổi học trực tuyến:',
    statement:
      'Ghi hình bài giảng hoặc chụp ảnh khuôn mặt thầy/cô và bạn bè trong phòng học trực tuyến để cắt ghép làm ảnh chế (meme) đăng TikTok là hành vi vi phạm quyền riêng tư và quy tắc ứng xử số.',
    isTrue: true,
    hint: 'Hình ảnh cá nhân của người khác được pháp luật và quy tắc nhà trường bảo vệ.',
    explanation:
      'Đúng! Cắt ghép hình ảnh người khác khi chưa được phép vừa thiếu tôn trọng vừa vi phạm quyền hình ảnh cá nhân.',
  },
  {
    id: 'ex-l5-2.6-a',
    competencyId: '2.6',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Dấu chân số dài hạn',
    prompt:
      'Em phát hiện 2 năm trước mình từng đăng vài bình luận nóng nảy công khai trên một diễn đàn bằng đúng họ tên thật. Để quản lý danh tính số chuyên nghiệp, em nên làm gì?',
    options: [
      'Rà soát định kỳ các tài khoản cũ, xóa/ẩn nội dung không phù hợp và thiết lập quyền riêng tư chặt chẽ hơn',
      'Kệ đó vì bài đăng từ 2 năm trước sẽ không ai tìm thấy',
      'Lập thêm 5 tài khoản giả để bình luận che lấp đi',
      'Đăng thêm bài giải thích tranh cãi lại với người cũ',
    ],
    correctOption:
      'Rà soát định kỳ các tài khoản cũ, xóa/ẩn nội dung không phù hợp và thiết lập quyền riêng tư chặt chẽ hơn',
    hint: 'Kiểm toán dấu chân số (Digital Footprint Audit) định kỳ là thói quen quan trọng của Công dân số trưởng thành.',
    explanation:
      'Dấu chân số tồn tại rất lâu trên công cụ tìm kiếm; chủ động rà soát và giữ hình ảnh tích cực giúp bảo vệ uy tín học tập và tương lai.',
  },
  {
    id: 'ex-l5-2.6-b',
    competencyId: '2.6',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'classify',
    contextBadge: 'L5 · Xây dựng hồ sơ số tích cực',
    prompt: 'Phân loại các hoạt động giúp "Tạo dấu chân số tích cực" và "Gây rủi ro danh tính số":',
    categoryLabels: { safe: 'Dấu chân số tích cực', risk: 'Rủi ro danh tính số' },
    classifyItems: [
      { id: 'c1', text: 'Lưu trữ danh mục dự án STEM, bài thuyết trình và chứng nhận học tập', category: 'safe' },
      { id: 'c2', text: 'Công khai địa chỉ nhà, lịch đi vắng của gia đình và ảnh thẻ học sinh', category: 'risk' },
      { id: 'c3', text: 'Dùng cùng một mật khẩu đơn giản cho mọi mạng xã hội và email trường', category: 'risk' },
      { id: 'c4', text: 'Tách biệt email học tập nghiêm túc với tài khoản giải trí cá nhân', category: 'safe' },
    ],
    hint: 'Hồ sơ số tốt nổi bật thành tích học tập nhưng luôn giữ kín thông tin định danh nhạy cảm.',
    explanation:
      'Quản lý danh tính số thông minh giúp em tỏa sáng năng lực học tập mà vẫn giữ vững lá chắn riêng tư.',
  },

  // ==================== DOMAIN 3: SÁNG TẠO NỘI DUNG (3.1 - 3.4) ====================
  {
    id: 'ex-l5-3.1-a',
    competencyId: '3.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Thiết kế nội dung tiếp cận',
    prompt:
      'Khi thiết kế poster hoặc slide tuyên truyền "An toàn không gian mạng" cho toàn trường (gồm cả các bạn thị lực kém), tiêu chí thiết kế nào quan trọng nhất?',
    options: [
      'Độ tương phản chữ-nền cao, cỡ chữ rõ ràng, bố cục thoáng, có mô tả thay thế (Alt text) cho hình ảnh',
      'Nhồi thật nhiều chữ nhỏ cỡ 10pt và nền hoa văn sặc sỡ cho kín trang',
      'Dùng chữ màu vàng nhạt trên nền trắng cho nhẹ mắt',
      'Chỉ đặt 1 bức ảnh chụp màn hình mờ không có chú thích',
    ],
    correctOption:
      'Độ tương phản chữ-nền cao, cỡ chữ rõ ràng, bố cục thoáng, có mô tả thay thế (Alt text) cho hình ảnh',
    hint: 'Thiết kế tốt phải dễ đọc với mọi người (Accessibility) và truyền tải thông điệp trong 5 giây.',
    explanation:
      'Thiết kế bao trùm (Inclusive Design) đảm bảo mọi người xem đều tiếp nhận thông tin rõ ràng, chính xác.',
  },
  {
    id: 'ex-l5-3.1-b',
    competencyId: '3.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'match_pairs',
    contextBadge: 'L5 · Chọn định dạng truyền thông',
    prompt: 'Ghép mục tiêu truyền thông với định dạng nội dung số hiệu quả nhất:',
    pairs: [
      { id: 'p1', left: 'Tóm tắt 5 bước phòng tránh lừa đảo dễ nhớ dán ở lớp', right: 'Infographic / Poster trực quan' },
      { id: 'p2', left: 'Trình bày số liệu khảo sát 200 học sinh kèm biểu đồ so sánh', right: 'Báo cáo trực quan hóa dữ liệu (Chart/Dashboard)' },
      { id: 'p3', left: 'Hướng dẫn thực hành bật 2FA từng thao tác trên điện thoại', right: 'Video quay màn hình ngắn kèm phụ đề rõ ràng' },
    ],
    hint: 'Mỗi định dạng (hình tĩnh, biểu đồ, video hướng dẫn) có thế mạnh riêng theo mục tiêu người xem.',
    explanation:
      'Chọn đúng định dạng giúp sản phẩm số tăng gấp đôi hiệu quả truyền đạt thông điệp.',
  },
  {
    id: 'ex-l5-3.2-a',
    competencyId: '3.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Tích hợp đa nguồn trung thực',
    prompt:
      'Em muốn tổng hợp dữ liệu từ 3 bài báo khoa học khác nhau để tạo video thuyết minh mới của riêng nhóm. Cách làm nào đúng chuẩn tích hợp & tái tạo nội dung?',
    options: [
      'Đọc hiểu, đối chiếu số liệu, tự viết kịch bản theo ngôn ngữ của nhóm và ghi rõ danh mục nguồn tham khảo ở cuối video',
      'Sao chép nguyên văn đoạn mở bài của báo 1, thân bài của báo 2 và không cần ghi nguồn',
      'Tải video của kênh khác, che logo của họ đi rồi lồng tiếng lại',
      'Dùng công cụ dịch tự động từ tiếng Anh sang tiếng Việt rồi nhận là tự viết 100%',
    ],
    correctOption:
      'Đọc hiểu, đối chiếu số liệu, tự viết kịch bản theo ngôn ngữ của nhóm và ghi rõ danh mục nguồn tham khảo ở cuối video',
    hint: 'Tái tạo sáng tạo = chuyển hóa bằng tư duy riêng + minh bạch trích dẫn nguồn gốc.',
    explanation:
      'Tích hợp tri thức đúng cách tôn trọng tác giả gốc và tạo ra giá trị học thuật thực sự của riêng người học.',
  },
  {
    id: 'ex-l5-3.2-b',
    competencyId: '3.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Biến đổi dữ liệu trung thực',
    prompt: 'Đánh giá đạo đức khi biên tập biểu đồ số liệu:',
    statement:
      'Cố tình cắt trục tung của biểu đồ để phóng đại chênh lệch nhỏ nhằm làm bài thuyết trình trông "ấn tượng hơn" là hành vi gây hiểu lầm dữ liệu và không nên làm.',
    isTrue: true,
    hint: 'Biểu đồ cần phản ánh trung thực tỷ lệ thực tế của dữ liệu.',
    explanation:
      'Chính xác! Trực quan hóa dữ liệu phải trung thực về thang đo, đơn vị và phạm vi mẫu.',
  },
  {
    id: 'ex-l5-3.3-a',
    competencyId: '3.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'match_pairs',
    contextBadge: 'L5 · Giải mã giấy phép Creative Commons',
    prompt: 'Ghép từng ký hiệu giấy phép Creative Commons (CC) với ý nghĩa chính xác:',
    pairs: [
      { id: 'p1', left: 'CC BY (Ghi công)', right: 'Được dùng, chỉnh sửa, chia sẻ miễn là ghi rõ tên tác giả gốc' },
      { id: 'p2', left: 'CC BY-NC (Phi thương mại)', right: 'Chỉ được dùng cho mục đích học tập/phi lợi nhuận và phải ghi công' },
      { id: 'p3', left: 'CC BY-ND (Không phái sinh)', right: 'Được chia sẻ nguyên bản có ghi công, không được cắt ghép sửa đổi' },
    ],
    hint: 'BY = Attribution (Ghi công), NC = NonCommercial (Phi thương mại), ND = NoDerivatives (Không sửa đổi).',
    explanation:
      'Hiểu rõ giấy phép Creative Commons giúp học sinh khai thác kho học liệu mở hợp pháp và tự tin chia sẻ sản phẩm của mình.',
  },
  {
    id: 'ex-l5-3.3-b',
    competencyId: '3.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Bản quyền âm nhạc & hình ảnh',
    prompt:
      'Nhóm em làm video dự thi cấp thành phố và cần nhạc nền. Nguồn nào an toàn về mặt bản quyền nhất?',
    options: [
      'Thư viện âm thanh miễn phí bản quyền (như YouTube Audio Library / CC0 / CC BY có ghi công đầy đủ)',
      'Tải bài hát hit nổi tiếng đang đứng top bảng xếp hạng mà không xin phép',
      'Cắt đoạn nhạc 30 giây từ phim chiếu rạp vì nghĩ dưới 1 phút là không vi phạm',
      'Tải nhạc từ website lậu ghi "không bản quyền" mà không rõ giấy phép',
    ],
    correctOption:
      'Thư viện âm thanh miễn phí bản quyền (như YouTube Audio Library / CC0 / CC BY có ghi công đầy đủ)',
    hint: 'Không có quy tắc "dưới 30 giây thì miễn bản quyền" — luôn kiểm tra giấy phép chính thức.',
    explanation:
      'Sử dụng kho âm thanh có giấy phép mở rõ ràng (CC0/CC BY) giúp video dự thi không bị gỡ bỏ hay phạm quy.',
  },
  {
    id: 'ex-l5-3.4-a',
    competencyId: '3.4',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'order_steps',
    contextBadge: 'L5 · Tư duy thuật toán & gỡ lỗi',
    prompt: 'Sắp xếp quy trình lập trình và gỡ lỗi (debugging) một ứng dụng tính điểm rèn luyện lớp:',
    steps: [
      'Phân rã bài toán thành đầu vào (Input), quy tắc xử lý và đầu ra (Output)',
      'Viết mã theo từng hàm nhỏ rõ chức năng thay vì gộp chung một khối khổng lồ',
      'Kiểm thử cả trường hợp bình thường và trường hợp biên (điểm 0, điểm âm, dữ liệu rỗng)',
      'Đọc thông báo lỗi, khoanh vùng nguyên nhân gốc và kiểm thử lại sau khi sửa',
    ],
    hint: 'Phân tích -> Chia nhỏ -> Kiểm thử biên -> Gỡ lỗi & xác minh lại.',
    explanation:
      'Tư duy phân rã và kiểm thử trường hợp biên là nền tảng của lập trình bền vững, ít lỗi.',
  },
  {
    id: 'ex-l5-3.4-b',
    competencyId: '3.4',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Logic điều kiện trong mã',
    prompt:
      'Trong chương trình phân loại học lực, bạn viết: nếu điểm >= 5 thì "Đạt", ngược lại nếu điểm >= 8 thì "Giỏi". Khi nhập điểm 9, chương trình in ra "Đạt" thay vì "Giỏi". Nguyên nhân là gì?',
    options: [
      'Sai thứ tự nhánh điều kiện — điều kiện >= 5 đã thỏa mãn trước nên nhánh >= 8 không bao giờ chạy tới',
      'Máy tính bị lỗi cộng trừ số thập phân',
      'Do chưa đặt màu chữ cho kết quả "Giỏi"',
      'Do số 9 nhỏ hơn số 5 trong lập trình',
    ],
    correctOption:
      'Sai thứ tự nhánh điều kiện — điều kiện >= 5 đã thỏa mãn trước nên nhánh >= 8 không bao giờ chạy tới',
    hint: 'Trong chuỗi if / else if, máy tính dừng ở điều kiện đầu tiên đúng!',
    explanation:
      'Cần kiểm tra ngưỡng chặt nhất trước (>= 8 rồi mới đến >= 5) để logic rẽ nhánh hoạt động chính xác.',
  },

  // ==================== DOMAIN 4: AN TOÀN (4.1 - 4.4) ====================
  {
    id: 'ex-l5-4.1-a',
    competencyId: '4.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Phòng thủ thiết bị đa lớp',
    prompt:
      'Em nhận được email giả mạo "Cảnh báo tài khoản học tập sắp bị khóa trong 1 giờ" kèm file đính kèm `KichHoatLai.exe` và đường link `hoc-tap-xacminh.xyz`. Em làm gì?',
    options: [
      'Tuyệt đối không bấm link, không tải tệp .exe; đánh dấu lừa đảo (Phishing) và kiểm tra trực tiếp trên trang chính thức',
      'Tải file .exe về chạy thử xem có thật không rồi mới xóa',
      'Bấm vào link và nhập mật khẩu phụ để kiểm tra',
      'Chuyển tiếp email đó cho cả lớp cùng bấm xem thử',
    ],
    correctOption:
      'Tuyệt đối không bấm link, không tải tệp .exe; đánh dấu lừa đảo (Phishing) và kiểm tra trực tiếp trên trang chính thức',
    hint: 'Email tạo cảm giác khẩn cấp + tên miền lạ + tệp thực thi .exe là bộ ba kinh điển của tấn công lừa đảo/mã độc.',
    explanation:
      'Không bao giờ chạy tệp .exe lạ hay nhập mật khẩu qua link trong email; hãy tự gõ địa chỉ trang chính thức.',
  },
  {
    id: 'ex-l5-4.1-b',
    competencyId: '4.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'classify',
    contextBadge: 'L5 · Kiểm toán bảo mật thiết bị',
    prompt: 'Phân loại các thói quen sau thành "Bảo vệ thiết bị vững chắc" và "Lỗ hổng bảo mật nguy hiểm":',
    categoryLabels: { safe: 'Bảo vệ thiết bị tốt', risk: 'Lỗ hổng nguy hiểm' },
    classifyItems: [
      { id: 'c1', text: 'Bật cập nhật bảo mật tự động cho hệ điều hành và trình duyệt', category: 'safe' },
      { id: 'c2', text: 'Cài phần mềm bẻ khóa (crack) và tắt tường lửa/diệt virus để chạy được', category: 'risk' },
      { id: 'c3', text: 'Dùng ứng dụng xác thực 2 lớp (Authenticator/Passkey) cho tài khoản chính', category: 'safe' },
      { id: 'c4', text: 'Đăng nhập tài khoản Gmail trên máy tính quán net rồi quên đăng xuất', category: 'risk' },
    ],
    hint: 'Phần mềm bẻ khóa thường ẩn chứa mã độc đánh cắp mật khẩu và mã hóa dữ liệu.',
    explanation:
      'Giữ phần mềm sạch, cập nhật bản vá và bật 2FA là 3 trụ cột bảo vệ thiết bị hiện đại.',
  },
  {
    id: 'ex-l5-4.2-a',
    competencyId: '4.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Kiểm soát quyền ứng dụng',
    prompt:
      'Một ứng dụng "Đèn pin & Máy tính bỏ túi" miễn phí khi cài đặt lại yêu cầu cấp quyền truy cập Danh bạ, Vị trí GPS liên tục và Micro. Em nên làm gì?',
    options: [
      'Từ chối cài đặt hoặc thu hồi các quyền vô lý vì ứng dụng đèn pin không cần danh bạ, GPS hay micro',
      'Bấm "Cho phép tất cả" thật nhanh để dùng cho tiện',
      'Cấp quyền Micro thôi còn Danh bạ cũng cho luôn cho đỡ hỏi lại',
      'Đăng nhập tài khoản ngân hàng vào ứng dụng để mở khóa bản Pro',
    ],
    correctOption:
      'Từ chối cài đặt hoặc thu hồi các quyền vô lý vì ứng dụng đèn pin không cần danh bạ, GPS hay micro',
    hint: 'Luôn đối chiếu quyền ứng dụng đòi hỏi với chức năng thực sự của nó.',
    explanation:
      'Ứng dụng đòi quyền vượt quá chức năng là dấu hiệu thu thập dữ liệu cá nhân trái phép hoặc phần mềm gián điệp.',
  },
  {
    id: 'ex-l5-4.2-b',
    competencyId: '4.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Dữ liệu sinh trắc & định danh',
    prompt: 'Đánh giá mức độ an toàn của ảnh chụp giấy tờ tùy thân:',
    statement:
      'Ảnh chụp Căn cước công dân (CCCD), thẻ bảo hiểm hoặc mã QR ngân hàng tuyệt đối không nên đăng lên mạng xã hội hay gửi cho người lạ vì có thể bị lợi dụng đánh cắp danh tính.',
    isTrue: true,
    hint: 'Giấy tờ định danh chứa nhiều dữ liệu nhạy cảm không thể "đổi mật khẩu" được.',
    explanation:
      'Chính xác! Lộ thông tin CCCD và giấy tờ định danh có thể dẫn đến lừa đảo vay nợ, giả mạo SIM và chiếm đoạt tài khoản.',
  },
  {
    id: 'ex-l5-4.3-a',
    competencyId: '4.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Sức khỏe & cân bằng số',
    prompt:
      'Em nhận thấy mình thường lướt video ngắn tới 1 giờ sáng dẫn đến mệt mỏi, khó tập trung học buổi sáng. Giải pháp tự điều chỉnh bền vững nhất là gì?',
    options: [
      'Đặt giới hạn thời gian ứng dụng, bật chế độ Ngủ (Bedtime/Grayscale) từ 22h và để điện thoại xa giường ngủ',
      'Cố gắng tự nhủ trong đầu nhưng vẫn để điện thoại ngay sát gối và mở thông báo',
      'Uống nước tăng lực thức trắng đêm rồi ngủ bù trên lớp',
      'Chuyển từ xem điện thoại sang xem máy tính bảng đến 1 giờ sáng',
    ],
    correctOption:
      'Đặt giới hạn thời gian ứng dụng, bật chế độ Ngủ (Bedtime/Grayscale) từ 22h và để điện thoại xa giường ngủ',
    hint: 'Thiết kế môi trường số lành mạnh (tắt thông báo, đặt giới hạn, tách khỏi giường ngủ) hiệu quả hơn chỉ dựa vào ý chí.',
    explanation:
      'Chủ động thiết lập ranh giới công nghệ bảo vệ giấc ngủ, thị lực và sức khỏe tinh thần của học sinh.',
  },
  {
    id: 'ex-l5-4.3-b',
    competencyId: '4.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Quy tắc 20-20-20 & tư thế',
    prompt: 'Đánh giá thói quen bảo vệ mắt khi học trực tuyến:',
    statement:
      'Áp dụng quy tắc 20-20-20 (cứ 20 phút nhìn xa khoảng 6 mét trong ít nhất 20 giây) kết hợp ngồi thẳng lưng và ánh sáng đầy đủ giúp giảm mỏi mắt và cận thị học đường.',
    isTrue: true,
    hint: 'Đây là khuyến nghị y khoa phổ biến cho người học trên màn hình.',
    explanation:
      'Đúng! Cho mắt nghỉ điều tiết đều đặn giúp học hiệu quả và bảo vệ thị lực lâu dài.',
  },
  {
    id: 'ex-l5-4.4-a',
    competencyId: '4.4',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Công nghệ xanh & rác điện tử',
    prompt:
      'Gia đình em có một chiếc điện thoại cũ bị phồng pin và bộ sạc hỏng. Cách xử lý đúng trách nhiệm môi trường nhất là gì?',
    options: [
      'Đưa tới điểm thu gom rác thải điện tử (e-waste) hoặc cửa hàng thu hồi pin cũ để tái chế an toàn',
      'Vứt chung vào thùng rác sinh hoạt hằng ngày cho gọn',
      'Đem đốt hoặc đập vỡ pin để xem bên trong có gì',
      'Ném xuống ao hồ gần nhà',
    ],
    correctOption:
      'Đưa tới điểm thu gom rác thải điện tử (e-waste) hoặc cửa hàng thu hồi pin cũ để tái chế an toàn',
    hint: 'Pin lithium phồng rất dễ cháy nổ và chứa kim loại nặng gây ô nhiễm đất, nước.',
    explanation:
      'Phân loại và giao rác thải điện tử đúng điểm thu gom giúp thu hồi vật liệu quý và bảo vệ môi trường sống.',
  },
  {
    id: 'ex-l5-4.4-b',
    competencyId: '4.4',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'classify',
    contextBadge: 'L5 · Giảm dấu chân carbon số',
    prompt: 'Phân loại các hành động giúp "Tiết kiệm năng lượng / Bảo vệ môi trường số" và "Lãng phí tài nguyên":',
    categoryLabels: { safe: 'Thân thiện môi trường số', risk: 'Lãng phí năng lượng & rác số' },
    classifyItems: [
      { id: 'c1', text: 'Dọn dẹp tệp trùng lặp trên đám mây và tắt máy tính bảng sau tiết học', category: 'safe' },
      { id: 'c2', text: 'Thay điện thoại mới mỗi năm dù máy cũ vẫn hoạt động tốt', category: 'risk' },
      { id: 'c3', text: 'Chuyển sang bài tập số gọn nhẹ thay vì in hàng trăm tờ giấy nháp dùng một lần', category: 'safe' },
      { id: 'c4', text: 'Bật phát video 4K nền liên tục cả đêm dù không xem', category: 'risk' },
    ],
    hint: 'Máy chủ đám mây và sản xuất thiết bị điện tử tiêu thụ rất nhiều điện năng và tài nguyên hiếm.',
    explanation:
      'Kéo dài vòng đời thiết bị và tối ưu lưu trữ giúp giảm đáng kể dấu chân carbon số.',
  },

  // ==================== DOMAIN 5: GIẢI QUYẾT VẤN ĐỀ (5.1 - 5.4) ====================
  {
    id: 'ex-l5-5.1-a',
    competencyId: '5.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'order_steps',
    contextBadge: 'L5 · Chẩn đoán sự cố Wi-Fi lớp học',
    prompt:
      'Trong tiết thực hành, máy tính bảng nhóm em bỗng không tải được trang học tập trong khi các nhóm khác vẫn dùng bình thường. Sắp xếp các bước xử lý sự cố khoa học:',
    steps: [
      'Kiểm tra xem máy có đang bật Chế độ máy bay hoặc mất kết nối Wi-Fi lớp học hay không',
      'Thử tắt/bật lại Wi-Fi hoặc tải lại trang (Refresh) mà không đóng mất dữ liệu đang nhập',
      'Kiểm tra bộ nhớ tạm/hàng đợi ngoại tuyến của ứng dụng để chắc chắn bài làm đã được lưu tạm',
      'Nếu vẫn lỗi kết nối riêng máy đó, báo giáo viên đổi kênh Wi-Fi hoặc ghi nhận tình trạng thiết bị',
    ],
    hint: 'Luôn kiểm tra lớp kết nối cơ bản trên máy trước, giữ an toàn dữ liệu đang làm rồi mới báo hỗ trợ kỹ thuật.',
    explanation:
      'Khoanh vùng sự cố theo từng lớp (thiết bị -> mạng -> ứng dụng) giúp xử lý nhanh mà không làm mất bài làm.',
  },
  {
    id: 'ex-l5-5.1-b',
    competencyId: '5.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Khắc phục lỗi trình chiếu',
    prompt:
      'Trước giờ thuyết trình 3 phút, nhóm cắm máy tính vào máy chiếu nhưng màn hình máy chiếu đen xì không hiện hình. Cách xử lý nhanh và đúng kỹ thuật là gì?',
    options: [
      'Kiểm tra đầu cáp HDMI/nguồn máy chiếu và bấm phím tắt chuyển chế độ hiển thị (Windows + P -> Nhân bản / Mở rộng)',
      'Đập mạnh vào máy chiếu xem có lên hình không',
      'Xóa bài PowerPoint đi tải lại từ đầu',
      'Bỏ thuyết trình luôn vì nghĩ máy tính đã hỏng hoàn toàn',
    ],
    correctOption:
      'Kiểm tra đầu cáp HDMI/nguồn máy chiếu và bấm phím tắt chuyển chế độ hiển thị (Windows + P -> Nhân bản / Mở rộng)',
    hint: '80% lỗi máy chiếu lớp học đến từ cổng tín hiệu (Source/HDMI) hoặc chế độ xuất màn hình (Win + P).',
    explanation:
      'Nắm vững kiểm tra kết nối vật lý và chế độ xuất hình giúp xử lý sự cố lớp học tự tin trong vài chục giây.',
  },
  {
    id: 'ex-l5-5.2-a',
    competencyId: '5.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'match_pairs',
    contextBadge: 'L5 · Chọn đúng công cụ số',
    prompt: 'Ghép mỗi bài toán học tập với nhóm công cụ số phù hợp nhất:',
    pairs: [
      { id: 'p1', left: 'Thu thập ý kiến khảo sát 150 học sinh và tự động vẽ biểu đồ', right: 'Biểu mẫu trực tuyến + Bảng tính (Forms & Sheets)' },
      { id: 'p2', left: 'Vẽ sơ đồ quy trình và lập kế hoạch trực quan cho CLB', right: 'Công cụ sơ đồ tư duy / Bảng trắng số' },
      { id: 'p3', left: 'Mô phỏng thí nghiệm mạch điện an toàn trước khi lắp thật', right: 'Phần mềm mô phỏng STEM tương tác' },
    ],
    hint: 'Công cụ tốt nhất là công cụ khớp đúng nhu cầu dữ liệu, cộng tác và mục tiêu sản phẩm.',
    explanation:
      'Chọn đúng công cụ giúp giảm thao tác thủ công và nâng cao chất lượng học tập STEM.',
  },
  {
    id: 'ex-l5-5.2-b',
    competencyId: '5.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Đánh giá công cụ học tập',
    prompt: 'Đánh giá tiêu chí chọn ứng dụng học tập mới:',
    statement:
      'Trước khi dùng một công cụ web mới cho dự án nhóm, cần kiểm tra xem nó có hoạt động ổn trên máy tính bảng lớp học, xuất được định dạng chuẩn và không ép chia sẻ dữ liệu cá nhân nhạy cảm hay không.',
    isTrue: true,
    hint: 'Tính tương thích, khả năng xuất file và quyền riêng tư là 3 tiêu chí vàng.',
    explanation:
      'Chính xác! Đánh giá công cụ trước khi triển khai giúp cả nhóm tránh bị "khóa chặt" dữ liệu ở phút cuối.',
  },
  {
    id: 'ex-l5-5.3-a',
    competencyId: '5.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Sáng tạo giải pháp số học đường',
    prompt:
      'Thư viện trường có nhiều sách hay nhưng học sinh ngại tìm kiếm vì sổ ghi chép giấy khó tra cứu. Ý tưởng vận dụng công nghệ sáng tạo và khả thi nhất là gì?',
    options: [
      'Xây dựng danh mục tra cứu số gắn mã QR trên từng kệ sách, cho phép lọc theo môn học và xem tóm tắt ngắn',
      'Đề xuất trường mua ngay siêu máy tính trị giá hàng tỷ đồng',
      'Khóa thư viện lại không cho mượn sách giấy nữa',
      'Chụp ảnh từng trang của tất cả sách trong thư viện đăng công khai lên mạng xã hội',
    ],
    correctOption:
      'Xây dựng danh mục tra cứu số gắn mã QR trên từng kệ sách, cho phép lọc theo môn học và xem tóm tắt ngắn',
    hint: 'Giải pháp sáng tạo hiệu quả cần thiết thực, tôn trọng bản quyền và giải quyết đúng nỗi đau người dùng.',
    explanation:
      'Danh mục số + mã QR vừa chi phí thấp, vừa đúng luật bản quyền và giúp học sinh tra cứu sách chỉ trong vài giây.',
  },
  {
    id: 'ex-l5-5.3-b',
    competencyId: '5.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Tự động hóa công việc lặp lại',
    prompt: 'Đánh giá giá trị của tư duy tự động hóa:',
    statement:
      'Sử dụng công thức bảng tính (SUM, AVERAGE, COUNTIF) để tổng hợp điểm thi đua 10 tổ thay vì cộng tay từng dòng giúp giảm sai sót và tiết kiệm thời gian mỗi tuần.',
    isTrue: true,
    hint: 'Công nghệ phát huy sức mạnh nhất khi giải phóng con người khỏi các phép tính lặp lại dễ nhầm lẫn.',
    explanation:
      'Đúng! Biết ứng dụng công thức bảng tính và tự động hóa nhỏ là biểu hiện rõ nét của sử dụng công nghệ sáng tạo.',
  },
  {
    id: 'ex-l5-5.4-a',
    competencyId: '5.4',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Tự nhận diện lỗ hổng năng lực',
    prompt:
      'Nhìn bảng 24 năng lực số của bản thân, em thấy Miền 1 và Miền 2 đã đạt 95% nhưng Miền 3 (Bản quyền & Lập trình) mới đạt 50%. Kế hoạch tự học thông minh nhất là gì?',
    options: [
      'Ưu tiên chọn chế độ Luyện chuyên sâu các năng lực 3.3, 3.4 kết hợp Thử thách hằng ngày để vá đúng lỗ hổng',
      'Chỉ làm đi làm lại Miền 1 và Miền 2 vì làm dễ và quen tay',
      'Bỏ qua Miền 3 vì nghĩ không cần thiết',
      'Nhờ bạn khác đăng nhập hộ để làm giúp Miền 3',
    ],
    correctOption:
      'Ưu tiên chọn chế độ Luyện chuyên sâu các năng lực 3.3, 3.4 kết hợp Thử thách hằng ngày để vá đúng lỗ hổng',
    hint: 'Học tập tự chủ bắt đầu từ việc nhìn thẳng vào điểm yếu trên bản đồ năng lực và rèn luyện có chủ đích.',
    explanation:
      'Tập trung cải thiện đúng vùng kỹ năng còn yếu giúp em phát triển cân bằng cả 6 miền năng lực số.',
  },
  {
    id: 'ex-l5-5.4-b',
    competencyId: '5.4',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'order_steps',
    contextBadge: 'L5 · Vòng lặp học tập suốt đời',
    prompt: 'Sắp xếp chu trình tự nâng cấp kỹ năng số bền vững mỗi tuần:',
    steps: [
      'Kiểm tra bản đồ 24 năng lực để xác định 1–2 kỹ năng cần cải thiện nhất',
      'Đặt mục tiêu nhỏ hằng ngày (10–15 phút thực hành chủ động, không dồn 1 ngày)',
      'Áp dụng ngay kỹ năng vừa học vào bài tập thực tế trên lớp hoặc dự án nhóm',
      'Đánh giá lại độ chính xác, ghi nhận tiến bộ và chọn mục tiêu cao hơn',
    ],
    hint: 'Chẩn đoán -> Luyện đều mỗi ngày -> Ứng dụng thực tế -> Phản tư & nâng cấp.',
    explanation:
      'Học đều đặn theo chu trình phản tư tạo ra năng lực thật bền vững chứ không phải học vẹt ngắn hạn.',
  },

  // ==================== DOMAIN 6: ỨNG DỤNG AI (6.1 - 6.3) ====================
  {
    id: 'ex-l5-6.1-a',
    competencyId: '6.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Hiểu cơ chế ảo giác AI',
    prompt:
      'Em hỏi một chatbot AI về "năm thành lập và danh sách hiệu trưởng qua các thời kỳ của trường THCS em". AI trả lời rất trôi chảy kèm 5 cái tên nhưng khi kiểm tra lại thì sai hoàn toàn. Hiện tượng này gọi là gì và vì sao xảy ra?',
    options: [
      'Ảo giác AI (AI Hallucination) — vì mô hình dự đoán chuỗi từ có xác suất cao chứ không tự hiểu sự thật nếu thiếu dữ liệu gốc',
      'AI cố tình nói dối để trêu học sinh',
      'Do máy tính bảng bị yếu pin nên chữ bị đổi tên',
      'Do AI luôn đúng 100%, chắc sổ truyền thống của trường ghi nhầm',
    ],
    correctOption:
      'Ảo giác AI (AI Hallucination) — vì mô hình dự đoán chuỗi từ có xác suất cao chứ không tự hiểu sự thật nếu thiếu dữ liệu gốc',
    hint: 'Mô hình ngôn ngữ lớn (LLM) sinh văn bản dựa trên xác suất thống kê nên có thể "bịa" chi tiết rất tự tin.',
    explanation:
      'Hiểu rõ bản chất xác suất và ảo giác AI giúp em luôn kiểm chứng thông tin quan trọng bằng nguồn chính thống.',
  },
  {
    id: 'ex-l5-6.1-b',
    competencyId: '6.1',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'true_false',
    contextBadge: 'L5 · Thiên kiến dữ liệu AI',
    prompt: 'Đánh giá nhận định về dữ liệu huấn luyện AI:',
    statement:
      'Nếu dữ liệu huấn luyện ban đầu bị thiếu đa dạng hoặc mang định kiến, hệ thống AI tạo ra cũng có thể lặp lại và khuếch đại thiên kiến đó (AI Bias).',
    isTrue: true,
    hint: 'Chất lượng đầu ra của AI phụ thuộc trực tiếp vào chất lượng và tính công bằng của dữ liệu đầu vào.',
    explanation:
      'Chính xác! Nhận diện thiên kiến dữ liệu (AI Bias) là kiến thức cốt lõi của năng lực Hiểu biết về AI.',
  },
  {
    id: 'ex-l5-6.2-a',
    competencyId: '6.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'classify',
    contextBadge: 'L5 · Dùng AI có đạo đức trong học tập',
    prompt: 'Phân loại cách dùng AI thành "Học tập trung thực với AI" và "Lạm dụng / Vi phạm đạo đức AI":',
    categoryLabels: { safe: 'Dùng AI trung thực & có ích', risk: 'Lạm dụng / Vi phạm đạo đức' },
    classifyItems: [
      { id: 'c1', text: 'Nhờ AI gợi ý dàn ý, đặt câu hỏi phản biện rồi tự viết bài và ghi chú rõ phần hỗ trợ', category: 'safe' },
      { id: 'c2', text: 'Bắt AI viết trọn bài văn rồi chép nguyên văn nộp lấy điểm cá nhân', category: 'risk' },
      { id: 'c3', text: 'Dùng AI ghép mặt bạn cùng lớp vào video chế nhạo để đăng mạng', category: 'risk' },
      { id: 'c4', text: 'Nhờ AI giải thích từng bước một bài toán khó rồi tự làm bài tương tự không nhìn gợi ý', category: 'safe' },
    ],
    hint: 'AI là gia sư hỗ trợ tư duy — không phải công cụ gian lận hay gây tổn hại cho người khác.',
    explanation:
      'Sử dụng AI có đạo đức giúp em giỏi lên thật sự, minh bạch học thuật và tôn trọng phẩm giá con người.',
  },
  {
    id: 'ex-l5-6.2-b',
    competencyId: '6.2',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Bảo mật dữ liệu khi chat AI',
    prompt:
      'Em muốn nhờ công cụ AI trực tuyến sửa lỗi chính tả cho một bài viết về dự án của lớp. Trước khi dán văn bản vào khung chat AI, em cần kiểm tra điều gì?',
    options: [
      'Xóa sạch thông tin nhạy cảm (số điện thoại, địa chỉ nhà, ảnh thẻ, email riêng của thầy cô và bạn bè) trước khi gửi',
      'Gửi kèm toàn bộ danh sách trích ngang của cả lớp để AI hiểu bối cảnh kỹ hơn',
      'Nhập luôn mật khẩu tài khoản lớp để AI tự đăng nhập tải bài',
      'Không cần quan tâm vì mọi thứ nhập vào AI đều biến mất ngay lập tức',
    ],
    correctOption:
      'Xóa sạch thông tin nhạy cảm (số điện thoại, địa chỉ nhà, ảnh thẻ, email riêng của thầy cô và bạn bè) trước khi gửi',
    hint: 'Nội dung nhập vào công cụ AI công cộng có thể được lưu nhật ký hoặc dùng cải thiện mô hình.',
    explanation:
      'Ẩn danh hóa dữ liệu cá nhân trước khi tương tác với AI là nguyên tắc an toàn bắt buộc.',
  },
  {
    id: 'ex-l5-6.3-a',
    competencyId: '6.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'scenario_choice',
    contextBadge: 'L5 · Kỹ thuật viết câu lệnh (Prompt) chất lượng',
    prompt:
      'Em muốn AI đóng vai trợ giảng giúp ôn tập môn Lịch sử lớp 7 theo cách hiểu sâu. Câu lệnh (prompt) nào hiệu quả nhất?',
    options: [
      'Hãy đóng vai giáo viên Lịch sử lớp 7, đặt cho em 3 câu hỏi trắc nghiệm ngắn về nhà Trần, chờ em trả lời rồi mới giải thích và không làm bài hộ.',
      'Làm hộ toàn bộ bài tập Lịch sử trang 45 thật nhanh.',
      'Lịch sử hay không?',
      'Viết 10 trang thật dài càng khó hiểu càng tốt.',
    ],
    correctOption:
      'Hãy đóng vai giáo viên Lịch sử lớp 7, đặt cho em 3 câu hỏi trắc nghiệm ngắn về nhà Trần, chờ em trả lời rồi mới giải thích và không làm bài hộ.',
    hint: 'Prompt tốt nêu rõ vai trò, phạm vi kiến thức, định dạng tương tác và giới hạn sư phạm.',
    explanation:
      'Viết prompt có cấu trúc biến AI thành gia sư tương tác giúp rèn tư duy chủ động thay vì chép đáp án thụ động.',
  },
  {
    id: 'ex-l5-6.3-b',
    competencyId: '6.3',
    level: 5,
    tier: 'mastery',
    unlockMinLevel: 4,
    type: 'order_steps',
    contextBadge: 'L5 · Đánh giá đầu ra của công cụ AI',
    prompt: 'Sắp xếp 4 bước đánh giá câu trả lời từ công cụ AI trước khi sử dụng trong dự án học tập:',
    steps: [
      'Đọc kỹ câu trả lời xem có đúng trọng tâm câu hỏi và phù hợp lứa tuổi/môn học không',
      'Kiểm chứng các số liệu, mốc lịch sử và trích dẫn bằng sách giáo khoa hoặc nguồn chính thống',
      'Kiểm tra xem nội dung có thiên kiến, lỗi diễn đạt máy móc hoặc thiếu ngữ cảnh Việt Nam không',
      'Chỉnh sửa lại bằng tư duy riêng của em và ghi rõ vai trò hỗ trợ của AI',
    ],
    hint: 'Rà soát mục tiêu -> Kiểm chứng sự thật -> Soát thiên kiến -> Biên tập bằng giọng văn riêng.',
    explanation:
      'Con người luôn giữ vai trò quyết định cuối cùng (Human-in-the-loop) khi đánh giá mọi sản phẩm do AI hỗ trợ.',
  },
];

const L6_MASTERY_48: AssessmentExercise[] = [
  // ==================== DOMAIN 1: KHAI THÁC DỮ LIỆU (1.1 - 1.3) ====================
  {
    id: 'ex-l6-1.1-a',
    competencyId: '1.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Điều tra dữ liệu đa nguồn',
    prompt:
      'CLB Khoa học trường muốn viết báo cáo về xu hướng đọc sách của học sinh 5 năm qua nhưng mỗi trang mạng đưa một con số khác nhau. Là Đại sứ Công dân Số, em chọn chiến lược nào?',
    options: [
      'Truy về nguồn sơ cấp (niên giám thống kê, báo cáo Bộ/Sở, khảo sát có nêu cỡ mẫu & năm thực hiện) và loại bỏ bài dẫn lại không rõ nguồn',
      'Chọn con số lớn nhất để bài báo cáo trông ấn tượng nhất',
      'Lấy trung bình cộng của 3 bài đăng Facebook bất kỳ',
      'Tự ước lượng con số theo cảm tính của nhóm',
    ],
    correctOption:
      'Truy về nguồn sơ cấp (niên giám thống kê, báo cáo Bộ/Sở, khảo sát có nêu cỡ mẫu & năm thực hiện) và loại bỏ bài dẫn lại không rõ nguồn',
    hint: 'Nguồn sơ cấp (Primary Source) luôn có giá trị chứng cứ cao hơn bài viết dẫn lại qua nhiều tầng.',
    explanation:
      'Truy nguyên nguồn gốc số liệu và kiểm tra phương pháp khảo sát là tiêu chuẩn vàng của năng lực khai thác dữ liệu bậc cao.',
  },
  {
    id: 'ex-l6-1.1-b',
    competencyId: '1.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Bong bóng lọc thuật toán',
    prompt: 'Đánh giá hiểu biết về "Bong bóng lọc" (Filter Bubble) trên mạng:',
    statement:
      'Thuật toán đề xuất có thể khiến hai người tìm cùng một chủ đề nhận được kết quả khác nhau dựa trên lịch sử xem; vì vậy cần chủ động tìm thêm góc nhìn đa chiều và nguồn học thuật độc lập.',
    isTrue: true,
    hint: 'Cá nhân hóa thuật toán tiện lợi nhưng dễ thu hẹp tầm nhìn nếu người dùng không chủ động mở rộng nguồn.',
    explanation:
      'Chính xác! Nhận thức được bong bóng lọc giúp em thoát khỏi thiên kiến xác nhận và tìm kiếm khách quan hơn.',
  },
  {
    id: 'ex-l6-1.2-a',
    competencyId: '1.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'order_steps',
    contextBadge: 'L6 · Phương pháp đọc ngang (Lateral Reading)',
    prompt: 'Sắp xếp các bước áp dụng kỹ thuật "Đọc ngang" (Lateral Reading) của các chuyên gia kiểm chứng tin tức:',
    steps: [
      'Dừng lại không tin vội vào giao diện đẹp mắt của trang web lạ',
      'Mở tab mới tìm kiếm tên tổ chức/tác giả đứng sau trang web đó trên các nguồn độc lập',
      'Kiểm tra xem báo chí chính thống hoặc tổ chức kiểm chứng độc lập nói gì về sự việc',
      'Đối chiếu ảnh/video bằng tìm kiếm hình ảnh ngược (Reverse Image Search) trước khi kết luận',
    ],
    hint: 'Đọc ngang = rời khỏi trang đó sang các nguồn độc lập bên ngoài để thẩm định độ tin cậy của chính nó.',
    explanation:
      'Các chuyên gia kiểm chứng luôn dùng Đọc ngang thay vì chỉ đọc kỹ trang web tự giới thiệu về mình.',
  },
  {
    id: 'ex-l6-1.2-b',
    competencyId: '1.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Phát hiện ngụy biện thống kê',
    prompt:
      'Một bài quảng cáo tuyên bố: "90% người tham gia khảo sát thấy ứng dụng này giúp tăng điểm gấp đôi!" nhưng dòng chữ nhỏ ghi "khảo sát trên 10 người do chính công ty chọn". Lỗi sai nghiêm trọng nhất là gì?',
    options: [
      'Cỡ mẫu quá nhỏ và mẫu bị chọn thiên lệch (xung đột lợi ích) nên tỷ lệ 90% không có giá trị đại diện',
      'Không có lỗi gì vì 90% là con số rất cao',
      'Lỗi do không dùng phông chữ in đậm',
      'Lỗi do số 10 là số chẵn',
    ],
    correctOption:
      'Cỡ mẫu quá nhỏ và mẫu bị chọn thiên lệch (xung đột lợi ích) nên tỷ lệ 90% không có giá trị đại diện',
    hint: 'Hãy luôn đặt 2 câu hỏi: "Khảo sát bao nhiêu người?" và "Ai tài trợ/chọn mẫu khảo sát đó?".',
    explanation:
      'Tư duy phản biện dữ liệu giúp em không bị đánh lừa bởi những con số phần trăm hào nhoáng nhưng thiếu căn cứ khoa học.',
  },
  {
    id: 'ex-l6-1.3-a',
    competencyId: '1.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Kiến trúc kho tri thức CLB',
    prompt:
      'Em được giao xây dựng kho lưu trữ tài liệu số cho CLB Tin học dùng trong nhiều năm học (khi khóa anh chị ra trường vẫn bàn giao mượt cho khóa sau). Thiết kế nào bền vững nhất?',
    options: [
      'Dùng thư mục dùng chung phân cấp theo Năm học/Dự án, đặt quyền theo vai trò, lưu định dạng mở (PDF/CSV/MD) và có tệp README hướng dẫn bàn giao',
      'Lưu tất cả trong tài khoản cá nhân của 1 bạn lớp trưởng',
      'Chỉ lưu ảnh chụp màn hình trong nhóm chat Zalo',
      'Đặt tên mọi tệp là "Final_ChinhThuc_MoiNhat_123"',
    ],
    correctOption:
      'Dùng thư mục dùng chung phân cấp theo Năm học/Dự án, đặt quyền theo vai trò, lưu định dạng mở (PDF/CSV/MD) và có tệp README hướng dẫn bàn giao',
    hint: 'Kho tri thức bền vững không phụ thuộc 1 cá nhân và luôn có cấu trúc chuẩn hóa kèm tài liệu hướng dẫn.',
    explanation:
      'Quản trị dữ liệu tổ chức tốt giúp kế thừa tri thức liên tục giữa các thế hệ học sinh.',
  },
  {
    id: 'ex-l6-1.3-b',
    competencyId: '1.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'classify',
    contextBadge: 'L6 · Chuẩn hóa dữ liệu bảng',
    prompt: 'Phân loại cách nhập liệu trong bảng quản lý sách thư viện thành "Dữ liệu sạch dễ lọc" và "Dữ liệu bẩn khó phân tích":',
    categoryLabels: { safe: 'Dữ liệu sạch chuẩn hóa', risk: 'Dữ liệu bẩn / không nhất quán' },
    classifyItems: [
      { id: 'c1', text: 'Mỗi cột 1 kiểu dữ liệu thống nhất (Ngày dạng YYYY-MM-DD, Lớp chuẩn LOP-7B)', category: 'safe' },
      { id: 'c2', text: 'Cột lớp lúc ghi "7b", lúc ghi "Lớp 7 B", lúc gộp cả tên trường vào chung 1 ô', category: 'risk' },
      { id: 'c3', text: 'Gộp nhiều ô (Merge cells) lung tung giữa bảng làm hỏng công thức lọc', category: 'risk' },
      { id: 'c4', text: 'Tách rõ mã sách, tên sách, thể loại và trạng thái mượn bằng danh sách chọn sẵn', category: 'safe' },
    ],
    hint: 'Dữ liệu sạch tuân thủ nguyên tắc: 1 hàng = 1 bản ghi, 1 cột = 1 thuộc tính thống nhất.',
    explanation:
      'Chuẩn hóa dữ liệu ngay từ lúc nhập giúp biểu đồ, bộ lọc và tự động hóa hoạt động chính xác 100%.',
  },

  // ==================== DOMAIN 2: GIAO TIẾP & HỢP TÁC (2.1 - 2.6) ====================
  {
    id: 'ex-l6-2.1-a',
    competencyId: '2.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Giao tiếp liên thế hệ & đa văn hóa',
    prompt:
      'Trường em tổ chức giao lưu trực tuyến với học sinh một trường bạn ở nước ngoài. Để buổi trao đổi số thành công và tôn trọng khác biệt văn hóa, em cần chuẩn bị gì?',
    options: [
      'Xác nhận đúng múi giờ, dùng ngôn ngữ rõ ràng tránh tiếng lóng khó hiểu, bật phụ đề hỗ trợ và tôn trọng phong tục bạn',
      'Nói thật nhiều tiếng lóng mạng xã hội để tỏ ra sành điệu',
      'Gửi đường link họp trước 2 phút không cần báo múi giờ',
      'Cắt lời liên tục khi bạn nước ngoài đang trình bày chậm',
    ],
    correctOption:
      'Xác nhận đúng múi giờ, dùng ngôn ngữ rõ ràng tránh tiếng lóng khó hiểu, bật phụ đề hỗ trợ và tôn trọng phong tục bạn',
    hint: 'Giao tiếp toàn cầu đòi hỏi sự chu đáo về múi giờ, ngôn ngữ rõ ý và tinh thần tôn trọng đa văn hóa.',
    explanation:
      'Đại sứ Công dân Số biết kết nối văn minh vượt biên giới, sử dụng công cụ hỗ trợ ngôn ngữ thông minh.',
  },
  {
    id: 'ex-l6-2.1-b',
    competencyId: '2.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Giao tiếp không đồng bộ hiệu quả',
    prompt: 'Đánh giá kỹ năng giao tiếp không đồng bộ (Asynchronous Communication):',
    statement:
      'Khi gửi yêu cầu phối hợp qua email/nhóm dự án, việc nêu rõ 3 yếu tố (Bối cảnh — Việc cần làm — Hạn phản hồi) giúp đồng đội xử lý nhanh mà không cần hỏi đi hỏi lại nhiều lần.',
    isTrue: true,
    hint: 'Giao tiếp rõ bối cảnh và hành động mong đợi tiết kiệm thời gian cho cả tập thể.',
    explanation:
      'Chính xác! Đây là chuẩn mực giao tiếp chuyên nghiệp trong học tập và làm việc hiện đại.',
  },
  {
    id: 'ex-l6-2.2-a',
    competencyId: '2.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Ngăn chặn lan truyền khủng hoảng tin đồn',
    prompt:
      'Trong nhóm chat khối xuất hiện tin đồn thất thiệt gây hoang mang về sức khỏe một bạn học sinh. Là Đại sứ Công dân Số, em xử lý ra sao để hạ nhiệt đúng cách?',
    options: [
      'Nhắc mọi người dừng chuyển tiếp tin chưa kiểm chứng, nhắn riêng báo giáo viên/nhà trường xác minh và chỉ chia sẻ thông báo chính thức',
      'Chuyển tiếp tin đồn sang thêm 3 nhóm phụ huynh để hỏi xem đúng không',
      'Tạo bình chọn (Poll) trong nhóm xem ai tin hay không tin',
      'Suy đoán thêm nguyên nhân rồi bình luận cho sôi nổi',
    ],
    correctOption:
      'Nhắc mọi người dừng chuyển tiếp tin chưa kiểm chứng, nhắn riêng báo giáo viên/nhà trường xác minh và chỉ chia sẻ thông báo chính thức',
    hint: 'Chặn đứng chuỗi lan truyền và đưa sự việc về kênh xác minh chính thức là hành động bản lĩnh nhất.',
    explanation:
      'Bình tĩnh ngắt mạch tin đồn vừa bảo vệ danh dự bạn bè vừa giữ bình ổn tâm lý cho cả tập thể.',
  },
  {
    id: 'ex-l6-2.2-b',
    competencyId: '2.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'order_steps',
    contextBadge: 'L6 · Quy trình công bố sản phẩm số trường học',
    prompt: 'Sắp xếp quy trình rà soát trước khi đăng một bài viết/video đại diện lớp lên fanpage chính thức của trường:',
    steps: [
      'Kiểm tra độ chính xác của thông tin, số liệu và lỗi chính tả toàn bài',
      'Xác nhận toàn bộ hình ảnh/âm thanh đều có bản quyền hợp lệ và không lộ dữ liệu riêng tư học sinh',
      'Xin xác nhận đồng ý của thầy/cô phụ trách và các nhân vật xuất hiện trong video',
      'Đăng tải kèm nguồn trích dẫn minh bạch và theo dõi phản hồi văn minh',
    ],
    hint: 'Kiểm chứng nội dung -> Soát bản quyền & riêng tư -> Xin duyệt -> Công bố & đồng hành.',
    explanation:
      'Quy trình xuất bản chuẩn giúp sản phẩm truyền thông học đường vừa sáng tạo vừa an toàn pháp lý.',
  },
  {
    id: 'ex-l6-2.3-a',
    competencyId: '2.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Dẫn dắt chiến dịch Công dân Số',
    prompt:
      'Em muốn tổ chức chiến dịch "Tuần lễ An toàn Số" cho học sinh khối 6 mới vào trường. Cách tiếp cận nào tạo tác động thực chất và lâu dài nhất?',
    options: [
      'Thiết kế bộ tình huống tương tác sát đời sống (lừa đảo game, link trúng thưởng, ứng xử nhóm chat) kết hợp học sinh lớp lớn kèm cặp thực hành',
      'Chỉ phát một tờ nội quy dài 5 trang chữ nhỏ rồi yêu cầu ký tên',
      'Cấm tuyệt đối học sinh khối 6 chạm vào bất kỳ thiết bị số nào',
      'Chỉ tổ chức chụp ảnh khẩu hiệu mà không có hoạt động thực hành',
    ],
    correctOption:
      'Thiết kế bộ tình huống tương tác sát đời sống (lừa đảo game, link trúng thưởng, ứng xử nhóm chat) kết hợp học sinh lớp lớn kèm cặp thực hành',
    hint: 'Thực hành tình huống thật + đồng hành bạn bè giúp các em hình thành phản xạ an toàn tự nhiên.',
    explanation:
      'Đại sứ Công dân Số lan tỏa kỹ năng sống số qua trải nghiệm gần gũi, thực hành và dẫn dắt cộng đồng.',
  },
  {
    id: 'ex-l6-2.3-b',
    competencyId: '2.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Hiểu biết pháp luật không gian mạng',
    prompt: 'Đánh giá nhận thức pháp lý trên không gian mạng:',
    statement:
      'Mạng internet không phải là "vùng vô luật" — hành vi bịa đặt vu khống, xâm phạm bí mật đời tư hay phát tán thông tin sai sự thật đều có thể bị xử lý theo quy định pháp luật và nội quy nhà trường.',
    isTrue: true,
    hint: 'Trách nhiệm pháp lý trên không gian mạng nghiêm túc không kém đời thực.',
    explanation:
      'Chính xác! Tôn trọng pháp luật trên môi trường số giúp bảo vệ chính mình và xây dựng xã hội số văn minh.',
  },
  {
    id: 'ex-l6-2.4-a',
    competencyId: '2.4',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Lãnh đạo nhóm công bằng',
    prompt:
      'Trong dự án trực tuyến của nhóm 5 bạn, một bạn im lặng suốt 3 ngày chưa nộp phần việc khiến cả nhóm lo lắng. Là trưởng nhóm số, em xử lý thế nào?',
    options: [
      'Chủ động nhắn riêng hỏi thăm xem bạn có gặp khó khăn kỹ thuật/thiết bị không, chia nhỏ phần việc và hỗ trợ bạn bắt nhịp lại',
      'Xóa tên bạn khỏi danh sách nhóm ngay mà không hỏi lý do',
      'Đăng bài trách móc bạn trước toàn lớp trên mạng xã hội',
      'Tự làm hết phần của bạn rồi giữ im lặng ấm ức',
    ],
    correctOption:
      'Chủ động nhắn riêng hỏi thăm xem bạn có gặp khó khăn kỹ thuật/thiết bị không, chia nhỏ phần việc và hỗ trợ bạn bắt nhịp lại',
    hint: 'Hợp tác nhân văn luôn kiểm tra rào cản (thiếu mạng, chưa rành công cụ, ngại hỏi) trước khi phán xét.',
    explanation:
      'Lãnh đạo số gắn kết biết lắng nghe, tháo gỡ rào cản công nghệ và giúp mọi thành viên cùng đóng góp.',
  },
  {
    id: 'ex-l6-2.4-b',
    competencyId: '2.4',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'match_pairs',
    contextBadge: 'L6 · Vai trò trong nhóm số hiện đại',
    prompt: 'Ghép mỗi vai trò trong dự án số với trách nhiệm cốt lõi:',
    pairs: [
      { id: 'p1', left: 'Điều phối viên (Coordinator)', right: 'Theo dõi mốc thời gian, gỡ vướng mắc và kết nối các phần việc' },
      { id: 'p2', left: 'Kiểm chứng viên (Fact-Checker)', right: 'Rà soát độ chính xác số liệu, nguồn trích dẫn và bản quyền' },
      { id: 'p3', left: 'Biên tập thiết kế (Designer)', right: 'Đảm bảo bố cục trực quan, dễ đọc và thống nhất nhận diện sản phẩm' },
    ],
    hint: 'Phân vai rõ ràng giúp 100% thành viên đều có đóng góp đo lường được.',
    explanation:
      'Phân vai bổ trợ nhau là bí quyết tạo nên sản phẩm nhóm chất lượng cao.',
  },
  {
    id: 'ex-l6-2.5-a',
    competencyId: '2.5',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Xây dựng bộ quy tắc nhóm lớp',
    prompt:
      'Lớp em lập nhóm học tập trực tuyến mới. Điều khoản nào nên được ghim đầu nhóm để duy trì văn hóa ứng xử lành mạnh suốt năm học?',
    options: [
      'Tôn trọng giờ nghỉ, chỉ chia sẻ thông tin học tập đã kiểm chứng, không spam/công kích cá nhân và giữ kín thông tin riêng của thành viên',
      'Ai muốn gửi gì cũng được kể cả link quảng cáo và tin đồn lúc nửa đêm',
      'Chỉ quản trị viên mới được nói, các thành viên khác không được hỏi bài',
      'Không cần quy tắc vì mọi người tự hiểu',
    ],
    correctOption:
      'Tôn trọng giờ nghỉ, chỉ chia sẻ thông tin học tập đã kiểm chứng, không spam/công kích cá nhân và giữ kín thông tin riêng của thành viên',
    hint: 'Bộ quy tắc ngắn gọn, công bằng và đồng thuận giúp cộng đồng trực tuyến vận hành tích cực.',
    explanation:
      'Thiết lập quy tắc ứng xử chung ngay từ đầu ngăn ngừa 90% xung đột không đáng có trên nhóm lớp.',
  },
  {
    id: 'ex-l6-2.5-b',
    competencyId: '2.5',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'classify',
    contextBadge: 'L6 · Giao tiếp thấu cảm trực tuyến',
    prompt: 'Phân loại các câu góp ý trực tuyến thành "Góp ý xây dựng (Thấu cảm)" và "Gây tổn thương / Tiêu cực":',
    categoryLabels: { safe: 'Góp ý xây dựng', risk: 'Công kích / Tiêu cực' },
    classifyItems: [
      { id: 'c1', text: 'Slide số 4 nhiều thông tin hay, nếu tách thành 2 gạch đầu dòng sẽ dễ đọc hơn nữa!', category: 'safe' },
      { id: 'c2', text: 'Làm kiểu này mà cũng nộp được à, nhìn chán thật sự.', category: 'risk' },
      { id: 'c3', text: 'Mình thấy số liệu ở mục 2 chưa khớp nguồn Bộ GD&ĐT, cùng kiểm tra lại nhé!', category: 'safe' },
      { id: 'c4', text: 'Lần sau đừng làm phần thiết kế nữa, xấu quá.', category: 'risk' },
    ],
    hint: 'Góp ý xây dựng luôn cụ thể vào sản phẩm và đề xuất hướng cải thiện tích cực.',
    explanation:
      'Ngôn từ trực tuyến thiếu ngữ điệu khuôn mặt nên sự tử tế và rõ ràng càng trở nên quan trọng.',
  },
  {
    id: 'ex-l6-2.6-a',
    competencyId: '2.6',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'order_steps',
    contextBadge: 'L6 · Ứng phó khi bị giả mạo tài khoản',
    prompt: 'Sắp xếp quy trình xử lý khẩn cấp khi phát hiện kẻ xấu tạo tài khoản giả dùng ảnh và tên của em để nhắn tin vay tiền bạn bè:',
    steps: [
      'Chụp màn hình lưu bằng chứng (đường link tài khoản giả, nội dung tin nhắn lừa đảo)',
      'Thông báo ngay cho gia đình, giáo viên chủ nhiệm và cảnh báo trên kênh thật để bạn bè không chuyển tiền',
      'Sử dụng chức năng Báo cáo giả mạo (Report Impersonation) của nền tảng và nhờ người quen cùng báo cáo',
      'Kiểm tra lại quyền riêng tư ảnh đại diện/album trên tài khoản thật và bật xác thực 2 lớp',
    ],
    hint: 'Lưu chứng cứ -> Cảnh báo ngăn thiệt hại tài chính -> Báo cáo nền tảng -> Gia cố bảo vệ tài khoản thật.',
    explanation:
      'Phản ứng bình tĩnh, nhanh chóng theo đúng trình tự giúp ngăn kẻ gian lừa đảo người thân và khóa tài khoản giả kịp thời.',
  },
  {
    id: 'ex-l6-2.6-b',
    competencyId: '2.6',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Danh mục năng lực số cá nhân',
    prompt: 'Đánh giá vai trò của Hồ sơ học tập số (Digital Portfolio):',
    statement:
      'Việc lưu giữ có hệ thống các dự án học tập, bài thuyết trình tự làm và chứng nhận 24 năng lực số là cách xây dựng danh tính số tích cực và hữu ích cho định hướng nghề nghiệp tương lai.',
    isTrue: true,
    hint: 'Danh tính số không chỉ là phòng vệ mà còn là cơ hội thể hiện giá trị tích cực của bản thân.',
    explanation:
      'Chính xác! Một Digital Portfolio trung thực và chất lượng là tài sản quý của công dân số thế kỷ 21.',
  },

  // ==================== DOMAIN 3: SÁNG TẠO NỘI DUNG (3.1 - 3.4) ====================
  {
    id: 'ex-l6-3.1-a',
    competencyId: '3.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Kể chuyện bằng dữ liệu (Data Storytelling)',
    prompt:
      'Em muốn thuyết phục nhà trường lắp thêm trụ lọc nước uống để giảm chai nhựa dùng một lần. Cách trình bày nội dung số nào thuyết phục nhất?',
    options: [
      'Kết hợp số liệu khảo sát thực tế lượng chai nhựa/tuần của trường, biểu đồ chi phí tiết kiệm được và bản thiết kế vị trí lắp đặt khả thi',
      'Chỉ viết 1 dòng "Đề nghị trường lắp máy lọc nước" không có số liệu',
      'Dùng hiệu ứng chữ bay xoay vòng khắp màn hình nhưng không có luận cứ',
      'Sao chép một bài viết chung chung từ nước ngoài không gắn với thực tế trường mình',
    ],
    correctOption:
      'Kết hợp số liệu khảo sát thực tế lượng chai nhựa/tuần của trường, biểu đồ chi phí tiết kiệm được và bản thiết kế vị trí lắp đặt khả thi',
    hint: 'Data Storytelling đỉnh cao = Dữ liệu thật + Trực quan rõ ràng + Giải pháp hành động cụ thể.',
    explanation:
      'Sáng tạo nội dung gắn với bằng chứng thực tế giúp tiếng nói của học sinh có sức thuyết phục mạnh mẽ.',
  },
  {
    id: 'ex-l6-3.1-b',
    competencyId: '3.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Trải nghiệm người dùng (UX)',
    prompt: 'Đánh giá nguyên tắc thiết kế sản phẩm số lấy người dùng làm trung tâm:',
    statement:
      'Trước khi phát hành rộng rãi một trang web hay trò chơi học tập do nhóm thiết kế, nên cho 3–5 bạn dùng thử (User Testing) để phát hiện chỗ khó hiểu và tinh chỉnh lại.',
    isTrue: true,
    hint: 'Người tạo ra sản phẩm thường quen tay nên dễ bỏ sót điểm gây bối rối cho người mới dùng.',
    explanation:
      'Đúng! Kiểm thử với người dùng thật là bước cốt lõi trong thiết kế sản phẩm số chuyên nghiệp.',
  },
  {
    id: 'ex-l6-3.2-a',
    competencyId: '3.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Remix hợp pháp học liệu mở',
    prompt:
      'Em tìm thấy một infographic khoa học mang giấy phép `CC BY-SA` (Ghi công — Chia sẻ tương tự) và muốn Việt hóa, bổ sung thêm ví dụ địa phương để phát cho lớp. Em phải tuân thủ điều kiện gì?',
    options: [
      'Ghi rõ tác giả gốc, nêu rõ phần mình đã chỉnh sửa/dịch và chia sẻ phiên bản mới dưới cùng giấy phép CC BY-SA',
      'Xóa tên tác giả gốc vì mình đã mất công dịch sang tiếng Việt',
      'Đóng dấu bản quyền độc quyền cấm người khác chia sẻ lại',
      'Không cần ghi chú gì cả vì là tài liệu miễn phí',
    ],
    correctOption:
      'Ghi rõ tác giả gốc, nêu rõ phần mình đã chỉnh sửa/dịch và chia sẻ phiên bản mới dưới cùng giấy phép CC BY-SA',
    hint: 'SA (ShareAlike) yêu cầu tác phẩm phái sinh phải giữ nguyên tinh thần chia sẻ mở tương tự bản gốc.',
    explanation:
      'Hiểu sâu giấy phép mở CC BY-SA giúp em tham gia hệ sinh thái học liệu mở toàn cầu một cách chuẩn mực.',
  },
  {
    id: 'ex-l6-3.2-b',
    competencyId: '3.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'classify',
    contextBadge: 'L6 · Phân biệt trích dẫn vs đạo văn',
    prompt: 'Phân loại các trường hợp sau thành "Trích dẫn học thuật hợp lệ" và "Đạo văn / Vi phạm liêm chính":',
    categoryLabels: { safe: 'Trích dẫn hợp lệ', risk: 'Đạo văn / Vi phạm' },
    classifyItems: [
      { id: 'c1', text: 'Đặt nguyên văn câu nói trong dấu ngoặc kép và ghi rõ tác giả, năm, nguồn', category: 'safe' },
      { id: 'c2', text: 'Chỉ đổi vài từ đồng nghĩa từ bài viết trên mạng rồi nộp mà không ghi nguồn', category: 'risk' },
      { id: 'c3', text: 'Diễn đạt lại ý tưởng bằng ngôn ngữ riêng kết hợp chú thích nguồn tham khảo đầy đủ', category: 'safe' },
      { id: 'c4', text: 'Nộp lại bài báo cáo cũ của anh chị khóa trên bằng cách thay tên bìa', category: 'risk' },
    ],
    hint: 'Đạo văn không chỉ là copy nguyên xi — sửa vài từ mà giấu nguồn vẫn là đạo văn!',
    explanation:
      'Liêm chính học thuật xây dựng uy tín tri thức bền vững từ bậc phổ thông lên đại học và nghề nghiệp.',
  },
  {
    id: 'ex-l6-3.3-a',
    competencyId: '3.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Bản quyền trong kỷ nguyên AI',
    prompt:
      'Em tạo một bức tranh minh họa bằng công cụ AI tạo sinh (Generative AI) để đưa vào tập san trường. Cách ứng xử minh bạch về bản quyền và nguồn gốc là gì?',
    options: [
      'Ghi chú minh bạch "Hình minh họa hỗ trợ bởi công cụ AI [Tên công cụ]" và kiểm tra điều khoản sử dụng của nền tảng đó',
      'Khẳng định 100% do em tự vẽ tay bằng cọ để dự thi giải mỹ thuật truyền thống',
      'Cố tình yêu cầu AI nhái y hệt phong cách và chữ ký của một họa sĩ đang sống để bán lấy tiền',
      'Không bao giờ cần ghi chú nguồn gốc hình ảnh AI',
    ],
    correctOption:
      'Ghi chú minh bạch "Hình minh họa hỗ trợ bởi công cụ AI [Tên công cụ]" và kiểm tra điều khoản sử dụng của nền tảng đó',
    hint: 'Minh bạch vai trò AI và tôn trọng tác quyền họa sĩ là chuẩn mực mới của Công dân Số.',
    explanation:
      'Ghi rõ nguồn gốc nội dung có sự hỗ trợ của AI thể hiện tính trung thực và trách nhiệm đạo đức.',
  },
  {
    id: 'ex-l6-3.3-b',
    competencyId: '3.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Bảo vệ quyền tác giả của chính mình',
    prompt: 'Đánh giá nhận định về quyền sở hữu trí tuệ của học sinh:',
    statement:
      'Sản phẩm phần mềm, tranh vẽ số hay bài viết do chính học sinh sáng tạo cũng được bảo hộ quyền tác giả; em có thể gắn giấy phép Creative Commons phù hợp để quy định người khác được dùng lại thế nào.',
    isTrue: true,
    hint: 'Bất kỳ tác giả nào — kể cả học sinh — đều có quyền đối với tác phẩm sáng tạo gốc của mình.',
    explanation:
      'Chính xác! Tôn trọng bản quyền của người khác đi đôi với hiểu và bảo vệ sản phẩm sáng tạo của chính mình.',
  },
  {
    id: 'ex-l6-3.4-a',
    competencyId: '3.4',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Thiết kế thuật toán chống gian lận điểm',
    prompt:
      'Trong trò chơi học tập của lớp, có bạn bấm nút "Nộp bài" thật nhanh liên tục 5 lần để cộng điểm 5 lần cho cùng 1 câu hỏi. Giải pháp lập trình nào xử lý triệt để lỗi này?',
    options: [
      'Kiểm tra khóa duy nhất theo (nhóm + bài học + câu hỏi) ở phía máy chủ/bộ xử lý dữ liệu và khóa nút ngay khi đang gửi',
      'Chỉ đổi màu nút bấm sang màu xám mà không kiểm tra dữ liệu',
      'Tăng thời gian đếm ngược lên 10 phút',
      'Xóa luôn bảng xếp hạng của lớp',
    ],
    correctOption:
      'Kiểm tra khóa duy nhất theo (nhóm + bài học + câu hỏi) ở phía máy chủ/bộ xử lý dữ liệu và khóa nút ngay khi đang gửi',
    hint: 'Bảo vệ tính toàn vẹn dữ liệu phải kiểm soát cả trên giao diện (UX) lẫn tầng dữ liệu (Idempotency key).',
    explanation:
      'Kiểm tra khóa duy nhất (idempotency) đảm bảo hệ thống luôn công bằng ngay cả khi mạng lag hoặc bấm đúp nhiều lần.',
  },
  {
    id: 'ex-l6-3.4-b',
    competencyId: '3.4',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'match_pairs',
    contextBadge: 'L6 · Khái niệm cốt lõi trong lập trình',
    prompt: 'Ghép khái niệm lập trình với vai trò thực tiễn của nó:',
    pairs: [
      { id: 'p1', left: 'Hàm (Function)', right: 'Đóng gói đoạn mã tái sử dụng nhiều nơi, dễ bảo trì và kiểm thử' },
      { id: 'p2', left: 'Vòng lặp (Loop)', right: 'Tự động xử lý lặp lại trên danh sách 10 nhóm hoặc 24 năng lực' },
      { id: 'p3', left: 'Kiểm thử tự động (Unit Test)', right: 'Xác minh mã vẫn chạy đúng mỗi khi nâng cấp thêm tính năng mới' },
    ],
    hint: 'Hàm giúp tái sử dụng, vòng lặp xử lý danh sách và kiểm thử bảo vệ hệ thống khỏi lỗi hồi quy.',
    explanation:
      'Đây là 3 khái niệm nền tảng giúp em chuyển từ viết mã thử nghiệm sang xây dựng phần mềm tin cậy.',
  },

  // ==================== DOMAIN 4: AN TOÀN (4.1 - 4.4) ====================
  {
    id: 'ex-l6-4.1-a',
    competencyId: '4.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'order_steps',
    contextBadge: 'L6 · Ứng cứu sự cố lộ mật khẩu',
    prompt: 'Sắp xếp thứ tự phản ứng khẩn cấp khi phát hiện tài khoản email học tập có thông báo đăng nhập lạ từ tỉnh/quốc gia khác:',
    steps: [
      'Đổi ngay mật khẩu mới mạnh và duy nhất (không trùng bất kỳ trang web nào khác)',
      'Đăng xuất tất cả phiên đăng nhập từ xa (Sign out all devices) và thu hồi ứng dụng lạ',
      'Bật ngay xác thực 2 lớp (2FA/Passkey) và kiểm tra địa chỉ email/SĐT khôi phục chưa bị kẻ xấu đổi',
      'Đổi mật khẩu các tài khoản khác nếu trước đây từng dùng chung mật khẩu cũ đó',
    ],
    hint: 'Khóa cửa (đổi mật khẩu) -> Đuổi kẻ xâm nhập (đăng xuất mọi thiết bị) -> Lắp khóa phụ (2FA) -> Vá dây chuyền.',
    explanation:
      'Quy trình 4 bước này cắt đứt hoàn toàn quyền kiểm soát của kẻ tấn công chỉ trong vài phút.',
  },
  {
    id: 'ex-l6-4.1-b',
    competencyId: '4.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Nhận diện Wi-Fi giả mạo (Evil Twin)',
    prompt:
      'Tại quán cà phê hoặc sự kiện đông người có mạng Wi-Fi miễn phí không mật khẩu tên "Free_Public_WiFi". Nếu bắt buộc phải dùng để gửi bài tập, biện pháp nào an toàn nhất?',
    options: [
      'Chỉ truy cập trang HTTPS có khóa bảo mật, không đăng nhập ngân hàng/tài khoản nhạy cảm và ưu tiên dùng 4G/5G cá nhân nếu có',
      'Thoải mái chuyển khoản và nhập mật khẩu quan trọng vì mạng công cộng nào cũng như nhau',
      'Tắt cảnh báo chứng chỉ bảo mật trình duyệt để vào trang web bằng mọi giá',
      'Bật chế độ chia sẻ tệp công khai (File Sharing) cho mọi thiết bị xung quanh',
    ],
    correctOption:
      'Chỉ truy cập trang HTTPS có khóa bảo mật, không đăng nhập ngân hàng/tài khoản nhạy cảm và ưu tiên dùng 4G/5G cá nhân nếu có',
    hint: 'Mạng Wi-Fi công cộng không mã hóa rất dễ bị nghe lén trung gian (Man-in-the-Middle).',
    explanation:
      'Cảnh giác trên Wi-Fi công cộng bảo vệ tài khoản và dữ liệu của em trước tấn công đánh cắp phiên đăng nhập.',
  },
  {
    id: 'ex-l6-4.2-a',
    competencyId: '4.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Bảo vệ dữ liệu công khai (PII)',
    prompt:
      'Nhóm em thiết kế Bảng Vinh Danh công khai cho cuộc thi toàn trường. Dữ liệu nào PHẢI ẩn đi trước khi hiển thị công khai?',
    options: [
      'Địa chỉ email cá nhân, số điện thoại, ngày sinh đầy đủ và địa chỉ nhà (chỉ hiển thị Tên, Lớp, Điểm và Huy hiệu)',
      'Ẩn luôn điểm số và huy hiệu, chỉ để mỗi số điện thoại',
      'Công khai đầy đủ email và số điện thoại để ai thích thì tự gọi chúc mừng',
      'Đăng luôn mật khẩu đăng nhập của thí sinh lên bảng',
    ],
    correctOption:
      'Địa chỉ email cá nhân, số điện thoại, ngày sinh đầy đủ và địa chỉ nhà (chỉ hiển thị Tên, Lớp, Điểm và Huy hiệu)',
    hint: 'Nguyên tắc tối thiểu hóa dữ liệu (Data Minimization): chỉ công khai đúng thông tin phục vụ mục đích vinh danh.',
    explanation:
      'Bảo vệ thông tin định danh cá nhân (PII) trên trang công khai giúp ngăn chặn spam, lừa đảo và xâm hại học sinh.',
  },
  {
    id: 'ex-l6-4.2-b',
    competencyId: '4.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Siêu dữ liệu ảnh (EXIF)',
    prompt: 'Đánh giá rủi ro từ siêu dữ liệu (Metadata/EXIF) trong ảnh chụp:',
    statement:
      'Tệp ảnh gốc chụp từ điện thoại có thể chứa ngầm tọa độ GPS vị trí chụp và thời gian; khi chia sẻ file ảnh gốc cho người lạ cần chú ý tắt gắn vị trí (Location Tag) trên camera.',
    isTrue: true,
    hint: 'Thông tin vị trí thường được nhúng ẩn trong EXIF nếu bạn bật quyền vị trí cho ứng dụng Máy ảnh.',
    explanation:
      'Chính xác! Tắt gắn thẻ vị trí GPS trên camera giúp bảo vệ an toàn địa chỉ nhà và lịch trình cá nhân.',
  },
  {
    id: 'ex-l6-4.3-a',
    competencyId: '4.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Kháng cự hiệu ứng so sánh mạng xã hội',
    prompt:
      'Một bạn thân tâm sự rằng mỗi lần lướt mạng thấy hình ảnh cuộc sống hoàn hảo của người khác, bạn cảm thấy tự ti và áp lực nặng nề. Em khuyên bạn cách tiếp cận khoa học nào?',
    options: [
      'Nhắc bạn rằng mạng xã hội thường chỉ là "phần cắt dựng đã qua bộ lọc", hướng dẫn bỏ theo dõi nguồn gây áp lực, giảm thời gian lướt và trò chuyện với người lớn/chuyên gia tâm lý học đường khi cần',
      'Khuyên bạn lướt thêm nhiều hơn nữa để quen cảm giác áp lực',
      'Bảo bạn chụp ảnh chỉnh sửa thật ảo để ganh đua lại',
      'Cười nhạo bạn là quá nhạy cảm',
    ],
    correctOption:
      'Nhắc bạn rằng mạng xã hội thường chỉ là "phần cắt dựng đã qua bộ lọc", hướng dẫn bỏ theo dõi nguồn gây áp lực, giảm thời gian lướt và trò chuyện với người lớn/chuyên gia tâm lý học đường khi cần',
    hint: 'Hiểu bản chất thuật toán và chủ động thanh lọc bảng tin giúp bảo vệ sức khỏe tinh thần.',
    explanation:
      'Sức khỏe an sinh số là biết làm chủ cảm xúc trước thế giới ảo và biết tìm kiếm sự hỗ trợ khi quá tải.',
  },
  {
    id: 'ex-l6-4.3-b',
    competencyId: '4.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'classify',
    contextBadge: 'L6 · Nhận diện bẫy thiết kế gây nghiện',
    prompt: 'Phân loại các tính năng ứng dụng thành "Hỗ trợ sức khỏe số" và "Cơ chế cuốn hút dễ gây nghiện cần tự kiểm soát":',
    categoryLabels: { safe: 'Hỗ trợ sức khỏe số', risk: 'Cơ chế dễ gây nghiện' },
    classifyItems: [
      { id: 'c1', text: 'Cuộn vô tận (Infinite Scroll) kết hợp tự động phát video kế tiếp', category: 'risk' },
      { id: 'c2', text: 'Nhắc nghỉ giải lao sau 30 phút và chế độ Tập trung (Focus Mode)', category: 'safe' },
      { id: 'c3', text: 'Thông báo chấm đỏ liên tục kích thích tò mò quay lại ứng dụng', category: 'risk' },
      { id: 'c4', text: 'Báo cáo thời gian sử dụng màn hình hằng tuần giúp tự điều chỉnh', category: 'safe' },
    ],
    hint: 'Hiểu các kỹ thuật giữ chân người dùng (Dark Patterns) giúp em chủ động tắt chúng thay vì bị dẫn dắt.',
    explanation:
      'Đại sứ Công dân Số hiểu cơ chế thiết kế ứng dụng để làm chủ thời gian và sự chú ý của bản thân.',
  },
  {
    id: 'ex-l6-4.4-a',
    competencyId: '4.4',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Chiến dịch Trường học Số Xanh',
    prompt:
      'CLB Công dân Số muốn giảm tác động môi trường từ hoạt động công nghệ trong trường học. Bộ giải pháp nào toàn diện và bền vững nhất?',
    options: [
      'Quy trình bảo quản kéo dài tuổi thọ 10 máy tính bảng dùng chung, đặt thùng thu gom pin/rác điện tử đúng chuẩn và tắt thiết bị trình chiếu khi không dùng',
      'Mua thiết bị mới mỗi học kỳ rồi cất máy cũ vào kho ẩm mốc',
      'In toàn bộ tài liệu học online ra giấy màu phát cho từng em',
      'Bật điều hòa và máy chiếu phòng tin học suốt giờ nghỉ trưa',
    ],
    correctOption:
      'Quy trình bảo quản kéo dài tuổi thọ 10 máy tính bảng dùng chung, đặt thùng thu gom pin/rác điện tử đúng chuẩn và tắt thiết bị trình chiếu khi không dùng',
    hint: '3R trong công nghệ: Giảm tiêu thụ điện — Kéo dài vòng đời tái sử dụng — Thu gom tái chế đúng chuẩn.',
    explanation:
      'Kéo dài tuổi thọ thiết bị dùng chung mang lại hiệu quả giảm phát thải lớn nhất trong vòng đời sản phẩm điện tử.',
  },
  {
    id: 'ex-l6-4.4-b',
    competencyId: '4.4',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Tiêu thụ năng lượng của AI',
    prompt: 'Đánh giá tác động môi trường của công nghệ AI quy mô lớn:',
    statement:
      'Mỗi truy vấn AI phức tạp tiêu thụ điện năng và nước làm mát tại trung tâm dữ liệu nhiều hơn tìm kiếm thông thường; vì vậy viết câu lệnh rõ ý ngay từ đầu và chỉ dùng AI khi thật sự cần cũng là hành động xanh.',
    isTrue: true,
    hint: 'Trung tâm dữ liệu AI tiêu tốn tài nguyên năng lượng rất lớn.',
    explanation:
      'Chính xác! Dùng công nghệ có chủ đích, gọn gàng vừa tiết kiệm thời gian vừa thân thiện với môi trường.',
  },

  // ==================== DOMAIN 5: GIẢI QUYẾT VẤN ĐỀ (5.1 - 5.4) ====================
  {
    id: 'ex-l6-5.1-a',
    competencyId: '5.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Thiết kế dự phòng ngoại tuyến',
    prompt:
      'Trường em chuẩn bị tổ chức vòng thi "Đấu trường 10 Nhóm" cho 300 học sinh cổ vũ nhưng lo Wi-Fi hội trường có thể chập chờn giữa chừng. Là kỹ thuật viên hỗ trợ, em chuẩn bị phương án dự phòng nào?',
    options: [
      'Kiểm tra trước chế độ lưu tạm ngoại tuyến của ứng dụng, tải sẵn dữ liệu bài học vào bộ nhớ đệm 10 máy và có 1 bộ phát 4G dự phòng cho máy giáo viên',
      'Hy vọng mạng sẽ không bao giờ rớt và không cần thử trước',
      'Đến giờ thi mới bật 10 máy tính bảng lên cập nhật hệ điều hành',
      'Hủy luôn cuộc thi vì sợ mất mạng',
    ],
    correctOption:
      'Kiểm tra trước chế độ lưu tạm ngoại tuyến của ứng dụng, tải sẵn dữ liệu bài học vào bộ nhớ đệm 10 máy và có 1 bộ phát 4G dự phòng cho máy giáo viên',
    hint: 'Người giải quyết vấn đề giỏi luôn diễn tập trước và thiết kế phương án dự phòng (Fail-safe).',
    explanation:
      'Chủ động chạy thử và chuẩn bị dự phòng giúp sự kiện công nghệ lớp học diễn ra trơn tru trong mọi tình huống.',
  },
  {
    id: 'ex-l6-5.1-b',
    competencyId: '5.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'match_pairs',
    contextBadge: 'L6 · Bắt bệnh sự cố hệ thống',
    prompt: 'Ghép triệu chứng kỹ thuật với hướng kiểm tra hợp lý nhất:',
    pairs: [
      { id: 'p1', left: 'Trang web báo lỗi 404 Not Found khi mở link chia sẻ', right: 'Kiểm tra đường dẫn sai ký tự hoặc thiếu phần thư mục gốc của trang' },
      { id: 'p2', left: 'Mở tab ẩn danh không thấy bài học mới giáo viên vừa tạo', right: 'Kiểm tra thầy/cô đã bấm Đồng bộ công khai & Bộ nhớ học sinh chưa' },
      { id: 'p3', left: 'Máy tính bảng phản hồi chậm, không lưu được ảnh mới', right: 'Kiểm tra dung lượng lưu trữ đầy và đóng bớt tab trình duyệt chạy nền' },
    ],
    hint: 'Đọc đúng triệu chứng giúp tìm đúng nguyên nhân gốc thay vì đoán mò.',
    explanation:
      'Kỹ năng chẩn đoán nguyên nhân gốc (Root Cause Analysis) giúp xử lý sự cố nhanh và triệt để.',
  },
  {
    id: 'ex-l6-5.2-a',
    competencyId: '5.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Kiến trúc giải pháp đa thiết bị',
    prompt:
      'Khi lựa chọn nền tảng công nghệ cho một dự án học tập có cả bạn dùng điện thoại cũ, máy tính bảng trường và máy tính bàn, tiêu chí quyết định là gì?',
    options: [
      'Chạy trực tiếp trên trình duyệt web (không cần cài nặng), giao diện thích ứng (Responsive) và hoạt động ổn ngay cả khi mạng yếu',
      'Bắt buộc mọi bạn phải mua cùng một dòng máy đắt tiền nhất',
      'Chỉ chạy được trên một hệ điều hành duy nhất và đòi hỏi mạng cáp quang tốc độ cao liên tục',
      'Cài 5 phần mềm phụ nặng hàng gigabyte mới mở được bài',
    ],
    correctOption:
      'Chạy trực tiếp trên trình duyệt web (không cần cài nặng), giao diện thích ứng (Responsive) và hoạt động ổn ngay cả khi mạng yếu',
    hint: 'Tính tiếp cận công bằng (Accessibility & Inclusivity) quyết định giải pháp có phục vụ được tất cả học sinh hay không.',
    explanation:
      'Giải pháp công nghệ xuất sắc nhất là giải pháp ai cũng dùng được mượt mà trên thiết bị sẵn có.',
  },
  {
    id: 'ex-l6-5.2-b',
    competencyId: '5.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Tránh lệ thuộc một công cụ duy nhất',
    prompt: 'Đánh giá tư duy lựa chọn công nghệ bền vững:',
    statement:
      'Ưu tiên công cụ cho phép xuất dữ liệu ra định dạng mở (PDF, CSV, JSON) giúp người dùng dễ dàng sao lưu hoặc chuyển đổi nền tảng mà không bị mất công sức học tập.',
    isTrue: true,
    hint: 'Khả năng xuất dữ liệu (Data Portability) bảo vệ quyền tự chủ của người dùng.',
    explanation:
      'Chính xác! Không bị khóa chặt vào một nền tảng độc quyền là tư duy chọn công cụ bậc chuyên gia.',
  },
  {
    id: 'ex-l6-5.3-a',
    competencyId: '5.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'order_steps',
    contextBadge: 'L6 · Tư duy Thiết kế (Design Thinking)',
    prompt: 'Sắp xếp quy trình Tư duy Thiết kế (Design Thinking) khi nhóm sáng tạo một ứng dụng nhắc lịch học tập cho bạn bè:',
    steps: [
      'Thấu cảm: phỏng vấn các bạn trong lớp xem lý do thật sự khiến hay quên bài tập',
      'Xác định vấn đề cốt lõi và phác thảo nhiều ý tưởng giải pháp khác nhau',
      'Tạo bản mẫu nhanh (Prototype) giao diện đơn giản trên giấy hoặc công cụ thiết kế',
      'Cho bạn bè dùng thử, thu thập góp ý thật và cải tiến liên tục',
    ],
    hint: 'Thấu cảm -> Xác định & lên ý tưởng -> Tạo mẫu thử -> Kiểm thử & cải tiến.',
    explanation:
      'Design Thinking giúp sáng tạo công nghệ xuất phát từ nhu cầu thực tế của con người thay vì làm theo cảm tính.',
  },
  {
    id: 'ex-l6-5.3-b',
    competencyId: '5.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Kết hợp công nghệ liên môn',
    prompt:
      'Nhóm em làm dự án liên môn Địa lý – Tin học về "Giảm ngập úng và rác thải quanh khu vực trường". Cách ứng dụng công nghệ nào tạo giá trị thực tiễn cao nhất?',
    options: [
      'Dùng bản đồ số đánh dấu các điểm ứ rác/ngập sau mưa, tổng hợp biểu đồ theo thời gian và gửi báo cáo trực quan đề xuất giải pháp cho nhà trường/đoàn đội',
      'Chỉ gõ lại định nghĩa "môi trường là gì" vào trang Word trắng',
      'Chơi game xây thành phố rồi chụp ảnh nộp thay khảo sát thực địa',
      'Sao chép bản đồ của một thành phố khác',
    ],
    correctOption:
      'Dùng bản đồ số đánh dấu các điểm ứ rác/ngập sau mưa, tổng hợp biểu đồ theo thời gian và gửi báo cáo trực quan đề xuất giải pháp cho nhà trường/đoàn đội',
    hint: 'Công nghệ phát huy đỉnh cao khi kết nối dữ liệu thực địa với hành động cải thiện cộng đồng.',
    explanation:
      'Lập bản đồ số cộng đồng là ứng dụng STEM sáng tạo, thiết thực và giàu tính công dân.',
  },
  {
    id: 'ex-l6-5.4-a',
    competencyId: '5.4',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Học tập bền bỉ & kèm cặp bạn bè',
    prompt:
      'Sau khi đạt trình độ cao ở 24 năng lực số, cách nào giúp em tiếp tục nâng tầm bản thân và lan tỏa giá trị nhất?',
    options: [
      'Duy trì Thử thách hằng ngày để cập nhật rủi ro công nghệ mới, đồng thời hướng dẫn các bạn chưa tự tin về kỹ năng số trong lớp',
      'Ngừng học hoàn toàn vì nghĩ công nghệ sẽ không bao giờ thay đổi nữa',
      'Cày đi cày lại câu cấp 1 dễ nhất cả trăm lần chỉ để lấy số lượng',
      'Giấu kín bí kíp an toàn mạng không chia sẻ cho ai',
    ],
    correctOption:
      'Duy trì Thử thách hằng ngày để cập nhật rủi ro công nghệ mới, đồng thời hướng dẫn các bạn chưa tự tin về kỹ năng số trong lớp',
    hint: 'Công nghệ thay đổi mỗi tháng, và "dạy lại cho người khác" là cấp độ nắm vững tri thức cao nhất.',
    explanation:
      'Học suốt đời và hỗ trợ cộng đồng là dấu ấn đích thực của một Đại sứ Công dân Số.',
  },
  {
    id: 'ex-l6-5.4-b',
    competencyId: '5.4',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Học sâu thay vì học dồn',
    prompt: 'Đánh giá khoa học học tập về phương pháp Lặp lại ngắt quãng (Spaced Repetition):',
    statement:
      'Luyện tập đều đặn 10–15 phút mỗi ngày qua nhiều ngày khác nhau giúp ghi nhớ sâu và hình thành phản xạ an toàn số tốt hơn hẳn việc làm dồn 200 câu trong một buổi duy nhất.',
    isTrue: true,
    hint: 'Não bộ củng cố trí nhớ dài hạn tốt nhất qua các khoảng nghỉ và giấc ngủ giữa các buổi học.',
    explanation:
      'Chính xác! Đó là lý do các nền tảng học tập hiện đại đề cao chuỗi ngày học (Streak) và thử thách hằng ngày.',
  },

  // ==================== DOMAIN 6: ỨNG DỤNG AI (6.1 - 6.3) ====================
  {
    id: 'ex-l6-6.1-a',
    competencyId: '6.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Tư duy hệ thống về AI',
    prompt:
      'Một công cụ AI tự động chấm điểm bài thuyết trình của học sinh nhưng luôn chấm thấp hơn cho các bạn nói giọng địa phương. Đánh giá kỹ thuật nào chính xác nhất?',
    options: [
      'Hệ thống nhận diện giọng nói của AI bị thiên kiến dữ liệu huấn luyện (thiếu mẫu giọng địa phương), cần phản hồi để chỉnh sửa và không giao hoàn toàn việc đánh giá cho AI',
      'Các bạn nói giọng địa phương chắc chắn thuyết trình kém hơn',
      'AI chấm điểm lúc nào cũng khách quan tuyệt đối không thể sai',
      'Nên cấm các bạn nói giọng địa phương phát biểu',
    ],
    correctOption:
      'Hệ thống nhận diện giọng nói của AI bị thiên kiến dữ liệu huấn luyện (thiếu mẫu giọng địa phương), cần phản hồi để chỉnh sửa và không giao hoàn toàn việc đánh giá cho AI',
    hint: 'AI học từ mẫu dữ liệu quá khứ nên dễ thiếu công bằng với nhóm ít xuất hiện trong tập dữ liệu.',
    explanation:
      'Nhận diện giới hạn và thiên kiến của AI giúp đảm bảo công bằng trong giáo dục và xã hội.',
  },
  {
    id: 'ex-l6-6.1-b',
    competencyId: '6.1',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'match_pairs',
    contextBadge: 'L6 · Phân biệt năng lực & giới hạn của AI',
    prompt: 'Ghép từng khía cạnh với đánh giá chính xác về AI tạo sinh hiện nay:',
    pairs: [
      { id: 'p1', left: 'Thế mạnh của AI', right: 'Tóm tắt nhanh, gợi ý ý tưởng, hỗ trợ luyện ngoại ngữ & giải thích khái niệm' },
      { id: 'p2', left: 'Giới hạn của AI', right: 'Có thể tạo ảo giác sai sự thật, thiếu trải nghiệm sống và cảm xúc thật' },
      { id: 'p3', left: 'Vai trò không thể thay thế của con người', right: 'Tư duy phản biện, chịu trách nhiệm đạo đức, đồng cảm và quyết định cuối cùng' },
    ],
    hint: 'AI là trợ lý tăng cường trí tuệ, con người luôn là chủ thể sáng tạo và chịu trách nhiệm.',
    explanation:
      'Hiểu đúng ranh giới giữa AI và con người giúp em làm chủ kỷ nguyên trí tuệ nhân tạo.',
  },
  {
    id: 'ex-l6-6.2-a',
    competencyId: '6.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · Bộ quy tắc AI học đường',
    prompt:
      'Trường em mời đại diện học sinh góp ý xây dựng "Quy tắc sử dụng AI có trách nhiệm trong trường học". Nguyên tắc cốt lõi nào cần đưa lên hàng đầu?',
    options: [
      'Minh bạch khi có AI hỗ trợ, tuyệt đối không dùng AI gian lận hay tạo nội dung xúc phạm/deepfake, luôn bảo vệ dữ liệu cá nhân và tự kiểm chứng đầu ra',
      'Cho phép dùng AI làm thay toàn bộ bài kiểm tra miễn là giấu kín',
      'Cấm hoàn toàn học sinh tìm hiểu về AI',
      'Tin tuyệt đối mọi câu trả lời của AI mà không cần sách giáo khoa',
    ],
    correctOption:
      'Minh bạch khi có AI hỗ trợ, tuyệt đối không dùng AI gian lận hay tạo nội dung xúc phạm/deepfake, luôn bảo vệ dữ liệu cá nhân và tự kiểm chứng đầu ra',
    hint: '4 trụ cột đạo đức AI: Minh bạch — Trung thực học thuật — An toàn nhân phẩm/dữ liệu — Con người kiểm chứng.',
    explanation:
      'Bộ quy tắc cân bằng giúp học sinh tận dụng sức mạnh AI để học sâu hơn mà vẫn giữ vững đạo đức.',
  },
  {
    id: 'ex-l6-6.2-b',
    competencyId: '6.2',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'true_false',
    contextBadge: 'L6 · Chống lạm dụng Deepfake & giả giọng nói AI',
    prompt: 'Đánh giá hành vi sao chép giọng nói bằng AI:',
    statement:
      'Dùng công cụ AI nhái giọng nói của bạn bè hoặc thầy/cô để gọi điện trêu chọc hay lừa đảo khi chưa có sự đồng ý là hành vi vi phạm nghiêm trọng đạo đức AI và pháp luật.',
    isTrue: true,
    hint: 'Giọng nói và khuôn mặt là dữ liệu sinh trắc học gắn liền với danh tính mỗi người.',
    explanation:
      'Chính xác! Tội phạm mạng hiện nay lợi dụng rất nhiều công nghệ giả giọng nói AI; học sinh cần kiên quyết nói không và biết cảnh báo gia đình.',
  },
  {
    id: 'ex-l6-6.3-a',
    competencyId: '6.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'scenario_choice',
    contextBadge: 'L6 · So sánh & thẩm định công cụ AI',
    prompt:
      'Trước khi giới thiệu một ứng dụng AI học tiếng Anh mới cho cả lớp dùng, Đại sứ Công dân Số cần đánh giá dựa trên tiêu chí nào?',
    options: [
      'Chính sách bảo mật dữ liệu trẻ em, độ chính xác học thuật, tính minh bạch nguồn gốc, chi phí/giới hạn miễn phí và khả năng kiểm soát của giáo viên/phụ huynh',
      'Chỉ xem quảng cáo trên TikTok có nhiều lượt thích hay không',
      'Chọn ứng dụng nào đòi nhiều quyền truy cập camera và danh bạ nhất',
      'Chọn ứng dụng tự làm hộ toàn bộ bài tập về nhà chỉ với 1 nút bấm',
    ],
    correctOption:
      'Chính sách bảo mật dữ liệu trẻ em, độ chính xác học thuật, tính minh bạch nguồn gốc, chi phí/giới hạn miễn phí và khả năng kiểm soát của giáo viên/phụ huynh',
    hint: 'Thẩm định công cụ AI cần nhìn vào an toàn dữ liệu, giá trị giáo dục thật và độ tin cậy.',
    explanation:
      'Biết đánh giá công cụ AI bằng bộ tiêu chí khách quan giúp bảo vệ cả tập thể lớp trước các ứng dụng kém an toàn.',
  },
  {
    id: 'ex-l6-6.3-b',
    competencyId: '6.3',
    level: 6,
    tier: 'mastery',
    unlockMinLevel: 5,
    type: 'classify',
    contextBadge: 'L6 · Kiểm định chất lượng phản hồi AI',
    prompt: 'Phân loại các dấu hiệu trong câu trả lời của AI thành "Đáng tin cậy để tham khảo sâu" và "Cần cảnh giác / Kiểm tra lại ngay":',
    categoryLabels: { safe: 'Đáng tham khảo có kiểm chứng', risk: 'Cảnh giác cao / Nghi ảo giác' },
    classifyItems: [
      { id: 'c1', text: 'AI dẫn ra đường link tài liệu gốc có thật và mở ra khớp đúng nội dung', category: 'safe' },
      { id: 'c2', text: 'AI liệt kê sách và số trang rất cụ thể nhưng tìm trên Google không hề tồn tại cuốn sách đó', category: 'risk' },
      { id: 'c3', text: 'AI thừa nhận thẳng thắn giới hạn thông tin khi gặp sự kiện mới chưa cập nhật', category: 'safe' },
      { id: 'c4', text: 'AI đưa ra lời khuyên y tế/pháp lý chắc nịch thay thế bác sĩ hoặc cơ quan chức năng', category: 'risk' },
    ],
    hint: 'Trích dẫn "ma" (sách/link không tồn tại) và lời khuyên y tế/pháp lý tuyệt đối là dấu hiệu rủi ro lớn của AI.',
    explanation:
      'Khả năng phản biện và kiểm định đầu ra AI là năng lực tối quan trọng của Đại sứ Công dân Số.',
  },
];

export const ASSESSMENT_MASTERY_L5_48: AssessmentExercise[] = L5_MASTERY_48;
export const ASSESSMENT_MASTERY_L6_48: AssessmentExercise[] = L6_MASTERY_48;
export const ASSESSMENT_MASTERY_96: AssessmentExercise[] = [
  ...L5_MASTERY_48,
  ...L6_MASTERY_48,
];
