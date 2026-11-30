export function normalizeTeacherName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const name = value.trim().replace(/\s+/g, ' ')
    .replace(/\s+\./g, '.')
    .replace(/([А-ЯЁA-Z]\.)\s+(?=[А-ЯЁA-Z]\.)/g, '$1');
  return /^[-–—]+$|^ваканси[яию]\.?$/iu.test(name) ? '' : name;
}
