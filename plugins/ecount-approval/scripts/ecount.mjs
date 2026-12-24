// 이카운트 전자결재 목록 조회. 페이지에서 누르는 버튼은 로그인 하나뿐입니다.
//   node ecount.mjs fetch     --data <폴더>   조회 결과를 JSON으로 출력
//   node ecount.mjs setup     --data <폴더>   최초 설정 (터미널에서 직접 실행)
//   node ecount.mjs uninstall --data <폴더>   키체인 항목과 데이터 삭제 (터미널에서 직접 실행)
import { execFileSync, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import fs from 'node:fs';
import path from 'node:path';

const LOGIN = 'https://login.ecount.com/';
const SECURITY = '/usr/bin/security';
const SERVICE = 'ecount-approval';
const CACHE_MS = 10 * 60 * 1000;
const LIMIT_MS = 100 * 1000; // 스킬 명령 제한 시간(2분)보다 짧게
const LOCK_STALE_MS = 3 * 60 * 1000;
const VIEWS = ['결재할 문서', '내가 올린 기안'];

process.umask(0o077); // 만드는 파일은 본인만 읽을 수 있음
const root = path.dirname(import.meta.dirname);
const [command] = process.argv.slice(2);
const at = process.argv.indexOf('--data');
const data = at > 0 ? process.argv[at + 1] : '';
const file = n => path.join(data, n);

class Fail extends Error {
  constructor(code, message, action = '') { super(message); this.code = code; this.action = action; }
}
const SETUP = '터미널에서 설정 명령을 다시 실행하세요. (/ecount-approval:setup 참고)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const read = n => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return null; } };
const write = (n, o) => fs.writeFileSync(file(n), JSON.stringify(o, null, 2));
const account = c => `${c.companyCode}/${c.userId}`;
const isEcount = u => { const h = new URL(u).hostname; return h === 'ecount.com' || h.endsWith('.ecount.com'); };
// 오류 문구에 주소의 세션 값이 섞이지 않게 합니다.
const clean = s => String(s).split('\n')[0].replace(/[?#][^\s"']*/g, '');
const print = o => console.log(JSON.stringify(o, null, 2));

async function loadChromium() {
  try { return (await import('playwright')).chromium; }
  catch { throw new Fail('DEPENDENCY', 'Playwright 패키지가 설치되어 있지 않습니다.', SETUP); }
}

async function openBrowser(headless) {
  const chromium = await loadChromium();
  try {
    return await chromium.launchPersistentContext(file('profile'), { headless, viewport: { width: 1600, height: 1000 } });
  } catch (e) {
    if (/Executable doesn't exist/.test(e.message)) throw new Fail('DEPENDENCY', 'Playwright 브라우저가 설치되어 있지 않습니다.', SETUP);
    throw e;
  }
}

async function login(ctx, cfg) {
  const page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto(LOGIN);
  const pw = page.locator('#passwd');
  await pw.waitFor({ timeout: 20000 });
  if (new URL(page.url()).origin !== new URL(LOGIN).origin)
    throw new Fail('LOGIN_PAGE', '이카운트 공식 로그인 페이지가 아니어서 멈췄습니다.');
  if (await page.locator('#logintimeinck').isChecked().catch(() => false))
    throw new Fail('ATTENDANCE_ON', '출근체크가 켜져 있어 로그인하지 않았습니다.', '이카운트 로그인 화면에서 출근체크를 끄세요.');
  let secret;
  try {
    secret = execFileSync(SECURITY, ['find-generic-password', '-s', SERVICE, '-a', account(cfg), '-w'],
      { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\n$/, '');
  } catch { throw new Fail('KEYCHAIN', '키체인에서 비밀번호를 읽지 못했습니다.', SETUP); }
  await page.locator('#com_code').fill(cfg.companyCode);
  await page.locator('#id').fill(cfg.userId);
  // 원래 오류에는 입력값이 들어갈 수 있어 새 오류로 바꿉니다.
  try { await pw.fill(secret); } catch { throw new Fail('LOGIN_PAGE', '비밀번호 칸을 채우지 못했습니다.'); }
  await page.locator('#save').click();
}

async function findAppPage(ctx, appPath) {
  for (const end = Date.now() + 25000; Date.now() < end; await sleep(500))
    for (const p of ctx.pages()) {
      const u = p.url();
      if (u.startsWith('http') && isEcount(u) && new URL(u).pathname === appPath
        && !(await p.locator('#passwd').isVisible().catch(() => true))) return p;
    }
  return null;
}

async function findTitle(page, title) {
  for (const f of page.frames())
    if (await f.getByText(title).first().isVisible().catch(() => false)) return true;
  return false;
}

async function readView(page, view) {
  await page.evaluate(h => { location.hash = h; }, view.hash);
  let found = false;
  for (const end = Date.now() + 15000; !found && Date.now() < end; await sleep(500)) found = await findTitle(page, view.title);
  if (!found) return { name: view.name, ok: false };
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await sleep(1000);
  const rows = [], text = [];
  for (const f of page.frames()) {
    const r = await f.evaluate(() => ({
      rows: [...document.querySelectorAll('tr')].filter(t => t.offsetParent && !t.querySelector('tr'))
        .map(t => [...t.cells].map(c => c.innerText.trim())).filter(c => c.some(Boolean)),
      text: (document.body?.innerText ?? '').trim(),
    })).catch(() => null);
    if (r) { rows.push(...r.rows); if (r.text) text.push(r.text); }
  }
  return { name: view.name, ok: true, rows: rows.slice(0, 200), text: text.join('\n---\n').slice(0, 8000) };
}

function fresh() {
  const last = read('latest.json');
  return last?.ok && Date.now() - Date.parse(last.at) < CACHE_MS ? { ...last, cached: true } : null;
}

async function lock() {
  const dir = file('lock');
  for (const end = Date.now() + 60000; ; await sleep(1000)) {
    try { fs.mkdirSync(dir); return () => fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    const age = Date.now() - (fs.statSync(dir, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    if (age > LOCK_STALE_MS) fs.rmSync(dir, { recursive: true, force: true });
    else if (Date.now() > end) throw new Fail('BUSY', '다른 조회가 진행 중입니다.', '잠시 후 다시 시도하세요.');
  }
}

async function fetchAll() {
  const cfg = read('config.json');
  if (!cfg?.appPath || !cfg.views?.length) throw new Fail('SETUP_REQUIRED', '최초 설정이 필요합니다.', SETUP);
  const blocked = () => {
    if (fs.existsSync(file('LOGIN_FAILED')))
      throw new Fail('LOGIN_BLOCKED', '이전 로그인 실패로 중단된 상태입니다. 계정 잠금을 막기 위해 다시 시도하지 않습니다.', SETUP);
  };
  blocked();
  const unlock = await lock();
  let ctx;
  try {
    blocked();
    const cached = fresh();
    if (cached) return cached;
    ctx = await openBrowser(true);
    await login(ctx, cfg);
    const page = await findAppPage(ctx, cfg.appPath);
    if (!page) {
      fs.writeFileSync(file('LOGIN_FAILED'), new Date().toISOString());
      throw new Fail('LOGIN_FAILED', '로그인하지 못했습니다. 비밀번호, 추가 인증, 중복 로그인 안내를 확인하세요.', SETUP);
    }
    const views = [];
    for (const v of cfg.views) views.push(await readView(page, v));
    const bad = views.filter(v => !v.ok).map(v => v.name);
    const result = {
      ok: !bad.length, at: new Date().toISOString(), cached: false, views,
      notRegistered: VIEWS.filter(n => !cfg.views.some(v => v.name === n)),
      ...(bad.length && { code: 'VIEW_NOT_FOUND', message: `목록 화면을 찾지 못했습니다: ${bad.join(', ')}`, action: SETUP }),
    };
    write('latest.json', result);
    return result;
  } finally {
    await ctx?.close().catch(() => {});
    unlock();
  }
}

async function setup(rl) {
  const old = read('config.json') ?? {};
  const ask = async (label, now) => (await rl.question(now ? `${label} [${now}] (그대로 쓰려면 Enter): ` : `${label}: `)).trim() || now;
  const cfg = { ...old };
  cfg.companyCode = await ask('회사코드', old.companyCode);
  cfg.userId = await ask('아이디', old.userId);
  if (!cfg.companyCode || !cfg.userId) throw new Fail('INPUT', '회사코드와 아이디가 필요합니다.');
  write('config.json', cfg);

  const has = spawnSync(SECURITY, ['find-generic-password', '-s', SERVICE, '-a', account(cfg)], { stdio: 'ignore' }).status === 0;
  if (!has || /^y$/i.test(await ask('키체인의 비밀번호를 바꿀까요? (y/N)', ''))) {
    rl.pause();
    console.log('이카운트 비밀번호를 입력하세요. 화면에 표시되지 않고 키체인에만 저장됩니다.');
    const r = spawnSync(SECURITY, ['add-generic-password', '-U', '-s', SERVICE, '-a', account(cfg), '-w'], { stdio: 'inherit' });
    rl.resume();
    if (r.status !== 0) throw new Fail('KEYCHAIN', '키체인에 저장하지 못했습니다.');
  }
  if (old.companyCode && account(old) !== account(cfg))
    spawnSync(SECURITY, ['delete-generic-password', '-s', SERVICE, '-a', account(old)], { stdio: 'ignore' });

  console.log('\n필요한 패키지와 브라우저를 확인합니다.');
  if (!fs.existsSync(path.join(root, 'node_modules', 'playwright')) &&
    spawnSync('npm', ['ci', '--omit=dev', '--ignore-scripts'], { cwd: root, stdio: 'inherit' }).status !== 0)
    throw new Fail('DEPENDENCY', 'Playwright 패키지를 설치하지 못했습니다.');
  if (spawnSync(process.execPath, [path.join(root, 'node_modules', 'playwright', 'cli.js'), 'install', 'chromium'], { stdio: 'inherit' }).status !== 0)
    throw new Fail('DEPENDENCY', 'Playwright 브라우저를 설치하지 못했습니다.');

  fs.rmSync(file('LOGIN_FAILED'), { force: true });
  fs.rmSync(file('latest.json'), { force: true });
  const unlock = await lock();
  let ctx;
  try {
    ctx = await openBrowser(false);
    await login(ctx, cfg);
    console.log('\n브라우저에 추가 인증이나 안내가 나오면 직접 처리하세요.');
    const views = [];
    for (const name of VIEWS) {
      console.log(`\n[${name}] 목록 화면을 브라우저에서 여세요.`);
      for (;;) {
        const title = (await rl.question('그 화면에만 보이는 제목을 똑같이 입력하세요. (건너뛰려면 Enter): ')).trim();
        if (!title) break;
        let hit;
        for (const p of ctx.pages()) if (!hit && p.url().startsWith('http') && isEcount(p.url()) && await findTitle(p, title)) hit = p;
        if (!hit) { console.log('이카운트 화면에서 그 제목을 찾지 못했습니다. 다시 입력하세요.'); continue; }
        const u = new URL(hit.url());
        if (!u.hash) throw new Fail('NO_HASH', '이 화면은 저장한 위치로 다시 열 수 없는 형식입니다. 스크립트 수정이 필요합니다.');
        if (views.length && u.pathname !== cfg.appPath) throw new Fail('APP_PATH', '두 목록 화면의 주소 형식이 다릅니다. 스크립트 수정이 필요합니다.');
        cfg.appPath = u.pathname;
        views.push({ name, title, hash: u.hash }); // 세션 값이 든 쿼리는 저장하지 않습니다.
        break;
      }
    }
    if (!views.length) throw new Fail('INPUT', '지정한 목록 화면이 없습니다.');
    cfg.views = views;
    write('config.json', cfg);
  } finally {
    await ctx?.close().catch(() => {});
    unlock();
  }
  console.log('\n설정한 화면을 시험 조회합니다.');
  const r = await fetchAll();
  for (const v of r.views) console.log(`- ${v.name}: ${v.ok ? `표에서 ${v.rows.length}행 읽음 (제목 행 포함)` : '화면을 찾지 못함'}`);
  if (!r.ok) throw new Fail(r.code, r.message);
  console.log('설정을 마쳤습니다.');
}

async function uninstall(rl) {
  if (!/^y$/i.test((await rl.question('이카운트 비밀번호(키체인), 설정, 조회 결과, 로그인 세션을 지울까요? (y/N): ')).trim()))
    return console.log('취소했습니다.');
  for (let i = 0; i < 20 && spawnSync(SECURITY, ['delete-generic-password', '-s', SERVICE], { stdio: 'ignore' }).status === 0; i++);
  if (spawnSync(SECURITY, ['find-generic-password', '-s', SERVICE], { stdio: 'ignore' }).status === 0)
    throw new Fail('KEYCHAIN', `키체인 항목을 지우지 못했습니다. 키체인 접근 앱에서 ${SERVICE} 항목을 지우세요.`);
  for (const n of ['config.json', 'latest.json', 'LOGIN_FAILED', 'profile', 'lock']) fs.rmSync(file(n), { recursive: true, force: true });
  console.log('지웠습니다. 이제 플러그인을 제거하세요: claude plugin uninstall ecount-approval@han-plugins');
}

const interactive = command === 'setup' || command === 'uninstall';
let rl;
try {
  if (process.platform !== 'darwin') throw new Fail('UNSUPPORTED_OS', '맥에서만 사용할 수 있습니다.');
  if (!path.isAbsolute(data) || !['fetch', 'setup', 'uninstall'].includes(command)) throw new Fail('USAGE', '사용법: node ecount.mjs fetch|setup|uninstall --data <절대 경로>');
  fs.mkdirSync(data, { recursive: true });
  fs.chmodSync(data, 0o700);
  if (interactive) {
    if (!process.stdin.isTTY) throw new Fail('TTY', '터미널에서 직접 실행하세요.');
    rl = createInterface({ input: process.stdin, output: process.stdout });
    await (command === 'setup' ? setup(rl) : uninstall(rl));
  } else {
    const timer = setTimeout(() => {
      fs.rmSync(file('lock'), { recursive: true, force: true });
      print({ ok: false, code: 'TIMEOUT', message: '제한 시간 안에 조회하지 못했습니다.', action: '잠시 후 다시 시도하세요.' });
      process.exit(0);
    }, LIMIT_MS);
    let result;
    try { result = await fetchAll(); } finally { clearTimeout(timer); }
    print(result);
  }
} catch (e) {
  const out = e instanceof Fail
    ? { ok: false, code: e.code, message: e.message, action: e.action }
    : { ok: false, code: 'ERROR', message: clean(e.message), action: '' };
  // 조회 실패도 스킬이 읽을 수 있도록 정상 종료합니다.
  if (interactive) { console.error(`실패: ${out.message}`); process.exitCode = 1; } else print(out);
} finally {
  rl?.close();
}
