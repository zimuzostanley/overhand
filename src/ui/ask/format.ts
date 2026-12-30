import katex from 'katex';
import 'katex/dist/katex.min.css';
import { h, type Child } from '../dom.ts';

export function formula(source: string, display = true) {
  const el = h('span', { class: display ? 'study-formula' : 'inline-formula' });
  try {
    katex.render(source, el, { displayMode: display, trust: false, strict: 'error', maxSize: 8, maxExpand: 250 });
  } catch { el.textContent = source; }
  return el;
}

// Only text nodes, emphasis, lists and math. Never render a provider's HTML,
// images, remote links or scripts.
function inline(text: string): Child {
  return text.split(/(\\\(.+?\\\)|\$[^$\n]+\$|\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (!(i % 2)) return part;
    if (part.startsWith('**')) return h('strong', null, part.slice(2, -2));
    if (part.startsWith('`')) return h('code', null, part.slice(1, -1));
    const cut = part.startsWith('$') ? 1 : 2;
    return formula(part.slice(cut, -cut), false);
  });
}

export function formatted(text: string): Child {
  return text.split(/(\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$)/g).map((part, i) => {
    if (i % 2) return formula(part.slice(2, -2).trim());
    const blocks: HTMLElement[] = [];
    let list: HTMLElement | undefined;
    for (const raw of part.split('\n')) {
      const line = raw.trim();
      const item = /^([-*•]|\d+[.)])\s+(.+)$/.exec(line);
      if (item) {
        const tag = /^\d/.test(line) ? 'ol' : 'ul';
        if (list?.localName !== tag) { list = h(tag, null); blocks.push(list); }
        list.append(h('li', null, inline(item[2]!)));
      } else {
        list = undefined;
        if (line) blocks.push(/^#{1,6} /.test(line) ? h('h3', null, inline(line.replace(/^#+ /, ''))) : h('p', null, inline(line)));
      }
    }
    return blocks;
  });
}
