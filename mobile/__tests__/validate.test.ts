import { codeFromQr, formatLinkCode, linkCodeError, nameError, normalizeLinkCode, normalizePhone, passwordError, phoneError } from "@/lib/validate";

describe("số điện thoại", () => {
  it("chuẩn hoá +84 / 84 / dấu cách", () => {
    expect(normalizePhone("+84 912 345 678")).toBe("0912345678");
    expect(normalizePhone("84912345678")).toBe("0912345678");
    expect(normalizePhone("0912.345.678")).toBe("0912345678");
  });
  it("lỗi nói rõ đã gõ mấy số", () => {
    expect(phoneError("091234567")).toBe("Số điện thoại cần đủ 10 số (bạn đã gõ 9 số).");
    expect(phoneError("")).toBe("Hãy nhập số điện thoại của bạn.");
    expect(phoneError("1912345678")).toBe("Số điện thoại cần bắt đầu bằng số 0.");
    expect(phoneError("0912 345 678")).toBeNull();
  });
});

describe("mật khẩu / tên", () => {
  it("ít nhất 8 ký tự, nói số đã gõ", () => {
    expect(passwordError("abc")).toBe("Mật khẩu cần ít nhất 8 ký tự (bạn đã gõ 3).");
    expect(passwordError("matkhau123")).toBeNull();
    expect(passwordError("")).toBe("Hãy đặt mật khẩu.");
  });
  it("tên", () => {
    expect(nameError(" ")).toBe("Hãy nhập họ tên của bạn.");
    expect(nameError("Hoa")).toBeNull();
  });
});

describe("mã liên kết", () => {
  it("tự viết hoa, tự thêm gạch, cắt 8 ký tự", () => {
    expect(formatLinkCode("k7mx")).toBe("K7MX");
    expect(formatLinkCode("k7mx4")).toBe("K7MX-4");
    expect(formatLinkCode("k7mx-4p2q99")).toBe("K7MX-4P2Q");
    expect(normalizeLinkCode(" k7mx 4p2q ")).toBe("K7MX4P2Q");
  });
  it("lỗi thiếu ký tự", () => {
    expect(linkCodeError("K7MX-4P")).toBe("Mã cần đủ 8 ký tự (bạn đã gõ 6).");
    expect(linkCodeError("")).toBe("Hãy gõ mã 8 ký tự in trên phiếu.");
    expect(linkCodeError("K7MX-4P2Q")).toBeNull();
  });
  it("đọc mã từ QR: link /p/MÃ hoặc mã trần; thứ khác → null", () => {
    expect(codeFromQr("https://teacherduc.me/p/K7MX4P2Q")).toBe("K7MX4P2Q");
    expect(codeFromQr("https://teacherduc.me/p/K7MX-4P2Q/")).toBe("K7MX4P2Q");
    expect(codeFromQr("K7MX-4P2Q")).toBe("K7MX4P2Q");
    expect(codeFromQr("https://example.com/other")).toBeNull();
    expect(codeFromQr("WIFI:S:abc;;")).toBeNull();
  });
});
