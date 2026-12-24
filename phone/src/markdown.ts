/**
 * The markdown replies use, as blocks and runs. Every run keeps where its text sits in the reply, so the sentence
 * being read aloud can be marked in place.
 */
export type Run = { text: string; at: number; bold?: boolean; italic?: boolean; code?: boolean; link?: string };
export type Block =
  | { kind: 'text'; runs: Run[] }
  | { kind: 'head'; runs: Run[]; level: number }
  | { kind: 'item'; runs: Run[]; mark: string; depth: number }
  | { kind: 'quote'; runs: Run[] }
  | { kind: 'code'; text: string; at: number }
  | { kind: 'table'; rows: Run[][][] }
  | { kind: 'rule' };

const INLINE = /(`+)(.+?)\1|\*\*(.+?)\*\*|__(.+?)__|\*([^*\s][^*]*?)\*|\b_([^_]+?)_\b|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>)\]]*[^\s<>)\].,;:!?])/g;

export function inline(text: string, at: number, style: Omit<Run, 'text' | 'at'> = {}): Run[] {
  const out: Run[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const i = m.index;
    if (i > last) out.push({ ...style, text: text.slice(last, i), at: at + last });
    if (m[1]) out.push({ ...style, code: true, text: m[2], at: at + i + m[1].length });
    else if (m[3] ?? m[4]) out.push(...inline(m[3] ?? m[4], at + i + 2, { ...style, bold: true }));
    else if (m[5] ?? m[6]) out.push(...inline(m[5] ?? m[6], at + i + 1, { ...style, italic: true }));
    else if (m[7]) out.push(...inline(m[7], at + i + 1, { ...style, link: m[8] }));
    else out.push({ ...style, link: m[9], text: m[9], at: at + i });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ ...style, text: text.slice(last), at: at + last });
  return out;
}

const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+/;
const CELLS = /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/;

export function blocks(source: string): Block[] {
  const out: Block[] = [];
  const lines: { text: string; at: number }[] = [];
  let at = 0;
  for (const text of source.split('\n')) {
    lines.push({ text: text.replace(/\r$/, ''), at });
    at += text.length + 1;
  }
  let open: { runs: Run[] } | null = null;     // the paragraph, item or quote a plain line carries on
  for (let i = 0; i < lines.length; i++) {
    const { text, at } = lines[i];
    const fence = /^\s*(```+|~~~+)/.exec(text);
    if (fence) {
      const from = i + 1;
      while (++i < lines.length && !lines[i].text.trim().startsWith(fence[1]));
      const body = lines.slice(from, i);
      out.push({ kind: 'code', text: body.map(l => l.text).join('\n'), at: body[0]?.at ?? at });
      open = null;
      continue;
    }
    if (!text.trim()) { open = null; continue; }
    if (RULE.test(text)) { out.push({ kind: 'rule' }); open = null; continue; }
    const head = /^\s{0,3}(#{1,6})\s+/.exec(text);
    if (head) {
      out.push({ kind: 'head', level: head[1].length, runs: inline(text.slice(head[0].length).replace(/\s#+\s*$/, ''), at + head[0].length) });
      open = null;
      continue;
    }
    if (text.includes('|') && i + 1 < lines.length && lines[i + 1].text.includes('-') && lines[i + 1].text.includes('|') && CELLS.test(lines[i + 1].text)) {
      const rows = [cells(text, at)];
      for (i += 2; i < lines.length && lines[i].text.includes('|'); i++) rows.push(cells(lines[i].text, lines[i].at));
      i--;
      out.push({ kind: 'table', rows });
      open = null;
      continue;
    }
    const item = ITEM.exec(text);
    if (item) {
      const mark = /\d/.test(item[2]) ? item[2].replace(')', '.') : '•';
      const b = { kind: 'item' as const, mark, depth: Math.min(3, Math.floor(item[1].length / 2)), runs: inline(text.slice(item[0].length), at + item[0].length) };
      out.push(b);
      open = b;
      continue;
    }
    const quote = /^\s*>\s?/.exec(text);
    const skip = quote ? quote[0].length : text.length - text.trimStart().length;
    const runs = inline(text.slice(skip), at + skip);
    const last = out.at(-1);
    if (quote && last?.kind === 'quote' && open === last) last.runs.push({ text: '\n', at: at - 1 }, ...runs);
    else if (open && !quote) open.runs.push({ text: '\n', at: at - 1 }, ...runs);
    else {
      const b = { kind: quote ? 'quote' as const : 'text' as const, runs };
      out.push(b);
      open = b;
    }
  }
  return out;
}

function cells(text: string, at: number): Run[][] {
  const out: Run[][] = [];
  let from = /^\s*\|/.exec(text)?.[0].length ?? 0;
  const end = /\|\s*$/.test(text) ? text.lastIndexOf('|') : text.length;
  while (from <= end) {
    const bar = text.indexOf('|', from);
    const to = bar < 0 || bar > end ? end : bar;
    const cell = text.slice(from, to);
    const lead = cell.length - cell.trimStart().length;
    out.push(inline(cell.trim(), at + from + lead));
    if (to >= end) break;
    from = to + 1;
  }
  return out;
}

/** A run cut where [from, to) is being read aloud. */
export function marked(run: Run, from: number, to: number): { text: string; on: boolean }[] {
  const a = Math.min(run.text.length, Math.max(0, from - run.at));
  const b = Math.min(run.text.length, Math.max(0, to - run.at));
  if (b <= a) return [{ text: run.text, on: false }];
  return [
    { text: run.text.slice(0, a), on: false }, { text: run.text.slice(a, b), on: true }, { text: run.text.slice(b), on: false },
  ].filter(p => p.text);
}
/** Without its marks, for one-line previews. */
export const plain = (source: string) =>
  blocks(source).map(b => ('runs' in b ? b.runs.map(r => r.text).join('') : b.kind === 'code' ? b.text : '')).filter(Boolean).join(' ').replace(/\s+/g, ' ');
