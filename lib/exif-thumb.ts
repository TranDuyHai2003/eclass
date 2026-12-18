/**
 * Ảnh nhỏ (~160px) máy ảnh điện thoại nhúng sẵn trong tệp JPEG (EXIF IFD1). Đọc vài chục KB đầu tệp là có,
 * không phải giải mã ảnh lớn → hiện ảnh xem trước ngay khi học sinh vừa chọn ảnh, không tốn RAM
 * (hiện thẳng ảnh gốc 12MP dù chỉ 48px vẫn bị giải mã nguyên cỡ ~48MB mỗi ảnh — đo 18/12/2026).
 */

export type ExifThumbLocation = { start: number; length: number; orientation: number };

/** Đọc vị trí ảnh nhỏ + hướng xoay trong bộ đệm đầu tệp JPEG. Không có / tệp lạ → null (không ném lỗi). */
export function findExifThumbnail(buf: ArrayBuffer): ExifThumbLocation | null {
  try {
    const v = new DataView(buf);
    const len = v.byteLength;
    if (len < 4 || v.getUint16(0) !== 0xffd8) return null;
    let off = 2;
    while (off + 4 <= len) {
      const marker = v.getUint16(off);
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null; // hết phần đầu tệp (SOS) mà chưa thấy EXIF
      const size = v.getUint16(off + 2);
      if (marker === 0xffe1 && off + 10 <= len && v.getUint32(off + 4) === 0x45786966 && v.getUint16(off + 8) === 0) {
        return parseTiff(v, off + 10, Math.min(len, off + 2 + size));
      }
      off += 2 + size;
    }
    return null;
  } catch {
    return null;
  }
}

function parseTiff(v: DataView, tiff: number, end: number): ExifThumbLocation | null {
  const order = v.getUint16(tiff);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const le = order === 0x4949;
  if (v.getUint16(tiff + 2, le) !== 42) return null;
  const u16 = (o: number) => v.getUint16(o, le);
  const u32 = (o: number) => v.getUint32(o, le);

  let orientation = 1;
  const ifd0 = tiff + u32(tiff + 4);
  if (ifd0 + 2 > end) return null;
  const n0 = u16(ifd0);
  if (ifd0 + 2 + n0 * 12 + 4 > end) return null;
  for (let i = 0; i < n0; i++) {
    const e = ifd0 + 2 + i * 12;
    if (u16(e) === 0x0112) orientation = u16(e + 8);
  }
  const ifd1Rel = u32(ifd0 + 2 + n0 * 12);
  if (!ifd1Rel) return null;
  const ifd1 = tiff + ifd1Rel;
  if (ifd1 + 2 > end) return null;
  const n1 = u16(ifd1);
  if (ifd1 + 2 + n1 * 12 > end) return null;
  let start = 0;
  let length = 0;
  for (let i = 0; i < n1; i++) {
    const e = ifd1 + 2 + i * 12;
    const tag = u16(e);
    if (tag === 0x0201) start = tiff + u32(e + 8);
    if (tag === 0x0202) length = u32(e + 8);
  }
  if (!start || !length || start + length > v.byteLength) return null;
  if (v.getUint16(start) !== 0xffd8) return null; // ảnh nhỏ phải là JPEG
  return { start, length, orientation: orientation >= 1 && orientation <= 8 ? orientation : 1 };
}

/** Góc xoay CSS để ảnh nhỏ đứng đúng chiều (ảnh nhỏ không tự mang hướng xoay của ảnh lớn) */
export function orientationDegrees(orientation: number): number {
  if (orientation === 3 || orientation === 4) return 180;
  if (orientation === 5 || orientation === 6) return 90;
  if (orientation === 7 || orientation === 8) return -90;
  return 0;
}

const HEAD_BYTES = 256 * 1024;

/** Ảnh nhỏ nhúng trong tệp JPEG (Blob) + góc xoay; không có → null */
export async function readExifThumbnail(file: Blob & { name?: string }): Promise<{ blob: Blob; rotate: number } | null> {
  const isJpeg = /^image\/jpe?g$/i.test(file.type) || /\.jpe?g$/i.test(file.name || "");
  if (!isJpeg) return null;
  try {
    const loc = findExifThumbnail(await file.slice(0, HEAD_BYTES).arrayBuffer());
    if (!loc) return null;
    return { blob: file.slice(loc.start, loc.start + loc.length, "image/jpeg"), rotate: orientationDegrees(loc.orientation) };
  } catch {
    return null;
  }
}
