import React from 'react';
import renderer from 'react-test-renderer';
import {IntlProvider} from 'react-intl';
import ShortcutSettings from '../../../src/components/shortcut-settings/shortcut-settings.jsx';
import actions from '../../../src/lib/editor-actions';
import registerBlockActions from '../../../src/lib/editor-actions/blocks';
import {ActionRegistry} from '../../../src/lib/editor-actions/registry';

jest.mock('../../../src/addons/intl-provider.jsx', () => component => component);
jest.mock('../../../src/addons/generated/addon-manifests', () => ({}));
jest.mock('../../../src/components/modal/modal.jsx', () => 'dialog');

test('closed settings skip commands and open settings reuse conflicts until bindings change', () => {
    const getEditor = jest.fn(() => ({visible: true,
        blocked: false,
        workspace: {options: {}, isDragging: () => false, getTopBlocks: () => []}}));
    const workspaceActions = registerBlockActions(actions, getEditor);
    const commands = ['First', 'Second'].map(title => actions.registerAction({
        id: `builtin/${title}`, title, enabled: () => false, run: jest.fn(), defaultBindings: ['Mod+k']
    }));
    const list = jest.spyOn(actions, 'listShortcuts');
    const conflicts = jest.spyOn(actions, 'conflicts');
    const render = () => React.createElement(IntlProvider, {locale: 'en'}, React.createElement(ShortcutSettings));
    let root;
    renderer.act(() => {
        root = renderer.create(render());
    });
    try {
        const rerender = () => root.update(render());
        for (let i = 0; i < 10; i++) renderer.act(rerender);
        renderer.act(() => actions.report('conflict'));
        expect(root.root.findByProps({role: 'alert'})).toBeTruthy();
        expect(list).not.toHaveBeenCalled();
        expect(conflicts).not.toHaveBeenCalled();

        renderer.act(() => actions.openSettings());
        expect(list).toHaveBeenCalledTimes(1);
        const count = conflicts.mock.calls.length;
        expect(count).toBeGreaterThan(1);
        renderer.act(() => root.root.findByType('input').props.onChange({target: {value: 'First'}}));
        renderer.act(() => root.update(render()));
        // A filtered-out command still conflicts with the visible one.
        expect(JSON.stringify(root.toJSON())).toContain('Conflicts with: Second');
        expect(conflicts).toHaveBeenCalledTimes(count);
        expect(list).toHaveBeenCalledTimes(1);

        renderer.act(() => commands[1].update({defaultBindings: ['Mod+j']}));
        expect(JSON.stringify(root.toJSON())).not.toContain('Conflicts with: Second');
        expect(list).toHaveBeenCalledTimes(2);
        renderer.act(() => root.root.findByType('dialog').props.onRequestClose());
        renderer.act(() => commands[1].update({defaultBindings: ['Mod+k']}));
        expect(list).toHaveBeenCalledTimes(2);
        expect(getEditor).not.toHaveBeenCalled();
    } finally {
        renderer.act(() => root.unmount());
        [...commands, ...workspaceActions].forEach(handle => handle.unregister());
        actions.settingsOpen = false;
        actions.notice = null;
        jest.restoreAllMocks();
    }
});

test.each([false, true])('conflict index deduplicates equivalent bindings and respects scopes (mac=%s)', mac => {
    const registry = new ActionRegistry({mac});
    const primary = mac ? 'Meta+k' : 'Ctrl+k';
    const register = (id, scope, internal = false) => registry.registerAction({
        id, run: jest.fn(), scopes: [scope], defaultBindings: [primary, 'Mod+j'], internal
    });
    register('builtin/first', 'blocks');
    register('builtin/overlap', 'editor');
    register('builtin/separate', 'costumes');
    register('builtin/internal', 'blocks', true);
    const index = registry.shortcutIndex();
    const result = registry.conflicts('builtin/first', ['Mod+k', primary, 'Mod+j'], index);
    expect(result.actions.map(action => action.id)).toEqual(['builtin/overlap']);
    expect(registry.reservedBindings('builtin/first', ['Mod+z', 'Ctrl+z', 'Meta+z'])).toHaveLength(1);
});
