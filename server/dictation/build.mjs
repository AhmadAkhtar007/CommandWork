import { existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform === 'win32') {
  const source = fileURLToPath(new URL('./windows.cs', import.meta.url));
  const output = fileURLToPath(new URL('./dictation.exe', import.meta.url));
  if (!existsSync(output) || statSync(output).mtimeMs < statSync(source).mtimeMs) {
    const root = process.env.SystemRoot || 'C:\\Windows';
    const framework = ['Framework64', 'Framework'].map(name => join(root, 'Microsoft.NET', name, 'v4.0.30319'))
      .find(folder => existsSync(join(folder, 'csc.exe')));
    if (!framework) throw new Error('Windows dictation requires the .NET Framework compiler.');
    const metadata = join(root, 'System32', 'WinMetadata');
    const references = [
      ...['System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Runtime.InteropServices.WindowsRuntime.dll', 'System.Threading.Tasks.dll'].map(name => join(framework, name)),
      ...['Windows.Foundation.winmd', 'Windows.Globalization.winmd', 'Windows.Media.winmd'].map(name => join(metadata, name)),
    ].filter(existsSync);
    const result = spawnSync(join(framework, 'csc.exe'), [
      '/nologo', '/optimize+', '/target:exe', '/platform:anycpu', '/out:' + output,
      ...references.map(name => '/reference:' + name), source,
    ], { stdio: 'inherit', windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
