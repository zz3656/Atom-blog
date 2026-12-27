// Atom Blog — 日期格式化

/**
 * ISO 短日期（YYYY/MM/DD）—— 等宽字体排版时对齐更整齐
 */
export function formatDateISO(date: Date): string {
  // frontmatter 的日期按 UTC 零点解析；统一用 UTC getter，避免负时区构建机上显示成前一天
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}
