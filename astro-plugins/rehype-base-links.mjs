// 给 Markdown 正文里的站内绝对链接/资源补上部署 base。
//
// 为什么需要：文章里写 [other](/blog/other/) 或 ![](/images/a.jpg) 时，
// Astro 不会重写这些路径；在 GitHub Pages 子路径（/Atom/）部署下会指向域名根 → 404。
// 与 src/utils/path.ts 的 withBase 约定保持一致：只改写以单个 / 开头的站内路径。

import { visit } from 'unist-util-visit';

export default function rehypeBaseLinks({ base = '' } = {}) {
  const prefix = String(base).replace(/\/$/, '');
  if (!prefix) return () => {};

  const rewrite = (value) => {
    if (typeof value !== 'string') return value;
    if (!value.startsWith('/') || value.startsWith('//')) return value;
    if (value === prefix || value.startsWith(`${prefix}/`)) return value;
    return `${prefix}${value}`;
  };

  return (tree) => {
    visit(tree, 'element', (node) => {
      const props = node.properties;
      if (!props) return;
      for (const attr of ['href', 'src']) {
        if (attr in props) props[attr] = rewrite(props[attr]);
      }
    });
  };
}
