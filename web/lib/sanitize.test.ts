import { describe, it, expect } from 'vitest';
import { sanitizeHtml, sanitizeSnippet } from './sanitize.js';

describe('sanitizeHtml', () => {
  it('strips event-handler attributes from allowed tags', () => {
    const out = sanitizeHtml('<p onmouseover="alert(1)" onclick=\'alert(2)\'>Hello</p>');
    expect(out).toBe('<p>Hello</p>');
    expect(out).not.toContain('onmouseover');
    expect(out).not.toContain('onclick');
  });

  it('strips javascript: and data: href attributes from anchor tags', () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">Click</a>')).toBe('<a>Click</a>');
    expect(sanitizeHtml('<a href="data:text/html,<script>alert(1)</script>">Click</a>')).toBe('<a>Click</a>');
    expect(sanitizeHtml('<a href="https://example.com" style="color:red">Link</a>')).toBe('<a>Link</a>');
  });

  it('strips img tags with onerror payloads', () => {
    const out = sanitizeHtml('<p>Before<img src=x onerror=alert(1)>After</p>');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('onerror');
    expect(out).toContain('Before');
    expect(out).toContain('After');
  });

  it('drops script, style, svg, and iframe tags along with their bodies', () => {
    expect(sanitizeHtml('<p>Safe</p><script>alert(1)</script><p>End</p>')).toBe('<p>Safe</p><p>End</p>');
    expect(sanitizeHtml('<style>body{background:url(javascript:alert(1))}</style><p>Text</p>')).toBe('<p>Text</p>');
    expect(sanitizeHtml('<svg onload=alert(1)><script>alert(2)</script></svg><p>Ok</p>')).toBe('<p>Ok</p>');
    expect(sanitizeHtml('<iframe src="javascript:alert(1)">fallback</iframe><p>Ok</p>')).toBe('<p>Ok</p>');
  });

  it('strips void embed tags without deleting subsequent statutory text', () => {
    const out = sanitizeHtml('<embed src="map.pdf"><p>Section 2</p>');
    expect(out).not.toContain('<embed');
    expect(out).not.toContain('map.pdf');
    expect(out).toContain('<p>Section 2</p>');
  });

  it('prevents nested/malformed tag reconstruction and quoted > bypasses', () => {
    const nested = sanitizeHtml('<scr<script>ipt>alert(1)</script>');
    expect(nested).not.toContain('<script');

    const doubleOpen = sanitizeHtml('<<script>alert(1)</script>');
    expect(doubleOpen).not.toContain('<script');

    const quotedGt = sanitizeHtml('<img alt="><script>alert(1)</script>"><p>Ok</p>');
    expect(quotedGt).not.toContain('<script');
    expect(quotedGt).not.toContain('alert(1)');
    expect(quotedGt).toContain('<p>Ok</p>');

    const slashAttr = sanitizeHtml('<div/onmouseover="alert(1)">Body</div>');
    expect(slashAttr).toBe('<div>Body</div>');

    const unclosed = sanitizeHtml('<p>Safe</p><img src=x onerror=alert(1)');
    expect(unclosed).toBe('<p>Safe</p>');
  });

  it('strips leading h1 and HTML comments while preserving safe legal structure', () => {
    const input = '<!-- comment --><h1>Title 1</h1><h2>Chapter 1</h2><p>Section 1 &sect; 2 (x < 5)</p><br/>';
    const out = sanitizeHtml(input);
    expect(out).toBe('<h2>Chapter 1</h2><p>Section 1 &sect; 2 (x &lt; 5)</p><br>');
  });
});

describe('sanitizeSnippet', () => {
  it('strips all attributes from mark and em tags', () => {
    expect(sanitizeSnippet('<mark onclick=alert(1)>found</mark> <em style="color:red" onmouseover="x()">term</em>')).toBe(
      '<mark>found</mark> <em>term</em>',
    );
  });

  it('strips disallowed tags and script bodies from snippets', () => {
    const out = sanitizeSnippet(
      'See <mark>zoning</mark> <img src=x onerror=alert(1)><script>alert(1)</script><a href="javascript:alert(1)">link</a>',
    );
    expect(out).toBe('See <mark>zoning</mark> link');
    expect(out).not.toContain('onerror');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('javascript:');
  });
});
