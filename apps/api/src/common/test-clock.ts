/** Đồng hồ có thể lệch (chỉ do test hook bật lệch); mặc định = Date.now(). */
export const testClock = {
  offsetMs: 0,
  now(): number {
    return Date.now() + this.offsetMs;
  },
};
