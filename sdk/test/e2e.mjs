import { HiAppHub, HiAppHubError } from '../dist/index.js';

async function runTests() {
  let passed = 0;
  let failed = 0;

  function assert(condition, msg) {
    if (condition) { passed++; console.log(`  ✓ ${msg}`); }
    else { failed++; console.error(`  ✗ ${msg}`); }
  }

  console.log('=== @hiapphub/sdk E2E Tests ===\n');

  // 1. Connect
  console.log('1. Connection');
  let hub;
  try {
    hub = await HiAppHub.connect({ timeoutMs: 15000 });
    assert(true, 'connect() succeeds');
  } catch (e) {
    assert(false, `connect() failed: ${e.message}`);
    process.exit(1);
  }

  // 2. List apps
  console.log('\n2. List Apps');
  const apps = await hub.apps();
  assert(apps.length > 0, `apps() returns ${apps.length} apps`);
  assert(apps.some(a => a.appId === 'hiapphub-devtools'), 'DevTools in list');

  // 3. Get specific app
  console.log('\n3. Get App');
  const project = await hub.app('hiapphub-devtools');
  assert(project.appId === 'hiapphub-devtools', 'app() returns correct appId');

  // 4. Window operations
  console.log('\n4. Window: DevTools');
  const win = hub.window('hiapphub-devtools');

  const evalResult = await win.eval('1 + 1');
  assert(evalResult === 2, `eval('1+1') = ${evalResult}`);

  const title = await win.eval('document.title');
  assert(typeof title === 'string' && title.length > 0, `eval title: "${title?.slice(0, 30)}..."`);

  const queryResult = await win.query('body');
  assert(queryResult.found === true, 'query("body") found');
  assert(queryResult.element?.tagName === 'body', 'query returns body element');

  const allBtns = await win.queryAll('button', { limit: 5 });
  assert(allBtns.count > 0, `queryAll("button") found ${allBtns.count}`);

  const bounds = await win.bounds();
  assert(bounds.width > 0 && bounds.height > 0, `bounds: ${bounds.width}x${bounds.height}`);

  const perf = await win.performance();
  assert(perf.now > 0, `performance.now = ${perf.now}`);

  // 5. waitForSelector
  console.log('\n5. Wait');
  const found = await win.waitForSelector('body', 2000);
  assert(found === true, 'waitForSelector("body") found');

  const notFound = await win.waitForSelector('#nonexistent-xyz-123', 1000);
  assert(notFound === false, 'waitForSelector nonexistent returns false');

  // 6. Error handling
  console.log('\n6. Error handling');
  try {
    await hub.app('nonexistent-app-xyz');
    assert(false, 'should throw for nonexistent app');
  } catch (e) {
    assert(e instanceof HiAppHubError, `throws HiAppHubError: ${e.message}`);
  }

  // Summary
  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(e => { console.error('Fatal:', e); process.exit(1); });
