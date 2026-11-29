/* Checks for the packer's portability and service rules that need no browser:

     node tools/test-pack.js

   Each case is a collection of one package, made in a temporary folder
   and packed with tools/pack.js. A package that reaches a host's own
   helper on window is refused, which is what Pantry Raid 0.5.0 did when
   it loaded grid-motion.js through window.yavcUtil.loadScript; so is one
   that bundles a script reaching such a helper. A package that uses only
   the browser's globals, PUDL's and splash packs, as do this collection's
   own packages. A service in needs must be one a host is known to offer,
   while wants takes any well-formed name. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const PACK = path.join(__dirname, 'pack.js');
let failures = 0;
function log(name, ok, detail) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + String(detail || '').slice(0, 400))); if (!ok) { failures++; } }

function pack(collection) {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-out-'));
    const r = spawnSync(process.execPath, [PACK, collection, out], { encoding: 'utf8', windowsHide: true });
    fs.rmSync(out, { recursive: true, force: true });
    return { ok: r.status === 0, text: (r.stdout || '') + (r.stderr || '') };
}

/* A collection with one package, demo, whose script is src and whose
   other files are extra, keyed by their path from the collection. */
function collection(src, extra, manifest) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-case-'));
    fs.mkdirSync(path.join(root, 'demo'));
    fs.writeFileSync(path.join(root, 'demo', 'applet.json'), JSON.stringify(Object.assign({ name: 'demo', title: 'Demo', version: '1.0.0', src: 'demo.js' }, manifest || {})));
    fs.writeFileSync(path.join(root, 'demo', 'demo.js'), src);
    for (const [file, text] of Object.entries(extra || {})) {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), text);
    }
    return root;
}
function check(name, src, extra, manifest, expectOk, expectText) {
    const root = collection(src, extra, manifest);
    const r = pack(root);
    fs.rmSync(root, { recursive: true, force: true });
    log(name, r.ok === expectOk && (!expectText || r.text.includes(expectText)), r.text);
}

/* The lines Pantry Raid 0.5.0 shipped with, from yavc.app pull request 271. */
const LOADER = [
    '(function () {',
    '    var source = new URL(document.currentScript.src);',
    '    async function init(root, opts) {',
    "        var library = new URL('grid-motion.js', source); library.search = source.search;",
    '        await window.yavcUtil.loadScript(library.href);',
    '        var motion = window.yavcPantryMotion.create(21, {});',
    '    }',
    "    window.pudlApplets.register('demo', { init: init });",
    '})();'
].join('\n');
check('a package that loads a script through window.yavcUtil is refused', LOADER, null, null, false, 'window.yavcUtil');
check('and the global that script made, window.yavcPantryMotion, is refused too', LOADER, null, null, false, 'window.yavcPantryMotion');
check('a host helper reached as window["name"] is refused', "window['dinahThing'].go();", null, null, false, 'window.dinahThing');
check('a host helper reached through globalThis is refused', 'globalThis.someHostUtil.load();', null, null, false, 'window.someHostUtil');
check('a bundled script that reaches a host helper is refused', "window.pudlApplets.register('demo', {});",
    { 'shared/helper.js': 'window.yavcUtil.download();' }, { shared: ['../shared'], bundle: ['../shared/helper.js'] }, false, 'window.yavcUtil');
check('a window.pc global is still refused', 'window.pcConfig.get();', null, null, false, 'window.pcConfig');
check('a package using the browser, PUDL and splash globals packs',
    "window.splash = window.splash || {}; window.addEventListener('resize', function () { }); var a = new (window.AudioContext || window.webkitAudioContext)(); window.pudlApplets.register('demo', { init: function () { return window.pudlHost; } });",
    null, null, true);
check('a name like window.splash inside another word is not mistaken for a global', 'var mywindow = {}; mywindow.yavcUtil = 1; obj.window.thing = 2;', null, null, true);

/* needs is the services a package cannot run without, checked against the
   ones hosts offer; wants is optional, so any well-formed name packs. */
const PLAIN = "window.pudlApplets.register('demo', {});";
check('a known service in needs packs', PLAIN, null, { needs: ['fs'] }, true);
check('an unknown service in needs is refused', PLAIN, null, { needs: ['clipboard'] }, false, 'needs may list only');
check('an unknown service in wants packs', PLAIN, null, { wants: ['fs', 'clipboard', 'camera_roll'] }, true);
check('an empty name in wants is refused', PLAIN, null, { wants: [''] }, false, 'wants must be a list of service names');
check('a name in wants that is not an identifier is refused', PLAIN, null, { wants: ['two words'] }, false, 'wants must be a list of service names');
check('a wants that is not a list is refused', PLAIN, null, { wants: 'fs' }, false, 'wants must be a list of service names');
check('a wants entry that is not text is refused', PLAIN, null, { wants: [7] }, false, 'wants must be a list of service names');

const own = pack(path.join(__dirname, '..', 'packages'));
log('this collection\'s own packages pack', own.ok, own.text);

console.log(failures ? failures + ' check(s) failed' : 'all checks passed');
process.exit(failures ? 1 : 0);
