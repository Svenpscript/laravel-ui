import { mountContentEditor, initContentEditors, destroyContentEditors, validateContentEditors } from './md-svenps-ui.js';

window.MdSvenpsUI = { mountContentEditor, initContentEditors, destroyContentEditors, validateContentEditors };
function initializeEditors() {
    initContentEditors();
    new MutationObserver(records => {
        for (const record of records) {
            for (const node of record.addedNodes) if (node.nodeType === 1 && node.isConnected) initContentEditors(node);
            for (const node of record.removedNodes) if (node.nodeType === 1 && !node.isConnected) destroyContentEditors(node);
        }
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('submit', event => {
        if (!validateContentEditors(event.target)) {
            event.preventDefault(); event.stopImmediatePropagation();
        }
    }, true);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeEditors, { once: true });
else initializeEditors();
