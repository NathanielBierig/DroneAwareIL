import { realpathSync } from 'node:fs';
import path from 'node:path';

/** Load Vite from the resolved checkout, so symlinked paths agree with it. */
export async function loadViteFromCanonicalRoot(
  root,
  loadVite = () => import('vite'),
) {
  process.chdir(realpathSync(path.resolve(root)));
  return loadVite();
}

/** Whether `modulePath` is the script Node was started with. */
export function isDirectInvocation(invokedPath, modulePath) {
  if (typeof invokedPath !== 'string' || invokedPath.length === 0) return false;
  if (typeof modulePath !== 'string' || modulePath.length === 0) return false;
  try {
    return (
      realpathSync(path.resolve(invokedPath)) ===
      realpathSync(path.resolve(modulePath))
    );
  } catch {
    return path.resolve(invokedPath) === path.resolve(modulePath);
  }
}
