import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ProjectContext } from '../project/ProjectContext.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export const SAMPLE_ROOT = path.join(here, 'fixtures', 'sample');

/** A non-watching context over the bundled sample fixture. */
export function sampleContext(): ProjectContext {
  return new ProjectContext(SAMPLE_ROOT, { watch: false });
}
