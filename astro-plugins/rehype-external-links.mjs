// 给 Markdown 正文里的外链自动加 target="_blank" + rel="noopener noreferrer"。
//
// 规则：只有「站外」链接才在新窗口打开——http(s) 且 host 不是本站域名（也不含 base 前缀的
// GitHub Pages 兄弟站）。站内链接（/blog/...、#anchor、相对路径）保持原窗口，
// 否则读者点个分类/标签就把当前文章丢了。
// 作者在 Markdown 里手写的 target/rel 优先，插件不覆盖。

import { visit } from 'unist-util-visit';

export default function rehypeExternalLinks({ site = '', base = '' } = {}) {
  const siteHost = safeHost(site);
  const prefix = String(base || '').replace(/\/$/, '');

  const isExternal = (href) => {
    if (typeof href !== 'string') return false;
    let url;
    try {
      url = new URL(href);
    } catch {
      return false; // 站内路径 / 锚点 / 相对路径都解析不出来
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (siteHost && url.host === siteHost) {
      // 同 host 还要区分部署 base：GitHub Pages 项目站 https://user.github.io/Atom/ 是本站，
      // https://user.github.io/other-repo/ 不是。base 为空（部署在域名根）时同 host 即站内。
      if (!prefix) return false;
       return !url.pathname.startsWith(`${prefix}/`);
    }
    return true;
  };

  return (tree) => {
    visit(tree, 'element', (node) => {
      if (node.tagName !== 'a' || !node.properties) return;
      if (!isExternal(node.properties.href)) return;
      node.properties.target ??= '_blank';
      node.properties.rel ??= 'noopener noreferrer';
    });
  };
}

function safeHost(value) {
  try {
    return new URL(String(value || '')).host;
  } catch {
    return '';
  }
}
