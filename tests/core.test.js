const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const Config = require('../src/core/config');
const appResolve = require('../src/core/app-resolve');
const launch = require('../src/core/launch');
const proxy = require('../src/core/proxy');
const mihomo = require('../src/core/mihomo');

test('Config CRUD, launched tracking, and JSON import/export', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-cfg-'));
  try {
    const cfg = new Config(tmpDir);
    assert.equal(cfg.data.version, 2);
    assert.deepEqual(cfg.data.apps, []);
    assert.equal(cfg.data.activeAppId, null);

    const a1 = cfg.saveApp({
      name: 'Antigravity',
      kind: 'desktop',
      path: '/Applications/Antigravity.app/Contents/MacOS/Electron',
      bundlePath: '/Applications/Antigravity.app',
      injectChromiumFlags: true,
      extraArgs: ['--remote-debugging-port=0'],
      extraEnv: { NODE_USE_ENV_PROXY: '1' },
    });
    assert.ok(a1.id.startsWith('app_'));
    assert.equal(cfg.data.activeAppId, a1.id);
    assert.deepEqual(a1.extraArgs, ['--remote-debugging-port=0']);
    assert.deepEqual(a1.extraEnv, { NODE_USE_ENV_PROXY: '1' });

    const a1Updated = cfg.saveApp({
      ...a1,
      name: 'Antigravity Pro',
      extraArgs: ['--remote-debugging-port=0', '--disable-gpu'],
    });
    assert.equal(cfg.data.apps.length, 1);
    assert.equal(a1Updated.name, 'Antigravity Pro');

    cfg.setLaunched(a1.id, { pid: 9999, at: 1000, bootAt: 500 });
    assert.equal(cfg.data.launchedDesktops[a1.id].pid, 9999);
    cfg.clearLaunched(a1.id);
    assert.equal(cfg.data.launchedDesktops[a1.id], undefined);

    const exported = cfg.exportAppsPayload();
    assert.equal(exported.version, 2);
    assert.equal(exported.apps.length, 1);

    const importRes = cfg.importAppsPayload({
      version: 2,
      apps: [
        { ...a1Updated, name: 'Antigravity Updated' },
        { id: 'app_codex', name: 'Codex CLI', kind: 'cli', path: '/opt/homebrew/bin/codex' },
        { name: '', path: '/bad/missing-name' },
      ],
    });
    assert.equal(importRes.updated, 1);
    assert.equal(importRes.imported, 1);
    assert.equal(importRes.total, 2);
    assert.equal(cfg.data.apps[0].name, 'Antigravity Updated');

    const reloaded = new Config(tmpDir);
    assert.equal(reloaded.data.apps.length, 2);

    reloaded.deleteApp(a1.id);
    assert.equal(reloaded.data.apps.length, 1);
    assert.equal(reloaded.data.activeAppId, 'app_codex');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('app-resolve args/env parsers and macOS .app Info.plist resolution', () => {
  assert.deepEqual(
    appResolve.parseArgsString('--remote-debugging-port=0 --profile="My Profile" \'single arg\'\n--verbose'),
    ['--remote-debugging-port=0', '--profile=My Profile', 'single arg', '--verbose'],
  );
  assert.equal(
    appResolve.formatArgsString(['--remote-debugging-port=0', 'has space']),
    '--remote-debugging-port=0 "has space"',
  );

  const parsedEnv = appResolve.parseEnvText('# comment\nNODE_USE_ENV_PROXY=1\nFOO="bar baz"\nINVALID_LINE\n');
  assert.deepEqual(parsedEnv, { NODE_USE_ENV_PROXY: '1', FOO: 'bar baz' });
  assert.equal(appResolve.formatEnvText({ A: '1', B: 'two' }), 'A=1\nB=two');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-app-'));
  try {
    const appDir = path.join(tmpDir, 'Sample App.app');
    const macosDir = path.join(appDir, 'Contents', 'MacOS');
    fs.mkdirSync(macosDir, { recursive: true });
    const binPath = path.join(macosDir, 'SampleBin');
    fs.writeFileSync(binPath, '#!/bin/sh\n');
    fs.writeFileSync(path.join(appDir, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleDisplayName</key><string>Sample App Display</string>
  <key>CFBundleExecutable</key><string>SampleBin</string>
</dict></plist>`);

    const resolved = appResolve.resolveSelectedPath(appDir, 'darwin');
    assert.equal(resolved.ok, true);
    assert.equal(resolved.path, binPath);
    assert.equal(resolved.bundlePath, appDir);
    assert.equal(resolved.suggestedName, 'Sample App Display');
    assert.equal(resolved.isChromium, false);

    fs.mkdirSync(path.join(appDir, 'Contents', 'Frameworks', 'Electron Framework.framework'), { recursive: true });
    const resolvedElectron = appResolve.resolveSelectedPath(appDir, 'darwin');
    assert.equal(resolvedElectron.isChromium, true);

    const tpl = appResolve.detectTemplate('antigravity', 'linux');
    assert.equal(tpl.name, 'Antigravity');
    assert.equal(tpl.kind, 'desktop');
    assert.deepEqual(tpl.extraArgs, ['--remote-debugging-port=0']);

    const geminiTpl = appResolve.detectTemplate('gemini', 'linux');
    assert.equal(geminiTpl.name, 'Gemini');
    assert.equal(geminiTpl.kind, 'desktop');
    assert.equal(geminiTpl.injectChromiumFlags, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('launch.js buildEnv, buildLaunchArgs, parseProcessList, and pickRunning isolation', () => {
  const mixedEp = { host: '127.0.0.1', port: 7897, scheme: 'http', kind: 'mixed' };
  const socksEp = { host: '127.0.0.1', port: 1080, scheme: 'socks5', kind: 'socks5' };

  const envMixed = launch.buildEnv(mixedEp, { NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: 'http://override:9999' });
  assert.equal(envMixed.HTTP_PROXY, 'http://127.0.0.1:7897');
  assert.equal(envMixed.HTTPS_PROXY, 'http://override:9999');
  assert.equal(envMixed.ALL_PROXY, 'socks5://127.0.0.1:7897');
  assert.equal(envMixed.grpc_proxy, 'http://127.0.0.1:7897');
  assert.ok(envMixed.no_grpc_proxy.includes('127.0.0.1'));
  assert.equal(envMixed.NODE_USE_ENV_PROXY, '1');
  assert.ok(envMixed.NO_PROXY.includes('127.0.0.1'));

  const envSocks = launch.buildEnv(socksEp);
  assert.equal(envSocks.HTTP_PROXY, 'socks5://127.0.0.1:1080');
  assert.equal(envSocks.all_proxy, 'socks5://127.0.0.1:1080');
  assert.equal(envSocks.grpc_proxy, undefined);

  const argsEnabled = launch.buildLaunchArgs(mixedEp, {
    kind: 'desktop',
    injectChromiumFlags: true,
    extraArgs: ['--remote-debugging-port=0'],
  });
  assert.deepEqual(argsEnabled, [
    '--proxy-server=http://127.0.0.1:7897',
    '--proxy-bypass-list=localhost;127.0.0.1;[::1]',
    '--remote-debugging-port=0',
  ]);

  const argsSocksDisabled = launch.buildLaunchArgs(socksEp, {
    kind: 'desktop',
    injectChromiumFlags: false,
    extraArgs: ['--foo'],
  });
  assert.deepEqual(argsSocksDisabled, ['--foo']);

  const posixSample = [
    '  100     1 /Users/dev/proxy-launcher/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron',
    '  101   100 /Users/dev/proxy-launcher/node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Helper.app/Contents/MacOS/Electron Helper',
    '  200   100 /Applications/Antigravity.app/Contents/MacOS/Antigravity',
    '  300   100 /Applications/T3 Code (Beta).app/Contents/MacOS/T3 Code (Beta)',
    '  301   300 /Applications/T3 Code (Beta).app/Contents/MacOS/T3 Code (Beta)',
    '  400   100 /opt/homebrew/bin/codex',
  ].join('\n');

  const parsedPosix = launch.parseProcessList(posixSample, 'darwin');
  assert.equal(parsedPosix.length, 6);
  assert.equal(parsedPosix[3].name, 'T3 Code (Beta)');

  const selfExecPath = '/Users/dev/proxy-launcher/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron';
  const agyMatches = launch.pickRunning(parsedPosix, {
    kind: 'desktop',
    path: '/Applications/Antigravity.app/Contents/MacOS/Antigravity',
  }, { platform: 'darwin', selfPid: 100, selfExecPath });
  assert.deepEqual(agyMatches.map(p => p.pid), [200]);

  const t3Matches = launch.pickRunning(parsedPosix, {
    kind: 'desktop',
    path: '/Applications/T3 Code (Beta).app/Contents/MacOS/T3 Code (Beta)',
  }, { platform: 'darwin', selfPid: 100, selfExecPath });
  assert.deepEqual(t3Matches.map(p => p.pid), [300, 301]);

  const electronMatches = launch.pickRunning(parsedPosix, {
    kind: 'desktop',
    path: '/Applications/Other.app/Contents/MacOS/Electron',
  }, { platform: 'darwin', selfPid: 100, selfExecPath });
  assert.deepEqual(electronMatches, []);

  const cliMatches = launch.pickCliSessions(parsedPosix, {
    kind: 'cli',
    path: '/opt/homebrew/bin/codex',
  }, { platform: 'darwin', selfPid: 100, selfExecPath });
  assert.deepEqual(cliMatches.map(p => p.pid), [400]);

  const winSample = '"Antigravity.exe","1234","Console","1","100,000 K"\n"T3 Code.exe","5678","Console","1","80,000 K"';
  const parsedWin = launch.parseProcessList(winSample, 'win32');
  assert.deepEqual(parsedWin.map(p => ({ name: p.name, pid: p.pid })), [
    { name: 'Antigravity.exe', pid: 1234 },
    { name: 'T3 Code.exe', pid: 5678 },
  ]);
});

test('proxy.js generalized targets and candidate deduplication', () => {
  assert.equal(proxy.PRIMARY_TARGET.host, 'accounts.google.com');
  assert.equal(proxy.SECONDARY_TARGET.host, 'api.openai.com');
  assert.deepEqual(proxy.PING_TARGETS.map(t => t.id), ['google', 'github', 'cloudflare', 'openai']);

  const parsed = proxy.parseProxyUrl('http://user:p%40ss@127.0.0.1:7897');
  assert.equal(parsed.host, '127.0.0.1');
  assert.equal(parsed.port, 7897);
  assert.equal(parsed.user, 'user');
  assert.equal(parsed.pass, 'p@ss');

  const cands = proxy.buildCandidates('http://127.0.0.1:7897', [
    { host: '127.0.0.1', port: 7897, scheme: 'http', origin: 'system proxy' },
    { host: '127.0.0.1', port: 8888, scheme: 'socks5', origin: 'system proxy' },
  ]);
  const ports = cands.map(c => c.port);
  assert.equal(ports.filter(p => p === 7897).length, 1);
  assert.equal(cands[0].origin, 'manual');
  assert.equal(cands[1].port, 8888);

  const strictCands = proxy.buildCandidates('http://127.0.0.1:7890', [
    { host: '127.0.0.1', port: 7897, scheme: 'http', origin: 'system proxy' },
  ], { strict: true, origin: 'mihomo' });
  assert.deepEqual(strictCands.map(c => ({ port: c.port, origin: c.origin })), [
    { port: 7890, origin: 'mihomo' },
  ]);
  assert.deepEqual(proxy.buildCandidates('', undefined, { strict: true }), []);
});

test('Config mihomo defaults, sanitization, and runtime persistence', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-mihomo-cfg-'));
  try {
    const cfg = new Config(tmpDir);
    assert.equal(cfg.data.proxyMode, 'mihomo');
    assert.equal(cfg.data.mihomo.port, 7890);
    assert.equal(cfg.data.mihomo.ctrlPort, 19090);
    assert.equal(cfg.data.mihomo.stopOnQuit, false);

    cfg.setMihomo({ port: 7890, ctrlPort: 7890, sourceType: 'file', localConfigPath: '/tmp/a.yaml', stopOnQuit: true });
    assert.equal(cfg.data.mihomo.port, 7890);
    assert.notEqual(cfg.data.mihomo.ctrlPort, 7890);
    assert.equal(cfg.data.mihomo.sourceType, 'file');
    assert.equal(cfg.data.mihomo.stopOnQuit, true);

    cfg.set({ proxyMode: 'external' });
    const reloaded = new Config(tmpDir);
    assert.equal(reloaded.data.proxyMode, 'external');
    assert.equal(reloaded.data.mihomo.localConfigPath, '/tmp/a.yaml');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mihomo.js clash verge filtering, yaml validation, runtime overrides, and web ui url', () => {
  assert.equal(mihomo.isClashVergePath('/Applications/Clash Verge.app/Contents/MacOS/verge-mihomo'), true);
  assert.equal(mihomo.isClashVergePath('/opt/homebrew/bin/mihomo'), false);

  const rejected = mihomo.detectBinary('/Applications/Clash Verge.app/Contents/MacOS/verge-mihomo', 'darwin');
  assert.equal(rejected.found, false);
  assert.equal(rejected.source, 'rejected_clash_verge');

  assert.equal(mihomo.validateSubscriptionYaml('<html>403 Forbidden</html>').ok, false);
  assert.equal(mihomo.validateSubscriptionYaml('mixed-port: 7897\n').ok, false);
  assert.equal(mihomo.validateSubscriptionYaml('proxies:\n  - name: US\n    type: ss\nrules:\n  - MATCH,DIRECT\n').ok, true);

  const rawYaml = [
    '---',
    'mixed-port: 7897',
    'allow-lan: true',
    'external-controller: 0.0.0.0:9090',
    'secret: "old"',
    'tun:',
    '  enable: true',
    '  stack: system',
    'proxies:',
    '  - name: NodeA',
    '    type: trojan',
    'rules:',
    '  - MATCH,NodeA',
  ].join('\n');

  const out = mihomo.buildRuntimeYaml(rawYaml, {
    port: 7890,
    ctrlPort: 19090,
    secret: 'pl_test"123',
    uiDirName: 'ui',
  });

  assert.match(out, /^# Auto-generated/m);
  assert.match(out, /^mixed-port: 7890$/m);
  assert.match(out, /^allow-lan: false$/m);
  assert.match(out, /^external-controller: 127\.0\.0\.1:19090$/m);
  assert.match(out, /^secret: "pl_test\\"123"$/m);
  assert.match(out, /^external-ui: "ui"$/m);
  assert.match(out, /^tun:\n  enable: false$/m);
  assert.doesNotMatch(out, /7897/);
  assert.doesNotMatch(out, /0\.0\.0\.0:9090/);
  assert.doesNotMatch(out, /enable: true/);
  assert.match(out, /name: NodeA/);
  assert.match(out, /MATCH,NodeA/);

  const localUrl = mihomo.buildWebUiUrl({ ctrlPort: 19090, secret: 'abc', local: true });
  assert.equal(localUrl, 'http://127.0.0.1:19090/ui/#/setup?http=true&hostname=127.0.0.1&port=19090&secret=abc');
  const onlineUrl = mihomo.buildWebUiUrl({ ctrlPort: 19090, secret: 'abc', local: false });
  assert.equal(onlineUrl, 'https://metacubex.github.io/metacubexd/#/setup?http=true&hostname=127.0.0.1&port=19090&secret=abc');
});
