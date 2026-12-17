const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const tls = require('tls');
const vm = require('vm');
const { execFileSync } = require('child_process');

const Config = require('../src/core/config');
const appResolve = require('../src/core/app-resolve');
const launch = require('../src/core/launch');
const proxy = require('../src/core/proxy');
const mihomo = require('../src/core/mihomo');
const proxybridge = require('../src/core/proxybridge');
const mobilebridge = require('../src/core/mobilebridge');
const tailscale = require('../src/core/tailscale');
const unwrap = require('../src/core/unwrap-bridge');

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

test('Config proxybridge and uiPanels defaults, sanitization, and persistence', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-pb-cfg-'));
  try {
    const cfg = new Config(tmpDir);
    assert.equal(cfg.data.proxybridge.mode, 'cli');
    assert.equal(cfg.data.proxybridge.managedProfile, true);
    assert.equal(cfg.data.proxybridge.fastDnsOff, true);
    assert.equal(cfg.data.proxybridge.reclaimSysProxy, true);
    assert.equal(cfg.data.proxybridge.unwrapPort, 17890);
    assert.equal(cfg.data.proxybridge.cliArgs, '--profile Default');
    assert.equal(cfg.data.proxybridge.stopOnQuit, false);
    assert.equal(cfg.data.proxybridgeRuntime, null);
    assert.deepEqual(cfg.data.uiPanels, { tunnel: false, envmap: false, console: true, mobilebridge: true, tailscale: true });

    cfg.setProxyBridge({
      mode: 'gui',
      cliArgs: ' --profile Work --verbose 2 ',
      stopOnQuit: true,
      testUrl: 'invalid-url',
    });
    assert.equal(cfg.data.proxybridge.mode, 'gui');
    assert.equal(cfg.data.proxybridge.cliArgs, '--profile Work --verbose 2');
    assert.equal(cfg.data.proxybridge.stopOnQuit, true);
    assert.equal(cfg.data.proxybridge.testUrl, 'https://www.google.com/generate_204');

    cfg.setUiPanels({ tunnel: true, envmap: true, console: false, mobilebridge: false, tailscale: false });
    assert.deepEqual(cfg.data.uiPanels, { tunnel: true, envmap: true, console: false, mobilebridge: false, tailscale: false });

    cfg.setProxyBridgeRuntime({ pid: 7788, mode: 'cli', at: 1000, bootAt: 500 });
    const reloaded = new Config(tmpDir);
    assert.equal(reloaded.data.proxybridge.mode, 'gui');
    assert.equal(reloaded.data.proxybridge.cliArgs, '--profile Work --verbose 2');
    assert.equal(reloaded.data.proxybridgeRuntime.pid, 7788);
    assert.deepEqual(reloaded.data.uiPanels, { tunnel: true, envmap: true, console: false, mobilebridge: false, tailscale: false });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('launch.parseProcessArgsOutput and proxybridge process/mode/mutex classification', async () => {
  const psArgsOut = [
    ' 71996 /Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge',
    ' 72410 /Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge --cli --profile Default --verbose 2',
  ].join('\n');
  const argsMap = launch.parseProcessArgsOutput(psArgsOut, 'darwin');
  assert.equal(argsMap.get(71996), '/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge');
  assert.equal(argsMap.get(72410), '/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge --cli --profile Default --verbose 2');

  const procList = [
    { pid: 93112, ppid: 1, comm: '/Library/SystemExtensions/ABC/com.interceptsuite.ProxyBridge.extension.systemextension/Contents/MacOS/com.interceptsuite.ProxyBridge.extension', name: 'com.interceptsuite.ProxyBridge.extension' },
    { pid: 71996, ppid: 1, comm: '/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge', name: 'ProxyBridge' },
    { pid: 72410, ppid: 1, comm: '/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge', name: 'ProxyBridge' },
  ];

  const picked = proxybridge.pickProxyBridgeProcesses(procList, {
    guiPath: '/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge',
    cliPath: '/usr/local/bin/proxybridge',
    platform: 'darwin',
    selfPid: 99999,
  });
  assert.deepEqual(picked.map(p => p.pid), [71996, 72410]);
  assert.equal(proxybridge.classifyInstanceMode(picked[0], argsMap.get(71996), { platform: 'darwin' }), 'gui');
  assert.equal(proxybridge.classifyInstanceMode(picked[1], argsMap.get(72410), { platform: 'darwin' }), 'cli');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-pb-mgr-'));
  try {
    // Mocked manager: CLI running -> openUi & GUI start must be blocked by mutex
    const mgrCliRunning = proxybridge.createManager(tmpDir, {
      platform: 'darwin',
      listProcesses: async () => [procList[0], procList[2]],
      getProcessArgs: async () => new Map([[72410, argsMap.get(72410)]]),
      checkSystemExtension: async () => ({ ok: true, state: 'active', detail: 'ok' }),
      queryVersion: async () => ({ ok: true, version: '4.1.3' }),
      queryProfiles: async () => ({ ok: true, profiles: [{ name: 'Default', active: true }] }),
    });

    const stCli = await mgrCliRunning.getStatus({ mode: 'gui', cliArgs: '--profile Default' }, {
      pid: 72410,
      mode: 'cli',
      bootAt: Date.now() - os.uptime() * 1000,
    });
    assert.equal(stCli.running, true);
    assert.equal(stCli.mode, 'cli');
    assert.equal(stCli.source, 'managed');
    assert.equal(stCli.configMismatch, true);

    const openUiBlocked = await mgrCliRunning.openUi({ mode: 'cli' }, null);
    assert.equal(openUiBlocked.ok, false);
    assert.equal(openUiBlocked.errKey, 'err.pbMutexCliRunning');

    const startGuiBlocked = await mgrCliRunning.start({ mode: 'gui' }, null);
    assert.equal(startGuiBlocked.ok, false);
    assert.equal(startGuiBlocked.errKey, 'err.pbMutexCliRunning');

    // Mocked manager: external GUI running -> starting CLI must be blocked by mutex
    const mgrExtGui = proxybridge.createManager(tmpDir, {
      platform: 'darwin',
      listProcesses: async () => [procList[0], procList[1]],
      getProcessArgs: async () => new Map([[71996, argsMap.get(71996)]]),
      checkSystemExtension: async () => ({ ok: true, state: 'active', detail: 'ok' }),
      queryVersion: async () => ({ ok: true, version: '4.1.3' }),
    });
    const stGui = await mgrExtGui.getStatus({ mode: 'cli', cliArgs: '--profile Default' }, null);
    assert.equal(stGui.running, true);
    assert.equal(stGui.mode, 'gui');
    assert.equal(stGui.source, 'external');
    assert.equal(stGui.configMismatch, true);

    const startCliBlocked = await mgrExtGui.start({ mode: 'cli', cliArgs: '--profile Default' }, null);
    assert.equal(startCliBlocked.ok, false);
    assert.equal(startCliBlocked.errKey, 'err.pbMutexGuiRunning');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('proxybridge.js macOS defaults plist parsing and 4-layer runTest with proxy chain probe', async () => {
  assert.equal(proxybridge.extractProfileArg('--profile Work --verbose 2'), 'Work');
  assert.equal(proxybridge.extractProfileArg('--profile="My Work"'), 'My Work');
  assert.equal(proxybridge.extractProfileArg('--profile - --verbose 1'), null);

  const defaultCfgB64 = Buffer.from(JSON.stringify([
    { id: 'p1', name: 'mihomo', type: 'socks5', host: '127.0.0.1', port: 7890 },
  ])).toString('base64');
  const workCfgB64 = Buffer.from(JSON.stringify([
    { id: 'p2', name: 'work-http', type: 'http', host: '127.0.0.1', port: 8888 },
  ])).toString('base64');

  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>activeProfile</key><string>Default</string>
  <key>defaultProxyId</key><string>p1</string>
  <key>proxyConfigs</key><data>${defaultCfgB64}</data>
  <key>proxyRules</key><array>
    <dict><key>enabled</key><true/><key>name</key><string>r1</string></dict>
    <dict><key>enabled</key><false/><key>name</key><string>r2</string></dict>
  </array>
  <key>profile.Work.defaultProxyId</key><string>p2</string>
  <key>profile.Work.proxyConfigs</key><data>${workCfgB64}</data>
  <key>profile.Work.proxyRules</key><array>
    <dict><key>enabled</key><true/><key>name</key><string>rw1</string></dict>
  </array>
</dict></plist>`;

  const parsedDefault = proxybridge.parseMacDefaultsPlist(sampleXml);
  assert.equal(parsedDefault.ok, true);
  assert.equal(parsedDefault.profileName, 'Default');
  assert.equal(parsedDefault.defaultProxy.port, 7890);
  assert.equal(parsedDefault.totalRules, 2);
  assert.equal(parsedDefault.enabledRules, 1);

  const parsedWork = proxybridge.parseMacDefaultsPlist(sampleXml, 'Work');
  assert.equal(parsedWork.ok, true);
  assert.equal(parsedWork.profileName, 'Work');
  assert.equal(parsedWork.defaultProxy.type, 'http');
  assert.equal(parsedWork.defaultProxy.port, 8888);
  assert.equal(parsedWork.enabledRules, 1);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-pb-test-'));
  try {
    const mgr = proxybridge.createManager(tmpDir, {
      platform: 'darwin',
      listProcesses: async () => [
        { pid: 71996, ppid: 1, comm: '/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge', name: 'ProxyBridge' },
      ],
      getProcessArgs: async () => new Map([[71996, '/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge']]),
      checkSystemExtension: async () => ({ ok: true, state: 'active', detail: 'activated enabled' }),
      queryVersion: async () => ({ ok: true, version: '4.1.3' }),
      queryProfiles: async () => ({ ok: true, profiles: [{ name: 'Default', active: true }] }),
      readActiveProfile: async () => parsedDefault,
      probeViaProxy: async (pbProxy, urlStr) => ({
        ok: true,
        status: 204,
        rtt: 95,
        via: `${pbProxy.type}://${pbProxy.host}:${pbProxy.port}`,
        exitIp: '1.2.3.4',
        url: urlStr,
      }),
    });

    const passRes = await mgr.runTest({ mode: 'gui', testUrl: 'https://www.google.com/generate_204' }, null, {
      upstreamChecker: async () => ({ ok: true, warn: false, summary: 'Mihomo 127.0.0.1:7890 reachable' }),
      expectedUpstreamPort: 7890,
    });
    assert.equal(passRes.ok, true);
    assert.equal(passRes.allOk, true);
    assert.match(passRes.steps[3].summary, /HTTP 204 · 95ms via socks5:\/\/127\.0\.0\.1:7890/);
    assert.match(passRes.steps[3].detail, /exit 1\.2\.3\.4/);

    const mismatchRes = await mgr.runTest({ mode: 'gui', testUrl: 'https://www.google.com/generate_204' }, null, {
      upstreamChecker: async () => ({ ok: true, warn: false, summary: 'Mihomo 127.0.0.1:7891 reachable' }),
      expectedUpstreamPort: 7891,
    });
    assert.equal(mismatchRes.ok, true);
    assert.equal(mismatchRes.allOk, false);
    assert.equal(mismatchRes.steps[2].warn, true);
    assert.match(mismatchRes.steps[2].detail, /port mismatch: ProxyBridge :7890 != Mihomo :7891/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Config mobilebridge defaults, sanitization, and persistence', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-mb-cfg-'));
  try {
    const cfg = new Config(tmpDir);
    assert.equal(cfg.data.mobilebridge.launchMode, 'serve');
    assert.equal(cfg.data.mobilebridge.port, 58470);
    assert.equal(cfg.data.mobilebridge.allowSleep, false);
    assert.equal(cfg.data.mobilebridge.stopOnQuit, false);
    assert.equal(cfg.data.mobilebridgeRuntime, null);
    assert.equal(cfg.data.uiPanels.mobilebridge, true);

    cfg.setMobileBridge({
      launchMode: 'launchagent',
      nodePath: ' /opt/homebrew/bin/node ',
      port: 99999,
      allowSleep: true,
      stopOnQuit: true,
    });
    assert.equal(cfg.data.mobilebridge.launchMode, 'launchagent');
    assert.equal(cfg.data.mobilebridge.nodePath, '/opt/homebrew/bin/node');
    assert.equal(cfg.data.mobilebridge.port, 58470);
    assert.equal(cfg.data.mobilebridge.allowSleep, true);
    assert.equal(cfg.data.mobilebridge.stopOnQuit, true);

    cfg.setMobileBridgeRuntime({ pid: 7051, launchMode: 'serve', port: 58470, at: 1000, bootAt: 500 });
    const reloaded = new Config(tmpDir);
    assert.equal(reloaded.data.mobilebridge.launchMode, 'launchagent');
    assert.equal(reloaded.data.mobilebridgeRuntime.pid, 7051);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mobilebridge.js helpers: node version, electron rejection, plist parsing, args, secret stripping, process matching', () => {
  assert.equal(mobilebridge.parseNodeVersion('v25.9.0').ok, true);
  assert.equal(mobilebridge.parseNodeVersion('v22.0.0').ok, true);
  assert.equal(mobilebridge.parseNodeVersion('v20.11.1').ok, false);
  assert.equal(mobilebridge.parseNodeVersion('bad').ok, false);

  assert.equal(mobilebridge.isElectronExecutable('/Applications/Proxy Launcher.app/Contents/MacOS/Proxy Launcher'), true);
  assert.equal(mobilebridge.isElectronExecutable('/proj/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), true);
  assert.equal(mobilebridge.isElectronExecutable('/opt/homebrew/bin/node'), false);

  const samplePlist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>Label</key><string>dev.agmobile.bridge</string>
  <key>ProgramArguments</key>
  <array>
    <string>/opt/homebrew/Cellar/node/25.9.0_2/bin/node</string>
    <string>/Users/test/.local/share/ag-mobile-bridge/bin/ag-mobile-bridge.mjs</string>
    <string>serve</string>
  </array>
</dict></plist>`;
  assert.equal(mobilebridge.parsePlistProgramNode(samplePlist), '/opt/homebrew/Cellar/node/25.9.0_2/bin/node');

  assert.deepEqual(
    mobilebridge.buildServeArgs('/tmp/ag-mobile-bridge.mjs', { port: 58470, allowSleep: false }),
    ['/tmp/ag-mobile-bridge.mjs', 'serve', '--port', '58470'],
  );
  assert.deepEqual(
    mobilebridge.buildServeArgs('/tmp/ag-mobile-bridge.mjs', { port: 58471, allowSleep: true }),
    ['/tmp/ag-mobile-bridge.mjs', 'serve', '--port', '58471', '--allow-sleep'],
  );

  const env = mobilebridge.buildEnrichedEnv({
    stateDir: '/tmp/mb-state',
    baseEnv: { PATH: '/usr/bin:/bin', ELECTRON_RUN_AS_NODE: '1', AG_MOBILE_BRIDGE_CHILD: '1' },
    homeDir: '/Users/dev',
    platform: 'darwin',
  });
  assert.equal(env.AG_MOBILE_STATE_DIR, '/tmp/mb-state');
  assert.equal(env.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(env.AG_MOBILE_BRIDGE_CHILD, '0');
  assert.ok(env.PATH.startsWith('/Users/dev/.local/bin:/opt/homebrew/bin:/usr/local/bin'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-mb-secret-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify({
      port: 58475,
      hostName: 'TestMac',
      bearerToken: 'SUPER_SECRET_BEARER',
      hmacSecret: 'SUPER_SECRET_HMAC',
      pin6: '123456',
    }));
    const safeCfg = mobilebridge.readBridgeConfigSafe(tmpDir);
    assert.equal(safeCfg.exists, true);
    assert.equal(safeCfg.port, 58475);
    assert.equal(safeCfg.hostName, 'TestMac');
    assert.equal(safeCfg.bearerToken, undefined);
    assert.equal(safeCfg.hmacSecret, undefined);
    assert.equal(safeCfg.pin6, undefined);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const procList = [
    { pid: 7051, ppid: 1, comm: '/opt/homebrew/bin/node', name: 'node' },
    { pid: 7052, ppid: 1, comm: '/opt/homebrew/bin/node', name: 'node' },
    { pid: 7255, ppid: 7051, comm: '/opt/homebrew/bin/cloudflared', name: 'cloudflared' },
    { pid: 7256, ppid: 7051, comm: '/usr/bin/caffeinate', name: 'caffeinate' },
  ];
  const argsMap = new Map([
    [7051, '/opt/homebrew/bin/node /Users/dev/.local/share/ag-mobile-bridge/bin/ag-mobile-bridge.mjs serve --port 58470'],
    [7052, '/opt/homebrew/bin/node /Users/dev/.local/share/ag-mobile-bridge/bin/ag-mobile-bridge.mjs doctor'],
    [7255, '/opt/homebrew/bin/cloudflared tunnel --url http://127.0.0.1:58470'],
    [7256, '/usr/bin/caffeinate -i -s -w 7051'],
  ]);
  const picked = mobilebridge.pickMobileBridgeProcesses(procList, argsMap, { port: 58470 });
  assert.deepEqual(picked.daemonPids, [7051]);
  assert.deepEqual(picked.cloudflaredPids, [7255]);
  assert.deepEqual(picked.caffeinatePids, [7256]);
  assert.equal(picked.daemonProcs[0].allowSleep, false);

  assert.deepEqual(
    mobilebridge.classifyBridgeState({ running: true, agentInstalled: true, runtimeRecord: null, daemonPid: 7051 }),
    { state: 'ok', source: 'launchagent', launchType: 'launchagent' },
  );
  assert.deepEqual(
    mobilebridge.classifyBridgeState({
      running: true,
      agentInstalled: false,
      runtimeRecord: { pid: 7051, bootAt: Date.now() - os.uptime() * 1000 },
      daemonPid: 7051,
    }),
    { state: 'ok', source: 'managed', launchType: 'serve' },
  );
  assert.deepEqual(
    mobilebridge.classifyBridgeState({ running: false, agentInstalled: true, runtimeRecord: null, daemonPid: null }),
    { state: 'fail', source: 'launchagent', launchType: 'launchagent' },
  );
  assert.deepEqual(
    mobilebridge.classifyBridgeState({ running: false, agentInstalled: false, runtimeRecord: null, daemonPid: null }),
    { state: 'idle', source: null, launchType: null },
  );
});

test('mobilebridge manager: unified stop uninstalls LaunchAgent even in serve mode, doctor & skipHealth', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-mb-mgr-'));
  try {
    let agentExists = true;
    let healthy = true;
    const calls = [];

    const mgr = mobilebridge.createManager(tmpDir, {
      platform: 'darwin',
      homeDir: tmpDir,
      getAgentInfo: () => ({ supported: true, kind: 'launchagent', label: 'dev.agmobile.bridge', path: path.join(tmpDir, 'dev.agmobile.bridge.plist') }),
      fileExists: () => agentExists,
      detectNodeBinary: () => ({ found: true, ok: true, path: '/opt/homebrew/bin/node', version: 'v25.9.0', major: 25, source: 'detected', reason: null }),
      detectEntryScript: () => ({ found: true, path: '/mock/ag-mobile-bridge.mjs', source: 'detected' }),
      listProcesses: async () => (healthy
        ? [{ pid: 7051, ppid: 1, comm: '/opt/homebrew/bin/node', name: 'node' }]
        : []),
      getProcessArgs: async () => (healthy
        ? new Map([[7051, '/opt/homebrew/bin/node /mock/ag-mobile-bridge.mjs serve --port 58470']])
        : new Map()),
      probeHealth: async () => (healthy
        ? { ok: true, service: 'ag-mobile-bridge', version: '0.3.0', hostName: 'Mac', port: 58470, lanUrl: 'http://192.168.1.5:58470', funnelUrl: 'https://demo.trycloudflare.com', tunnelVerified: true }
        : null),
      execFile: async (bin, args) => {
        calls.push([bin, ...args]);
        if (args.includes('uninstall-agent')) {
          agentExists = false;
          healthy = false;
          return { ok: true, code: 0, stdout: 'LaunchAgent removed.', stderr: '' };
        }
        if (args.includes('install-agent')) {
          agentExists = true;
          healthy = true;
          return { ok: true, code: 0, stdout: 'LaunchAgent installed.', stderr: '' };
        }
        if (args.includes('doctor')) {
          return {
            ok: true,
            code: 0,
            stdout: JSON.stringify({
              ok: true,
              platform: 'darwin',
              daemonRunning: healthy,
              launchAgentInstalled: agentExists,
              port: 58470,
              lanUrl: 'http://192.168.1.5:58470',
              funnelUrl: 'https://demo.trycloudflare.com',
              agyBin: '/Users/dev/.local/bin/agy',
              agyExists: true,
              proxyMode: 'direct',
              sqliteReadonlyCount: 12,
            }),
            stderr: '',
          };
        }
        return { ok: true, code: 0, stdout: '', stderr: '' };
      },
    });

    // skipHealth skips probing when CH03 is hidden
    const skipped = await mgr.getStatus({ launchMode: 'serve', port: 58470 }, null, null, { skipHealth: true });
    assert.equal(skipped.skipped, true);

    // Detects existing LaunchAgent while config is default `serve` (configMismatch = true)
    const stBefore = await mgr.getStatus({ launchMode: 'serve', port: 58470 }, null);
    assert.equal(stBefore.running, true);
    assert.equal(stBefore.launchType, 'launchagent');
    assert.equal(stBefore.configMismatch, true);

    // Doctor parses report
    const docRes = await mgr.runDoctor({ launchMode: 'serve', port: 58470 });
    assert.equal(docRes.ok, true);
    assert.equal(docRes.report.sqliteReadonlyCount, 12);

    // sync stop (before-quit) must NEVER call uninstall-agent
    const callsBeforeSync = calls.length;
    await mgr.stop({ launchMode: 'serve', port: 58470 }, null, { sync: true });
    assert.equal(calls.length, callsBeforeSync);
    assert.equal(agentExists, true);

    // Normal stop in serve mode still uninstalls existing LaunchAgent cleanly
    const stopRes = await mgr.stop({ launchMode: 'serve', port: 58470 }, null);
    assert.equal(stopRes.ok, true);
    assert.equal(stopRes.uninstalledAgent, true);
    assert.equal(agentExists, false);
    assert.equal(healthy, false);
    assert.ok(calls.some(c => c.includes('uninstall-agent')));

    // Start in launchagent mode calls install-agent
    const startAgentRes = await mgr.start({ launchMode: 'launchagent', port: 58470 }, null);
    assert.equal(startAgentRes.ok, true);
    assert.equal(startAgentRes.launchMode, 'launchagent');
    assert.ok(calls.some(c => c.includes('install-agent')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Config tailscale defaults, sanitization, and runtime persistence', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-ts-cfg-'));
  try {
    const cfg = new Config(tmpDir);
    assert.equal(cfg.data.tailscale.mode, 'gui');
    assert.equal(cfg.data.tailscale.autoServe, false);
    assert.equal(cfg.data.tailscale.servePort, 58470);
    assert.equal(cfg.data.tailscale.serveHttpsPort, 443);
    assert.equal(cfg.data.tailscale.testPeer, '');
    assert.equal(cfg.data.tailscale.stopOnQuit, false);
    assert.equal(cfg.data.tailscaleRuntime, null);
    assert.equal(cfg.data.uiPanels.tailscale, true);

    cfg.setTailscale({
      mode: 'cli',
      cliArgs: ' --accept-routes ',
      autoServe: true,
      servePort: 99999,
      serveHttpsPort: 8443,
      testPeer: ' 18pm ',
      stopOnQuit: true,
    });
    assert.equal(cfg.data.tailscale.mode, 'cli');
    assert.equal(cfg.data.tailscale.cliArgs, '--accept-routes');
    assert.equal(cfg.data.tailscale.autoServe, true);
    assert.equal(cfg.data.tailscale.servePort, 58470);
    assert.equal(cfg.data.tailscale.serveHttpsPort, 8443);
    assert.equal(cfg.data.tailscale.testPeer, '18pm');
    assert.equal(cfg.data.tailscale.stopOnQuit, true);

    cfg.setTailscaleRuntime({ mode: 'cli', pid: null, managed: true, at: 1234, bootAt: 500 });
    const reloaded = new Config(tmpDir);
    assert.equal(reloaded.data.tailscale.mode, 'cli');
    assert.equal(reloaded.data.tailscale.testPeer, '18pm');
    assert.equal(reloaded.data.tailscaleRuntime.managed, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('tailscale.js pure parsers: status, serve, ping, gui process filtering, and args', () => {
  assert.equal(tailscale.parseVersionOutput('1.104.7\n  tailscale commit: abc'), '1.104.7');

  const rawStatus = [
    'Warning: client version "1.98.2" != tailscaled server version "1.104.7"',
    JSON.stringify({
      Version: '1.104.7-tfb',
      BackendState: 'Running',
      TailscaleIPs: ['100.94.77.6', 'fd7a::1'],
      Self: { DNSName: 'mba.tail1bc716.ts.net.', HostName: 'MBA', Relay: 'sfo' },
      CertDomains: ['mba.tail1bc716.ts.net'],
      Peer: {
        iosPeer: {
          ID: 'n1',
          HostName: 'localhost',
          DNSName: '18pm.tail1bc716.ts.net.',
          TailscaleIPs: ['100.105.207.59'],
          OS: 'iOS',
          Online: true,
          Active: false,
        },
        macPeer: {
          ID: 'n2',
          HostName: 'MacMini',
          DNSName: 'macmini.tail1bc716.ts.net.',
          TailscaleIPs: ['100.115.26.72'],
          OS: 'macOS',
          Online: true,
          Active: true,
        },
      },
    }),
  ].join('\n');

  const parsedSt = tailscale.parseStatusJson(rawStatus);
  assert.equal(parsedSt.ok, true);
  assert.equal(parsedSt.running, true);
  assert.equal(parsedSt.ipv4, '100.94.77.6');
  assert.equal(parsedSt.dnsName, 'mba.tail1bc716.ts.net');
  assert.equal(parsedSt.httpsCertEnabled, true);
  assert.equal(parsedSt.peers.length, 2);
  // Active online peer sorts first, and iOS localhost uses DNSName short label 18pm
  assert.equal(parsedSt.peers[0].name, 'macmini');
  assert.equal(parsedSt.peers[1].name, '18pm');
  assert.equal(tailscale.pickDefaultTestPeer(parsedSt.peers, ''), 'macmini');
  assert.equal(tailscale.pickDefaultTestPeer(parsedSt.peers, '18pm'), '18pm');

  const serveOn = tailscale.parseServeStatusJson(JSON.stringify({
    Web: {
      'mba.tail1bc716.ts.net:443': {
        Handlers: { '/': { Proxy: 'http://127.0.0.1:58470' } },
      },
    },
  }), 58470, 443);
  assert.equal(serveOn.active, true);
  assert.equal(serveOn.url, 'https://mba.tail1bc716.ts.net');
  assert.equal(tailscale.parseServeStatusJson('{}', 58470, 443).active, false);

  const relayPing = tailscale.parsePingOutput(
    'pong from macmini (100.115.26.72) via DERP(sfo) in 379ms\n2026/12/02 direct connection not established',
  );
  assert.equal(relayPing.ok, true);
  assert.equal(relayPing.kind, 'relay');
  assert.equal(relayPing.relay, 'sfo');
  assert.equal(relayPing.rttMs, 379);

  const directPing = tailscale.parsePingOutput(
    'pong from 18pm (100.105.207.59) via DERP(sfo) in 220ms\npong from 18pm (100.105.207.59) via 192.168.1.20:41641 in 12.4ms',
  );
  assert.equal(directPing.ok, true);
  assert.equal(directPing.kind, 'direct');
  assert.equal(directPing.rttMs, 12.4);

  const procs = [
    { pid: 754, ppid: 1, comm: '/Applications/Tailscale.app/Contents/PlugIns/IPN-Widgets.appex/Contents/MacOS/IPN-Widgets', name: 'IPN-Widgets' },
    { pid: 2921, ppid: 1, comm: '/Library/SystemExtensions/io.tailscale.ipn.macsys.network-extension.systemextension/Contents/MacOS/io.tailscale.ipn.macsys.network-extension', name: 'io.tailscale.ipn.macsys.network-extension' },
    { pid: 2918, ppid: 1, comm: '/Applications/Tailscale.app/Contents/MacOS/Tailscale', name: 'Tailscale' },
  ];
  const guiPicked = tailscale.pickTailscaleGuiProcesses(procs, {
    guiPath: '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
    platform: 'darwin',
  });
  assert.deepEqual(guiPicked.map(p => p.pid), [2918]);
  assert.deepEqual(tailscale.buildUpArgs('--accept-routes --ssh'), ['up', '--accept-routes', '--ssh']);
  assert.deepEqual(tailscale.buildUpArgs('up --accept-routes'), ['up', '--accept-routes']);
});

test('tailscale manager: skipProbe, GUI/CLI start & stop, targeted serve toggle, openUi & 3-layer test', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-ts-mgr-'));
  try {
    let guiRunning = false;
    let backendRunning = false;
    let serveActive = false;
    const calls = [];
    const openedUrls = [];

    const mgr = tailscale.createManager(tmpDir, {
      platform: 'darwin',
      homeDir: tmpDir,
      detectGuiBinary: () => ({ found: true, path: '/Applications/Tailscale.app/Contents/MacOS/Tailscale', bundlePath: '/Applications/Tailscale.app', source: 'detected' }),
      detectCliBinary: () => ({ found: true, path: '/Applications/Tailscale.app/Contents/MacOS/Tailscale', source: 'detected' }),
      listProcesses: async () => (guiRunning
        ? [{ pid: 2918, ppid: 1, comm: '/Applications/Tailscale.app/Contents/MacOS/Tailscale', name: 'Tailscale' }]
        : []),
      spawn: (bin, args) => {
        calls.push(['spawn', bin, ...args]);
        if (args.includes('/Applications/Tailscale.app')) {
          guiRunning = true;
        }
        return { pid: 2918, unref() {} };
      },
      openExternal: async (u) => { openedUrls.push(u); },
      execFile: async (bin, args) => {
        calls.push([bin, ...args]);
        if (bin === 'osascript') {
          guiRunning = false;
          return { ok: true, code: 0, stdout: '', stderr: '' };
        }
        if (args[0] === 'status' && args.includes('--json')) {
          return {
            ok: true,
            code: 0,
            stdout: JSON.stringify({
              Version: '1.104.7',
              BackendState: backendRunning ? 'Running' : 'Stopped',
              TailscaleIPs: backendRunning ? ['100.94.77.6'] : [],
              Self: { DNSName: 'mba.tail1bc716.ts.net.', HostName: 'MBA', Relay: 'sfo' },
              CertDomains: ['mba.tail1bc716.ts.net'],
              Peer: {
                p1: {
                  ID: 'n1',
                  HostName: 'localhost',
                  DNSName: '18pm.tail1bc716.ts.net.',
                  TailscaleIPs: ['100.105.207.59'],
                  OS: 'iOS',
                  Online: true,
                  Active: true,
                },
              },
            }),
            stderr: '',
          };
        }
        if (args[0] === 'serve' && args[1] === 'status') {
          return {
            ok: true,
            code: 0,
            stdout: serveActive
              ? JSON.stringify({ Web: { 'mba.tail1bc716.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:58470' } } } } })
              : '{}',
            stderr: '',
          };
        }
        if (args[0] === 'serve' && args.includes('--bg')) {
          serveActive = true;
          return { ok: true, code: 0, stdout: '', stderr: '' };
        }
        if (args[0] === 'serve' && args.includes('off')) {
          serveActive = false;
          return { ok: true, code: 0, stdout: '', stderr: '' };
        }
        if (args[0] === 'up') {
          backendRunning = true;
          return { ok: true, code: 0, stdout: '', stderr: '' };
        }
        if (args[0] === 'down') {
          backendRunning = false;
          return { ok: true, code: 0, stdout: '', stderr: '' };
        }
        if (args[0] === 'ping') {
          return {
            ok: true,
            code: 0,
            stdout: 'pong from 18pm (100.105.207.59) via DERP(sfo) in 215ms\n',
            stderr: '',
          };
        }
        return { ok: true, code: 0, stdout: '', stderr: '' };
      },
    });

    // skipProbe skips CLI calls when CH04 is hidden
    const skipped = await mgr.getStatus({ mode: 'gui' }, null, null, { skipProbe: true });
    assert.equal(skipped.skipped, true);
    assert.equal(calls.length, 0);

    // GUI start launches App, runs `up`, and ensures `serve --bg` when autoServe is true
    const startGuiRes = await mgr.start({ mode: 'gui', autoServe: true, servePort: 58470, serveHttpsPort: 443 }, null);
    assert.equal(startGuiRes.ok, true);
    assert.equal(startGuiRes.mode, 'gui');
    assert.equal(startGuiRes.serveApplied, true);
    assert.equal(guiRunning, true);
    assert.equal(backendRunning, true);
    assert.equal(serveActive, true);

    // Targeted serve disable uses `--https=443 off`, never `reset`
    const svOff = await mgr.toggleServe({ servePort: 58470, serveHttpsPort: 443 }, { enable: false });
    assert.equal(svOff.ok, true);
    assert.equal(svOff.serve.active, false);
    assert.ok(calls.some(c => c.includes('--https=443') && c.includes('off')));
    assert.ok(!calls.some(c => c.includes('reset')));

    // 3-layer test runs ping against online peer 18pm
    const testRes = await mgr.runTest({ mode: 'gui', servePort: 58470, serveHttpsPort: 443, testPeer: '' }, null);
    assert.equal(testRes.ok, true);
    assert.equal(testRes.steps.length, 3);
    assert.equal(testRes.summary, '18pm relay(sfo) 215ms');

    // Open UI succeeds in GUI mode and is blocked in CLI mode
    const uiRes = await mgr.openUi({ mode: 'gui' });
    assert.equal(uiRes.ok, true);
    assert.deepEqual(openedUrls, [tailscale.ADMIN_CONSOLE_URL]);
    const cliUiRes = await mgr.openUi({ mode: 'cli' });
    assert.equal(cliUiRes.ok, false);
    assert.equal(cliUiRes.errKey, 'err.tsCliModeNoUi');

    // GUI stop runs down and quits Tailscale.app
    const stopGuiRes = await mgr.stop({ mode: 'gui' }, { mode: 'gui', pid: 2918, managed: true });
    assert.equal(stopGuiRes.ok, true);
    assert.equal(backendRunning, false);
    assert.equal(guiRunning, false);

    // CLI start runs `up --accept-routes`, CLI stop runs `down` without spawning/quitting GUI
    const callsBeforeCli = calls.length;
    const startCliRes = await mgr.start({ mode: 'cli', cliArgs: '--accept-routes', autoServe: false }, null);
    assert.equal(startCliRes.ok, true);
    assert.equal(startCliRes.mode, 'cli');
    assert.equal(guiRunning, false);
    assert.ok(calls.slice(callsBeforeCli).some(c => c.includes('up') && c.includes('--accept-routes')));

    const stopCliRes = await mgr.stop({ mode: 'cli' }, { mode: 'cli', pid: null, managed: true });
    assert.equal(stopCliRes.ok, true);
    assert.equal(backendRunning, false);
    assert.ok(!calls.slice(callsBeforeCli).some(c => c[0] === 'osascript'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('tailscale LocalAPI probing, macOS app-bundle CLI gating, and status cache', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-ts-localapi-'));
  const macSysDir = path.join(tmpDir, 'macsys');
  fs.mkdirSync(macSysDir, { recursive: true });

  // Wrapper script pointing to Tailscale.app should be detected as macOS app-bundle CLI
  const wrapperPath = path.join(tmpDir, 'tailscale-wrapper');
  fs.writeFileSync(wrapperPath, '#!/bin/sh\nexec /Applications/Tailscale.app/Contents/MacOS/Tailscale "$@"\n', 'utf8');
  assert.equal(tailscale.isMacAppBundleCli('/Applications/Tailscale.app/Contents/MacOS/Tailscale', 'darwin'), true);
  assert.equal(tailscale.isMacAppBundleCli(wrapperPath, 'darwin'), true);
  assert.equal(tailscale.isMacAppBundleCli('/opt/homebrew/bin/tailscale', 'darwin'), false);
  assert.equal(tailscale.isMacAppBundleCli('/usr/bin/tailscale', 'linux'), false);

  const token = 'test-ro-token-12345';
  let apiStatusHits = 0;
  let apiServeHits = 0;
  let backendState = 'Running';

  const server = http.createServer((req, res) => {
    const expectedAuth = `Basic ${Buffer.from(`:${token}`).toString('base64')}`;
    if (req.headers.host !== 'local-tailscaled.sock' || req.headers.authorization !== expectedAuth) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }
    if (req.url === '/localapi/v0/status') {
      apiStatusHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        Version: '1.106.6-1-t30c547a20',
        BackendState: backendState,
        TailscaleIPs: backendState === 'Running' ? ['100.94.77.6'] : [],
        Self: { DNSName: 'mba.tail1bc716.ts.net.', HostName: 'MBA', Relay: 'sfo' },
        CertDomains: ['mba.tail1bc716.ts.net'],
        Peer: {},
      }));
      return;
    }
    if (req.url === '/localapi/v0/serve-config') {
      apiServeHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        Web: { 'mba.tail1bc716.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:58470' } } } },
      }));
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    fs.symlinkSync(String(port), path.join(macSysDir, 'ipnport'));
    fs.writeFileSync(path.join(macSysDir, `sameuserproof-ro-${port}`), `${token}\n`, 'utf8');

    const ep = tailscale.discoverLocalApiEndpoint({ platform: 'darwin', macSysDir, unixSocketPaths: [] });
    assert.deepEqual(ep, { kind: 'tcp', host: '127.0.0.1', port, token });

    // 1) LocalAPI succeeds without ever calling execFile, even when Tailscale.app is not running
    const cliCalls = [];
    let guiRunning = false;
    const mgrLocalApi = tailscale.createManager(tmpDir, {
      platform: 'darwin',
      homeDir: tmpDir,
      localApiDir: macSysDir,
      localApiSocketPaths: [],
      statusCacheTtlMs: 15000,
      detectGuiBinary: () => ({ found: true, path: '/Applications/Tailscale.app/Contents/MacOS/Tailscale', bundlePath: '/Applications/Tailscale.app', source: 'detected' }),
      detectCliBinary: () => ({ found: true, path: '/Applications/Tailscale.app/Contents/MacOS/Tailscale', source: 'detected' }),
      listProcesses: async () => (guiRunning
        ? [{ pid: 4001, ppid: 1, comm: '/Applications/Tailscale.app/Contents/MacOS/Tailscale', name: 'Tailscale' }]
        : []),
      execFile: async (bin, args) => {
        cliCalls.push([bin, ...args]);
        return { ok: true, code: 0, stdout: '', stderr: '' };
      },
    });

    const st1 = await mgrLocalApi.getStatus({ mode: 'gui', servePort: 58470, serveHttpsPort: 443 }, null);
    assert.equal(st1.probeSource, 'localapi');
    assert.equal(st1.running, true);
    assert.equal(st1.version, '1.106.6-1-t30c547a20');
    assert.equal(st1.ipv4, '100.94.77.6');
    assert.equal(st1.serve.active, true);
    assert.equal(st1.serve.url, 'https://mba.tail1bc716.ts.net');
    assert.equal(cliCalls.length, 0);
    assert.equal(apiStatusHits, 1);
    assert.equal(apiServeHits, 1);

    // 2) Second call within TTL hits cache (no extra LocalAPI calls)
    const st2 = await mgrLocalApi.getStatus({ mode: 'gui', servePort: 58470, serveHttpsPort: 443 }, null);
    assert.equal(st2.running, true);
    assert.equal(apiStatusHits, 1);

    // 3) Changing guiRunning or passing forceRefresh invalidates cache immediately
    guiRunning = true;
    const st3 = await mgrLocalApi.getStatus({ mode: 'gui', servePort: 58470, serveHttpsPort: 443 }, null);
    assert.equal(st3.guiRunning, true);
    assert.equal(apiStatusHits, 2);

    backendState = 'Stopped';
    const st4 = await mgrLocalApi.getStatus({ mode: 'gui', servePort: 58470, serveHttpsPort: 443 }, null, null, { forceRefresh: true });
    assert.equal(st4.running, false);
    assert.equal(st4.backendState, 'Stopped');
    assert.equal(apiStatusHits, 3);
    assert.equal(cliCalls.length, 0);

    // 4) Fallback CLI gating on macOS: when LocalAPI is unavailable and Tailscale.app is stopped,
    //    NEVER invoke Tailscale.app/Contents/MacOS/Tailscale (neither status nor version)
    const gatedCliCalls = [];
    let gatedProcs = [];
    const mgrGated = tailscale.createManager(tmpDir, {
      platform: 'darwin',
      homeDir: tmpDir,
      localApiDir: path.join(tmpDir, 'nonexistent'),
      localApiSocketPaths: [],
      statusCacheTtlMs: 0,
      detectGuiBinary: () => ({ found: true, path: '/Applications/Tailscale.app/Contents/MacOS/Tailscale', bundlePath: '/Applications/Tailscale.app', source: 'detected' }),
      detectCliBinary: () => ({ found: true, path: wrapperPath, source: 'detected' }),
      listProcesses: async () => gatedProcs,
      execFile: async (bin, args) => {
        gatedCliCalls.push([bin, ...args]);
        if (args[0] === 'status') {
          return {
            ok: true,
            code: 0,
            stdout: JSON.stringify({ Version: '1.106.6', BackendState: 'Running', TailscaleIPs: ['100.94.77.6'], Self: {}, Peer: {} }),
            stderr: '',
          };
        }
        return { ok: true, code: 0, stdout: '{}', stderr: '' };
      },
    });

    const stoppedRes = await mgrGated.getStatus({ mode: 'gui' }, null);
    assert.equal(stoppedRes.running, false);
    assert.equal(stoppedRes.backendState, 'Stopped');
    assert.equal(stoppedRes.probeSource, 'none');
    assert.equal(gatedCliCalls.length, 0);

    // Once Tailscale.app (or standalone tailscaled) IS running, fallback CLI probing is allowed
    gatedProcs = [{ pid: 5001, ppid: 1, comm: '/opt/homebrew/bin/tailscaled', name: 'tailscaled' }];
    const daemonRes = await mgrGated.getStatus({ mode: 'cli' }, null);
    assert.equal(daemonRes.running, true);
    assert.equal(daemonRes.probeSource, 'cli');
    assert.ok(gatedCliCalls.some(c => c[1] === 'status'));
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('proxy.pingTargets measures end-to-end TLS handshake RTT across HTTP, SOCKS5, and direct modes', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-tls-ping-'));
  const keyPath = path.join(tmpDir, 'key.pem');
  const certPath = path.join(tmpDir, 'cert.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-nodes', '-subj', '/CN=localhost', '-days', '1',
    '-keyout', keyPath, '-out', certPath,
  ], { stdio: 'ignore' });

  const key = fs.readFileSync(keyPath);
  const cert = fs.readFileSync(certPath);
  const sockets = new Set();
  const track = sock => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
    sock.on('error', () => {});
  };

  const tlsServer = tls.createServer({ key, cert }, sock => {
    track(sock);
  });
  await new Promise(resolve => tlsServer.listen(0, '127.0.0.1', resolve));
  const tlsPort = tlsServer.address().port;

  // Optimistic HTTP proxy: immediately answers CONNECT 200, then delays upstream connect ~80ms
  // (or drops connection for dead.example to simulate unreachable upstream node)
  const httpProxy = net.createServer(client => {
    track(client);
    let buf = Buffer.alloc(0);
    const onData = chunk => {
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      client.pause();
      client.off('data', onData);
      const reqLine = buf.subarray(0, idx).toString('latin1').split('\r\n')[0] || '';
      const targetHost = (reqLine.match(/^CONNECT\s+([^:\s]+):/i) || [])[1] || '';
      const extra = buf.subarray(idx + 4);
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (targetHost === 'dead.example') {
        client.destroy();
        return;
      }
      setTimeout(() => {
        if (client.destroyed) return;
        const upstream = net.connect({ host: '127.0.0.1', port: tlsPort }, () => {
          if (extra.length) upstream.write(extra);
          client.pipe(upstream);
          upstream.pipe(client);
        });
        track(upstream);
      }, 80);
    };
    client.on('data', onData);
  });
  await new Promise(resolve => httpProxy.listen(0, '127.0.0.1', resolve));
  const httpPort = httpProxy.address().port;

  // Optimistic SOCKS5 proxy: replies 05 00 00 immediately, then delays upstream connect ~80ms
  const socksProxy = net.createServer(client => {
    track(client);
    let phase = 0;
    let buf = Buffer.alloc(0);
    const onData = chunk => {
      buf = Buffer.concat([buf, chunk]);
      if (phase === 0) {
        if (buf.length < 3) return;
        phase = 1;
        buf = buf.subarray(3);
        client.write(Buffer.from([0x05, 0x00]));
      }
      if (phase === 1) {
        if (buf.length < 5) return;
        const atyp = buf[3];
        const len = atyp === 0x01 ? 10 : atyp === 0x04 ? 22 : atyp === 0x03 ? 7 + buf[4] : 4;
        if (buf.length < len) return;
        phase = 2;
        const extra = buf.subarray(len);
        client.pause();
        client.off('data', onData);
        client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
        setTimeout(() => {
          if (client.destroyed) return;
          const upstream = net.connect({ host: '127.0.0.1', port: tlsPort }, () => {
            if (extra.length) upstream.write(extra);
            client.pipe(upstream);
            upstream.pipe(client);
          });
          track(upstream);
        }, 80);
      }
    };
    client.on('data', onData);
  });
  await new Promise(resolve => socksProxy.listen(0, '127.0.0.1', resolve));
  const socksPort = socksProxy.address().port;

  try {
    const httpResults = await proxy.pingTargets(
      { host: '127.0.0.1', port: httpPort, kind: 'http' },
      3000,
      {
        targets: [
          { host: 'localhost', port: tlsPort, id: 'host', label: 'Localhost' },
          { host: '127.0.0.1', port: tlsPort, id: 'ip', label: 'IP Literal' },
          { host: 'dead.example', port: tlsPort, id: 'dead', label: 'Dead Upstream' },
        ],
        tlsOptions: { ca: cert, checkServerIdentity: () => undefined },
      },
    );
    const byId = Object.fromEntries(httpResults.map(r => [r.id, r]));
    assert.equal(byId.host.ok, true);
    assert.ok(byId.host.rtt >= 60, `expected TLS rtt >= 60ms, got ${byId.host.rtt}ms`);
    assert.equal(byId.ip.ok, true);
    assert.ok(byId.ip.rtt >= 60, `expected IP TLS rtt >= 60ms, got ${byId.ip.rtt}ms`);
    assert.equal(byId.dead.ok, false);

    const socksResults = await proxy.pingTargets(
      { host: '127.0.0.1', port: socksPort, kind: 'socks5' },
      3000,
      {
        targets: [{ host: 'localhost', port: tlsPort, id: 'socks', label: 'SOCKS5' }],
        tlsOptions: { ca: cert },
      },
    );
    assert.equal(socksResults[0].ok, true);
    assert.ok(socksResults[0].rtt >= 60, `expected SOCKS5 TLS rtt >= 60ms, got ${socksResults[0].rtt}ms`);

    const directResults = await proxy.pingTargets(
      null,
      3000,
      {
        targets: [{ host: '127.0.0.1', port: tlsPort, id: 'direct', label: 'Direct IP' }],
        tlsOptions: { ca: cert, checkServerIdentity: () => undefined },
      },
    );
    assert.equal(directResults[0].ok, true);
    assert.equal(typeof directResults[0].rtt, 'number');
  } finally {
    for (const s of sockets) s.destroy();
    await Promise.all([
      new Promise(r => tlsServer.close(r)),
      new Promise(r => httpProxy.close(r)),
      new Promise(r => socksProxy.close(r)),
    ]);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mihomo.js v2 perf optimization: AnyTLS pool, Hy2 bandwidth, ⚡Auto-Best, sniffer override, no-resolve, and audit', () => {
  const sample = [
    'mixed-port: 7897',
    'unified-delay: true',
    'sniffer:',
    '  enable: true',
    '  sniff: { TLS: { ports: [443] } }',
    'dns:',
    '  enable: true',
    '  ipv6: true',
    '  fake-ip-filter: [\'*\', +.lan]',
    '  nameserver: [\'https://1.12.12.12/dns-query\', \'https://120.53.53.53/dns-query\', \'tls://223.5.5.5\', \'tls://223.6.6.6\']',
    'proxies:',
    '  - { name: \'🇺🇸US 01\', type: anytls, server: 1.2.3.4, port: 443, password: pw }',
    '  - name: 🇺🇸US 02',
    '    type: anytls',
    '    server: 1.2.3.5',
    '    port: 443',
    '  - { name: \'🇺🇸Hy2\', type: hysteria2, server: 1.2.3.6, port: 2497, up: 1000, down: 1000 }',
    '  - { name: \'剩余流量：99 GB\', type: anytls, server: 127.0.0.1, port: 1 }',
    'proxy-groups:',
    '  - {name: Proxies, type: select, proxies: [🇺🇸US 01, 🇺🇸US 02, 🇺🇸Hy2]}',
    '  - {name: AI, type: select, proxies: [Proxies]}',
    'rule-providers:',
    '  geosite-google:',
    '    type: http',
    '    behavior: domain',
    '  geoip-cn:',
    '    type: http',
    '    behavior: ipcidr',
    'rules:',
    '  - \'RULE-SET,geosite-google,AI\'',
    '  - \'RULE-SET,geoip-cn,DIRECT\'',
    '  - \'GEOIP,CN,DIRECT\'',
    '  - \'IP-CIDR,10.0.0.0/8,DIRECT,no-resolve\'',
    '  - \'MATCH,Proxies\'',
  ].join('\n');

  const audit = mihomo.auditYamlPerformance(sample);
  assert.equal(audit.stats.anytlsCount, 3);
  assert.equal(audit.stats.ipRulesMissingNoResolve, 2);
  assert.equal(audit.stats.fakeIpWildcardBypass, true);
  assert.equal(audit.stats.dnsServerCount, 4);
  assert.ok(audit.findings.some(f => f.id === 'anytls-pool'));
  assert.ok(audit.findings.some(f => f.id === 'ip-no-resolve'));

  const out = mihomo.buildRuntimeYaml(sample, {
    port: 7890,
    ctrlPort: 19090,
    secret: 'sec',
    perfOptimize: true,
    anytlsPool: true,
    autoFailover: true,
    hy2UpMbps: 80,
    hy2DownMbps: 300,
    forceSniffer: true,
  });

  assert.match(out, /^tcp-concurrent: true$/m);
  assert.match(out, /^find-process-mode: 'off'$/m);
  assert.match(out, /^keep-alive-interval: 15$/m);
  assert.match(out, /^keep-alive-idle: 600$/m);
  assert.match(out, /^unified-delay: false$/m);
  assert.match(out, /^  override-destination: true$/m);
  assert.match(out, /min-idle-session: 2/);
  assert.match(out, /idle-session-timeout: 300/);
  assert.match(out, /up: 80, down: 300/);
  assert.match(out, /⚡Auto-Best.*type: url-test/);
  assert.doesNotMatch(out, /⚡Auto-Best.*剩余流量/);
  assert.match(out, /name: Proxies, type: select, proxies: \['⚡Auto-Best', /);
  assert.match(out, /'RULE-SET,geosite-google,AI'\n/);
  assert.match(out, /'RULE-SET,geoip-cn,DIRECT,no-resolve'/);
  assert.match(out, /'GEOIP,CN,DIRECT,no-resolve'/);
  assert.match(out, /'IP-CIDR,10\.0\.0\.0\/8,DIRECT,no-resolve'\n/);
});

test('unwrap-bridge: unwraps trapped system-proxy CONNECT and passes through normal traffic', async () => {
  const receivedTargets = [];
  const mockMihomo = net.createServer(sock => {
    let buf = Buffer.alloc(0);
    let tunneled = false;
    sock.on('data', chunk => {
      if (tunneled) {
        sock.write(chunk);
        return;
      }
      buf = Buffer.concat([buf, chunk]);
      if (buf.length >= 1 && buf[0] === 0x05) {
        tunneled = true;
        receivedTargets.push('SOCKS5_RAW');
        sock.write(Buffer.from([0x05, 0x00]));
        return;
      }
      const idx = buf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      const head = buf.subarray(0, idx).toString('latin1');
      const line = (head.split(/\r?\n/)[0] || '').trim();
      receivedTargets.push(line);
      tunneled = true;
      sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      const rest = buf.subarray(idx + 4);
      if (rest.length) sock.write(rest);
    });
  });
  await new Promise(r => mockMihomo.listen(0, '127.0.0.1', r));
  const mihomoPort = mockMihomo.address().port;

  const bridge = unwrap.createUnwrapBridge();
  const started = await bridge.start({
    port: 0,
    upstreamHost: '127.0.0.1',
    upstreamPort: mihomoPort,
    trapPorts: [7897],
  });
  assert.equal(started.ok, true);
  const bridgePort = started.port;

  try {
    // Case A: Trapped Clash Verge CONNECT 127.0.0.1:7897 wrapping inner CONNECT gemini.google.com:443
    await new Promise((resolve, reject) => {
      const c = net.connect({ host: '127.0.0.1', port: bridgePort });
      let step = 0;
      let acc = '';
      c.on('error', reject);
      c.on('connect', () => {
        c.write('CONNECT 127.0.0.1:7897 HTTP/1.1\r\nHost: 127.0.0.1:7897\r\n\r\n');
      });
      c.on('data', chunk => {
        acc += chunk.toString('latin1');
        if (step === 0 && acc.includes('\r\n\r\n')) {
          assert.match(acc, /^HTTP\/1\.1 200 Connection Established/);
          step = 1;
          acc = '';
          c.write('CONNECT gemini.google.com:443 HTTP/1.1\r\nHost: gemini.google.com:443\r\n\r\n');
        } else if (step === 1 && acc.includes('\r\n\r\n')) {
          assert.match(acc, /^HTTP\/1\.1 200 Connection Established/);
          step = 2;
          acc = '';
          c.write('PING_PAYLOAD');
        } else if (step === 2 && acc.includes('PING_PAYLOAD')) {
          c.destroy();
          resolve();
        }
      });
    });

    // Case B: Non-trapped external CONNECT passes straight through
    await new Promise((resolve, reject) => {
      const c = net.connect({ host: '127.0.0.1', port: bridgePort });
      let step = 0;
      let acc = '';
      c.on('error', reject);
      c.on('connect', () => {
        c.write('CONNECT api.openai.com:443 HTTP/1.1\r\nHost: api.openai.com:443\r\n\r\n');
      });
      c.on('data', chunk => {
        acc += chunk.toString('latin1');
        if (step === 0 && acc.includes('\r\n\r\n')) {
          step = 1;
          acc = '';
          c.write('HELLO_PASS');
        } else if (step === 1 && acc.includes('HELLO_PASS')) {
          c.destroy();
          resolve();
        }
      });
    });

    assert.deepEqual(receivedTargets, [
      'CONNECT gemini.google.com:443 HTTP/1.1',
      'CONNECT api.openai.com:443 HTTP/1.1',
    ]);
    const st = bridge.getStatus();
    assert.equal(st.stats.unwrappedConnections, 1);
    assert.equal(st.stats.passthroughConnections, 1);
    assert.equal(st.stats.lastUnwrappedTarget, '127.0.0.1:7897');
  } finally {
    await bridge.stop();
    await new Promise(r => mockMihomo.close(r));
  }
});

test('Config v2 migration: pre-v2 gui mode upgrades once to the managed CLI pipeline', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-migrate-'));
  try {
    // Pre-v2 config: gui mode, no managedProfile key.
    fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify({
      version: 2,
      proxyMode: 'mihomo',
      apps: [],
      proxybridge: { mode: 'gui', cliArgs: '--profile Work', stopOnQuit: true },
      mihomo: { port: 7890, ctrlPort: 19090 },
    }));

    const cfg = new Config(tmpDir);
    assert.equal(cfg.migratedToManagedPipeline, true);
    assert.equal(cfg.data.proxybridge.mode, 'cli', 'should adopt managed CLI pipeline');
    // Everything the user configured is preserved.
    assert.equal(cfg.data.proxybridge.cliArgs, '--profile Work');
    assert.equal(cfg.data.proxybridge.stopOnQuit, true);
    assert.equal(cfg.data.proxybridge.managedProfile, true);

    // After persisting, a reload must not migrate again and must keep an explicit gui choice.
    cfg.save();
    const again = new Config(tmpDir);
    assert.equal(again.migratedToManagedPipeline, false);
    again.setProxyBridge({ mode: 'gui' });
    const third = new Config(tmpDir);
    assert.equal(third.migratedToManagedPipeline, false);
    assert.equal(third.data.proxybridge.mode, 'gui', 'explicit later choice must be respected');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mihomo.js auto-failover injection mirrors source list indentation (regression)', () => {
  const indented = [
    'proxies:',
    "    - { name: 'A', type: anytls, server: 1.2.3.4, port: 443 }",
    "    - { name: 'B', type: anytls, server: 1.2.3.5, port: 443 }",
    'proxy-groups:',
    "    - {name: Proxies, type: select, proxies: [A, B]}",
    'rules:',
    '  - MATCH,Proxies',
  ].join('\n');
  const out = mihomo.buildRuntimeYaml(indented, { port: 7890, ctrlPort: 19090, secret: 's', forceSniffer: true });
  const groupLines = out.split('\n').filter(l => l.includes('proxy-groups') || l.includes('⚡Auto-Best') || l.includes('name: Proxies'));
  // Every sibling sequence item must share one indentation width.
  const indents = new Set(out.split('\n')
    .filter(l => /^\s+- \{/.test(l) && (l.includes('⚡Auto-Best') || l.includes('name: Proxies')))
    .map(l => l.match(/^(\s*)/)[1].length));
  assert.deepEqual([...indents], [4], `expected uniform 4-space indent, got ${JSON.stringify(groupLines)}`);
  assert.match(out, /^ {4}- \{ name: '⚡Auto-Best'/m);
  assert.match(out, /proxies: \['⚡Auto-Best', A, B\]/);
  assert.match(out, /parse-pure-ip:\s*true/);
  assert.match(out, /override-destination:\s*true/);
});

test('app-resolve fingerprint discovery, smart routeMode, launch Chromium override & ProxyBridge stdin profile', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-fp-'));
  try {
    // 1. Native app with Helper bundle (e.g. Gemini + GeminiAppLauncher)
    const gemApp = path.join(tmpDir, 'Gemini.app');
    fs.mkdirSync(path.join(gemApp, 'Contents', 'MacOS'), { recursive: true });
    fs.writeFileSync(path.join(gemApp, 'Contents', 'MacOS', 'Gemini'), '#!/bin/sh\n');
    fs.writeFileSync(path.join(gemApp, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.google.GeminiMacOS</string>
  <key>CFBundleExecutable</key><string>Gemini</string>
</dict></plist>`);
    const helperApp = path.join(gemApp, 'Contents', 'Helpers', 'GeminiAppLauncher.app');
    fs.mkdirSync(path.join(helperApp, 'Contents', 'MacOS'), { recursive: true });
    fs.writeFileSync(path.join(helperApp, 'Contents', 'MacOS', 'GeminiAppLauncher'), '#!/bin/sh\n');
    fs.writeFileSync(path.join(helperApp, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.google.GeminiLauncher</string>
  <key>CFBundleExecutable</key><string>GeminiAppLauncher</string>
</dict></plist>`);

    // 2. Electron app with stale injectChromiumFlags=false should auto-override in direct-mihomo mode
    const agyApp = path.join(tmpDir, 'Antigravity.app');
    fs.mkdirSync(path.join(agyApp, 'Contents', 'MacOS'), { recursive: true });
    fs.mkdirSync(path.join(agyApp, 'Contents', 'Frameworks', 'Electron Framework.framework'), { recursive: true });
    fs.writeFileSync(path.join(agyApp, 'Contents', 'MacOS', 'Antigravity'), '#!/bin/sh\n');

    const geminiProfile = {
      id: 'app_gem',
      name: 'Gemini',
      kind: 'desktop',
      path: path.join(gemApp, 'Contents', 'MacOS', 'Gemini'),
      bundlePath: gemApp,
      injectChromiumFlags: false,
      routeMode: 'auto',
      blockQuic: true,
    };
    const agyProfile = {
      id: 'app_agy',
      name: 'Antigravity',
      kind: 'desktop',
      path: path.join(agyApp, 'Contents', 'MacOS', 'Antigravity'),
      bundlePath: agyApp,
      injectChromiumFlags: false,
      routeMode: 'auto',
    };

    assert.equal(appResolve.resolveEffectiveRouteMode(geminiProfile, 'darwin'), 'proxybridge');
    assert.equal(appResolve.resolveEffectiveRouteMode(agyProfile, 'darwin'), 'direct-mihomo');
    assert.equal(launch.shouldInjectChromiumFlags(agyProfile, 'darwin'), true);
    assert.equal(launch.shouldInjectChromiumFlags(geminiProfile, 'darwin'), false);

    const procs = appResolve.extractAppProcessNames(geminiProfile, 'darwin');
    assert.ok(procs.includes('Gemini'));
    assert.ok(procs.includes('com.google.GeminiMacOS'));
    assert.ok(procs.includes('GeminiAppLauncher'));
    // Auxiliary binaries under Contents/Helpers must NOT be captured: a name such
    // as `agy` would hijack a process the user routed to direct-mihomo.
    fs.mkdirSync(path.join(gemApp, 'Contents', 'Helpers'), { recursive: true });
    fs.writeFileSync(path.join(gemApp, 'Contents', 'Helpers', 'agy'), '#!/bin/sh\n');
    fs.writeFileSync(path.join(gemApp, 'Contents', 'Helpers', 'git_mcp_server'), '#!/bin/sh\n');
    const procsAfter = appResolve.extractAppProcessNames(geminiProfile, 'darwin');
    assert.ok(!procsAfter.includes('agy'), `unexpected agy capture: ${procsAfter.join(',')}`);
    assert.ok(!procsAfter.includes('git_mcp_server'), `unexpected mcp capture: ${procsAfter.join(',')}`);

    const envWithNode = launch.buildEnv({ host: '127.0.0.1', port: 7890, kind: 'mixed' }, {}, { nodeEnvProxy: true });
    assert.equal(envWithNode.NODE_USE_ENV_PROXY, '1');

    const builtPb = proxybridge.buildRuntimePbProfile({
      apps: [geminiProfile, agyProfile],
      proxyHost: '127.0.0.1',
      proxyPort: 17890,
      trapPorts: [7897],
      dnsEnabled: false,
      platform: 'darwin',
    });
    assert.equal(builtPb.routedApps.length, 1);
    assert.equal(builtPb.routedApps[0].id, 'app_gem');
    assert.equal(builtPb.profile.dnsEnabled, false);
    assert.equal(builtPb.profile.trafficLoggingEnabled, false);
    assert.equal(builtPb.profile.proxyConfigs[0].type, 'http');
    assert.equal(builtPb.profile.proxyConfigs[0].port, 17890);
    // On macOS, UDP rules match on process alone (ignoring targetPorts) and would
    // block UDP:53 DNS; only TCP Reclaim + TCP Proxy rules should be emitted.
    assert.equal(builtPb.profile.proxyRules.length, 2);
    assert.equal(builtPb.routedApps[0].blockQuicApplied, false);
    assert.equal(builtPb.profile.proxyRules[0].targetPorts, '7897');
    assert.equal(builtPb.profile.proxyRules[0].includeLocalhost, true);
    assert.equal(builtPb.profile.proxyRules[0].protocol, 'TCP');
    assert.equal(builtPb.profile.proxyRules[1].protocol, 'TCP');

    // On Windows (WinDivert), UDP port-443 QUIC blocking is safe and still emitted.
    const builtPbWin = proxybridge.buildRuntimePbProfile({
      apps: [{ ...geminiProfile, path: 'C:\\Apps\\Gemini.exe', bundlePath: null }],
      proxyHost: '127.0.0.1',
      proxyPort: 17890,
      trapPorts: [7897],
      dnsEnabled: false,
      platform: 'win32',
    });
    assert.equal(builtPbWin.profile.proxyRules.length, 3);
    assert.equal(builtPbWin.routedApps[0].blockQuicApplied, true);
    assert.equal(builtPbWin.profile.proxyRules[0].protocol, 'UDP');
    assert.equal(builtPbWin.profile.proxyRules[0].action, 'BLOCK');

    // Verify pbMgr.start passes `--profile -` and writes JSON to stdin
    const fakeCliPath = path.join(tmpDir, 'proxybridge');
    fs.writeFileSync(fakeCliPath, '#!/bin/sh\n');
    let spawnedArgs = null;
    let stdinPayload = '';
    let running = false;
    const mgr = proxybridge.createManager(tmpDir, {
      platform: 'darwin',
      listProcesses: async () => (running ? [{ pid: 8888, ppid: 1, comm: fakeCliPath, name: 'proxybridge' }] : []),
      getProcessArgs: async () => (running ? new Map([[8888, `${fakeCliPath} --profile -`]]) : new Map()),
      spawn: (_bin, args) => {
        spawnedArgs = args;
        running = true;
        return {
          pid: 8888,
          on() {},
          unref() {},
          stdin: {
            on() {},
            end(data) { stdinPayload = String(data); },
          },
        };
      },
    });
    const startRes = await mgr.start({ mode: 'cli', cliPath: fakeCliPath, managedProfile: true }, null, {
      runtimeProfile: builtPb.profile,
    });
    assert.equal(startRes.ok, true);
    assert.equal(startRes.managedProfile, true);
    assert.deepEqual(spawnedArgs, ['--profile', '-']);
    assert.equal(JSON.parse(stdinPayload).proxyRules.length, 2);
    assert.equal(fs.existsSync(mgr.runtimeProfilePath), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('proxy.detectConflictingSystemProxyPorts and benchmarkProxyChain cold vs warm speedup', async () => {
  const conflicts = proxy.detectConflictingSystemProxyPorts({
    excludePorts: [7890, 17890],
    sysOverride: [
      { host: '127.0.0.1', port: 7897, scheme: 'http' },
      { host: '127.0.0.1', port: 7890, scheme: 'http' },
      { host: '10.0.0.5', port: 8080, scheme: 'http' },
    ],
  });
  assert.deepEqual(conflicts.ports, [7897]);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-bench-'));
  const keyPath = path.join(tmpDir, 'key.pem');
  const certPath = path.join(tmpDir, 'cert.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-nodes', '-subj', '/CN=localhost', '-days', '1',
    '-keyout', keyPath, '-out', certPath,
  ], { stdio: 'ignore' });
  const key = fs.readFileSync(keyPath);
  const cert = fs.readFileSync(certPath);
  const sockets = new Set();

  const tlsServer = tls.createServer({ key, cert }, sock => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
    sock.on('error', () => {});
    sock.on('data', chunk => {
      const s = chunk.toString('latin1');
      if (s.includes('GET ')) {
        sock.write('HTTP/1.1 204 No Content\r\nContent-Length: 0\r\n\r\n');
      }
    });
  });
  await new Promise(r => tlsServer.listen(0, '127.0.0.1', r));
  const tlsPort = tlsServer.address().port;

  let connectCount = 0;
  let dropNextConnect = false;
  const mockHttpProxy = net.createServer(client => {
    sockets.add(client);
    client.on('close', () => sockets.delete(client));
    client.on('error', () => {});
    let buf = Buffer.alloc(0);
    const onData = chunk => {
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      client.pause();
      client.off('data', onData);
      const extra = buf.subarray(idx + 4);
      connectCount += 1;
      if (dropNextConnect) {
        dropNextConnect = false;
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        setTimeout(() => client.destroy(), 10);
        return;
      }
      setTimeout(() => {
        if (client.destroyed) return;
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        const up = net.connect({ host: '127.0.0.1', port: tlsPort }, () => {
          if (extra.length) up.write(extra);
          client.pipe(up);
          up.pipe(client);
        });
        sockets.add(up);
      }, 45);
    };
    client.on('data', onData);
  });
  await new Promise(r => mockHttpProxy.listen(0, '127.0.0.1', r));
  const proxyPort = mockHttpProxy.address().port;

  try {
    const res = await proxy.benchmarkProxyChain(
      { host: '127.0.0.1', port: proxyPort, kind: 'http' },
      {
        samples: 2,
        target: { host: 'localhost', port: tlsPort, path: '/generate_204' },
        tlsOptions: { ca: cert },
      },
    );
    assert.equal(res.ok, true);
    assert.equal(res.status, 204);
    assert.ok(res.coldMs >= 35, `expected coldMs >= 35, got ${res.coldMs}`);
    assert.ok(res.warmMs < res.coldMs, `expected warmMs (${res.warmMs}) < coldMs (${res.coldMs})`);

    // pingTargets must recover from a single transient reset on attempt 1
    dropNextConnect = true;
    const beforeRetries = connectCount;
    const retried = await proxy.pingTargets(
      { host: '127.0.0.1', port: proxyPort, kind: 'http' },
      3000,
      {
        targets: [{ host: 'localhost', port: tlsPort, id: 'google', label: 'Google' }],
        tlsOptions: { ca: cert },
      },
    );
    assert.equal(retried[0].ok, true);
    assert.equal(connectCount - beforeRetries, 2, 'should have retried once after transient reset');
  } finally {
    for (const s of sockets) s.destroy();
    await Promise.all([
      new Promise(r => tlsServer.close(r)),
      new Promise(r => mockHttpProxy.close(r)),
    ]);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('renderer openPbModal opens the CH02 dialog (no undeclared reference regression)', () => {
  const appSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'app.js'), 'utf8');
  const start = appSrc.indexOf('function openPbModal(');
  assert.notEqual(start, -1, 'openPbModal must exist in the renderer');
  let depth = 0;
  let end = -1;
  for (let i = appSrc.indexOf('{', start); i < appSrc.length; i += 1) {
    if (appSrc[i] === '{') depth += 1;
    else if (appSrc[i] === '}') {
      depth -= 1;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  assert.notEqual(end, -1, 'openPbModal body must be balanced');
  const fnSrc = appSrc.slice(start, end);

  const el = () => ({
    value: '', checked: false, hidden: true, textContent: '', className: '',
    focus() {}, classList: { toggle() {}, add() {}, remove() {} },
  });
  const els = {
    pbModalErr: el(), pbGuiPath: el(), pbCliPath: el(), pbCliArgs: el(), pbTestUrl: el(),
    pbStopOnQuit: el(), pbManagedProfile: el(), pbReclaimSysProxy: el(), pbFastDnsOff: el(),
    pbManagedHint: el(), pbModal: el(),
  };
  const sandbox = {
    console,
    els,
    state: {
      pbConfig: { mode: 'cli', cliArgs: '--profile Default' },
      pbStatus: { runtimeProfileSummary: { ruleCount: 3 } },
      unwrapStatus: { running: true, port: 17890, upstreamPort: 7890, trapPorts: [7897] },
      pbModal: { open: false },
    },
    window: { launcher: { pbStatus: () => Promise.resolve({ running: true }) } },
    t: k => k,
    syncPbModalMode: () => {},
    refreshPbModalHints: () => {},
  };
  vm.createContext(sandbox);
  vm.runInContext(`${fnSrc}\n;globalThis.__openPbModal = openPbModal;`, sandbox);

  sandbox.__openPbModal();
  assert.equal(sandbox.state.pbModal.open, true);
  assert.equal(els.pbModal.hidden, false, 'dialog must become visible');
  assert.match(els.pbManagedHint.textContent, /Unwrap :17890 -> :7890/);
  assert.match(els.pbManagedHint.textContent, /Managed rules: 3/);
});

test('mihomo.syncUsNodes replaces US proxies and refreshes group references', () => {
  const yaml = require('js-yaml');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-us-sync-'));
  try {
    const mgr = mihomo.createManager(tmpDir);

    // runtime.yaml（源）：2 个 US 节点 + 1 个非 US 节点
    fs.writeFileSync(mgr.runtimePath, [
      'proxies:',
      "    - {name: '🇺🇸US 01', type: ss, server: 1.1.1.1, port: 443, cipher: aes-128-gcm, password: x}",
      "    - {name: '🇯🇵JP 01', type: ss, server: 2.2.2.2, port: 443, cipher: aes-128-gcm, password: y}",
      "    - {name: 'US backup', type: ss, server: 3.3.3.3, port: 443, cipher: aes-128-gcm, password: z}",
      '',
    ].join('\n'), 'utf8');

    // 目标 config.yaml：旧 US 名 US 99 + HK + 一个不含 US 的组 + rule-anchor/rules
    const targetPath = path.join(tmpDir, 'config.yaml');
    const targetText = [
      'port: 7890',
      'proxies:',
      "    - {name: '🇺🇸US 99', type: ss, server: 9.9.9.9, port: 443, cipher: aes-128-gcm, password: old}",
      "    - {name: '🇭🇰HK 01', type: ss, server: 8.8.8.8, port: 443, cipher: aes-128-gcm, password: hk}",
      'proxy-groups:',
      "    - {name: Proxies, type: select, proxies: ['🇺🇸US 99', '🇭🇰HK 01']}",
      '    - {name: DirectOnly, type: select, proxies: [DIRECT]}',
      'rule-anchor:',
      'rules:',
      '    - MATCH,Proxies',
      '',
    ].join('\n');
    fs.writeFileSync(targetPath, targetText, 'utf8');

    const res = mgr.syncUsNodes({ usSyncTargetPath: targetPath });
    assert.equal(res.ok, true);
    assert.equal(res.usCount, 2);
    assert.equal(res.added, 2);
    assert.equal(res.updated, 0);
    assert.equal(res.removed, 1);

    const parsed = yaml.load(fs.readFileSync(targetPath, 'utf8'));
    assert.deepEqual(parsed.proxies.map(p => p.name), ['🇺🇸US 01', 'US backup']);
    assert.equal(parsed.port, 7890);
    assert.deepEqual(parsed.rules, ['MATCH,Proxies']);

    const proxiesGroup = parsed['proxy-groups'].find(g => g.name === 'Proxies');
    assert.deepEqual(proxiesGroup.proxies, ['🇺🇸US 01', 'US backup', '🇭🇰HK 01']);
    const directGroup = parsed['proxy-groups'].find(g => g.name === 'DirectOnly');
    assert.deepEqual(directGroup.proxies, ['DIRECT']);

    // 备份存在且等于写前原文
    assert.ok(fs.existsSync(res.backupPath));
    assert.equal(fs.readFileSync(res.backupPath, 'utf8'), targetText);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mihomo.syncUsNodes fails safe when no US nodes or required sections missing', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-us-sync-err-'));
  try {
    const mgr = mihomo.createManager(tmpDir);
    const targetPath = path.join(tmpDir, 'config.yaml');

    // 源中无 US 节点 -> 抛错且不改动目标
    fs.writeFileSync(mgr.runtimePath, [
      'proxies:',
      "    - {name: '🇯🇵JP 01', type: ss, server: 2.2.2.2, port: 443, cipher: aes-128-gcm, password: y}",
      '',
    ].join('\n'), 'utf8');
    const targetOk = [
      'proxies:',
      "    - {name: '🇭🇰HK 01', type: ss, server: 8.8.8.8, port: 443, cipher: aes-128-gcm, password: hk}",
      'proxy-groups:',
      '    - {name: Proxies, type: select, proxies: [DIRECT]}',
      'rule-anchor:',
      'rules:',
      '    - MATCH,Proxies',
      '',
    ].join('\n');
    fs.writeFileSync(targetPath, targetOk, 'utf8');
    assert.throws(() => mgr.syncUsNodes({ usSyncTargetPath: targetPath }), /US 节点/);
    assert.equal(fs.readFileSync(targetPath, 'utf8'), targetOk);

    // 目标缺少 rule-anchor -> 抛错且不改动目标
    fs.writeFileSync(mgr.runtimePath, [
      'proxies:',
      "    - {name: '🇺🇸US 01', type: ss, server: 1.1.1.1, port: 443, cipher: aes-128-gcm, password: x}",
      '',
    ].join('\n'), 'utf8');
    const targetNoAnchor = [
      'proxies:',
      "    - {name: '🇭🇰HK 01', type: ss, server: 8.8.8.8, port: 443, cipher: aes-128-gcm, password: hk}",
      'proxy-groups:',
      '    - {name: Proxies, type: select, proxies: [DIRECT]}',
      'rules:',
      '    - MATCH,Proxies',
      '',
    ].join('\n');
    fs.writeFileSync(targetPath, targetNoAnchor, 'utf8');
    assert.throws(() => mgr.syncUsNodes({ usSyncTargetPath: targetPath }), /rule-anchor/);
    assert.equal(fs.readFileSync(targetPath, 'utf8'), targetNoAnchor);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

