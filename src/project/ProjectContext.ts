import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import type { ScanResult } from '@archora/core/analyzer';
import type { CacheOutcome } from '@archora/core/cache';
import { scanProject } from './scan.js';
import { SessionLog } from './SessionLog.js';

export interface ProjectContextOptions {
  /** Watch the filesystem and mark the scan dirty on change. Default true. */
  watch?: boolean;
}

const IGNORED_DIRS = /(^|[/\\])(node_modules|\.git|dist|build|coverage|\.next|\.nuxt|\.turbo)([/\\]|$)/;

/**
 * Owns the project's `ScanResult`: runs the analyzer through the core disk
 * cache, keeps the result in memory, and (when watching) flips a dirty flag on
 * file changes so the next tool call recomputes — and only then. A second tool
 * call with no file changes returns the in-memory scan without touching disk.
 */
export class ProjectContext {
  readonly root: string;
  /** Audit trail of tool activity in this session (read by archora_session_log). */
  readonly log = new SessionLog();
  private readonly shouldWatch: boolean;

  private scan: ScanResult | null = null;
  private lastOutcome: CacheOutcome | null = null;
  private dirty = true;
  private inFlight: Promise<ScanResult> | null = null;
  private watcher: FSWatcher | null = null;

  constructor(root: string, options: ProjectContextOptions = {}) {
    this.root = path.resolve(root);
    this.shouldWatch = options.watch ?? true;
  }

  /** Begin watching the project tree. No-op when watching is disabled. */
  start(): void {
    if (!this.shouldWatch || this.watcher) return;
    this.watcher = chokidar.watch(this.root, {
      ignoreInitial: true,
      ignored: (entry: string) => IGNORED_DIRS.test(entry),
    });
    const markDirty = (): void => {
      this.dirty = true;
    };
    this.watcher.on('add', markDirty).on('change', markDirty).on('unlink', markDirty);
  }

  /**
   * Return the current scan, recomputing only when dirty. Concurrent callers
   * share a single in-flight analysis.
   */
  async getScan(): Promise<ScanResult> {
    if (this.scan && !this.dirty) return this.scan;
    if (this.inFlight) return this.inFlight;

    this.inFlight = this.runScan();
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  /** Outcome of the most recent analysis (cache hit / incremental / miss). */
  getLastOutcome(): CacheOutcome | null {
    return this.lastOutcome;
  }

  private async runScan(): Promise<ScanResult> {
    const { scan, outcome } = await scanProject(this.root);
    this.scan = scan;
    this.lastOutcome = outcome;
    this.dirty = false;
    return scan;
  }

  async close(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
  }
}
