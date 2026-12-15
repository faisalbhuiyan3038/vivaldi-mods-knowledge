// Small Markdown renderer for the mod READMEs: headings, paragraphs, lists, tables,
// code, quotes, images and links. All text is escaped first, so README HTML shows as text.
(function () {
  'use strict';

  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function resolvePath(base, rel) {
    const parts = (base + rel).split('/');
    const out = [];
    for (const p of parts) {
      if (p === '..') out.pop();
      else if (p !== '.' && p !== '') out.push(p);
    }
    return out.join('/');
  }

  function render(md, opts) {
    const { base = '', repoUrl = '', modIds = new Set() } = opts || {};

    function url(href, isImage) {
      href = href.replace(/&amp;/g, '&');
      if (/^\s*javascript:/i.test(href)) return { href: '#' };
      if (/^https?:\/\//i.test(href)) return { href, external: true };
      if (href.startsWith('#')) return { href: '#' };
      const [path, hash = ''] = href.split('#');
      const mod = /^\.\.\/([a-z0-9-]+)\/README\.md$/.exec(path);
      if (mod && modIds.has(mod[1])) return { href: '#', mod: mod[1] };
      const full = resolvePath(base, path);
      if (isImage) return { href: '/file/' + full.split('/').map(encodeURIComponent).join('/') };
      return { href: `${repoUrl}/blob/main/${full}${hash ? '#' + hash : ''}`, external: true };
    }

    function inline(text) {
      const codes = [];
      text = text.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
      text = esc(text);
      text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (_, alt, src) => {
        const u = url(src, true);
        return `<img src="${esc(u.href)}" alt="${alt}" loading="lazy">`;
      });
      text = text.replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_, label, href) => {
        const u = url(href, false);
        if (u.mod) return `<a href="#" data-mod="${u.mod}">${label}</a>`;
        return `<a href="${esc(u.href)}"${u.external ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
      });
      text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      text = text.replace(/(^|[^\w*])\*(?!\s)([^*]+?)\*(?!\w)/g, '$1<em>$2</em>');
      text = text.replace(/(^|\W)_(?!\s)([^_]+?)_(?!\w)/g, '$1<em>$2</em>');
      return text.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[+i])}</code>`);
    }

    const lines = md.replace(/\r\n?/g, '\n').split('\n');
    const html = [];
    let i = 0;

    const isTableSep = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
    const cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
    const listRe = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

    function list(start) {
      // Collect a list block, nesting by indent.
      const items = [];
      while (i < lines.length) {
        const m = listRe.exec(lines[i]);
        if (m) {
          items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), text: m[3] });
          i++;
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) {
          items[items.length - 1].text += ' ' + lines[i].trim();
          i++;
        } else break;
      }
      let out = '';
      const stack = [];
      for (const it of items) {
        while (stack.length && it.indent < stack[stack.length - 1].indent) {
          out += `</li></${stack.pop().tag}>`;
        }
        const top = stack[stack.length - 1];
        if (!top || it.indent > top.indent) {
          const tag = it.ordered ? 'ol' : 'ul';
          stack.push({ indent: it.indent, tag });
          out += `<${tag}><li>`;
        } else {
          out += '</li><li>';
        }
        out += inline(it.text);
      }
      while (stack.length) out += `</li></${stack.pop().tag}>`;
      return out;
    }

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      const fence = /^\s*(```|~~~)(.*)$/.exec(line);
      if (fence) {
        const code = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i++]);
        i++;
        html.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
        continue;
      }
      const h = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
      if (h) {
        const level = Math.min(h[1].length + 1, 6);
        html.push(`<h${level}>${inline(h[2])}</h${level}>`);
        i++;
        continue;
      }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { html.push('<hr>'); i++; continue; }
      if (line.trim().startsWith('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const head = cells(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]));
        const blankHead = head.every(c => !c);
        html.push('<div class="table"><table>' +
          (blankHead ? '' : `<thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead>`) +
          `<tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        continue;
      }
      if (/^\s*>/.test(line)) {
        const q = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
        html.push(`<blockquote>${render(q.join('\n'), opts)}</blockquote>`);
        continue;
      }
      if (listRe.test(line)) { html.push(list()); continue; }

      const para = [];
      while (i < lines.length && lines[i].trim() && !listRe.test(lines[i]) && !/^\s*(#{1,6}\s|```|~~~|>|\|)/.test(lines[i])) {
        para.push(lines[i++].trim());
      }
      if (!para.length) { para.push(lines[i++].trim()); }
      html.push(`<p>${inline(para.join(' '))}</p>`);
    }
    return html.join('\n');
  }

  // Sections about installing by hand, testing and internals. The page folds them: its switch does the installing.
  const FOLD = /^(install|test(s|ing|ed)?\b|how it works|for mod authors|why\b|api\b|changes|versions)/i;

  // Split a mod's README into what to show and what to fold. The title, description, facts table and
  // picture are dropped, because the page shows those itself.
  function splitReadme(md) {
    const main = [], rest = [];
    let out = main, fence = false, intro = true, para = 0; // para: 0 before the description, 1 inside it, 2 after
    for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      const h = fence ? null : /^##\s+(.*)$/.exec(line);
      if (h) { intro = false; out = FOLD.test(h[1]) ? rest : main; }
      if (intro) {
        if (/^#\s/.test(line)) continue;
        if (/^\s*\|/.test(line)) { if (para === 1) para = 2; continue; }
        if (para < 2 && !/^\s*(!\[|[-*]\s|>|```)/.test(line)) { if (line.trim()) para = 1; else if (para) para = 2; continue; }
      }
      if (!fence && /^!\[[^\]]*\]\(screenshot\.\w+\)\s*$/.test(line)) continue;
      out.push(line);
    }
    return { main: main.join('\n'), rest: rest.join('\n') };
  }

  const api = { renderMarkdown: render, splitReadme };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.assign(window, api);
})();
