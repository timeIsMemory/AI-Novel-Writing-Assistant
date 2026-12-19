const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const script = path.resolve(__dirname, '../ai-task.cjs');

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-task-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  env.GIT_CONFIG_NOSYSTEM = '1';
  env.GIT_CONFIG_GLOBAL = path.join(cwd, 'no-global-config');
  const opts = { cwd, env, encoding: 'utf8', windowsHide: true };
  const git = (...args) => execFileSync('git', args, opts).trim();
  function run(code, ...args) {
    const result = spawnSync(process.execPath, [script, ...args], opts);
    assert.equal(result.status, code, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  }
  const write = (file, text) => fs.writeFileSync(path.resolve(cwd, file), text);
  git('init', '-q', '-b', 'beta');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  git('commit', '-qm', 'baseline', '--allow-empty');
  git('update-ref', 'refs/remotes/origin/beta', 'HEAD');
  git('switch', '-qc', 'feat/chapter');
  const init = (...args) => run(0, 'init', ...args).match(/^任务卡：(.+)$/m)[1].trim();
  function fill(card) {
    const template = fs.readFileSync(card, 'utf8');
    write(card, template.replace(/^(## .+)$/gm, '$1\n本次任务的记录').replace('验证提交：', '验证提交：' + git('rev-parse', 'HEAD')));
  }
  return { git, run, init, write, fill };
}

test('任务卡按分支隔离，不覆盖已有记录，不进入工作区或修改暂存区', t => {
  const { git, run, init, write } = fixture(t);
  write('staged.txt', 'stage');
  git('add', 'staged.txt');
  write('staged.txt', 'modified');
  write('未跟踪.txt', 'private');
  const before = git('status', '--porcelain');
  const card = init();
  fs.appendFileSync(card, '本分支的交接');
  assert.match(run(1, 'init'), /已存在/);
  const status = run(0);
  assert.match(status, /本分支的交接/);
  assert.match(status, /AM staged.txt/);
  assert.match(status, /未跟踪.txt/);
  assert.equal(git('status', '--porcelain'), before);
  git('switch', '-qc', 'feat/other');
  assert.doesNotMatch(run(0), /本分支的交接/);
  assert.notEqual(init(), card);
});

test('拒绝未知基线、无远程引用、主线及分离 HEAD，不自动切换或拉取', t => {
  const { git, run } = fixture(t);
  assert.match(run(1, 'init', '--help'), /基线/);
  assert.match(run(1, 'init', 'upstream/beta'), /upstream\/beta/);
  git('switch', '-q', 'beta');
  assert.match(run(1, 'init'), /专用分支/);
  git('switch', '-q', '--detach');
  assert.match(run(1, 'init'), /HEAD/);
  assert.equal(git('branch', '--show-current'), '');
});

test('交付检查拒绝空卡、空差异、未提交文件、过期证据，按明确目标检查完整提交范围', t => {
  const { git, run, init, write, fill } = fixture(t);
  assert.match(run(1, 'check'), /任务卡/);
  git('update-ref', 'refs/remotes/upstream/beta', 'HEAD');
  const card = init('upstream/beta');
  assert.match(run(1, 'check'), /验收/);
  fill(card);
  assert.match(run(1, 'check'), /差异/);
  write('change.txt', 'ok\n');
  assert.match(run(1, 'check'), /工作区/);
  git('add', 'change.txt');
  assert.match(run(1, 'check'), /工作区/);
  git('commit', '-qm', '优化：首次提交');
  git('update-ref', 'refs/remotes/origin/beta', 'HEAD');
  assert.match(run(1, 'check'), /验证提交/);
  write(card, fs.readFileSync(card, 'utf8').replace(/^验证提交：.*$/m, '验证提交：' + git('rev-parse', 'HEAD')));
  const result = run(0, 'check');
  assert.match(result, /upstream\/beta/);
  assert.match(result, /首次提交/);
  assert.match(result, /change.txt/);
  assert.match(result, /不代表.*测试/);
});

test('最终提交干净也不能掩盖更早提交留下的空白错误', t => {
  const { git, run, init, write, fill } = fixture(t);
  const card = init();
  write('bad.txt', 'bad  \n');
  git('add', 'bad.txt');
  git('commit', '-qm', '新增：错误示例');
  git('commit', '-qm', '优化：另一个提交', '--allow-empty');
  fill(card);
  assert.match(run(1, 'check'), /bad.txt:1/);
});
