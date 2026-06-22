import {
  activateLicenseKey,
  getStoredLicenseStatus,
  removeStoredLicense,
} from './gate.js';

export interface LicenseCommand {
  action: 'activate' | 'status' | 'deactivate';
  key?: string;
}

function describe(payload: { customer: string; plan: string; expiresAt: string } | null): string {
  if (!payload) return '';
  return `  customer: ${payload.customer}\n  plan: ${payload.plan}\n  expires: ${payload.expiresAt}\n`;
}

/** Handle `archora-context license <activate|status|deactivate>`. */
export async function runLicense(cmd: LicenseCommand): Promise<void> {
  switch (cmd.action) {
    case 'activate': {
      if (!cmd.key) {
        process.stderr.write('Usage: archora-context license activate <license-key>\n');
        process.exitCode = 1;
        return;
      }
      const validation = await activateLicenseKey(cmd.key);
      if (validation.status === 'active') {
        process.stdout.write(`License activated.\n${describe(validation.payload)}`);
      } else {
        process.stderr.write(`Activation failed: ${validation.message}\n`);
        process.exitCode = 1;
      }
      return;
    }
    case 'status': {
      const status = await getStoredLicenseStatus();
      process.stdout.write(`License status: ${status.status}\n${status.message}\n${describe(status.payload)}`);
      if (status.status !== 'active') process.exitCode = 1;
      return;
    }
    case 'deactivate': {
      await removeStoredLicense();
      process.stdout.write('License removed.\n');
      return;
    }
  }
}
