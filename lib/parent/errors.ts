/** Lỗi nghiệp vụ app phụ huynh: `code` khớp bảng mã lỗi API (PLAN mục 7), `status` để route trả về */
export type ParentErrorCode =
  | "VALIDATION"
  | "AUTH_INVALID"
  | "SESSION_EXPIRED"
  | "CHILD_NOT_FOUND"
  | "LINK_CODE_INVALID"
  | "LINK_LIMIT"
  | "ALREADY_LINKED"
  | "PHONE_TAKEN"
  | "RATE_LIMITED"
  | "UPDATE_REQUIRED"
  | "MAINTENANCE"
  | "NOT_FOUND"
  | "DEVICE_BLOCKED"
  | "SERVER";

const STATUS: Record<ParentErrorCode, number> = {
  VALIDATION: 400,
  AUTH_INVALID: 401,
  SESSION_EXPIRED: 401,
  CHILD_NOT_FOUND: 404,
  LINK_CODE_INVALID: 400,
  LINK_LIMIT: 409,
  ALREADY_LINKED: 409,
  PHONE_TAKEN: 409,
  RATE_LIMITED: 429,
  UPDATE_REQUIRED: 426,
  MAINTENANCE: 503,
  NOT_FOUND: 404,
  DEVICE_BLOCKED: 403,
  SERVER: 500,
};

export class ParentError extends Error {
  readonly status: number;
  constructor(
    public readonly code: ParentErrorCode,
    message: string,
  ) {
    super(message);
    this.status = STATUS[code];
  }
}

/** Câu báo mã sai / hết hạn — cố ý không nói rõ sai hay hết hạn (tránh dò mã), nhưng nói rõ phải làm gì */
export const LINK_CODE_INVALID_MESSAGE =
  "Mã chưa đúng hoặc đã hết hạn. So lại từng chữ với dòng tô vàng trên phiếu. Đúng mà vẫn báo vậy thì gọi thầy xin phiếu mới.";
