// @vitest-environment jsdom
/**
 * Atom Blog — 客户端脚本行为测试（DOM 交互层）
 *
 * app.js 的 IIFE 会根据 DOM 探测自动启用各模块。
 * 这里用 jsdom 模拟真实页面结构，加载 app.js，触发交互，断言 DOM 变化。
 *
 * 覆盖：
 *   - Theme toggle: 点击切换 .dark class
 *   - Mobile nav: 点击 .nav-toggle 切换 .open class
 *   - Back to top: 滚动时切换 .visible class
 *   - Code copy: 注入复制按钮 + 复制逻辑（mock navigator.clipboard）
 *   - Image zoom: 点击图片打开 overlay
 *   - Reading progress: 滚动时更新 width
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const APP_JS = readFileSync(join(process.cwd(), 'src', 'scripts', 'app.js'), 'utf-8');

// jsdom 不实现的 API polyfill
beforeEach(() => {
  // matchMedia: app.js 在 prefersReducedMotion 检查和 theme toggle 里都会调用
  // @ts-ignore
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  // scrollTo: 用于观察 app.js 是否调用了 window.scrollTo
  // @ts-ignore
  window.scrollTo = vi.fn();
});

/**
 * 用 jsdom 装载一个最小可用的 DOM 骨架，然后执行 app.js。
 * 每次 beforeEach 都重新 setup，互不干扰。
 */
function setupPage(html: string, opts: { theme?: string; mode?: string } = {}) {
  // jsdom 中 document.documentElement.innerHTML 重写不可靠
  // 正确做法: 清 body + 手动设 html 属性 + 抽 <body>...</body> 内容到 body.innerHTML
  document.body.innerHTML = '';
  document.documentElement.setAttribute('data-theme', opts.theme || 'atom-default');
  document.documentElement.setAttribute('data-mode', opts.mode || 'light');
  var bodyContent = html
    .replace(/^[\s\S]*?<body[^>]*>/, '')
    .replace(/<\/body>[\s\S]*$/, '')
    .trim();
  document.body.innerHTML = bodyContent;
  // 重置 globalThis 状态
  // @ts-ignore
  delete (globalThis as any).__atomBlogInternals;
  // 模拟 BaseLayout 设置的 data-search-base
  document.body.setAttribute('data-search-base', '/');
  // 在 controlled env 下 eval app.js
  // @ts-ignore
  eval(APP_JS);
}

afterEach(() => {
  vi.restoreAllMocks();
  // 清空 body 防止跨测试污染
  document.body.innerHTML = '';
  document.documentElement.setAttribute('data-theme', 'atom-default');
  document.documentElement.setAttribute('data-mode', 'light');
});

// ============================================================
// Theme toggle (light / dark, 点击切换)
// ============================================================
describe('theme toggle', () => {
  beforeEach(() => {
    setupPage(
      `
      <body>
        <button id="theme-toggle" aria-label="切换深色/浅色模式">
          <span class="theme-icon theme-icon-sun"><svg></svg></span>
          <span class="theme-icon theme-icon-moon"><svg></svg></span>
        </button>
      </body>
    `,
      { theme: 'atom-default', mode: 'light' },
    );
  });

  it('renders both sun and moon icons (CSS picks the active one)', () => {
    expect(document.querySelector('.theme-icon-sun')).not.toBeNull();
    expect(document.querySelector('.theme-icon-moon')).not.toBeNull();
  });

  it('toggle label reflects the mode that clicking will switch to', () => {
    const btn = document.getElementById('theme-toggle') as HTMLButtonElement;
    // 当前 light → 点击后进入 dark，标签应提示"切换到深色模式"
    expect(btn.getAttribute('aria-label')).toBe('切换到深色模式');
    btn.click();
    expect(btn.getAttribute('aria-label')).toBe('切换到浅色模式');
  });

  it('clicking toggle switches mode from light to dark', () => {
    const btn = document.getElementById('theme-toggle') as HTMLButtonElement;
    expect(document.documentElement.getAttribute('data-mode')).toBe('light');
    btn.click();
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark');
    expect(localStorage.getItem('themeMode')).toBe('dark');
    expect(localStorage.getItem('themeModeAuto')).toBe('0');
  });

  it('clicking toggle switches mode from dark back to light', () => {
    setupPage(
      `
      <body>
        <button id="theme-toggle" aria-label="切换深色/浅色模式">
          <span class="theme-icon theme-icon-sun"><svg></svg></span>
          <span class="theme-icon theme-icon-moon"><svg></svg></span>
        </button>
      </body>
    `,
      { theme: 'atom-default', mode: 'dark' },
    );
    const btn = document.getElementById('theme-toggle') as HTMLButtonElement;
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark');
    btn.click();
    expect(document.documentElement.getAttribute('data-mode')).toBe('light');
    expect(localStorage.getItem('themeMode')).toBe('light');
  });

  it('theme mode drives which icon the stylesheet highlights', () => {
    const btn = document.getElementById('theme-toggle') as HTMLButtonElement;
    // 高亮由 CSS 依据 html[data-mode] 决定，JS 只负责切换属性
    expect(document.documentElement.getAttribute('data-mode')).toBe('light');
    btn.click();
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark');
    btn.click();
    expect(document.documentElement.getAttribute('data-mode')).toBe('light');
  });

  it('persists mode to localStorage on toggle', () => {
    const btn = document.getElementById('theme-toggle') as HTMLButtonElement;
    btn.click();
    expect(localStorage.getItem('themeMode')).toBe('dark');
    btn.click();
    expect(localStorage.getItem('themeMode')).toBe('light');
  });
});

// ============================================================
// Mobile nav toggle
// ============================================================
describe('mobile nav toggle', () => {
  beforeEach(() => {
    setupPage(`
      <html>
        <body>
          <button id="nav-toggle" aria-expanded="false">☰</button>
          <div id="nav-links">
            <a class="nav-link" href="/">Home</a>
            <a class="nav-link" href="/blog">Blog</a>
          </div>
        </body>
      </html>
    `);
  });

  it('toggles .open on click', () => {
    const toggle = document.getElementById('nav-toggle') as HTMLButtonElement;
    const links = document.getElementById('nav-links') as HTMLElement;
    expect(links.classList.contains('open')).toBe(false);
    toggle.click();
    expect(links.classList.contains('open')).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    expect(links.classList.contains('open')).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when nav link is clicked', () => {
    const toggle = document.getElementById('nav-toggle') as HTMLButtonElement;
    const link = document.querySelector('.nav-link') as HTMLAnchorElement;
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    link.click();
    expect(document.getElementById('nav-links')?.classList.contains('open')).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });
});

// ============================================================
// Back to top
// ============================================================
describe('back to top', () => {
  beforeEach(() => {
    setupPage(`
      <html>
        <body>
          <button id="back-to-top" class="back-to-top" type="button">↑</button>
        </body>
      </html>
    `);
  });

  it('hides button initially (scrollY < 600)', () => {
    const btn = document.getElementById('back-to-top') as HTMLButtonElement;
    // jsdom 默认 scrollY = 0
    expect(btn.classList.contains('visible')).toBe(false);
  });

  it('shows button when scrolled past threshold', () => {
    const btn = document.getElementById('back-to-top') as HTMLButtonElement;
    // 模拟滚动
    Object.defineProperty(window, 'scrollY', { value: 700, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    expect(btn.classList.contains('visible')).toBe(true);
  });

  it('hides again when scrolled back up', () => {
    const btn = document.getElementById('back-to-top') as HTMLButtonElement;
    Object.defineProperty(window, 'scrollY', { value: 700, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    expect(btn.classList.contains('visible')).toBe(true);

    Object.defineProperty(window, 'scrollY', { value: 100, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    expect(btn.classList.contains('visible')).toBe(false);
  });

  it('scrolls to top on click', () => {
    const btn = document.getElementById('back-to-top') as HTMLButtonElement;
    btn.click();
    // global beforeEach 已 mock window.scrollTo
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: expect.any(String) });
  });
});

// ============================================================
// Code copy buttons
// ============================================================
describe('code copy buttons', () => {
  beforeEach(() => {
    setupPage(`
      <html>
        <body>
          <article class="post-content">
            <pre><code>const x = 42;</code></pre>
            <pre><code>console.log(x);</code></pre>
          </article>
        </body>
      </html>
    `);
  });

  it('injects a copy button into each <pre>', () => {
    const wrappers = document.querySelectorAll('.code-wrapper');
    expect(wrappers.length).toBe(2);
    const btns = document.querySelectorAll('.code-copy-btn');
    expect(btns.length).toBe(2);
    expect(btns[0]?.getAttribute('aria-label')).toBe('复制代码');
  });

  it('copies text to clipboard on click', async () => {
    const writeSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeSpy },
      configurable: true,
    });
    const btn = document.querySelector('.code-copy-btn') as HTMLButtonElement;
    btn.click();
    // 等待 microtask
    await new Promise((r) => setTimeout(r, 0));
    expect(writeSpy).toHaveBeenCalledWith('const x = 42;');
  });

  it('shows 已复制 feedback after successful copy', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const btn = document.querySelector('.code-copy-btn') as HTMLButtonElement;
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(btn.classList.contains('copied')).toBe(true);
    expect(btn.textContent).toContain('已复制');
  });

  it('falls back to textarea execCommand when clipboard API missing', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    // jsdom 没有 document.execCommand，手动 stub 它
    // @ts-ignore
    document.execCommand = vi.fn().mockReturnValue(true);
    const btn = document.querySelector('.code-copy-btn') as HTMLButtonElement;
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    // @ts-ignore
    expect(document.execCommand).toHaveBeenCalledWith('copy');
  });
});

// ============================================================
// Image zoom
// ============================================================
describe('image zoom', () => {
  beforeEach(() => {
    setupPage(`
      <html>
        <body>
          <article class="post-content">
            <img src="/images/a.jpg" alt="image a" />
            <img src="/images/b.jpg" alt="image b" />
          </article>
        </body>
      </html>
    `);
  });

  it('appends an overlay element to body', () => {
    const overlay = document.querySelector('.image-zoom-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.getAttribute('role')).toBe('dialog');
  });

  it('sets cursor: zoom-in on article images', () => {
    const img = document.querySelector('.post-content img') as HTMLImageElement;
    expect(img.style.cursor).toBe('zoom-in');
  });

  it('opens overlay when image is clicked', () => {
    const overlay = document.querySelector('.image-zoom-overlay') as HTMLElement;
    const img = document.querySelector('.post-content img') as HTMLImageElement;
    expect(overlay.style.display).toBe('none');
    img.click();
    expect(overlay.style.display).toBe('flex');
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('键盘 Enter 也能打开，关闭后焦点回到原图', () => {
    const overlay = document.querySelector('.image-zoom-overlay') as HTMLElement;
    const img = document.querySelector('.post-content img') as HTMLImageElement;
    expect(img.getAttribute('tabindex')).toBe('0');
    expect(img.getAttribute('role')).toBe('button');
    img.focus();
    img.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(overlay.style.display).toBe('flex');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(overlay.style.display).toBe('none');
    expect(document.activeElement).toBe(img);
  });

  it('打开后 Tab 焦点留在遮罩内', () => {
    const overlay = document.querySelector('.image-zoom-overlay') as HTMLElement;
    const img = document.querySelector('.post-content img') as HTMLImageElement;
    img.click();
    expect(overlay.style.display).toBe('flex');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    const closeBtn = overlay.querySelector('.image-zoom-close');
    expect(document.activeElement).toBe(closeBtn);
  });

  it('closes overlay on ESC key', () => {
    const overlay = document.querySelector('.image-zoom-overlay') as HTMLElement;
    const img = document.querySelector('.post-content img') as HTMLImageElement;
    img.click();
    expect(overlay.style.display).toBe('flex');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(overlay.style.display).toBe('none');
    expect(document.body.style.overflow).toBe('');
  });
});

// ============================================================
// Reading progress
// ============================================================
describe('reading progress', () => {
  beforeEach(() => {
    setupPage(`
      <html>
        <body>
          <article class="post-content">Lorem ipsum dolor sit amet.</article>
          <div class="reading-progress-fill" style="width: 0%"></div>
        </body>
      </html>
    `);
  });

  it('updates bar width on scroll', () => {
    const bar = document.querySelector('.reading-progress-fill') as HTMLElement;
    // 初始宽度由 updateProgress() 调用决定
    expect(bar.style.width).toMatch(/%$/);
    // 触发滚动
    window.dispatchEvent(new Event('scroll'));
    // width 仍应为合法百分比
    expect(bar.style.width).toMatch(/^\d+(\.\d+)?%$/);
  });

  it('computes progress across the document scroll range (0% → 100%)', () => {
    const bar = document.querySelector('.reading-progress-fill') as HTMLElement;
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      value: 2000,
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });

    window.dispatchEvent(new Event('scroll'));
    expect(bar.style.width).toBe('0%');

    window.scrollY = 500;
    window.dispatchEvent(new Event('scroll'));
    expect(bar.style.width).toBe('50%');

    window.scrollY = 1000;
    window.dispatchEvent(new Event('scroll'));
    expect(bar.style.width).toBe('100%');

    delete (document.documentElement as unknown as { scrollHeight?: number }).scrollHeight;
    delete (window as unknown as { innerHeight?: number }).innerHeight;
    delete (window as unknown as { scrollY?: number }).scrollY;
  });
});

// ============================================================
// Search (pending index / keyboard navigation / error state)
// ============================================================
describe('search', () => {
  const SEARCH_HTML = `
    <body>
      <div class="search-wrapper">
        <input id="search-input" type="search" aria-label="搜索文章" />
        <div id="search-results" class="search-results"></div>
      </div>
    </body>
  `;

  it('waits for a slow index and runs the pending query when it arrives', async () => {
    let resolveFetch!: (value: unknown) => void;
    const fetchMock = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );
    // @ts-ignore
    globalThis.fetch = fetchMock;
    vi.useFakeTimers();
    try {
      setupPage(SEARCH_HTML);
      const input = document.getElementById('search-input') as HTMLInputElement;
      const results = document.getElementById('search-results') as HTMLElement;

      input.value = 'astro';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(250);

      // 索引未到位：显示加载态，而不是静默丢弃
      expect(results.textContent).toContain('正在加载索引');
      expect(results.classList.contains('active')).toBe(true);

      resolveFetch({
        ok: true,
        json: async () => [
          {
            slug: 'astro-blog-tutorial',
            title: 'Astro Guide',
            description: 'desc',
            content: 'astro',
            categories: '',
            tags: [],
          },
        ],
      });
      for (let i = 0; i < 10; i++) await Promise.resolve();

      expect(results.querySelectorAll('.search-result-item').length).toBe(1);
      expect(results.textContent).toContain('Astro Guide');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows an error message when the index fails to load', async () => {
    // @ts-ignore
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down'));
    vi.useFakeTimers();
    try {
      setupPage(SEARCH_HTML);
      const input = document.getElementById('search-input') as HTMLInputElement;
      const results = document.getElementById('search-results') as HTMLElement;
      input.value = 'astro';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(250);
      for (let i = 0; i < 10; i++) await Promise.resolve();
      expect(results.textContent).toContain('加载失败');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps keyboard navigation working after focus moves to a result', async () => {
    // @ts-ignore
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        { slug: 'one', title: 'One', description: '', content: 'term', categories: '', tags: [] },
        { slug: 'two', title: 'Two', description: '', content: 'term', categories: '', tags: [] },
      ],
    });
    vi.useFakeTimers();
    try {
      setupPage(SEARCH_HTML);
      const input = document.getElementById('search-input') as HTMLInputElement;
      const results = document.getElementById('search-results') as HTMLElement;

      input.focus();
      await Promise.resolve();
      await Promise.resolve();
      input.value = 'term';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(250);
      await Promise.resolve();
      await Promise.resolve();

      const items = results.querySelectorAll('.search-result-item');
      expect(items.length).toBe(2);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      expect(document.activeElement).toBe(items[0]);
      // 焦点离开 input 后，键盘事件应继续由 document 上的监听器处理
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      expect(document.activeElement).toBe(items[1]);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(results.classList.contains('active')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

// ============================================================
// Module isolation
// ============================================================
describe('module isolation', () => {
  it('runs without errors on minimal page (no nav, no search)', () => {
    setupPage('<html><body><div></div></body></html>');
    // 没有任何已知 id 的元素，app.js 应安静跳过所有模块
    expect(document.querySelector('#nav-toggle')).toBeNull();
    expect(document.querySelector('#search-input')).toBeNull();
    expect(document.querySelector('.post-content')).toBeNull();
  });

  it('runs without errors when only Header is present', () => {
    setupPage(`
      <html>
        <body>
          <button id="theme-toggle">🌙</button>
          <button id="nav-toggle">☰</button>
          <div id="nav-links">
            <a class="nav-link" href="/">Home</a>
          </div>
        </body>
      </html>
    `);
    expect(document.getElementById('theme-toggle')).not.toBeNull();
    expect(document.getElementById('nav-toggle')).not.toBeNull();
  });
});
