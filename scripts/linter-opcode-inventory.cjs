/* Static source inventory: no VM/extension construction, network or hardware access. */
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const expected = require('../src/addons/addons/linter/opcode-coverage.json');
const visit = (node, fn) => {
    if (!node || typeof node !== 'object') return;
    fn(node);
    for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(child => visit(child, fn));
        else if (value && typeof value === 'object') visit(value, fn);
    }
};
const name = node => node && (node.name || node.value);
// Follow the webpack aliases, including the fallback for unbuilt scratch-blocks.
const sourceRoots = (env = process.env) => {
    const local = env.BLOCKDIA_LOCAL_PACKAGES === '1';
    const root = env.BLOCKDIA_LOCAL_ROOT || path.resolve(__dirname, '../..');
    const blocks = path.resolve(root, 'scratch-blocks');
    return {
        vmRoot: local ? path.resolve(root, 'scratch-vm') : path.dirname(require.resolve('scratch-vm/package.json')),
        blocksRoot: local && fs.existsSync(path.join(blocks, 'dist/vertical.js')) ?
            blocks : path.dirname(require.resolve('scratch-blocks/package.json'))
    };
};
// Follow object spreads and local descriptor factories inside getInfo. Only
// resolve the fields used by the audit, never evaluate argument or label code.
const descriptor = (node, helpers, file, params = new Map(), depth = 0) => {
    const resolve = value => (value && value.type === 'Identifier' && params.get(value.name)) || value;
    const expr = resolve(node);
    if (depth > 12) throw new Error(`Audit recursive block helper in ${file}`);
    if (expr.type === 'CallExpression') {
        const helper = helpers.get(name(expr.callee));
        if (!helper) throw new Error(`Audit unknown block helper in ${file}:${expr.loc.start.line}`);
        const args = new Map(helper.params.map((param, i) => [name(param), resolve(expr.arguments[i])]));
        return descriptor(helper.body, helpers, file, args, depth + 1);
    }
    if (expr.type !== 'ObjectExpression') throw new Error(`Audit dynamic block in ${file}:${expr.loc.start.line}`);
    const fields = {};
    for (const prop of expr.properties) {
        if (prop.type === 'SpreadElement') {
            const spread = prop.argument;
            // Conditional tooltip spreads do not affect opcode or target scope.
            if (spread.type === 'ConditionalExpression' &&
                [spread.consequent, spread.alternate].every(branch => branch.type === 'ObjectExpression' &&
                    branch.properties.every(item => name(item.key) === 'tooltip'))) continue;
            Object.assign(fields, descriptor(spread, helpers, file, params, depth + 1));
        } else if (['opcode', 'filter', 'componentTypes'].includes(name(prop.key))) {
            fields[name(prop.key)] = resolve(prop.value);
        }
    }
    return fields;
};
const inspectExtension = (method, file, fallbackId, add) => {
    const helpers = new Map();
    for (const node of method.body.body) {
        if (node.type === 'VariableDeclaration') {
            for (const {id, init} of node.declarations) {
                if (init && init.type === 'ArrowFunctionExpression') helpers.set(name(id), init);
            }
        }
        if (node.type !== 'ReturnStatement') continue;
        if (!node.argument || node.argument.type !== 'ObjectExpression') {
            throw new Error(`Audit dynamic getInfo in ${file}`);
        }
        const field = key => node.argument.properties.find(item => name(item.key) === key);
        const id = field('id');
        const blocks = field('blocks');
        const menus = field('menus');
        if (!id || !blocks || blocks.value.type !== 'ArrayExpression' ||
            (menus && menus.value.type !== 'ObjectExpression')) {
            throw new Error(`Audit dynamic extension declaration in ${file}`);
        }
        const extension = id.value.value || fallbackId;
        if (menus) {
            for (const prop of menus.value.properties) add(`${extension}_menu_${name(prop.key)}`, file, 'menu');
        }
        for (const block of blocks.value.elements) {
            if (block.type === 'StringLiteral') continue;
            const fields = descriptor(block, helpers, file);
            if (!fields.opcode) continue; // Labels and buttons
            if (fields.opcode.type !== 'StringLiteral') throw new Error(`Audit dynamic opcode in ${file}`);
            const opcode = fields.opcode.value;
            const metadata = {};
            for (const key of ['filter', 'componentTypes']) {
                const value = fields[key];
                if (!value) continue;
                if (value.type !== 'ArrayExpression') throw new Error(`Audit dynamic ${key} in ${file}: ${opcode}`);
                metadata[key] = value.elements.map(item => {
                    if (item.type === 'StringLiteral') return item.value;
                    if (key === 'filter' && item.type === 'MemberExpression' &&
                        name(item.object) === 'TargetType' && ['SPRITE', 'STAGE'].includes(name(item.property))) {
                        return name(item.property).toLowerCase();
                    }
                    throw new Error(`Audit unknown ${key} in ${file}: ${opcode}`);
                });
            }
            add(`${extension}_${opcode}`, file, 'extension', metadata);
        }
    }
};
const inventory = (vmRoot, blocksRoot) => {
    const result = {};
    const add = (opcode, source, kind, metadata = {}) => {
        if (!result[opcode]) result[opcode] = {source, kind, ...metadata};
    };
    const inspect = (file, extension) => {
        const source = fs.readFileSync(path.join(vmRoot, file), 'utf8');
        const ast = parser.parse(source, {sourceType: 'unambiguous'});
        visit(ast, node => {
            if (node.type === 'ClassMethod' && ['getPrimitives', 'getHats'].includes(name(node.key))) {
                visit(node.body, value => {
                    if (value.type !== 'ReturnStatement' || !value.argument ||
                        value.argument.type !== 'ObjectExpression') return;
                    for (const prop of value.argument.properties) {
                        add(name(prop.key), file,
                            name(node.key) === 'getHats' ? 'event' : 'primitive');
                    }
                });
            }
            if (extension && node.type === 'ClassMethod' && name(node.key) === 'getInfo') {
                inspectExtension(node, file, extension, add);
            }
        });
    };
    for (const file of fs.readdirSync(path.join(vmRoot,
        'src/blocks')).filter(entry => /^scratch3_.*\.js$/.test(entry))) {
        inspect(`src/blocks/${file}`, file === 'scratch3_core_example.js' ? 'coreExample' : null);
    }
    for (const file of ['src/compiler/compat-blocks.js', 'src/compiler/irgen.js']) {
        const ast = parser.parse(fs.readFileSync(path.join(vmRoot, file), 'utf8'), {sourceType: 'unambiguous'});
        visit(ast, node => {
            const value = file.endsWith('compat-blocks.js') && node.type === 'StringLiteral' ? node.value :
                node.type === 'SwitchCase' && node.test && node.test.type === 'StringLiteral' ? node.test.value : '';
            if (/^(motion|looks|sound|event|control|sensing|operator|data|procedures|argument)_/.test(value)) {
                add(value, file, 'compatibility');
            }
        });
    }
    const ids = {scratch3_video_sensing: 'videoSensing', scratch3_gdx_for: 'gdxfor'};
    for (const dir of fs.readdirSync(path.join(vmRoot, 'src/extensions'))) {
        if (!fs.existsSync(path.join(vmRoot, 'src/extensions', dir, 'index.js'))) continue;
        inspect(`src/extensions/${dir}/index.js`, ids[dir] || dir.replace('scratch3_', ''));
    }
    for (const dir of ['blocks_common', 'blocks_vertical']) {
        for (const file of fs.readdirSync(path.join(blocksRoot, dir)).filter(entry => entry.endsWith('.js'))) {
            const source = fs.readFileSync(path.join(blocksRoot, dir, file), 'utf8');
            const regex = /Blockly\.Blocks\[['"]([^'"]+)['"]\]/g;
            let match;
            while ((match = regex.exec(source))) add(match[1], `scratch-blocks/${dir}/${file}`, 'editor');
        }
    }
    return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
};
const compare = actual => {
    const missing = Object.keys(actual).filter(op => !expected[op]);
    const stale = Object.keys(expected).filter(op => !actual[op]);
    const changedScopes = Object.keys(actual).filter(op => expected[op] &&
        ['filter', 'componentTypes'].some(key =>
            JSON.stringify(actual[op][key]) !== JSON.stringify(expected[op][key])));
    return {missing, stale, changedScopes};
};
module.exports = inventory;
module.exports.compare = compare;
module.exports.sourceRoots = sourceRoots;
if (require.main === module) {
    const roots = sourceRoots();
    const vmRoot = process.argv[2] || roots.vmRoot;
    const blocksRoot = process.argv[3] || roots.blocksRoot;
    const actual = inventory(vmRoot, blocksRoot);
    const {missing, stale, changedScopes} = compare(actual);
    if (missing.length || stale.length || changedScopes.length) {
        process.stderr.write(JSON.stringify({missing, stale, changedScopes}, null, 2));
        process.exitCode = 1;
    } else process.stdout.write(`${Object.keys(actual).length} opcodes classified.\n`);
}
