/* 3.1.66 基线的统一取用入口（verify / equiv / split / 测试共用）
 *
 * 基线是 49524 行 / 3.4MB 的单闭包脚本，不入库（.gitignore 排除 tools/reference/），
 * 所以任何脚本都不能假设它一定在磁盘上。解析顺序：
 *
 *   1) 显式传入的路径（命令行参数）
 *   2) tools/reference/cardwriter.3.1.66.js（本地缓存 / 上次取回）
 *   3) git show origin/main:src/v329/cardwriter.js
 *   4) git show main:src/v329/cardwriter.js
 *   5) git fetch --depth=1 origin main → git show FETCH_HEAD:src/v329/cardwriter.js
 *      （单分支 / 浅 clone、CI 里没有 main 引用时靠这一步按需抓历史）
 *   取到后回写 tools/reference/，后续脚本直接读文件。
 *
 * 3~5 都失败才抛「基线缺失」，提示先 git fetch origin main。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';

export const BASELINE_PATH = 'tools/reference/cardwriter.3.1.66.js';

function gitShow(ref) {
  try {
    return execSync(`git show ${ref}:src/v329/cardwriter.js`, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (_) {
    return null;
  }
}

/**
 * @param {string|null} argPath 显式基线路径（命令行参数）
 * @returns {Promise<{src: string, from: string}>}
 */
export async function loadBaseline(argPath = null) {
  if (argPath) return { src: await readFile(argPath, 'utf8'), from: argPath };

  try {
    return { src: await readFile(BASELINE_PATH, 'utf8'), from: BASELINE_PATH };
  } catch (_) { /* 继续向 git 要 */ }

  let src = gitShow('origin/main');
  let from = 'git show origin/main:src/v329/cardwriter.js';
  if (!src) {
    src = gitShow('main');
    from = 'git show main:src/v329/cardwriter.js';
  }
  if (!src) {
    try {
      execSync('git fetch --depth=1 origin main', { stdio: ['ignore', 'ignore', 'ignore'], timeout: 180000 });
    } catch (_) { /* 网络不可用时走下面报错 */ }
    src = gitShow('FETCH_HEAD');
    from = 'git fetch --depth=1 origin main → git show FETCH_HEAD:src/v329/cardwriter.js';
  }
  if (!src) {
    throw new Error(
      `基线缺失：${BASELINE_PATH} 不在磁盘、git 里也取不到 main:src/v329/cardwriter.js。` +
      '请先联网执行 git fetch origin main，或手动把 3.1.66 单文件放到该路径。',
    );
  }

  await mkdir(path.dirname(BASELINE_PATH), { recursive: true });
  await writeFile(BASELINE_PATH, src, 'utf8');
  return { src, from: `${BASELINE_PATH} ← ${from}` };
}
