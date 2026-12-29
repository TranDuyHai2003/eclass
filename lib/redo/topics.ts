/**
 * Lỗi cụ thể theo từng phần học: lấy từ sổ lỗi sai và bách khoa phương pháp của thầy trước, thiếu mới soạn thêm.
 * Phần có `draft` là phần mới học hoặc chưa học tới, soạn sẵn, chờ thầy duyệt.
 * Mỗi dòng: [mã, nhóm, tên lỗi, cách tránh]. Mã đã lưu trong DB thì không đổi, chỉ thêm.
 */
import type { GroupCode } from "./reasons";

export type Entry = [slug: string, group: GroupCode, label: string, fix: string];
export interface Topic { code: string; grade: 10 | 11 | 12; name: string; match: RegExp; draft?: true; errors: Entry[] }

/** Thứ tự quan trọng: phần nào khớp trước thì lấy */
export const TOPICS: readonly Topic[] = [
  // ---------- Lớp 12 ----------
  { code: "VT12", grade: 12, name: "Vectơ, tọa độ không gian", match: /vec ?to|tam ti cu|he truc toa do|luc cang/, errors: [
    ["ABS", "CT", "Thêm dấu trị tuyệt đối vào góc hai vectơ", "Góc hai vectơ có thể tù. Tích vô hướng âm thì côsin âm."],
    ["ROOT", "CT", "Đo góc khi hai vectơ chưa chung gốc", "Dời hai vectơ về cùng một gốc rồi mới đo góc."],
    ["UNIT", "CACH", "Quên chia độ dài khi lập vectơ vận tốc", "Lấy vectơ chỉ hướng chia cho độ dài của nó, rồi mới nhân với tốc độ."],
    ["FORCE", "CACH", "Cộng thẳng độ lớn các lực", "Lực cộng theo vectơ, phải vẽ hình bình hành lực."],
    ["ROPE", "CACH", "Nhầm góc hoặc số sợi dây ở bài lực căng", "Ghi rõ có mấy sợi dây, góc là góc giữa dây với phương nào."],
    ["PARA", "CACH", "Tìm đỉnh hình bình hành sai thứ tự", "Vẽ bốn đỉnh theo đúng vòng tên, rồi mới viết cặp vectơ bằng nhau."],
    ["RATIO", "TINH", "Xét thẳng hàng bằng tỉ số khi có tọa độ 0", "Có tọa độ bằng 0 thì nhân chéo, không lập tỉ số."],
    ["SUB", "TINH", "Lấy tọa độ đầu trừ cuối", "Vectơ AB là tọa độ B trừ tọa độ A."],
    ["CENTER", "CACH", "Quên kiểm tra tổng hệ số ở bài tâm tỉ cự", "Cộng các hệ số trước. Tổng bằng 0 thì không có tâm tỉ cự."],
  ] },
  { code: "TK12", grade: 12, name: "Thống kê ghép nhóm", match: /khoang bien thien|tu phan vi|phuong sai|do lech chuan|mau so lieu|msl|phan tan|thong ke/, errors: [
    ["ZERO", "CT", "Tính khoảng biến thiên cả nhóm có tần số 0", "Bỏ các nhóm ở hai đầu bảng có tần số bằng 0 rồi mới trừ."],
    ["SX", "TINH", "Đọc nhầm dòng sx trên máy", "Phương sai và độ lệch chuẩn đọc ở dòng có chữ σ."],
    ["VAR", "DE", "Hỏi độ lệch chuẩn mà lấy phương sai", "Độ lệch chuẩn là căn bậc hai của phương sai."],
    ["STABLE", "CT", "Tưởng số lớn hơn thì ổn định hơn", "Độ lệch chuẩn nhỏ hơn mới là đồng đều hơn."],
    ["EDGE", "CACH", "Quên hiệu chỉnh đầu mút 0,5", "Hai nhóm kề nhau không nối liền thì lùi và tiến 0,5 trước khi tính."],
    ["CUM", "TINH", "Cộng dồn tần số sai", "Viết thêm một dòng tần số tích lũy, số cuối phải bằng cỡ mẫu."],
    ["MID", "TINH", "Lấy sai giá trị đại diện", "Giá trị đại diện là trung bình cộng hai đầu mút của nhóm."],
    ["QPOS", "CT", "Chọn nhầm nhóm chứa tứ phân vị", "Tính n/4 hoặc 3n/4 rồi dò trên dòng tần số tích lũy."],
  ] },
  { code: "NH12", grade: 12, name: "Nguyên hàm, tích phân", match: /nguyen ham|tich phan|the tich|dien tich/, errors: [
    ["C", "CT", "Quên hằng số C", "Viết C ngay khi vừa tính xong nguyên hàm."],
    ["TABLE", "CT", "Nhầm công thức nguyên hàm với đạo hàm", "Đạo hàm lại kết quả, phải ra đúng hàm ban đầu."],
    ["INNER", "CT", "Quên chia hệ số của x khi có ax + b", "Đạo hàm lại kết quả để kiểm tra hệ số đứng trước."],
    ["FINDC", "CACH", "Không thay điều kiện để tìm C", "Đề cho giá trị tại một điểm thì thay vào để tìm C."],
    ["CASES", "CACH", "Quên nối C giữa các khoảng của hàm nhiều công thức", "Mỗi khoảng có một C riêng, dùng tính liên tục để nối."],
    ["BOUND", "TINH", "Thay cận sai, lấy dưới trừ trên", "Luôn lấy giá trị ở cận trên trừ giá trị ở cận dưới."],
    ["CHANGE", "CACH", "Đổi biến mà quên đổi cận", "Đặt ẩn mới xong thì đổi cận ngay ở dòng kế tiếp."],
    ["ABS", "CT", "Tính diện tích quên trị tuyệt đối", "Tìm nghiệm trong khoảng, chia đoạn rồi tính diện tích từng đoạn."],
    ["PI", "CT", "Tính thể tích quên π hoặc quên bình phương", "Thể tích tròn xoay có π và có bình phương của hàm số."],
    ["STOP", "CACH", "Tính quãng đường quá lúc xe đã dừng", "Giải vận tốc bằng 0 để biết lúc dừng, rồi mới lấy cận."],
    ["KMH", "TINH", "Quên đổi km/h ra m/s", "Thời gian tính bằng giây thì chia vận tốc km/h cho 3,6."],
    ["AXIS", "CACH", "Gắn trục tọa độ sai", "Chọn gốc ở chỗ đối xứng, rồi thử lại một điểm đã biết trên đường cong."],
  ] },
  { code: "OX12", grade: 12, name: "Oxyz", match: /oxyz|mat phang|duong thang|mat cau|tich co huong/, errors: [
    ["NU", "CT", "Nhầm vectơ pháp tuyến với vectơ chỉ phương", "Mặt phẳng dùng pháp tuyến, đường thẳng dùng chỉ phương."],
    ["NORMAL", "CT", "Lấy sai vectơ pháp tuyến của mặt phẳng", "Đọc đủ hệ số của x, y, z. Thiếu chữ nào thì ghi số 0 vào chỗ đó."],
    ["POINT", "CT", "Sai điểm, sai dấu tọa độ điểm khi viết phương trình", "Đúng vectơ rồi vẫn phải thay điểm vào thử lại."],
    ["SEG", "CT", "Viết sai phương trình đoạn chắn", "Mẫu số là tọa độ giao điểm trên từng trục, giữ cả dấu trừ."],
    ["DIR", "CT", "Đọc sai vectơ chỉ phương khi hệ số của x, y, z khác 1", "Đưa hệ số của x, y, z về 1 rồi mới đọc mẫu số."],
    ["CROSS", "TINH", "Tính tích có hướng sai dấu", "Nhân vô hướng kết quả với từng vectơ ban đầu, phải ra 0."],
    ["COEF", "CT", "Tính khoảng cách hai mặt phẳng khi chưa đưa hết về cùng hệ số", "Đưa hệ số của x, y, z về giống hệt nhau rồi mới tính."],
    ["DISTABS", "CT", "Quên trị tuyệt đối hoặc quên chia căn ở khoảng cách", "Nhớ trị tuyệt đối ở tử, căn ở mẫu."],
    ["ANGLE", "CT", "Nhầm sin với cos khi tính góc", "Góc giữa đường và mặt dùng sin. Hai đường hoặc hai mặt dùng cos."],
    ["SPHERE", "TINH", "Đọc sai dấu tâm, quên khai căn bán kính", "Tâm lấy ngược dấu trong ngoặc, vế phải là bán kính bình phương."],
    ["SYM", "DE", "Hỏi điểm đối xứng mà chọn hình chiếu", "Tìm được hình chiếu H rồi còn phải lấy 2H trừ M."],
    ["PARALLEL", "CACH", "Quên loại trường hợp song song khi xét cắt nhau", "Đồng phẳng rồi vẫn phải kiểm tra hai chỉ phương không cùng phương."],
    ["PROJ", "CACH", "Tìm hình chiếu của đường lên mặt sai bước", "Lấy giao điểm và hình chiếu của một điểm, rồi nối lại."],
    ["TIME", "CACH", "Hai vật cùng chuyển động mà tính khoảng cách hai đường", "Viết vị trí hai vật theo cùng thời gian t rồi tìm khoảng cách nhỏ nhất."],
    ["SPEED", "CACH", "Quên chia độ dài khi lập vị trí theo thời gian", "Chia vectơ chỉ hướng cho độ dài của nó rồi mới nhân tốc độ."],
    ["STOP", "CACH", "Lấy thời gian quá lúc vật đã dừng", "Tính thời gian đi hết đoạn đường trước để giới hạn t."],
    ["CHORD", "CACH", "Điểm xuất phát nằm trong mặt cầu mà vẫn lấy cả dây cung", "So khoảng cách tới tâm với bán kính trước. Đã ở trong thì chỉ tính tới chỗ ra."],
    ["CIRCLE", "CACH", "Khoảng cách từ điểm tới đường tròn mà quên Pythagore", "Hạ vuông góc xuống mặt phẳng chứa đường tròn rồi mới dùng Pythagore."],
    ["MIRROR", "CT", "Nhầm đối xứng qua trục, qua mặt phẳng, qua gốc O", "Đối xứng qua trục nào thì giữ tọa độ của trục đó, đổi dấu hai tọa độ còn lại."],
    ["COORD", "TINH", "Tính độ dài mà bỏ sót một tọa độ", "Đoạn thẳng trong không gian phải tính đủ hiệu của cả x, y, z."],
    ["WHICHANG", "CACH", "Xác định nhầm góc cần tính", "Tô hai đường tạo nên góc trên hình rồi mới dùng công thức."],
    ["HEADING", "CACH", "Lấy sai dấu tọa độ theo hướng đi", "Vẽ mũi tên lên hình, đi ngược chiều trục nào thì tọa độ đó âm."],
  ] },
  { code: "HS12", grade: 12, name: "Hàm số, đạo hàm", match: /ham so|don dieu|cuc tri|lon nhat|nho nhat|tiem can|max|dao ham|su bien thien|tiep tuyen|bien luan|loi nhuan/, errors: [
    ["DER", "TINH", "Tính đạo hàm sai", "Làm chậm lại từng số hạng, chú ý đạo hàm của thương và hàm hợp."],
    ["XY", "DE", "Nhầm điểm cực trị với giá trị cực trị", "Đạt cực trị tại x, giá trị cực trị là y, còn đồ thị thì cần cả hai tọa độ."],
    ["FPRIME", "DE", "Nhìn đồ thị f′ mà tưởng là đồ thị f", "Khoanh tên hàm ghi cạnh đồ thị trước khi đọc."],
    ["TOUCH", "CT", "Tính cả nghiệm mà đạo hàm không đổi dấu", "Chỉ lấy chỗ đồ thị f′ cắt xuyên qua trục hoành."],
    ["DOMAIN", "CT", "Quên tập xác định khi xét đơn điệu", "Viết tập xác định ở dòng đầu, không gộp hai khoảng bị đứt."],
    ["TCD", "CACH", "Thấy nghiệm của mẫu là kết luận tiệm cận đứng", "Thay nghiệm của mẫu lên tử, bằng 0 thì phải rút gọn trước."],
    ["TCN", "CACH", "Quên xét x dần tới âm vô cực", "Có căn thì tính riêng hai phía, phía âm nhớ căn x² bằng −x."],
    ["ENDS", "CACH", "Tìm lớn nhất, nhỏ nhất mà quên hai đầu mút", "Trên một đoạn thì so cả giá trị ở hai đầu với giá trị tại điểm tới hạn."],
    ["REAL", "CACH", "Quên điều kiện thực tế của ẩn", "Ghi khoảng của ẩn trước khi đạo hàm, nghiệm ngoài khoảng thì bỏ."],
    ["M", "CACH", "Biện luận m thiếu dấu bằng hoặc thiếu trường hợp", "Thử lại chính giá trị m ở biên."],
    ["COMP", "CT", "Quên nhân đạo hàm bên trong ở hàm hợp", "Đạo hàm bên ngoài xong nhân thêm đạo hàm của phần bên trong."],
  ] },
  { code: "XS12", grade: 12, name: "Xác suất có điều kiện", match: /xac suat|bayes/, draft: true, errors: [
    ["AB", "CT", "Nhầm P(A|B) với P(B|A)", "Điều kiện nằm sau dấu gạch, đọc lại đề xem việc nào đã xảy ra."],
    ["JOINT", "CT", "Nhầm xác suất có điều kiện với xác suất cả hai cùng xảy ra", "Đề nói “biết rằng” thì là có điều kiện."],
    ["TREE", "CACH", "Vẽ sơ đồ cây thiếu nhánh", "Các nhánh ra từ cùng một điểm cộng lại phải bằng 1."],
    ["TOTAL", "CACH", "Quên cộng đủ các trường hợp", "Cộng hết các đường dẫn tới biến cố cần tìm."],
    ["INDEP", "CT", "Tự coi hai biến cố là độc lập", "Đề không nói độc lập thì phải kiểm tra."],
    ["REPLACE", "DE", "Không để ý có trả lại hay không", "Gạch chân chữ trả lại, lấy lần lượt, lấy cùng lúc."],
  ] },
  // ---------- Lớp 11 ----------
  { code: "GH11", grade: 11, name: "Giới hạn, liên tục", match: /gioi han|lien tuc/, errors: [
    ["NEGROOT", "CT", "Đưa x ra khỏi căn ở âm vô cực quên dấu trừ", "x dần tới âm vô cực thì căn x² bằng −x."],
    ["DEGREE", "DE", "Nhìn nhầm bậc cao nhất của tử và mẫu", "Khoanh số mũ cao nhất của tử và của mẫu trước khi so."],
    ["GRAPH", "DE", "Đọc giới hạn trên đồ thị nhầm chỗ", "Đặt bút đúng số đó trên trục Ox rồi mới nhìn lên đồ thị."],
    ["FACTOR", "TINH", "Phân tích tam thức quên hệ số a", "Nhân ngược lại để kiểm tra hệ số của x²."],
    ["ZERO", "CT", "Gặp 0/0 mà kết luận luôn", "Phải phân tích thành nhân tử hoặc nhân liên hợp rồi rút gọn."],
    ["SIDE", "CT", "Nhầm giới hạn trái với giới hạn phải", "Dấu trừ trên đầu chỉ bên trái của số đó, không phải số âm."],
    ["INFSIGN", "TINH", "Sai dấu khi kết quả là vô cực", "Xét dấu tử và dấu mẫu riêng rồi mới kết luận."],
    ["CONT", "CACH", "Xét liên tục mà quên so với giá trị tại điểm", "Cần cả ba số bằng nhau: giới hạn trái, giới hạn phải, f tại điểm đó."],
    ["DOMAIN", "CT", "Rút gọn trước khi xem hàm có xác định không", "Hàm không xác định tại điểm đó thì gián đoạn luôn."],
    ["ROOTS", "CACH", "Chứng minh có nghiệm mà chưa chuyển về bằng 0", "Chuyển hết sang một vế rồi mới xét dấu ở hai đầu."],
    ["SUMINF", "CT", "Dùng tổng cấp số nhân lùi vô hạn sai điều kiện", "Chỉ dùng khi công bội có trị tuyệt đối nhỏ hơn 1."],
  ] },
  { code: "TK11", grade: 11, name: "Thống kê ghép nhóm", match: /ghep nhom|trung vi|tu phan vi|mau so lieu|msl|so trung binh/, errors: [
    ["EDGE", "CACH", "Quên hiệu chỉnh đầu mút 0,5", "Hai nhóm kề nhau không nối liền thì lùi và tiến 0,5 trước khi tính."],
    ["CUM", "TINH", "Cộng dồn tần số sai", "Viết thêm một dòng tần số tích lũy, số cuối phải bằng cỡ mẫu."],
    ["MID", "TINH", "Lấy sai giá trị đại diện", "Giá trị đại diện là trung bình cộng hai đầu mút của nhóm."],
    ["GROUP", "CT", "Chọn nhầm nhóm chứa trung vị, tứ phân vị", "Tính n/2, n/4, 3n/4 rồi dò trên dòng tần số tích lũy."],
    ["MODE", "CT", "Nhầm công thức mốt với trung vị", "Mốt so tần số với hai nhóm bên cạnh, trung vị dùng tần số tích lũy."],
    ["Q13", "DE", "Nhầm Q1 với Q3 ở bài nhóm nhanh nhất, cao nhất", "Xem số càng lớn càng tốt hay càng nhỏ càng tốt."],
    ["EXACT", "CT", "Tưởng bảng ghép nhóm cho biết đúng từng số", "Bảng ghép nhóm chỉ cho ước lượng, không biết từng giá trị."],
  ] },
  { code: "DS11", grade: 11, name: "Dãy số, cấp số", match: /day so|cap so|csc|csn|bong nay|lai kep|tien luong/, errors: [
    ["N1", "CT", "Nhân n thay vì n − 1 ở số hạng thứ n", "Thử lại với n = 1, phải ra đúng số hạng đầu."],
    ["SNUN", "DE", "Nhầm tổng Sn với số hạng un", "Gạch chân chữ “số hạng” hoặc chữ “tổng” trong đề."],
    ["COUNT", "TINH", "Đếm thiếu một số hạng", "Số số hạng bằng (cuối trừ đầu) chia công sai rồi cộng 1."],
    ["YEAR", "CACH", "Nhầm đầu năm thứ n với sau n năm", "Thử với n = 1 xem đã tăng hoặc giảm mấy lần."],
    ["FIRST", "CACH", "Lấy giá lúc mới mua làm số hạng đầu", "Vẽ mốc 0 là lúc mua, sau năm thứ nhất mới là số hạng đầu."],
    ["QSIGN", "CT", "Nhầm dấu của công bội", "Dãy cùng một dấu thì công bội dương, đan dấu thì công bội âm."],
    ["SQRT", "CACH", "Lấy căn mà quên hai dấu", "Bình phương bằng tích hai số bên cạnh thì có hai giá trị."],
    ["INDEX", "DE", "Thay số thẳng vào n khi chỉ số bị lệch", "Cho cả chỉ số dưới chân u bằng số đề hỏi để tìm n."],
    ["SN1", "CT", "Tìm un từ Sn mà quên xét riêng số hạng đầu", "Công thức Sn trừ S của n − 1 chỉ dùng khi n từ 2 trở lên."],
    ["BOUNCE", "CACH", "Bài bóng nảy quên nhân đôi quãng nảy", "Lần rơi đầu tính một lần, các lần nảy sau tính lên và xuống."],
    ["PERIOD", "DE", "Quên đổi năm ra tháng hoặc ra quý", "Gạch chân kỳ hạn, đổi cả lãi suất và số kỳ."],
  ] },
  { code: "LG11", grade: 11, name: "Lượng giác", match: /luong giac/, errors: [
    ["RAD", "TINH", "Để máy sai chế độ độ, radian", "Nhìn chữ D hoặc R trên màn hình máy trước khi bấm."],
    ["SIGN", "CT", "Xác định sai dấu sin, cos theo góc phần tư", "Vẽ nhanh đường tròn lượng giác và chấm điểm vào."],
    ["ARC", "CT", "Tính độ dài cung mà để góc bằng độ", "Đổi góc ra radian rồi mới nhân với bán kính."],
    ["ADD", "CT", "Nhầm công thức cộng, công thức nhân đôi", "Thử lại công thức bằng một góc quen thuộc như 30°."],
    ["SQUARE", "CT", "Cho sin², cos² nhận giá trị âm", "sin² và cos² nằm từ 0 đến 1."],
    ["DOMAIN", "CACH", "Quên điều kiện xác định khi có tan, cot, mẫu", "Viết điều kiện ở dòng đầu, cuối bài đối chiếu lại."],
    ["FAMILY", "CT", "Thiếu một họ nghiệm", "Phương trình sin và cos đều có hai họ nghiệm."],
    ["PERIOD", "CT", "Nhầm k2π với kπ", "sin, cos cộng k2π. tan, cot cộng kπ."],
    ["DIVK", "TINH", "Chia hệ số của x mà quên chia k2π", "Chia thì chia cả vế, gồm cả phần có k."],
    ["COUNTK", "TINH", "Đếm sai số nghiệm trong khoảng", "Giải bất phương trình theo k, để ý ngoặc tròn hay ngoặc vuông."],
    ["TWOPOS", "CACH", "Bài vòng quay chỉ lấy một vị trí", "Cùng một độ cao thường có hai vị trí, vẽ đường ngang để thấy."],
  ] },
  { code: "VG11", grade: 11, name: "Quan hệ vuông góc", match: /vuong goc/, draft: true, errors: [
    ["TWO", "CT", "Chứng minh vuông góc mặt mà chỉ có một đường", "Phải vuông góc với hai đường cắt nhau nằm trong mặt đó."],
    ["FOOT", "CACH", "Xác định sai chân đường vuông góc", "Xem mặt nào vuông góc với đáy, kẻ vuông góc vào giao tuyến."],
    ["ANGLE", "CACH", "Xác định sai góc giữa đường và mặt", "Góc giữa đường với hình chiếu của chính nó lên mặt."],
    ["DIHEDRAL", "CACH", "Lấy sai góc giữa hai mặt phẳng", "Từ giao tuyến kẻ hai đường cùng vuông góc với giao tuyến."],
    ["MOVE", "TINH", "Dời khoảng cách sai tỉ số", "Vẽ tam giác đồng dạng, so khoảng cách từ hai điểm tới giao điểm."],
    ["VOL", "CT", "Quên một phần ba ở thể tích khối chóp", "Khối chóp có một phần ba, khối lăng trụ thì không."],
    ["DRAW", "CACH", "Nhìn hình vẽ tưởng vuông góc", "Chỉ dùng vuông góc khi đề cho hoặc đã chứng minh."],
  ] },
  { code: "SS11", grade: 11, name: "Quan hệ song song", match: /song song|giao tuyen|giao diem|thiet dien|menelaus|khong gian|dong quy|cuon chieu/, errors: [
    ["OUT", "CT", "Quên điều kiện đường nằm ngoài mặt phẳng", "Viết đủ ba dòng, dòng đầu là đường không nằm trong mặt."],
    ["CUTTING", "CT", "Chứng minh hai mặt song song mà thiếu hai đường cắt nhau", "Hai đường dùng để chứng minh phải cắt nhau."],
    ["SKEW", "CACH", "Lấy giao điểm của hai đường chéo nhau", "Hai đường phải cùng nằm trong một mặt phẳng mới cắt nhau được."],
    ["LINE", "CACH", "Tìm giao tuyến mới có một điểm chung", "Cần hai điểm chung, hoặc một điểm chung và phương song song."],
    ["AUX", "CACH", "Không tìm được mặt phẳng phụ để lấy giao điểm", "Chọn mặt phẳng chứa đường đó và dễ tìm giao tuyến với mặt còn lại."],
    ["SECTION", "CACH", "Vẽ thiết diện thiếu cạnh", "Kiểm tra lần lượt từng mặt của hình xem có đoạn giao không."],
    ["THALES", "TINH", "Lập tỉ số sai cặp cạnh", "Viết tên đoạn theo cùng chiều, xuất phát từ cùng một đỉnh."],
    ["BOX", "CT", "Cộng sai cặp cạnh khi mặt phẳng cắt hình hộp", "Hai cạnh bên đối diện nhau đi với nhau."],
    ["FROM", "DE", "Tính đoạn từ đáy dưới mà đề hỏi từ đáy trên", "Khoanh tên đoạn đề hỏi trước khi ghi đáp số."],
    ["STATE", "CT", "Tưởng không có điểm chung là song song", "Không có điểm chung thì vẫn có thể chéo nhau."],
  ] },
  { code: "ML11", grade: 11, name: "Mũ, logarit", match: /luy thua|logarit|ham so mu|phuong trinh mu/, draft: true, errors: [
    ["POWER", "CT", "Nhầm cộng số mũ với nhân số mũ", "Nhân hai lũy thừa thì cộng số mũ, lũy thừa của lũy thừa thì nhân."],
    ["NEGEXP", "CT", "Sai với số mũ âm, số mũ phân số", "Số mũ âm là nghịch đảo, số mũ phân số là căn."],
    ["LOGSUM", "CT", "Tách log của một tổng", "Chỉ log của tích và của thương mới tách được."],
    ["COND", "CACH", "Quên điều kiện của logarit", "Biểu thức trong log dương, cơ số dương và khác 1."],
    ["FLIP", "CT", "Quên đổi chiều khi cơ số nhỏ hơn 1", "Cơ số nằm giữa 0 và 1 thì đổi chiều bất phương trình."],
    ["BASE", "TINH", "Đưa về cùng cơ số sai", "Viết từng số thành lũy thừa của cùng một cơ số ra nháp."],
    ["REAL", "CACH", "Lập sai số kỳ ở bài lãi suất, tăng trưởng", "Thử với một kỳ xem công thức có đúng không."],
  ] },
  { code: "XS11", grade: 11, name: "Xác suất", match: /xac suat|bien co/, draft: true, errors: [
    ["UNION", "CT", "Cộng xác suất mà quên trừ phần chung", "Hai biến cố có thể cùng xảy ra thì phải trừ phần chung."],
    ["INDEP", "CT", "Nhân xác suất khi hai biến cố không độc lập", "Kiểm tra việc này có ảnh hưởng tới việc kia không."],
    ["COMPL", "CACH", "Không nghĩ tới biến cố đối", "Thấy chữ “ít nhất một” thì lấy 1 trừ biến cố đối."],
    ["CASES", "CACH", "Đếm thiếu trường hợp", "Liệt kê các trường hợp ra trước, rồi tính từng cái."],
    ["SPACE", "CACH", "Đếm sai số kết quả có thể xảy ra", "Xác định lấy cùng lúc hay lấy lần lượt trước khi đếm."],
  ] },
  { code: "DH11", grade: 11, name: "Đạo hàm", match: /dao ham|tiep tuyen/, draft: true, errors: [
    ["QUOT", "CT", "Nhầm công thức đạo hàm của tích, của thương", "Viết công thức ra nháp trước khi thay số."],
    ["COMP", "CT", "Quên nhân đạo hàm bên trong ở hàm hợp", "Đạo hàm bên ngoài xong nhân thêm đạo hàm của phần bên trong."],
    ["TRIG", "CT", "Sai dấu đạo hàm của cos, cot", "Đạo hàm của cos và cot có dấu trừ."],
    ["ATTHROUGH", "DE", "Nhầm tiếp tuyến tại điểm với đi qua điểm", "Đi qua điểm thì phải gọi tiếp điểm chưa biết."],
    ["POINT", "CACH", "Quên tìm tung độ tiếp điểm", "Cần đủ hoành độ, tung độ và hệ số góc."],
  ] },
  // ---------- Lớp 10 ----------
  { code: "MD10", grade: 10, name: "Mệnh đề, tập hợp", match: /menh de|tap hop/, errors: [
    ["IMPLY", "CT", "Xét sai mệnh đề kéo theo", "Chỉ sai khi vế trước đúng mà vế sau sai."],
    ["NOT", "CT", "Phủ định sai chữ “mọi”, chữ “tồn tại”", "Phủ định thì đổi “mọi” thành “tồn tại” và đổi cả dấu so sánh."],
    ["EMPTY", "CT", "Quên trường hợp tập rỗng", "Có tham số ở hai đầu thì xét tập rỗng trước."],
    ["ENDPOINT", "TINH", "Lấy nhầm dấu bằng ở đầu mút", "Thay chính giá trị ở biên vào hai tập để kiểm tra."],
    ["BRACKET", "DE", "Nhìn nhầm ngoặc tròn với ngoặc vuông", "Ngoặc vuông là có lấy, ngoặc tròn là không lấy."],
    ["AXIS", "CACH", "Tìm giao, hợp, hiệu trên trục số sai", "Vẽ hai trục số chồng nhau rồi gạch bỏ phần không lấy."],
    ["VENN", "CACH", "Đếm trùng ở bài biểu đồ Ven", "Điền phần chung ở giữa trước, rồi mới điền ra ngoài."],
    ["SUBSET", "CT", "Nhầm phần tử với tập con", "Phần tử dùng dấu thuộc, tập con dùng dấu chứa trong."],
  ] },
  { code: "BPT10", grade: 10, name: "Bất phương trình hai ẩn", match: /bat phuong trinh|bpt/, errors: [
    ["SIDE", "CACH", "Gạch nhầm miền nghiệm", "Thay thử điểm O hoặc một điểm dễ tính vào bất phương trình."],
    ["DASH", "CT", "Nhầm có lấy bờ hay không lấy bờ", "Có dấu bằng thì lấy bờ, không có thì vẽ nét đứt."],
    ["LINE", "TINH", "Vẽ sai đường thẳng", "Tìm hai điểm rồi thay lại một điểm để kiểm tra."],
    ["VERTEX", "TINH", "Tìm sai tọa độ đỉnh của miền", "Giải lại hệ hai đường cắt nhau ở đỉnh đó."],
    ["MODEL", "CACH", "Lập thiếu điều kiện từ đề thực tế", "Gạch chân từng con số trong đề, mỗi số một điều kiện."],
    ["POSITIVE", "CACH", "Quên ẩn không âm, ẩn là số nguyên", "Số sản phẩm, số người thì không âm và là số nguyên."],
    ["ATLEAST", "DE", "Nhầm “ít nhất” với “nhiều nhất”", "Ít nhất là lớn hơn hoặc bằng, nhiều nhất là nhỏ hơn hoặc bằng."],
  ] },
  { code: "HT10", grade: 10, name: "Hệ thức lượng", match: /he thuc luong|luong giac/, errors: [
    ["OBTUSE", "CT", "Sai dấu cos, tan của góc tù", "Góc tù chỉ có sin dương, còn cos, tan, cot đều âm."],
    ["COSINE", "CT", "Nhớ sai định lí côsin", "Cạnh đối diện góc đứng một mình, có trừ hai lần tích với cos."],
    ["SINE", "CACH", "Lập định lí sin sai cặp cạnh và góc", "Cạnh nào đi với góc đối diện của cạnh đó."],
    ["R", "CT", "Nhầm bán kính nội tiếp với ngoại tiếp", "R lớn là ngoại tiếp, r nhỏ là nội tiếp."],
    ["TWOANG", "CACH", "Quên góc tù khi tìm góc từ sin", "Một giá trị sin có thể ra góc nhọn hoặc góc tù."],
    ["HEIGHT", "CACH", "Quên cộng chiều cao giác kế, tầm mắt", "Viết sẵn dòng cộng chiều cao đó trước khi tính."],
    ["MODEL", "CACH", "Vẽ sai hình từ đề thực tế", "Vẽ lại hình, ghi đủ góc và cạnh đề cho rồi mới tính."],
    ["DEG", "TINH", "Để máy ở chế độ radian", "Nhìn chữ D trên màn hình máy trước khi bấm."],
  ] },
  { code: "VT10", grade: 10, name: "Vectơ", match: /vec ?to|tich vo huong|tam ti cu|hinh chieu/, errors: [
    ["ROOT", "CT", "Đo góc khi hai vectơ chưa chung gốc", "Dời hai vectơ về cùng một gốc rồi mới đo góc."],
    ["DIR", "CT", "Sai dấu khi hai vectơ ngược hướng", "Điểm nằm giữa thì hai vectơ ngược hướng, hệ số phải âm."],
    ["THREE", "CT", "Dùng nhầm quy tắc ba điểm, quy tắc trừ", "Cộng thì nối đuôi nhau, trừ thì chung điểm đầu."],
    ["PARA", "CACH", "Tìm đỉnh hình bình hành sai thứ tự", "Vẽ bốn đỉnh theo đúng vòng tên, rồi mới viết cặp vectơ bằng nhau."],
    ["COEF", "CACH", "Đảo hệ số khi phân tích vectơ", "Điểm gần đỉnh nào thì hệ số đi với đỉnh đó lớn hơn."],
    ["FORCE", "CACH", "Cộng thẳng độ lớn các lực", "Lực cộng theo vectơ, phải vẽ hình bình hành lực."],
    ["UNIT", "CACH", "Quên chia độ dài khi lập vectơ vận tốc", "Lấy vectơ chỉ hướng chia cho độ dài của nó, rồi mới nhân với tốc độ."],
    ["IJ", "DE", "Đọc ngược tọa độ khi đề viết j trước i", "Số đi với i là hoành độ, số đi với j là tung độ."],
    ["SUB", "TINH", "Lấy tọa độ đầu trừ cuối", "Vectơ AB là tọa độ B trừ tọa độ A."],
    ["SUMZERO", "CACH", "Quên kiểm tra tổng hệ số ở bài tâm tỉ cự", "Cộng các hệ số trước. Tổng bằng 0 thì không có tâm tỉ cự."],
    ["SAMESIDE", "CACH", "Quên xét hai điểm cùng phía hay khác phía", "Thay tọa độ hai điểm vào xem cùng dấu hay khác dấu."],
  ] },
  { code: "TK10", grade: 10, name: "Sai số, mẫu số liệu", match: /sai so|gan dung|xu the|phan tan|mau so lieu|thong ke/, errors: [
    ["ROUND", "CT", "Quy tròn sai hàng", "Xem hàng của độ chính xác d, rồi quy tròn ở hàng ngay bên trái."],
    ["REL", "CT", "Nhầm sai số tuyệt đối với sai số tương đối", "Sai số tương đối là lấy sai số tuyệt đối chia cho số gần đúng."],
    ["SORT", "TINH", "Quên sắp xếp trước khi tìm trung vị", "Xếp số từ nhỏ đến lớn rồi mới đếm."],
    ["EVEN", "CT", "Sai trung vị khi số lượng là số chẵn", "Số lượng chẵn thì lấy trung bình cộng của hai số ở giữa."],
    ["SX", "TINH", "Đọc nhầm dòng sx trên máy", "Phương sai và độ lệch chuẩn đọc ở dòng có chữ σ."],
    ["OUTLIER", "CACH", "Tìm sai giá trị bất thường", "Tính hai mốc từ Q1, Q3 và 1,5 lần khoảng tứ phân vị."],
    ["FREQ", "TINH", "Quên nhập tần số", "Tổng tần số trên máy phải bằng cỡ mẫu."],
  ] },
  { code: "OXY10", grade: 10, name: "Oxy, đường tròn, conic", match: /duong thang|duong tron|conic|elip|hypebol|parabol trong|toa do trong mat phang/, draft: true, errors: [
    ["NU", "CT", "Nhầm vectơ pháp tuyến với vectơ chỉ phương", "Đổi qua lại thì đảo hai số và đổi dấu một số."],
    ["CIRCLE", "TINH", "Đọc sai tâm, quên khai căn bán kính", "Tâm lấy ngược dấu trong ngoặc, vế phải là bán kính bình phương."],
    ["DIST", "CT", "Quên trị tuyệt đối hoặc căn ở khoảng cách", "Trị tuyệt đối ở tử, căn ở mẫu."],
    ["TANGENT", "CACH", "Viết tiếp tuyến sai điều kiện", "Khoảng cách từ tâm tới tiếp tuyến bằng bán kính."],
    ["ABC", "CT", "Nhầm công thức a, b, c của elip và hypebol", "Elip lấy c² bằng a² trừ b², hypebol thì cộng."],
  ] },
  { code: "DEM10", grade: 10, name: "Đếm, xác suất", match: /to hop|quy tac dem|hoan vi|chinh hop|nhi thuc|xac suat/, draft: true, errors: [
    ["ORDER", "CT", "Nhầm tổ hợp với chỉnh hợp", "Đổi chỗ mà ra kết quả khác thì dùng chỉnh hợp."],
    ["ADDMUL", "CT", "Nhầm quy tắc cộng với quy tắc nhân", "Chia trường hợp thì cộng, làm nhiều bước thì nhân."],
    ["ZERO", "CACH", "Quên chữ số đầu khác 0", "Chọn chữ số có điều kiện trước."],
    ["TWICE", "CACH", "Đếm trùng hoặc đếm thiếu", "Thử lại bằng cách liệt kê với số nhỏ."],
    ["COMPL", "CACH", "Không nghĩ tới đếm phần bù", "Thấy chữ “ít nhất một” thì lấy tất cả trừ phần không có."],
    ["TERM", "TINH", "Sai số hạng trong khai triển nhị thức", "Viết số hạng tổng quát rồi mới tìm k."],
  ] },
  { code: "HS10", grade: 10, name: "Hàm số, hàm bậc hai", match: /ham so|parabol|bac hai|xet dau|tam thuc/, errors: [
    ["DOMAIN", "CT", "Tìm thiếu điều kiện xác định", "Có mẫu thì mẫu khác 0, có căn thì trong căn không âm."],
    ["BOTH", "CT", "Căn nằm ở mẫu mà vẫn lấy dấu bằng", "Căn ở mẫu thì biểu thức trong căn phải dương."],
    ["VERTEX", "TINH", "Tính sai tọa độ đỉnh parabol", "Hoành độ đỉnh là −b chia 2a, rồi thay vào tìm tung độ."],
    ["VARIATION", "CT", "Nhầm chiều đồng biến, nghịch biến", "Hệ số a dương thì giảm trước tăng sau, a âm thì ngược lại."],
    ["SIGN", "CT", "Xét dấu tam thức sai", "Trong khoảng hai nghiệm thì trái dấu với a, ngoài thì cùng dấu."],
    ["INTERVAL", "CACH", "Tìm lớn nhất, nhỏ nhất mà quên xem đỉnh có trong đoạn không", "Đỉnh nằm ngoài đoạn thì chỉ so hai đầu mút."],
    ["GATE", "CACH", "Gắn trục sai ở bài cổng, cầu parabol", "Đặt gốc ở chỗ đối xứng rồi thử lại một điểm đã biết."],
    ["MINMAX", "DE", "Hỏi giá trị lớn nhất mà trả lời hoành độ", "Giá trị lớn nhất là tung độ, còn tại đâu mới là hoành độ."],
  ] },
];

const plain = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Bài ôn nhiều chương, đề thi: không đoán phần, để em tự chọn */
const MIXED = /cuoi (hoc )?ki|cuoi ky|giua (hoc )?ki|luyen de|on thi|de cuong|\bhki\b|de kscl (so|nguyen|bac)|phong luyen/;

export interface Area { topic: string | null; grade: number | null }

/** Câu này thuộc phần nào: xem tên bài và tên đề trước, không rõ thì xem tên chương */
export function areaOf(t: { lesson?: string | null; test?: string | null; chapter?: string | null; course?: string | null }): Area {
  const g = plain(t.course).match(/\b(10|11|12)\b/);
  const grade = g ? Number(g[1]) : null;
  const near = plain(`${t.lesson ?? ""} ${t.test ?? ""}`);
  const chapter = plain(t.chapter);
  if (MIXED.test(near) || MIXED.test(chapter)) return { topic: null, grade };
  const find = (s: string) => TOPICS.find((x) => (grade === null || x.grade === grade) && x.match.test(s));
  const hit = find(near) ?? find(chapter);
  return { topic: hit?.code ?? null, grade: grade ?? hit?.grade ?? null };
}
export const topicsFor = (grade: number | null) => TOPICS.filter((t) => grade === null || t.grade === grade);
