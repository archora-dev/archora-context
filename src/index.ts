import { parseArgv, HELP_TEXT } from './argv.js';
import { startStdioServer } from './server.js';
import { startHttpServer } from './http.js';
import { runInit } from './install/init.js';
import { runLicense } from './license/cli.js';
import { runBaseline } from './baseline.js';

async function main(): Promise<void> {
  const parsed = parseArgv(process.argv.slice(2));

  if (parsed.help) {
    process.stdout.write(HELP_TEXT);
    return;
  }

  if (parsed.command === 'init') {
    await runInit({
      root: parsed.root,
      pinRoot: parsed.rootProvided,
      ...(parsed.agent ? { agent: parsed.agent } : {}),
    });
    return;
  }

  if (parsed.command === 'license') {
    if (!parsed.licenseAction) {
      process.stderr.write('Usage: archora-context license <activate|status|deactivate>\n');
      process.exitCode = 1;
      return;
    }
    await runLicense({
      action: parsed.licenseAction,
      ...(parsed.licenseKey ? { key: parsed.licenseKey } : {}),
    });
    return;
  }

  if (parsed.command === 'baseline') {
    await runBaseline({ root: parsed.root, ...(parsed.baselineOut ? { out: parsed.baselineOut } : {}) });
    return;
  }

  if (parsed.transport === 'http') {
    await startHttpServer({
      root: parsed.root,
      watch: parsed.watch,
      port: parsed.port,
      ...(parsed.host ? { host: parsed.host } : {}),
    });
    return;
  }

  // stdio transport owns stdout; status goes to stderr only.
  process.stderr.write(`archora-context: analyzing ${parsed.root} (watch: ${parsed.watch})\n`);
  await startStdioServer({ root: parsed.root, watch: parsed.watch });
}

main().catch((err: unknown) => {
  process.stderr.write(`archora-context: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
