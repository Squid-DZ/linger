import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const appJsonPath = fileURLToPath(new URL('../apps/mobile/app.json', import.meta.url));
const packageJsonPath = fileURLToPath(new URL('../apps/mobile/package.json', import.meta.url));

const appConfig = JSON.parse(readFileSync(appJsonPath, 'utf8'));
const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
const expo = appConfig.expo;
const errors = [];

if (expo?.name !== 'Linger') {
  errors.push('应用名称必须为 Linger');
}

if (expo?.slug !== 'linger' || expo?.scheme !== 'linger') {
  errors.push('slug 与 scheme 必须为 linger');
}

if (expo?.android?.package !== 'com.squiddz.linger') {
  errors.push('Android 应用标识必须为 com.squiddz.linger');
}

if (expo?.ios?.bundleIdentifier !== 'com.squiddz.linger') {
  errors.push('iOS 应用标识必须为 com.squiddz.linger');
}

const platforms = [...(expo?.platforms ?? [])].sort();
if (platforms.join(',') !== 'android,ios') {
  errors.push('平台必须且只能包含 android 与 ios');
}

if (packageJson.dependencies?.expo !== '58.1.2') {
  errors.push('Expo 版本必须固定为 58.1.2');
}

if (errors.length > 0) {
  console.error(`移动端配置无效：\n- ${errors.join('\n- ')}`);
  process.exitCode = 1;
} else {
  console.log('移动端配置检查通过：Linger / Android + iOS');
}
