/**
 * Read a workspace-relative text file, or null when it is not there.
 *
 * The generator's chart loader and its build checks both read files from the
 * repository root; the root and the missing-file rule live here once.
 */
import { readFile } from 'node:fs/promises';

export const ROOT = new URL('..', import.meta.url);

export const readIfExists = async (path) => {
  try {
    return await readFile(new URL(path, ROOT), 'utf8');
  } catch {
    return null;
  }
};
