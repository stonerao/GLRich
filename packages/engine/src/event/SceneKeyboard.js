const documents = new WeakMap();
const editableSelector = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="dialog"],[role="menu"],[data-w3d-input-blocking]';
const blockingSelector = '[aria-modal="true"],dialog[open],[role="dialog"]:not([aria-modal="false"]),[data-w3d-input-blocking]';

function visible(element) {
    return element?.isConnected !== false && !element?.closest?.('[hidden],[inert],[aria-hidden="true"]')
        && !!element?.getClientRects?.().length;
}

function blocked(document, event) {
    if (event?.defaultPrevented || event?.isComposing) return true;
    const target = event?.composedPath?.()[0] || event?.target;
    if ([target, document.activeElement].some(element => element?.closest?.(editableSelector))) return true;
    return [...document.querySelectorAll(blockingSelector)].some(visible);
}

/** 每个 Document 共用一个 Escape 入口，焦点和 Pointer Lock 决定接收场景。 */
export function registerSceneKeyboard(eventSystem, canvas, container) {
    const document = canvas.ownerDocument;
    if (!document) return null;
    let input = documents.get(document);
    if (!input) {
        input = createDocumentInput(document);
        documents.set(document, input);
    }
    const record = { eventSystem, canvas, container: container || canvas };
    input.records.add(record);
    return {
        focus: () => {
            if (!input.focused && visible(canvas) && !blocked(document)) input.focused = record;
        },
        isFocused: event => !blocked(document, event) && input.resolve(event) === record,
        dispose: () => {
            input.records.delete(record);
            if (input.focused === record) input.focused = null;
            if (input.pointerLocked === record) input.pointerLocked = null;
            if (!input.records.size) { input.dispose(); documents.delete(document); }
        }
    };
}

function createDocumentInput(document) {
    const input = { records: new Set(), focused: null, pointerLocked: null };
    const find = target => {
        let match = null;
        for (const record of input.records) {
            if (!visible(record.canvas) || !target || !record.container.contains(target)) continue;
            if (!match || match.container.contains(record.container)) match = record;
        }
        return match;
    };
    input.resolve = event => find(document.pointerLockElement)
        || find(event?.composedPath?.()[0] || event?.target)
        || find(document.activeElement)
        || (input.focused && visible(input.focused.canvas) ? input.focused : null);
    const focus = event => { input.focused = find(event.composedPath?.()[0] || event.target); };
    const keydown = event => {
        if ((event.key !== 'Escape' && event.code !== 'Escape') || event.repeat
            || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || blocked(document, event)) return;
        const record = input.resolve(event);
        if (record?.eventSystem.requestEscape(event)) {
            event.preventDefault();
            event.stopPropagation();
        }
    };
    const pointerlock = () => {
        const previous = input.pointerLocked;
        input.pointerLocked = find(document.pointerLockElement);
        if (input.pointerLocked) input.focused = input.pointerLocked;
        // 浏览器可能吞掉解锁用的 Escape keydown；锁丢失仍必须让当前第一人称 owner 退出。
        if (previous && previous !== input.pointerLocked) previous.eventSystem.emit('pointerlocklost', {});
    };
    document.addEventListener('pointerdown', focus, true);
    document.addEventListener('focusin', focus, true);
    document.addEventListener('keydown', keydown);
    document.addEventListener('pointerlockchange', pointerlock);
    input.dispose = () => {
        document.removeEventListener('pointerdown', focus, true);
        document.removeEventListener('focusin', focus, true);
        document.removeEventListener('keydown', keydown);
        document.removeEventListener('pointerlockchange', pointerlock);
    };
    return input;
}
