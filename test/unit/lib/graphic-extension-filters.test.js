import graphicExtensionFilters from '../../../src/lib/graphic-extension-filters';

const VM = require('scratch-vm/src/virtual-machine');
const Renderer = require('scratch-render');

const visible = (filter, ...ids) => ids.filter(extensionId => filter({extensionId}));

test('offer native geometry only when both packages implement the feature', () => {
    const vm = new VM();
    try {
        const renderer = Renderer.prototype;
        const {extensionManager} = vm;
        const {builtin, gallery} = graphicExtensionFilters({extensionManager, renderer});
        for (const [id, method] of [
            ['blockdiastretch', 'getContainerGeometryFrame'], ['clipping', 'updateDrawableCostumeMask']
        ]) {
            expect(extensionManager.isBuiltinExtension(id)).toBe(true);
            expect(typeof renderer[method]).toBe('function');
            expect(builtin({extensionId: id})).toBe(true);
            expect(gallery({extensionId: id === 'clipping' ? id : 'stretch'})).toBe(false);
            extensionManager.loadExtensionIdSync(id);
            expect(extensionManager.isExtensionLoaded(id)).toBe(true);
        }
        expect(builtin('---')).toBe(true);
        expect(visible(gallery, 'faceSensing', 'blockdiastretch', 'other')).toEqual(['other']);
    } finally {
        vm.quit();
    }
});

test('an older VM can still load the original stretch gallery extension', () => {
    const extensionManager = {isBuiltinExtension: () => false};
    const {builtin, gallery} = graphicExtensionFilters({extensionManager, renderer: Renderer.prototype});
    expect(visible(builtin, 'pen', 'blockdiastretch', 'clipping')).toEqual(['pen']);
    expect(visible(gallery, 'stretch')).toEqual(['stretch']);
});

test('a partially updated renderer does not expose a broken library entry', () => {
    const extensionManager = {isBuiltinExtension: () => true};
    const renderer = {updateDrawableCostumeMask: () => {}};
    const {builtin, gallery} = graphicExtensionFilters({extensionManager, renderer});
    expect(visible(builtin, 'pen', 'blockdiastretch', 'clipping')).toEqual(['pen', 'clipping']);
    expect(visible(gallery, 'stretch', 'clipping')).toEqual(['stretch']);
});
