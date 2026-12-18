/** Lesion clients send wall-clock times without an offset. Interpret these in Vietnam. */
export function parseLesionTimestamp(value: string): number {
  const time = value.trim().replace(' ', 'T');
  const localTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
  return Date.parse(localTime.test(time) ? `${time}+07:00` : time);
}
