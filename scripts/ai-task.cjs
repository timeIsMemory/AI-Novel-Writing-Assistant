// Fork-local handoff. Only init writes a file; Git operations are local reads.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const bases = ['origin/beta', 'upstream/beta', 'origin/main', 'upstream/main'];
const sections = ['需求与非目标', '入口、依赖方向与影响范围', '验收条件（正常、异常、相邻路径）', '验证命令与结果', '未覆盖项、风险与下一步'];

function git(...args) {
  const result = spawnSync('git', ['--no-optional-locks', '-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error((result.stderr || result.stdout).trim() || 'Git 检查失败：' + args.join(' '));
  return result.stdout.trimEnd();
}

function resolveBase(base) {
  if (!bases.includes(base)) throw new Error('基线仅支持：' + bases.join('、'));
  const ref = 'refs/remotes/' + base;
  if (!git('branch', '-r', '--list', base)) throw new Error('缺少基线 ' + base + '，请核对远程并先 fetch。');
  return git('rev-parse', '--verify', ref + '^{commit}');
}

function createCard(file, branch, base) {
  const target = resolveBase(base);
  git('merge-base', target, 'HEAD');
  const text = [
    '# ' + branch, '目标基线：' + base, '验证提交：', '',
    ...sections.flatMap(title => ['## ' + title, '', '']),
  ].join('\n');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { flag: 'wx' });
}

function checkCard(text, head) {
  const parts = text.split(/^## /m);
  const missing = sections.filter(title => !parts.some(p => p.startsWith(title + '\n') && p.slice(title.length).trim()));
  if (missing.length) throw new Error('请补充任务卡：' + missing.join('、'));
  if (!parts[0].split('\n').includes('验证提交：' + head)) {
    throw new Error('验证提交与 HEAD 不一致。核实本次验证覆盖的改动后再记录完整提交号。');
  }
}

function main([command = 'status', base, ...extra]) {
  if (!['init', 'status', 'check'].includes(command) || (command !== 'init' && base) || extra.length) {
    throw new Error('用法：pnpm ai:task [status | init [origin/beta 等目标基线] | check]');
  }
  const branch = git('branch', '--show-current');
  const head = git('rev-parse', 'HEAD');
  const dirty = git('status', '--porcelain=v1', '--untracked-files=all');
  console.log('当前分支：' + (branch || 'detached HEAD') + '\nHEAD：' + head);
  console.log('工作区（暂存/未暂存/未跟踪）：\n' + (dirty || '干净'));
  if (!branch || ['main', 'beta', 'desktop-dev'].includes(branch)) {
    if (command === 'status') return;
    throw new Error('请在专用分支操作，不要使用主线或分离的 HEAD。');
  }

  const file = path.join(git('rev-parse', '--absolute-git-dir'), 'ai-tasks', 'task-' + encodeURIComponent(branch) + '.md');
  console.log('任务卡：' + file);
  if (command === 'init') {
    if (fs.existsSync(file)) throw new Error('任务卡已存在，请直接编辑，不能覆盖。');
    createCard(file, branch, base || 'origin/beta');
  }
  if (!fs.existsSync(file)) {
    if (command === 'check') throw new Error('缺少任务卡。');
    console.log('未建卡。确认目标后运行 pnpm ai:task init [目标基线]。');
    return;
  }
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  if (!text.startsWith('# ' + branch + '\n')) throw new Error('任务卡分支不匹配，请检查文件。');
  console.log(text);
  const target = resolveBase(text.match(/^目标基线：(.+)$/m)?.[1]);
  const range = target + '...' + head;
  console.log('本地目标快照：' + target + '（未联网，交付前请 fetch）');
  console.log('待合入提交：\n' + (git('log', '--oneline', target + '..' + head) || '无'));
  const files = git('diff', '--name-status', range);
  console.log('已提交的 PR 差异：\n' + (files || '无'));
  if (command !== 'check') return;

  if (dirty) throw new Error('工作区有未提交内容，请核对归属，不要自动清场。');
  checkCard(text, head);
  if (!files) throw new Error('相对目标没有可交付的差异。');
  git('diff', '--check', range);
  console.log('任务卡与 Git 范围检查通过，不代表测试已通过或已获推送授权。');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
