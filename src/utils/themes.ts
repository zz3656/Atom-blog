// Atom Blog — Theme manifest utilities
// 扫描 src/themes/ 目录，构建类型安全的主题清单。
// 这是唯一的主题扫描/校验实现：astro-plugins/theme-loader.mjs 与测试都调用它。

import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// __dirname = src/utils/  → themes/ 是 ../themes/
const THEMES_DIR = join(__dirname, '..', 'themes');

export interface ThemeManifest {
  /** 主题 ID（小写、URL 安全）。也是 localStorage 的 key */
  id: string;
  /** 显示名称（用户可见） */
  name: string;
  /** 作者署名 */
  author: string;
  /** semver */
  version: string;
  /** 简介（用于主题选择器 tooltip） */
  description: string;
  /** 支持的模式：单模式 ['light'] / 双模式 ['light', 'dark'] */
  modes: ('light' | 'dark')[];
  /** 预览图（public 下的相对路径，可空） */
  preview: string;
  /**
   * 浏览器地址栏 / PWA 的主题色（可选，缺省用 consts.ts 的 DEFAULT_THEME_COLORS）。
   * 组件层不能写死颜色，所以 theme-color 这类 meta 也从主题里取。
   */
  themeColor?: { light: string; dark: string };
  /** manifest 声明 default:true → 站点默认用它（装主题不必改 consts） */
  default?: boolean;
  /** 主题包自带 overlay.css（该主题作用域下的规则） */
  overlay?: boolean;
  /** 主题包自带 hero.astro（首页 Hero 由主题提供） */
  hero?: boolean;
}

export interface ScanThemesOptions {
  /** 主题目录，默认 src/themes/（构建插件会显式传入绝对路径） */
  themesDir?: string;
  /** 警告输出，默认 console.warn */
  onWarn?: (message: string) => void;
}

/**
 * 扫描主题目录读取每个子目录的 manifest.json。
 * 跳过无效主题（无 manifest、字段不全、id 与目录名不一致、缺 mode 文件）。
 */
export function scanThemes(options: ScanThemesOptions = {}): ThemeManifest[] {
  const dir = options.themesDir ?? THEMES_DIR;
  const warn = options.onWarn ?? ((message: string) => console.warn(message));
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir).filter((name) => {
    const fullPath = join(dir, name);
    return statSync(fullPath).isDirectory();
  });
  const themes: ThemeManifest[] = [];
  for (const entry of entries) {
    if (!isValidThemeId(entry)) {
      warn(`[themes] Skipping "${entry}": invalid id (must match ${SAFE_ID})`);
      continue;
    }
    const manifestPath = join(dir, entry, 'manifest.json');
    if (!existsSync(manifestPath)) {
      warn(`[themes] Skipping "${entry}": no manifest.json`);
      continue;
    }
    try {
      const raw = readFileSync(manifestPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<ThemeManifest>;
      // 必填字段校验
      if (
        !parsed.id ||
        !parsed.name ||
        !parsed.modes ||
        !Array.isArray(parsed.modes) ||
        parsed.modes.length === 0 ||
        !isValidThemeId(parsed.id) ||
        parsed.id !== entry
      ) {
        warn(
          `[themes] Skipping "${entry}": invalid manifest (missing id/name/modes, or manifest id !== directory name)`,
        );
        continue;
      }
      const modes = parsed.modes.filter(
        (m): m is 'light' | 'dark' => isValidMode(m) && existsSync(join(dir, entry, `${m}.css`)),
      );
      if (modes.length === 0) {
        warn(`[themes] Skipping "${entry}": no light.css / dark.css found`);
        continue;
      }
      // 主题包自带的两个可选项（安装主题 = 放一个目录，不改项目源码）：
      //   overlay.css → 该主题作用域下的规则，随主题一起加载
      //   hero.astro  → 该主题自己的首页 Hero，首页通过 import.meta.glob 取用
      themes.push({
        id: parsed.id,
        name: parsed.name,
        author: parsed.author ?? 'unknown',
        version: parsed.version ?? '0.0.0',
        description: parsed.description ?? '',
        modes,
        preview: parsed.preview ?? '',
        themeColor: parsed.themeColor ?? undefined,
        default: parsed.default === true,
        overlay: existsSync(join(dir, entry, 'overlay.css')),
        hero: existsSync(join(dir, entry, 'hero.astro')),
      });
    } catch (err) {
      warn(`[themes] Failed to parse ${manifestPath}: ${(err as Error).message}`);
    }
  }
  // 排序：声明 default:true 的置顶，其余按 id 字典序（通用规则，无 per-id 特例）
  themes.sort((a, b) => {
    const ad = a.default ? 1 : 0;
    const bd = b.default ? 1 : 0;
    if (ad !== bd) return bd - ad;
    return a.id.localeCompare(b.id);
  });
  return themes;
}

/**
 * 路径安全：所有主题 ID 必须匹配此正则。
 * 防止 XSS 或文件系统遍历。
 */
const SAFE_ID = /^[a-z0-9][a-z0-9_-]{0,31}$/;
export function isValidThemeId(id: string): boolean {
  return SAFE_ID.test(id);
}

/**
 * 路径安全：mode 只能是 'light' 或 'dark'。
 */
export function isValidMode(mode: string): mode is 'light' | 'dark' {
  return mode === 'light' || mode === 'dark';
}

/**
 * 解析站点默认主题 ID：优先站点配置 DEFAULT_THEME_ID；
 * 该主题未注册（被删/改名/拼错）时回退清单首个可用主题。
 * 两处（BaseLayout / index hero / manifest）都走这一个函数，避免各自写一套判断。
 */
export function resolveDefaultThemeId(themeIds: string[], preferred?: string): string {
  if (preferred && themeIds.includes(preferred)) return preferred;
  return themeIds[0] ?? preferred ?? '';
}
