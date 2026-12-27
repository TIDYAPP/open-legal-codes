const SNIPPET_ALLOWED_TAGS = new Set(['mark', 'em']);

const HTML_ALLOWED_TAGS = new Set([
  'div',
  'a',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'ul',
  'ol',
  'li',
  'span',
  'br',
  'small',
  'table',
  'tr',
  'td',
  'th',
  'thead',
  'tbody',
  'strong',
  'b',
  'em',
  'i',
]);

const VOID_TAGS = new Set(['br']);

/**
 * Elements whose inner text/markup must be discarded completely rather than
 * unwrapped into plain text.
 */
const DROP_CONTENT_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
]);

function isTagNameStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
}

function isTagNameChar(ch: string): boolean {
  return (
    isTagNameStart(ch) ||
    (ch >= '0' && ch <= '9') ||
    ch === '-' ||
    ch === ':'
  );
}

/**
 * Scan from just after a tag name until the matching `>`, honoring quoted
 * attribute values so `>` inside quotes cannot split a tag prematurely.
 * Returns `{ endIndex, selfClosing }` or `null` if the tag is unclosed.
 */
function findTagEnd(html: string, start: number): { endIndex: number; selfClosing: boolean } | null {
  let quote: '"' | "'" | null = null;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      // Check for trailing `/` before `>` (ignoring whitespace)
      let prev = i - 1;
      while (prev >= start && /\s/.test(html[prev])) prev--;
      return { endIndex: i, selfClosing: prev >= start && html[prev] === '/' };
    }
  }
  return null;
}

/**
 * Find the end index (inclusive of `>`) of the matching closing tag `</tagName>`.
 * Returns `-1` if no closing tag exists.
 */
function findClosingTagEnd(html: string, fromIndex: number, tagName: string): number {
  const re = new RegExp(`<\\/${tagName}(?:[\\s/][^>]*)?>`, 'gi');
  re.lastIndex = fromIndex;
  const match = re.exec(html);
  if (!match) return -1;
  return match.index + match[0].length - 1;
}

function sanitizeWithAllowlist(
  html: string,
  allowedTags: Set<string>,
  options: { disallowedReplacement: string; stripLeadingH1?: boolean },
): string {
  if (!html) return '';

  const out: string[] = [];
  let i = 0;
  let strippedLeadingH1 = false;

  while (i < html.length) {
    const ch = html[i];

    if (ch !== '<') {
      if (ch === '>') {
        out.push('&gt;');
      } else {
        out.push(ch);
      }
      i++;
      continue;
    }

    // HTML comments: <!-- ... -->
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }

    // Declarations / CDATA / processing instructions: <!...> or <?...>
    if (html[i + 1] === '!' || html[i + 1] === '?') {
      const end = html.indexOf('>', i + 2);
      i = end === -1 ? html.length : end + 1;
      continue;
    }

    let pos = i + 1;
    let isClosing = false;
    if (html[pos] === '/') {
      isClosing = true;
      pos++;
    }

    // Stray `<` not starting a valid tag name — escape as literal text
    if (pos >= html.length || !isTagNameStart(html[pos])) {
      out.push('&lt;');
      i++;
      continue;
    }

    const nameStart = pos;
    while (pos < html.length && isTagNameChar(html[pos])) {
      pos++;
    }
    const tagName = html.slice(nameStart, pos).toLowerCase();

    // Ensure tag name is delimited by whitespace, `/`, or `>`
    if (pos < html.length && !/[\s/>]/.test(html[pos])) {
      out.push('&lt;');
      i++;
      continue;
    }

    const tagEnd = findTagEnd(html, pos);
    if (!tagEnd) {
      // Unclosed tag at EOF: drop completely (fail closed)
      break;
    }

    i = tagEnd.endIndex + 1;

    // Drop entire element content for active/dangerous containers
    if (!isClosing && DROP_CONTENT_TAGS.has(tagName)) {
      if (!tagEnd.selfClosing) {
        const closeEnd = findClosingTagEnd(html, i, tagName);
        i = closeEnd === -1 ? html.length : closeEnd + 1;
      }
      continue;
    }

    // Strip the leading <h1>...</h1> (already rendered by the page heading)
    if (options.stripLeadingH1 && !strippedLeadingH1 && !isClosing && tagName === 'h1') {
      strippedLeadingH1 = true;
      if (!tagEnd.selfClosing) {
        const closeEnd = findClosingTagEnd(html, i, 'h1');
        if (closeEnd !== -1) {
          i = closeEnd + 1;
        }
      }
      continue;
    }

    if (allowedTags.has(tagName)) {
      if (VOID_TAGS.has(tagName)) {
        if (!isClosing) out.push(`<${tagName}>`);
      } else if (isClosing) {
        out.push(`</${tagName}>`);
      } else {
        // Emit bare tag with ZERO attributes (strips on*, style, href, src, etc.)
        out.push(`<${tagName}>`);
      }
    } else if (options.disallowedReplacement) {
      out.push(options.disallowedReplacement);
    }
  }

  return out.join('');
}

/**
 * Allow only bare `<mark>` and `<em>` tags (with zero attributes) from
 * CourtListener search snippets.
 */
export function sanitizeSnippet(html: string): string {
  return sanitizeWithAllowlist(html, SNIPPET_ALLOWED_TAGS, {
    disallowedReplacement: '',
  });
}

/**
 * Sanitize crawled legal code container HTML for safe rendering:
 * - Strips the leading `<h1>` (rendered separately by the page heading)
 * - Drops `<script>`, `<style>`, `<svg>`, `<iframe>`, etc. including bodies
 * - Allows only safe structural tags with ZERO attributes (stripping `on*`,
 *   `style`, `href`, `src`, and all arbitrary attributes)
 */
export function sanitizeHtml(html: string): string {
  return sanitizeWithAllowlist(html, HTML_ALLOWED_TAGS, {
    disallowedReplacement: ' ',
    stripLeadingH1: true,
  });
}
