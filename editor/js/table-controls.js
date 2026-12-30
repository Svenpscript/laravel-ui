import { addRowBefore, addRowAfter, deleteRow, addColumnBefore, addColumnAfter, deleteColumn, deleteTable, isInTable } from 'prosemirror-tables';
import { insertTable, exitTable, alignTableColumns } from './tables.js';

export function createTableControls(view, toolbar, button) {
    let dialog, pending;
    const tools = document.createElement('div');
    tools.className = 'md-svenps-table-tools';
    tools.setAttribute('role', 'group'); tools.setAttribute('aria-label', 'Tabelbewerking');
    toolbar.after(tools);
    const run = command => command(view.state, view.dispatch, view);
    function close(restore = true) {
        const selection = restore && pending?.resolve(view.state.doc);
        dialog?.close(); dialog?.remove(); dialog = null; pending = null;
        if (selection) view.dispatch(view.state.tr.setSelection(selection));
        view.focus();
    }
    button('Tabel', 'Tabel invoegen', () => {
        pending = view.state.selection.getBookmark();
        dialog = document.createElement('dialog'); dialog.setAttribute('aria-label', 'Tabel invoegen');
        const article = document.createElement('article');
        const heading = document.createElement('h2'); heading.textContent = 'Tabel invoegen';
        const form = document.createElement('form');
        function numberField(label, value, max) {
            const wrapper = document.createElement('label'), field = document.createElement('input');
            field.type = 'number'; field.min = '1'; field.max = String(max); field.step = '1'; field.required = true; field.value = String(value);
            wrapper.append(label, field); form.append(wrapper); return field;
        }
        const rows = numberField('Rijen (inclusief koprij)', 3, 50), columns = numberField('Kolommen', 2, 20);
        const footer = document.createElement('footer');
        const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'secondary outline'; cancel.textContent = 'Annuleren'; cancel.addEventListener('click', () => close());
        const submit = document.createElement('button'); submit.type = 'submit'; submit.textContent = 'Tabel invoegen';
        footer.append(cancel, submit); form.append(footer);
        form.addEventListener('submit', event => {
            event.preventDefault(); if (!form.reportValidity()) return;
            view.dispatch(view.state.tr.setSelection(pending.resolve(view.state.doc)));
            if (run(insertTable(rows.valueAsNumber, columns.valueAsNumber))) close(false);
        });
        dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
        article.append(heading, form); dialog.append(article); document.body.append(dialog); dialog.showModal(); rows.focus();
        return false;
    }, undefined, state => !isInTable(state));
    const commands = [
        ['Rij erboven', addRowBefore], ['Rij eronder', addRowAfter], ['Rij verwijderen', deleteRow],
        ['Kolom ervoor', addColumnBefore], ['Kolom erna', addColumnAfter], ['Kolom verwijderen', deleteColumn],
        ['Links', alignTableColumns('left')], ['Midden', alignTableColumns('center')], ['Rechts', alignTableColumns('right')],
        ['Tabel verwijderen', deleteTable], ['Verder typen', exitTable],
    ];
    for (const [label, command] of commands) button(label, label, () => run(command), undefined, state => command(state), tools);
    return { refresh() { tools.hidden = !isInTable(view.state); },
        map(mapping) { if (pending) pending = pending.map(mapping); },
        destroy() { dialog?.remove(); tools.remove(); } };
}
