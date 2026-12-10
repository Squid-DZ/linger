import { spawnSync } from 'node:child_process';
import process from 'node:process';

function fail(message) {
  console.error(`工具链检查失败：${message}`);
  process.exitCode = 1;
}

const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] ?? '', 10);
if (nodeMajor !== 26) {
  fail(`需要 Node.js 26，当前为 ${process.versions.node}`);
} else {
  console.log(`Node.js ${process.versions.node} 已就绪`);
}

const pnpmCommand = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const pnpmExecPath = process.env.npm_execpath;
const pnpm = spawnSync(pnpmExecPath || pnpmCommand, ['--version'], {
  encoding: 'utf8',
  shell: !pnpmExecPath && process.platform === 'win32',
});
if (pnpm.status !== 0) {
  fail('找不到 pnpm');
} else {
  const pnpmMajor = Number.parseInt(pnpm.stdout.trim().split('.')[0] ?? '', 10);
  if (pnpmMajor !== 12) {
    fail(`需要 pnpm 12，当前为 ${pnpm.stdout.trim()}`);
  } else {
    console.log(`pnpm ${pnpm.stdout.trim()} 已就绪`);
  }
}

const java = spawnSync('java', ['-version'], { encoding: 'utf8' });
const javaOutput = `${java.stdout ?? ''}\n${java.stderr ?? ''}`;
const javaMajor = Number.parseInt(javaOutput.match(/version "(\d+)/)?.[1] ?? '', 10);
if (java.status !== 0 || javaMajor !== 17) {
  fail(`需要 JDK 17，当前输出：${javaOutput.trim() || '未找到 Java'}`);
} else {
  console.log('JDK 17 已就绪');
}

const androidHome = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
if (!androidHome) {
  console.log('Android SDK：未配置，跳过本地设备环境检查');
}
