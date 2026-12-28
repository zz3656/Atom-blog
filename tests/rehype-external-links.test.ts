import { describe, it, expect } from 'vitest';
import rehypeExternalLinks from '../astro-plugins/rehype-external-links.mjs';

type HastNode = {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

const el = (tagName: string, properties: Record<string, unknown> = {}): HastNode => ({
  type: 'element',
  tagName,
  properties,
  children: [],
});

const SITE = 'https://www.inte8.top';

const run = (hrefs: string[], opts: { site?: string; base?: string } = {}) => {
  const kids = hrefs.map((h) => el('a', { href: h }));
  const tree: HastNode = { type: 'root', children: kids };
  rehypeExternalLinks({ site: SITE, base: '', ...opts })(tree as never);
  return tree.children as { properties: Record<string, unknown> }[];
};

describe('rehypeExternalLinks', () => {
  it('opens external http(s) links in a new window', () => {
    const [a, b] = run(['https://github.com/openai/plugins', 'http://example.com/x']);
    expect(a.properties.target).toBe('_blank');
    expect(a.properties.rel).toContain('noopener');
    expect(a.properties.rel).toContain('noreferrer');
    expect(b.properties.target).toBe('_blank');
  });

  it('keeps internal links in the same window', () => {
    const kids = run(['/blog/foo/', '#section', 'other/', '/tag/github/']);
    expect(kids.map((k) => k.properties.target)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('keeps same-host absolute URLs internal', () => {
    const [a] = run([`${SITE}/blog/foo/`]);
    expect(a.properties.target).toBeUndefined();
  });

  it('treats same-host links outside the deployment base as external (GitHub Pages)', () => {
    const [a, b] = run(
      ['https://zz3656.github.io/Atom/blog/x/', 'https://zz3656.github.io/other-repo/'],
      { site: 'https://zz3656.github.io', base: '/Atom' },
    );
    expect(a.properties.target).toBeUndefined();
    expect(b.properties.target).toBe('_blank');
  });

  it('does not override author-written target/rel', () => {
    const tree: HastNode = {
      type: 'root',
      children: [el('a', { href: 'https://example.com/', target: '_self', rel: 'friend' })],
    };
    rehypeExternalLinks({ site: SITE })(tree as never);
    const a = (tree.children as { properties: Record<string, unknown> }[])[0];
    expect(a.properties.target).toBe('_self');
    expect(a.properties.rel).toBe('friend');
  });

  it('ignores non-anchor elements and mailto/protocol-relative links', () => {
    const tree: HastNode = {
      type: 'root',
      children: [el('img', { src: 'https://example.com/a.jpg' }), el('a', { href: 'mailto:a@b.c' })],
    };
    rehypeExternalLinks({ site: SITE })(tree as never);
    const [img, mail] = tree.children as { properties: Record<string, unknown> }[];
    expect(img.properties.target).toBeUndefined();
    expect(mail.properties.target).toBeUndefined();
  });
});
