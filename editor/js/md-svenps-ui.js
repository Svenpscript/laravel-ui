import { Schema } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { baseKeymap, chainCommands, setBlockType, toggleMark } from 'prosemirror-commands';
import { keymap } from 'prosemirror-keymap';
import { history, undo, redo, closeHistory } from 'prosemirror-history';
import { bulletList, orderedList, listItem, liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import { canJoin } from 'prosemirror-transform';
import { MarkdownParser, MarkdownSerializer, defaultMarkdownSerializer } from 'prosemirror-markdown';
import MarkdownIt from 'markdown-it';
import { tableEditing, goToNextCell, isInTable, addRowAfter } from 'prosemirror-tables';
import { tableNodeSpecs, tableParseSpecs, prepareTableTokens, serializeTable, markdownTableEditing, exitTable } from './tables.js';
import { createTableControls } from './table-controls.js';
export { insertTable, exitTable, alignTableColumns } from './tables.js';

// Laravel-relative URLs are allowed; executable schemes are never rendered.
export function safeUrl(value, image = false) {
    const url = String(value || '').trim();
    if (!url || /[\u0000-\u0020\u007f]/.test(url)) return null;
    const scheme = /^([a-z][a-z\d+.-]*):/i.exec(url)?.[1].toLowerCase();
    return !scheme || (image ? ['http', 'https'] : ['http', 'https', 'mailto', 'tel']).includes(scheme) ? url : null;
}

// The host supplies published page titles and root-relative paths.
export function internalPageLinks(links = []) {
    if (!Array.isArray(links)) return [];
    return links.filter(link =>
        link && typeof link.title === 'string' && link.title.trim() &&
        typeof link.url === 'string' && /^\/(?!\/)/.test(link.url) &&
        !link.url.includes('\\') && safeUrl(link.url) === link.url
    ).map(({ title, url }) => ({ title, url }));
}

export const schema = new Schema({
    nodes: {
        doc: { content: 'block+' },
        paragraph: { content: 'inline*', group: 'block', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
        heading: {
            attrs: { level: { default: 1, validate: value => { if (![1, 2, 3].includes(value)) throw new RangeError('Unsupported heading'); } } },
            content: 'inline*', group: 'block', defining: true,
            parseDOM: [1, 2, 3].map(level => ({ tag: `h${level}`, attrs: { level } })),
            toDOM: node => [`h${node.attrs.level}`, 0],
        },
        bullet_list: { ...bulletList, content: 'list_item+', group: 'block' },
        ordered_list: { ...orderedList, content: 'list_item+', group: 'block' },
        list_item: { ...listItem, content: 'paragraph block*' },
        ...tableNodeSpecs,
        text: { group: 'inline' },
        image: {
            inline: true, group: 'inline', draggable: true,
            attrs: { src: {}, alt: { default: '' }, title: { default: null } },
            parseDOM: [{ tag: 'img[src]', getAttrs: dom => {
                const src = safeUrl(dom.getAttribute('src'), true);
                return src ? { src, alt: dom.getAttribute('alt') || '', title: dom.getAttribute('title') } : false;
            } }],
            toDOM: node => ['img', { ...node.attrs, src: safeUrl(node.attrs.src, true) || '' }],
        },
    },
    marks: {
        strong: {
            parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: dom => dom.style.fontWeight !== 'normal' && null }, { style: 'font-weight', getAttrs: value => /^(bold(er)?|[5-9]\d{2})$/.test(value) && null }],
            toDOM: () => ['strong', 0],
        },
        em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] },
        link: {
            attrs: { href: {}, title: { default: null } }, inclusive: false,
            parseDOM: [{ tag: 'a[href]', getAttrs: dom => {
                const href = safeUrl(dom.getAttribute('href'));
                return href ? { href, title: dom.getAttribute('title') } : false;
            } }],
            toDOM: node => ['a', { ...node.attrs, href: safeUrl(node.attrs.href) || '', title: node.attrs.href }, 0],
        },
    },
});

const tokenizer = new MarkdownIt('commonmark', { html: false })
    .disable(['blockquote', 'code', 'fence', 'hr', 'backticks'])
    .enable('table');
tokenizer.core.ruler.after('block', 'table_paragraphs', prepareTableTokens);
tokenizer.core.ruler.after('inline', 'supported_breaks', state => {
    for (const token of state.tokens) {
        for (const child of token.children || []) {
            if (child.type === 'hardbreak') child.type = 'softbreak';
        }
    }
});
export const markdownParser = new MarkdownParser(schema, tokenizer, {
    ...tableParseSpecs,
    paragraph: { block: 'paragraph' },
    heading: { block: 'heading', getAttrs: token => ({ level: Math.min(3, Number(token.tag.slice(1))) }) },
    bullet_list: { block: 'bullet_list' },
    ordered_list: { block: 'ordered_list', getAttrs: token => ({ order: Number(token.attrGet('start') || 1) }) },
    list_item: { block: 'list_item' },
    image: { node: 'image', getAttrs: token => ({ src: safeUrl(token.attrGet('src'), true) || '', alt: token.content, title: token.attrGet('title') }) },
    strong: { mark: 'strong' },
    em: { mark: 'em' },
    link: { mark: 'link', getAttrs: token => ({ href: safeUrl(token.attrGet('href')) || '', title: token.attrGet('title') }) },
});
export const markdownSerializer = new MarkdownSerializer(
    { ...Object.fromEntries(['paragraph', 'heading', 'bullet_list', 'ordered_list', 'list_item', 'text', 'image'].map(name => [name, defaultMarkdownSerializer.nodes[name]])), table: serializeTable },
    Object.fromEntries(['strong', 'em', 'link'].map(name => [name, defaultMarkdownSerializer.marks[name]])),
    { tightLists: true },
);

function selectedBlocks(state) {
    const blocks = [];
    const { from, to, empty } = state.selection;
    state.doc.nodesBetween(from, to, (node, pos) => {
        // A range ending at the start of the next paragraph excludes that paragraph.
        if (node.isTextblock && (empty || pos + 1 < to)) blocks.push({ node, pos });
    });
    return blocks;
}

function blockFormat(doc, { node, pos }) {
    const $pos = doc.resolve(pos + 1);
    for (let depth = $pos.depth; depth > 0; depth--) {
        const name = $pos.node(depth).type.name;
        if (name === 'bullet_list' || name === 'ordered_list') return name;
    }
    return node.type.name === 'heading' ? `h${node.attrs.level}` : 'paragraph';
}

export function activeBlock(state, format) {
    const blocks = selectedBlocks(state);
    return blocks.length > 0 && blocks.every(block => blockFormat(state.doc, block) === format);
}

// Map original text positions through list lifts. Partial lists split naturally,
// neighboring lists merge, and the whole toolbar action is one undo transaction.
export function transformBlocks(format) {
    return (state, dispatch) => {
        const blocks = selectedBlocks(state);
        if (!blocks.length) return false;
        const list = ['bullet_list', 'ordered_list'].includes(format);
        const target = list && activeBlock(state, format) ? 'paragraph' : format;
        if (!['paragraph', 'h1', 'h2', 'h3', 'bullet_list', 'ordered_list'].includes(target)) return false;
        const tr = closeHistory(state.tr);
        const apply = command => command(state.apply(tr), next => {
            next.steps.forEach(step => tr.step(step));
            tr.setSelection(next.selection.getBookmark().resolve(tr.doc));
        });
        for (const block of [...blocks].reverse()) {
            tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(block.pos + 1)));
            while (tr.selection.$from.depth > 1) {
                if (!apply(liftListItem(schema.nodes.list_item))) return false;
                tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(block.pos + 1)));
            }
        }
        // Keep the original number of the first untouched item in a split OL.
        state.doc.descendants((node, pos) => {
            if (node.type !== schema.nodes.ordered_list) return;
            node.forEach((item, offset, index) => {
                const $text = tr.doc.resolve(tr.mapping.map(pos + offset + 3));
                if ($text.depth >= 3 && $text.node(-2).type === schema.nodes.ordered_list && $text.index(-2) === 0) {
                    tr.setNodeMarkup($text.before($text.depth - 2), null, { order: node.attrs.order + index });
                }
            });
        });
        const first = blocks[0], last = blocks[blocks.length - 1];
        tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(first.pos + 1), tr.mapping.map(last.pos + 1 + last.node.content.size, -1)));
        const type = target.startsWith('h') ? schema.nodes.heading : schema.nodes.paragraph;
        apply(setBlockType(type, target.startsWith('h') ? { level: Number(target[1]) } : null));
        if (target.endsWith('_list')) {
            if (!apply(wrapInList(schema.nodes[target]))) return false;
            let joined;
            do {
                joined = false;
                tr.doc.descendants((node, pos) => {
                    if (joined || node.type !== schema.nodes[target] || pos < tr.selection.from - 3 || pos > tr.selection.to + 3) return;
                    if (tr.doc.resolve(pos).nodeBefore?.type === node.type && canJoin(tr.doc, pos)) {
                        tr.join(pos);
                        joined = true;
                    }
                });
            } while (joined);
        }
        tr.setSelection(state.selection.getBookmark().map(tr.mapping).resolve(tr.doc));
        if (dispatch) dispatch(tr.scrollIntoView());
        return true;
    };
}

function markActive(state, type) {
    const { from, to, empty, $from } = state.selection;
    return empty ? !!type.isInSet(state.storedMarks || $from.marks()) : state.doc.rangeHasMark(from, to, type);
}

export function createEditor({ mount, markdown = '', settings = {}, onChange = () => {}, onError = () => {}, uploadImage, label = 'Content', internalLinks = [] }) {
    const toolbar = document.createElement('div');
    toolbar.className = 'md-svenps-toolbar';
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', 'Tekstopmaak');
    const surface = document.createElement('div');
    surface.className = 'md-svenps-surface';
    mount.replaceChildren(toolbar, surface);
    const controls = [], pendingUploads = new Set();
    let destroyed = false, linkDialog, pendingLink, tableTools;
    const bindings = {
        'Mod-z': undo, 'Mod-y': redo, 'Mod-Shift-z': redo,
        Enter: chainCommands((state, dispatch) => isInTable(state) && goToNextCell(1)(state, dispatch), splitListItem(schema.nodes.list_item), baseKeymap.Enter),
        Tab: (state, dispatch, view) => {
            if (goToNextCell(1)(state, dispatch)) return true;
            if (!isInTable(state) || !addRowAfter(state, dispatch)) return false;
            if (dispatch && view) goToNextCell(1)(view.state, dispatch);
            return true;
        }, 'Shift-Tab': goToNextCell(-1), 'Mod-Enter': exitTable,
        'Mod-[': liftListItem(schema.nodes.list_item), 'Mod-]': sinkListItem(schema.nodes.list_item),
    };
    if (settings.bold) bindings['Mod-b'] = toggleMark(schema.marks.strong);
    if (settings.italic) bindings['Mod-i'] = toggleMark(schema.marks.em);
    const view = new EditorView(surface, {
        state: EditorState.create({ schema, doc: markdownParser.parse(markdown), plugins: [history(), keymap(bindings), keymap(baseKeymap), tableEditing(), markdownTableEditing()] }),
        attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label },
        dispatchTransaction(transaction) {
            const result = view.state.applyTransaction(transaction);
            for (const tr of result.transactions) {
                for (const upload of pendingUploads) upload.bookmark = upload.bookmark.map(tr.mapping);
                if (pendingLink) pendingLink.bookmark = pendingLink.bookmark.map(tr.mapping);
                tableTools?.map(tr.mapping);
            }
            view.updateState(result.state);
            refresh();
            if (result.transactions.some(tr => tr.docChanged)) onChange(markdownSerializer.serialize(view.state.doc));
        },
        handleDOMEvents: { click: (_view, event) => {
            if (event.target.closest('a')) { event.preventDefault(); return true; }
            return false;
        } },
    });
    function refresh() {
        controls.forEach(({ button, active, enabled }) => {
            if (enabled) button.disabled = !enabled(view.state);
            const pressed = active?.(view.state) || false;
            if (active) button.setAttribute('aria-pressed', String(pressed));
            button.className = pressed ? 'secondary' : 'secondary outline';
        });
        tableTools?.refresh();
    }
    function button(text, title, action, active, enabled, container = toolbar) {
        const button = document.createElement('button');
        button.type = 'button'; button.textContent = text; button.title = title;
        const icons = {
            UL: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
            OL: 'M10 6h11M10 12h11M10 18h11M3 3h1v6M3 9h2M2 14c0-3 4-3 4 0 0 2-4 3-4 6h4',
            B: 'M6 4h7a4 4 0 0 1 0 8H6zM6 12h8a4 4 0 0 1 0 8H6z',
            I: 'M10 4h10M4 20h10M15 4 9 20',
            Link: 'M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2',
            Afbeelding: 'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M16 7h.01',
            Tabel: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
        };
        if (icons[text]) {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            for (const [name, value] of Object.entries({
                viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
                'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
                'aria-hidden': 'true', focusable: 'false',
            })) svg.setAttribute(name, value);
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', icons[text]);
            svg.append(path);
            button.replaceChildren(svg);
        }
        button.setAttribute('aria-label', title);
        button.addEventListener('mousedown', event => event.preventDefault());
        button.addEventListener('click', () => { if (action() !== false) view.focus(); });
        container.append(button);
        controls.push({ button, active, enabled });
    }
    const run = command => command(view.state, view.dispatch, view);
    for (const format of ['paragraph', ...(settings.heading_levels || []).filter(level => [1, 2, 3].includes(level)).map(level => `h${level}`), ...(settings.bullet_list ? ['bullet_list'] : []), ...(settings.ordered_list ? ['ordered_list'] : [])]) {
        const labels = { paragraph: ['P', 'Paragraaf'], bullet_list: ['UL', 'Opsomming'], ordered_list: ['OL', 'Genummerde lijst'] };
        const [text, title] = labels[format] || [format.toUpperCase(), `Kop ${format[1]}`];
        button(text, title, () => run(transformBlocks(format)), state => activeBlock(state, format), state => !isInTable(state));
    }
    for (const [setting, name, text, title] of [['bold', 'strong', 'B', 'Vet'], ['italic', 'em', 'I', 'Cursief']]) {
        if (settings[setting]) button(text, title, () => run(toggleMark(schema.marks[name])), state => markActive(state, schema.marks[name]));
    }
    if (settings.link) button('Link', 'Link bewerken', () => {
        const { state } = view;
        let { from, to } = state.selection;
        let existing = schema.marks.link.isInSet(state.selection.$from.marks());
        if (!state.selection.empty) {
            let selectedLink, mixed = false;
            state.doc.nodesBetween(from, to, node => {
                if (!node.isInline) return;
                const mark = schema.marks.link.isInSet(node.marks);
                if (!mark || (selectedLink && !selectedLink.eq(mark))) mixed = true;
                else selectedLink = mark;
            });
            existing = mixed ? null : selectedLink;
        }
        if (state.selection.empty) {
            const $pos = state.selection.$from;
            let offset = $pos.start();
            const spans = [];
            $pos.parent.forEach(node => {
                const mark = schema.marks.link.isInSet(node.marks);
                const previous = spans[spans.length - 1];
                if (mark && previous?.mark.eq(mark) && previous.to === offset) previous.to += node.nodeSize;
                else if (mark) spans.push({ from: offset, to: offset + node.nodeSize, mark });
                offset += node.nodeSize;
            });
            const span = spans.find(span => span.from <= from && span.to >= to);
            if (span) { from = span.from; to = span.to; existing = span.mark; }
        }
        pendingLink = { bookmark: TextSelection.create(state.doc, from, to).getBookmark() };
        linkDialog = document.createElement('dialog');
        linkDialog.setAttribute('aria-label', 'Link bewerken');
        const article = document.createElement('article');
        const textLabel = document.createElement('label');
        const textField = document.createElement('input');
        const initialText = state.doc.textBetween(from, to, '\n');
        textField.type = 'text'; textField.value = initialText;
        textField.placeholder = 'Tekst van de link';
        textLabel.append('Linktekst', textField);
        const label = document.createElement('label');
        const field = document.createElement('input');
        field.type = 'text'; field.placeholder = 'https://… of /pagina';
        field.value = existing?.attrs.href || '';
        field.autocomplete = 'off'; field.spellcheck = false;
        label.append('Link-URL', field);
        const pageLinks = internalPageLinks(internalLinks);
        let pageLabel;
        if (pageLinks.length) {
            pageLabel = document.createElement('label');
            const pageSelect = document.createElement('select');
            pageSelect.setAttribute('aria-label', 'Interne pagina');
            const placeholder = document.createElement('option');
            placeholder.value = ''; placeholder.textContent = 'Kies een pagina\u2026';
            pageSelect.append(placeholder);
            for (const page of pageLinks) {
                const option = document.createElement('option');
                option.value = page.url; option.textContent = `${page.title} (${page.url})`;
                pageSelect.append(option);
            }
            pageSelect.value = pageLinks.some(page => page.url === field.value) ? field.value : '';
            pageSelect.addEventListener('change', () => {
                const page = pageLinks.find(page => page.url === pageSelect.value);
                if (!page) return;
                field.value = page.url;
                if (!textField.value.trim()) textField.value = page.title;
                field.removeAttribute('aria-invalid');
                error.textContent = '';
            });
            field.addEventListener('input', () => {
                pageSelect.value = pageLinks.some(page => page.url === field.value) ? field.value : '';
            });
            pageLabel.append('Interne pagina', pageSelect);
        }
        const error = document.createElement('small');
        error.setAttribute('role', 'alert');
        const footer = document.createElement('footer');
        function close() {
            const selection = pendingLink?.bookmark.resolve(view.state.doc);
            pendingLink = null;
            linkDialog.close(); linkDialog.remove(); linkDialog = null;
            if (selection) view.dispatch(view.state.tr.setSelection(selection));
            view.focus();
        }
        function apply(remove = false) {
            const value = field.value.trim();
            const href = safeUrl(value);
            if (!remove && value && !href) {
                error.textContent = 'Gebruik een geldige link-URL.';
                field.setAttribute('aria-invalid', 'true');
                field.focus(); return;
            }
            const selection = pendingLink.bookmark.resolve(view.state.doc);
            const tr = view.state.tr.setSelection(selection);
            if (remove || !value) tr.removeMark(selection.from, selection.to, schema.marks.link);
            else {
                const mark = schema.marks.link.create({ href });
                if (selection.empty || textField.value !== initialText) {
                    const marks = (view.state.doc.nodeAt(selection.from)?.marks || selection.$from.marks())
                        .filter(mark => mark.type !== schema.marks.link);
                    tr.replaceSelectionWith(schema.text(textField.value || href, [...marks, mark]), false);
                }
                else tr.removeMark(selection.from, selection.to, schema.marks.link).addMark(selection.from, selection.to, mark);
            }
            view.dispatch(tr.scrollIntoView());
            close();
        }
        for (const [text, action] of [['Annuleren', close], ...(existing ? [['Link verwijderen', () => apply(true)]] : []), ['Link opslaan', () => apply()]]) {
            const control = document.createElement('button');
            control.type = 'button'; control.textContent = text;
            if (text !== 'Link opslaan') control.className = 'secondary outline';
            control.addEventListener('click', action);
            footer.append(control);
        }
        article.addEventListener('keydown', event => {
            if (event.key === 'Enter' && event.target.tagName !== 'SELECT') { event.preventDefault(); apply(); }
        });
        linkDialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
        article.append(textLabel);
        if (pageLabel) article.append(pageLabel);
        article.append(label, error, footer);
        linkDialog.append(article);
        document.body.append(linkDialog);
        linkDialog.showModal(); field.focus(); field.select();
        return false;
    }, state => markActive(state, schema.marks.link));
    if (settings.allow_tables) tableTools = createTableControls(view, toolbar, button);
    const picker = document.createElement('input');
    picker.type = 'file'; picker.accept = 'image/*'; picker.hidden = true;
    let pickerBookmark;
    if (settings.allow_images) {
        mount.append(picker);
        button('Afbeelding', 'Afbeelding uploaden', () => {
            pickerBookmark = view.state.selection.getBookmark(); picker.click();
        });
        picker.addEventListener('change', async () => {
            const file = picker.files[0]; picker.value = '';
            if (!file) return;
            if (!file.type.startsWith('image/')) { onError('Kies een afbeelding.'); return; }
            const upload = { bookmark: pickerBookmark || view.state.selection.getBookmark() };
            pendingUploads.add(upload);
            try {
                if (!uploadImage) throw new Error('Geen upload-URL ingesteld.');
                const result = await uploadImage(file);
                if (destroyed) return;
                const src = safeUrl(result.url, true);
                if (!src) throw new Error('De upload gaf geen geldige afbeeldings-URL terug.');
                // Insert without deleting text edited while the upload was pending.
                const selection = upload.bookmark.resolve(view.state.doc);
                const tr = view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(selection.from)));
                view.dispatch(closeHistory(tr.replaceSelectionWith(schema.nodes.image.create({ src, alt: result.altText || file.name }), false)).scrollIntoView());
                // Keep asynchronous insertion separate from both earlier typing
                // and the user's next edit (including immediate image deletion).
                view.dispatch(closeHistory(view.state.tr));
                view.focus();
            } catch (error) { if (!destroyed) onError(error.message); }
            finally { pendingUploads.delete(upload); }
        });
    }
    refresh();
    return {
        view,
        getMarkdown: () => markdownSerializer.serialize(view.state.doc),
        setMarkdown(markdown) {
            const doc = markdownParser.parse(markdown);
            if (doc.eq(view.state.doc)) return;
            const tr = view.state.tr.replaceWith(0, view.state.doc.content.size, doc.content);
            tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(view.state.selection.from, tr.doc.content.size))));
            view.dispatch(tr.setMeta('addToHistory', false));
        },
        setSaved: saved => { surface.dataset.saveState = saved ? 'saved' : 'unsaved'; },
        destroy() { destroyed = true; pendingUploads.clear(); pendingLink = null; linkDialog?.remove(); tableTools?.destroy(); view.destroy(); mount.replaceChildren(); },
    };
}

// Host contract: one controller per root, including roots added after page load.
const mountedEditors = new WeakMap();
let nextEditorId = 0;

export function mountContentEditor(root, options) {
    if (mountedEditors.has(root)) return mountedEditors.get(root);
    options = options ?? JSON.parse(root.dataset.contentEditor || '{}');
    const input = root.querySelector('[data-editor-input]');
    const mount = root.querySelector('[data-editor-mount]');
    const statusNode = root.querySelector('[data-editor-status]');
    const fallback = root.querySelector('[data-editor-fallback]');
    if (!input || !mount || !statusNode) throw new Error('Editor-root mist een input, mount of status-element.');
    let editor, timer, saved = input.value, saving = false, stopped = false, syncing = false;
    const requests = new AbortController();
    const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
    const setStatus = value => { statusNode.textContent = value; };
    const maxLength = Number(options.maxLength ?? root.dataset.editorMaxlength) || Infinity;
    const required = options.required ?? root.hasAttribute('data-editor-required');
    const validate = () => {
        if (input.disabled || root.closest('[hidden]')) return true;
        let message = '';
        if (!editor || stopped) message = 'De teksteditor is niet beschikbaar. Herlaad de pagina voordat je opslaat.';
        else if ([...input.value].length > maxLength) message = `Deze tekst is te lang. Gebruik maximaal ${maxLength} tekens.`;
        else if (required && !input.value.trim()) message = 'Vul deze tekst in.';
        if (!message) return true;
        setStatus(message);
        for (let parent = root.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DETAILS') parent.open = true;
        root.scrollIntoView?.({ block: 'center' }); editor?.view.focus();
        return false;
    };
    async function request(url, init) {
        const response = await fetch(url, { ...init, credentials: 'same-origin', signal: requests.signal });
        const result = response.status === 204 ? {} : await response.json();
        if (!response.ok) throw new Error(Object.values(result.errors || {}).flat()[0] || result.message || 'Het verzoek is mislukt.');
        return result;
    }
    const changed = (markdown, emit = true) => {
        input.value = markdown;
        if (emit) {
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        setStatus(markdown === saved ? 'Opgeslagen' : 'Niet opgeslagen');
        editor?.setSaved(markdown === saved);
        clearTimeout(timer);
        if (options.autosave && options.saveUrl && markdown !== saved) timer = setTimeout(save, 1500);
    };
    const save = async () => {
        if (saving || stopped || !options.saveUrl || !validate()) return;
        const value = input.value;
        if (value === saved) return;
        saving = true; setStatus('Opslaan\u2026');
        try {
            await request(options.saveUrl, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': csrf() },
                body: JSON.stringify({ [input.name || options.name]: value, action: 'save' }),
            });
            if (stopped) return;
            saved = value;
            editor?.setSaved(input.value === saved);
            setStatus(input.value === saved ? 'Opgeslagen' : 'Niet opgeslagen');
            input.dispatchEvent(new CustomEvent('content-saved', { bubbles: true, detail: { value } }));
            if (options.autosave && input.value !== saved) timer = setTimeout(save, 1500);
        } catch (error) { if (!stopped) setStatus(error.message || 'Opslaan mislukt. Probeer opnieuw.'); }
        finally { saving = false; }
    };
    const destroy = () => {
        if (stopped) return;
        stopped = true; clearTimeout(timer); requests.abort(); editor?.destroy();
        mountedEditors.delete(root);
        if (root.mdSvenpsEditor === controller) delete root.mdSvenpsEditor;
        root.removeAttribute('data-editor-ready');
        if (fallback) fallback.hidden = false;
    };
    if (!input.name && options.name) input.name = options.name;
    try {
        editor = createEditor({
            mount, markdown: saved, settings: options.settings || {}, label: options.label || 'Content', internalLinks: options.internalLinks || [],
            onChange: markdown => { if (!syncing) changed(markdown); }, onError: setStatus,
            uploadImage: async file => {
                if (!options.uploadUrl) throw new Error('Geen upload-URL ingesteld.');
                const body = new FormData(); body.append('image', file);
                return request(options.uploadUrl, { method: 'POST', headers: { Accept: 'application/json', 'X-CSRF-TOKEN': csrf() }, body });
            },
        });
        if (!root.id || document.getElementById(root.id) !== root) root.id = `md-svenps-editor-${++nextEditorId}`;
        statusNode.id = `${root.id}-status`;
        const label = root.querySelector('[data-editor-label]');
        const surface = editor.view.dom;
        surface.setAttribute('aria-describedby', statusNode.id);
        if (label) {
            label.id = `${root.id}-label`;
            surface.setAttribute('aria-labelledby', label.id);
            label.addEventListener('click', () => editor.view.focus(), { signal: requests.signal });
        }
        if (fallback) fallback.hidden = true;
        root.setAttribute('data-editor-ready', '');
        editor.setSaved(true); setStatus('Gereed');
    } catch (error) {
        mount.replaceChildren(); input.value = saved;
        if (fallback) fallback.hidden = false;
        setStatus('De visuele editor kon niet laden. Herlaad de pagina om opnieuw te proberen.');
        console.error('ProseMirror initialization failed', error);
    }
    const controller = {
        get ready() { return Boolean(editor) && !stopped; },
        getMarkdown: () => input.value,
        setMarkdown(markdown, { emit = true, saved: markSaved = false } = {}) {
            if (!editor || stopped) return false;
            const value = String(markdown ?? '');
            if (input.value === value) {
                if (markSaved) { saved = value; editor.setSaved(true); setStatus('Opgeslagen'); }
                return true;
            }
            try { syncing = true; editor.setMarkdown(value); }
            catch (error) { setStatus('Deze inhoud kon niet worden ingeladen.'); return false; }
            finally { syncing = false; }
            if (markSaved) saved = value;
            changed(value, emit);
            return true;
        },
        validate, save, destroy,
    };
    mountedEditors.set(root, controller); root.mdSvenpsEditor = controller;
    return controller;
}

function editorRoots(container) {
    return [...(container.matches?.('[data-content-editor]') ? [container] : []), ...container.querySelectorAll('[data-content-editor]')];
}

export function initContentEditors(container = document) {
    return editorRoots(container).map(root => {
        try { return mountContentEditor(root); }
        catch (error) {
            const status = root.querySelector('[data-editor-status]');
            if (status) status.textContent = 'De visuele editor kon niet laden. Herlaad de pagina om opnieuw te proberen.';
            console.error('ProseMirror initialization failed', error);
            return null;
        }
    }).filter(Boolean);
}

export function destroyContentEditors(container) {
    editorRoots(container).forEach(root => mountedEditors.get(root)?.destroy());
}

export function validateContentEditors(form) {
    initContentEditors(form);
    return editorRoots(form).every(root => mountedEditors.get(root)?.validate() ?? false);
}
