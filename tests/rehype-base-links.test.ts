import { describe, it, expect } from 'vitest';
import rehypeBaseLinks from '../astro-plugins/rehype-base-links.mjs';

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

const run = (tree: HastNode, base: string) => {
  rehypeBaseLinks({ base })(tree as never);
  return tree;
};

describe('rehypeBaseLinks', () => {
  it('prefixes root-absolute hrefs with the base', () => {
    const tree = run({ type: 'root', children: [el('a', { href: '/blog/post/' })] }, '/Atom');
    expect(tree.children?.[0].properties?.href).toBe('/Atom/blog/post/');
  });

  it('prefixes img src as well', () => {
    const tree = run({ type: 'root', children: [el('img', { src: '/images/a.jpg' })] }, '/Atom');
    expect(tree.children?.[0].properties?.src).toBe('/Atom/images/a.jpg');
  });

  it('leaves external, protocol-relative, anchor and relative links untouched', () => {
    const kids = [
      el('a', { href: 'https://example.com/x' }),
      el('a', { href: '//cdn.example.com/x' }),
      el('a', { href: '#section' }),
      el('a', { href: 'other/' }),
    ];
    const tree = run({ type: 'root', children: kids }, '/Atom');
    expect(tree.children?.map((c) => c.properties?.href)).toEqual([
      'https://example.com/x',
      '//cdn.example.com/x',
      '#section',
      'other/',
    ]);
  });

  it('does not double-prefix paths already under the base', () => {
    const tree = run({ type: 'root', children: [el('a', { href: '/Atom/blog/' })] }, '/Atom');
    expect(tree.children?.[0].properties?.href).toBe('/Atom/blog/');
  });

  it('is a no-op for root deployments', () => {
    const tree = run({ type: 'root', children: [el('a', { href: '/blog/' })] }, '');
    expect(tree.children?.[0].properties?.href).toBe('/blog/');
  });
});
