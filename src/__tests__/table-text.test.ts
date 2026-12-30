import { expect, it } from 'vitest';
import { stripHtml } from '../store/writer.js';

it('retains zoning rows, blank cells, captions and footnotes alongside prose', () => {
  expect(stripHtml(`<p>See below.</p><table>
    <caption>Setbacks &amp; yards</caption>
    <tr><th>Zone</th><th>Front</th><th>Side</th></tr>
    <tr><td>R-1</td><td><b>25</b> ft</td><td>5 ft</td></tr>
    <tr><td>R-2</td><td></td><td>10 ft<sup>1</sup></td></tr>
    </table><p>1. Corner lots only.</p>`)).toBe([
    'See below. Setbacks & yards',
    '| Zone | Front | Side |',
    '| R-1 | 25 ft | 5 ft |',
    '| R-2 |  | 10 ft 1 |',
    '1. Corner lots only.',
  ].join('\n'));
});

it('labels merged headers and keeps adjacent tables separate', () => {
  expect(stripHtml('<table><tr><th rowspan="2">Zone</th><th colspan="2">Feet</th></tr></table>' +
    '<table><tr><td>A</td></tr></table>')).toBe('| [rowspan=2] Zone | [colspan=2] Feet |\n| A |');
});

it('keeps existing prose normalization', () => {
  expect(stripHtml('<p>A &amp; B</p>  <p> C </p>')).toBe('A & B C');
});
