import {moveFolder, getEntries, renameEntries} from '../../../src/lib/folders';
import {planFolderDrop} from '../../../src/lib/folders/drag';

const VirtualMachine = require('scratch-vm/src/virtual-machine');
const Sprite = require('scratch-vm/src/sprites/sprite');

const add = (vm, name, isStage = false) => {
    const sprite = new Sprite(null, vm.runtime);
    sprite.name = name;
    sprite.costumes = [{name: 'default', assetId: 'default', dataFormat: 'svg'}];
    const member = sprite.createClone();
    member.isStage = isStage;
    vm.runtime.addTarget(member);
    return member;
};

test('dissolving a folder cannot merge sibling containers or redirect their references', () => {
    const vm = new VirtualMachine();
    try {
        const stage = add(vm, 'Stage', true);
        const hero = add(vm, 'A//B//hero');
        const other = add(vm, 'B//other');
        vm.editingTarget = hero;
        vm.setSpriteFolderContainer('A//B', true);
        vm.setSpriteFolderContainer('B', true);
        vm.setSpriteContainerTransform('A//B', {x: 100});
        vm.setSpriteContainerTransform('B', {x: -20});
        const menu = {name: 'containers', value: 'A//B'};
        stage.blocks.createBlock({
            id: 'ref',
            opcode: 'containers_menu_containers',
            fields: {containers: menu},
            inputs: {},
            parent: null,
            next: null,
            shadow: true,
            topLevel: false
        });
        const containers = vm.runtime.spriteContainers;
        const [clone] = containers.createClone('A//B', {startHats: false});
        const saved = JSON.parse(vm.toJSON()).spriteContainers;
        const changed = jest.fn();
        vm.on('PROJECT_CHANGED', changed);

        expect(moveFolder(vm, 'SPRITE', 'A', '')).toBe(false);
        expect(changed).not.toHaveBeenCalled();
        expect(hero.getName()).toBe('A//B//hero');
        expect(menu.value).toBe('A//B');
        expect(containers.getContainingContainer(clone).path).toBe('A//B');
        expect(JSON.parse(vm.toJSON()).spriteContainers).toEqual(saved);

        expect(moveFolder(vm, 'SPRITE', 'A//B', 'A//B2')).toBe(true);
        expect(moveFolder(vm, 'SPRITE', 'A', '')).toBe(true);
        expect(hero.getName()).toBe('B2//hero');
        expect(menu.value).toBe('B2');
        expect(containers.getContainingContainer(clone).path).toBe('B2');
        expect(hero.getWorldPosition()).toEqual([100, 0]);
        expect(other.getWorldPosition()).toEqual([-20, 0]);
    } finally {
        vm.quit();
    }
});

test('container metadata follows folder rename, reparent and dissolve atomically', () => {
    const vm = new VirtualMachine();
    add(vm, 'Stage', true);
    const target = add(vm, 'A//B//one');
    vm.editingTarget = target;
    try {
        vm.setSpriteFolderContainer('A', true);
        vm.setSpriteFolderContainer('A//B', true);
        vm.setSpriteContainerVisible('A', false);
        moveFolder(vm, 'SPRITE', 'A', 'C');
        expect(vm.runtime.spriteContainers.serialize()).toEqual([
            {path: 'C', visible: false}, {path: 'C//B', visible: true}
        ]);
        expect(target.isEffectivelyVisible()).toBe(false);
        moveFolder(vm, 'SPRITE', 'C', '');
        expect(vm.runtime.spriteContainers.serialize()).toEqual([{path: 'B', visible: true}]);
        expect(target.isEffectivelyVisible()).toBe(true);
        const entries = getEntries(vm, 'SPRITE');
        const plan = planFolderDrop(entries, 'SPRITE', 'stage',
            {dragType: 'FOLDER', payload: {kind: 'SPRITE', scope: 'stage', path: 'B'}},
            {key: 'D', folder: 'D', index: null, after: true});
        renameEntries(vm, 'SPRITE', plan.changes, target.id, {source: 'B', destination: 'D//B'});
        expect(vm.runtime.spriteContainers.serialize()).toEqual([{path: 'D//B', visible: true}]);
        vm.setSpriteFolderContainer('D', true);
        vm.setSpriteContainerVisible('D', false);
        moveFolder(vm, 'SPRITE', 'D//B', 'D');
        expect(vm.runtime.spriteContainers.serialize()).toEqual([{path: 'D', visible: false}]);
        expect(target.isEffectivelyVisible()).toBe(false);
    } finally {
        vm.quit();
    }
});
