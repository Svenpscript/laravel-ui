import { Plugin, TextSelection } from 'prosemirror-state';
import { MarkdownSerializerState } from 'prosemirror-markdown';
import { tableNodes, isInTable, selectedRect } from 'prosemirror-tables';

const alignment = value => ['left', 'center', 'right'].includes(value) ? value : null;
export const tableNodeSpecs = tableNodes({
    tableGroup: 'block', cellContent: 'paragraph',
    cellAttributes: { align: {
        default: null,
        getFromDOM: dom => alignment(dom.style.textAlign),
        setDOMAttr: (value, attrs) => { if (alignment(value)) attrs.style = `text-align: ${value}`; },
    } },
});
// Markdown has no merged cells. Pasted HTML is flattened to ordinary cells.
for (const name of ['table_cell', 'table_header']) {
    tableNodeSpecs[name].parseDOM = [{ tag: name === 'table_header' ? 'th' : 'td',
        getAttrs: dom => ({ colspan: 1, rowspan: 1, colwidth: null, align: alignment(dom.style.textAlign) }) }];
}

export function prepareTableTokens(state) {
    const tokens = [];
    for (const token of state.tokens) {
        if (token.type === 'th_close' || token.type === 'td_close') {
            const paragraph = new state.Token('paragraph_close', 'p', -1);
            paragraph.block = true; tokens.push(paragraph);
        }
        tokens.push(token);
        if (token.type === 'th_open' || token.type === 'td_open') {
            const paragraph = new state.Token('paragraph_open', 'p', 1);
            paragraph.block = true; tokens.push(paragraph);
        }
    }
    state.tokens = tokens;
}

const cellAttrs = token => ({ align: alignment(/text-align:\s*(left|center|right)/.exec(token.attrGet('style') || '')?.[1]) });
export const tableParseSpecs = {
    table: { block: 'table' }, thead: { ignore: true }, tbody: { ignore: true },
    tr: { block: 'table_row' }, th: { block: 'table_header', getAttrs: cellAttrs }, td: { block: 'table_cell', getAttrs: cellAttrs },
};

function escapePipes(value) {
    let out = '', slashes = 0;
    for (const char of value) {
        if (char === '|' && slashes % 2 === 0) out += '\\';
        out += char;
        slashes = char === '\\' ? slashes + 1 : 0;
    }
    return out;
}

export function serializeTable(state, table) {
    const rows = [];
    table.forEach(row => {
        const cells = [];
        row.forEach(cell => {
            if (cell.attrs.colspan !== 1 || cell.attrs.rowspan !== 1 || cell.childCount !== 1 || cell.firstChild.type.name !== 'paragraph') {
                throw new RangeError('Markdown-tabellen ondersteunen geen samengevoegde cellen of meerdere celblokken.');
            }
            const inline = new MarkdownSerializerState(state.nodes, state.marks, state.options);
            inline.renderInline(cell.firstChild, false);
            cells.push(escapePipes(inline.out.replace(/\r?\n/g, ' ').trim()));
        });
        rows.push(cells);
    });
    if (!rows.length) return;
    const separators = [];
    table.firstChild.forEach(cell => separators.push(({ left: ':---', center: ':---:', right: '---:' })[cell.attrs.align] || '---'));
    rows.splice(1, 0, separators);
    for (const row of rows) {
        state.write('| ' + row.join(' | ') + ' |');
        state.ensureNewLine();
    }
    state.closeBlock(table);
}

// GFM represents a header row and one alignment per column.
export function markdownTableEditing() {
    return new Plugin({ appendTransaction(transactions, _old, state) {
        if (!transactions.some(tr => tr.docChanged)) return null;
        const tr = state.tr;
        state.doc.descendants((table, pos) => {
            if (table.type.name !== 'table') return;
            const aligns = [];
            table.firstChild.forEach(cell => aligns.push(cell.attrs.align));
            table.forEach((row, offset, index) => row.forEach((cell, cellOffset, column) => {
                const type = state.schema.nodes[index === 0 ? 'table_header' : 'table_cell'];
                if (cell.type !== type || cell.attrs.align !== aligns[column]) {
                    tr.setNodeMarkup(pos + 2 + offset + cellOffset, type, { ...cell.attrs, align: aligns[column] });
                }
            }));
            return false;
        });
        return tr.docChanged ? tr : null;
    } });
}

export function insertTable(rows = 3, columns = 2) {
    return (state, dispatch) => {
        if (isInTable(state) || !Number.isInteger(rows) || !Number.isInteger(columns) || rows < 1 || rows > 50 || columns < 1 || columns > 20) return false;
        const { table, table_row, table_cell, table_header, paragraph } = state.schema.nodes;
        const content = Array.from({ length: rows }, (_, row) => table_row.create(null,
            Array.from({ length: columns }, () => (row === 0 ? table_header : table_cell).create(null, paragraph.create()))));
        if (dispatch) {
            const tr = state.tr.replaceSelectionWith(table.create(null, content));
            let tablePos;
            tr.doc.descendants((node, pos) => { if (node.type === table && (tablePos === undefined || Math.abs(pos - state.selection.from) < Math.abs(tablePos - state.selection.from))) tablePos = pos; });
            tr.setSelection(TextSelection.near(tr.doc.resolve(tablePos + 4)));
            dispatch(tr.scrollIntoView());
        }
        return true;
    };
}

export function exitTable(state, dispatch) {
    const $pos = state.selection.$from;
    let found;
    for (let depth = $pos.depth; depth > 0; depth--) {
        if ($pos.node(depth).type.name === 'table') { found = { node: $pos.node(depth), pos: $pos.before(depth) }; break; }
    }
    if (!found) return false;
    if (dispatch) {
        const end = found.pos + found.node.nodeSize;
        const tr = state.tr;
        if (tr.doc.nodeAt(end)?.type !== state.schema.nodes.paragraph) tr.insert(end, state.schema.nodes.paragraph.create());
        tr.setSelection(TextSelection.near(tr.doc.resolve(end + 1)));
        dispatch(tr.scrollIntoView());
    }
    return true;
}

export function alignTableColumns(value) {
    return (state, dispatch) => {
        if (!isInTable(state) || (value !== null && !alignment(value))) return false;
        const rect = selectedRect(state), tr = state.tr;
        for (let row = 0; row < rect.map.height; row++) for (let col = rect.left; col < rect.right; col++) {
            const pos = rect.tableStart + rect.map.map[row * rect.map.width + col];
            const cell = tr.doc.nodeAt(pos);
            if (cell.attrs.align !== value) tr.setNodeMarkup(pos, null, { ...cell.attrs, align: value });
        }
        if (dispatch && tr.docChanged) dispatch(tr);
        return true;
    };
}
