import {analyzeProject, originalTargets, visibleMonitors, DEFAULT_RULES} from './analyzer';
import {resources} from './semantics';

// Structural fingerprints deliberately exclude live variable values and positions.
const targetSignature = targets => JSON.stringify(targets.map(target => [target.id, target.getName(),
    Object.values(target.variables || {}).map(variable =>
        [variable.id, variable.name, variable.type, variable.isCloud]),
    ['costume', 'sound'].map(kind => resources(target, kind).map(item => [item.name, item.assetId])),
    target.component && [target.component.type, target.component.parts], Boolean(target.componentError)]));
// Only definitions affect static references. Runtime transforms, visibility,
// effects and clone instances must not restart analysis every animation frame.
const containerSnapshot = runtime => (runtime.spriteContainers ?
    runtime.spriteContainers.serialize().map(container => ({path: container.path})) : null);
const containerSignature = containers => JSON.stringify(containers && containers.map(container => container.path)
    .sort());
const maskName = target => target.costumeMask && target.costumeMask.costume;
const costumeCandidate = row => row.rule === 'unused-resource' && row.location.resourceKind === 'costume';
export const createLinterModel = (vm, getRules = () => DEFAULT_RULES, options = {}) => {
    let active = false;
    let revision = 0;
    let timer;
    let signature;
    let monitorSignature;
    let containersSignature;
    let analyzedResults = [];
    const liveCostumes = new Map();
    let snapshot = {status: 'idle',
        results: [],
        targets: [],
        revision,
        coverage: {limitations: [],
            unknownOpcodes: []}};
    const listeners = new Set();
    const publish = update => {
        snapshot = {...snapshot, ...update};
        listeners.forEach(listener => listener(snapshot));
    };
    const cancel = () => {
        revision++;
        clearTimeout(timer);
    };
    const costumeChanged = target => {
        const previous = liveCostumes.get(target.id);
        return !previous || previous.index !== target.currentCostume || previous.mask !== maskName(target);
    };
    const filterCurrentCostumes = targets => {
        for (const target of targets) {
            const costume = resources(target, 'costume')[target.currentCostume || 0];
            liveCostumes.set(target.id, {
                index: target.currentCostume,
                name: costume && costume.name,
                assetId: costume && costume.assetId,
                mask: maskName(target)
            });
        }
        return analyzedResults.filter(row => {
            if (!costumeCandidate(row)) return true;
            const live = liveCostumes.get(row.location.targetId);
            if (!live || live.mask === row.location.name) return false;
            return live.name !== row.location.name || live.assetId !== row.location.assetId;
        });
    };
    const scan = () => {
        if (!active) return;
        cancel();
        const current = revision;
        const targets = originalTargets(vm.runtime);
        const monitors = visibleMonitors(vm.runtime);
        const containers = containerSnapshot(vm.runtime);
        signature = targetSignature(targets);
        monitorSignature = JSON.stringify(monitors);
        containersSignature = containerSignature(containers);
        publish({status: 'scanning',
            revision: current,
            targets: targets.map(target => ({id: target.id, name: target.getName(), isStage: target.isStage}))});
        let coverage = {limitations: [], unknownOpcodes: []};
        const iterator = analyzeProject(targets, monitors, getRules(), {
            runtimeOptions: {...vm.runtime.runtimeOptions},
            compilerOptions: {...vm.runtime.compilerOptions},
            addonBlocks: vm.runtime.addonBlocks || {},
            containers,
            ...options.context,
            includeCurrentCostumes: true,
            onCoverage: value => {
                coverage = value;
            }
        });
        let work = 0;
        const step = () => {
            if (!active || revision !== current) return;
            try {
                // A cap as well as a time budget keeps tests deterministic and
                // prevents very large projects from monopolizing the editor.
                const deadline = Date.now() + 8;
                for (let count = 0; count < 250; count++) {
                    if (++work > (options.maxWork || 250000)) {
                        iterator.return();
                        publish({status: 'incomplete',
                            results: [],
                            coverage: {limitations: ['work-limit'], unknownOpcodes: []}});
                        return;
                    }
                    const next = iterator.next();
                    if (next.done) {
                        analyzedResults = next.value;
                        liveCostumes.clear();
                        const results = analyzedResults.some(costumeCandidate) ?
                            filterCurrentCostumes(targets) : analyzedResults;
                        publish({status: 'ready', results, coverage});
                        return;
                    }
                    if (Date.now() >= deadline) break;
                }
                timer = setTimeout(step, 0);
            } catch (error) {
                publish({status: 'failed', results: []});
            }
        };
        timer = setTimeout(step, 0);
    };
    const invalidate = () => {
        if (!active) return;
        cancel();
        publish({status: 'stale', revision});
        timer = setTimeout(scan, 400);
    };
    const targetsChanged = () => {
        const targets = originalTargets(vm.runtime);
        const next = targetSignature(targets);
        if (next !== signature) {
            signature = next;
            invalidate();
        } else if (snapshot.status === 'ready' && liveCostumes.size && targets.some(costumeChanged)) {
            const results = filterCurrentCostumes(targets);
            if (results.length !== snapshot.results.length ||
                results.some((row, index) => row !== snapshot.results[index])) publish({results});
        }
    };
    const monitorsChanged = () => {
        const next = JSON.stringify(visibleMonitors(vm.runtime));
        if (next !== monitorSignature) {
            monitorSignature = next;
            invalidate();
        }
    };
    const containersChanged = () => {
        const next = containerSignature(containerSnapshot(vm.runtime));
        if (next !== containersSignature) {
            containersSignature = next;
            invalidate();
        }
    };
    const loaded = () => {
        publish({results: [], targets: []});
        scan();
    };
    return {
        snapshot: () => snapshot,
        subscribe: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        refresh: scan,
        invalidate,
        setVisible: visible => {
            if (active === visible) return;
            active = visible;
            const method = active ? 'on' : 'removeListener';
            vm[method]('PROJECT_CHANGED', invalidate);
            vm[method]('targetsUpdate', targetsChanged);
            vm[method]('containersUpdate', containersChanged);
            vm[method]('RUNTIME_OPTIONS_CHANGED', invalidate);
            vm[method]('COMPILER_OPTIONS_CHANGED', invalidate);
            vm[method]('EXTENSION_ADDED', invalidate);
            vm.runtime[method]('PROJECT_LOADED', loaded);
            vm.runtime[method]('MONITORS_UPDATE', monitorsChanged);
            if (active) scan();
            else {
                liveCostumes.clear();
                cancel();
            }
        }
    };
};
