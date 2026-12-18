import { existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

if (process.platform === 'win32') {
  const source = fileURLToPath(new URL('./ComputerUse.cs', import.meta.url));
  const output = fileURLToPath(new URL('./desktop-use.exe', import.meta.url));
  if (!existsSync(output) || statSync(output).mtimeMs < statSync(source).mtimeMs) {
    const framework = ['Framework64', 'Framework'].map(name => path.join(
      process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', name, 'v4.0.30319',
    )).find(folder => existsSync(path.join(folder, 'csc.exe')));
    if (!framework) throw new Error('The .NET Framework compiler is unavailable.');
    const result = spawnSync(path.join(framework, 'csc.exe'), [
      '/nologo', '/optimize+', '/target:exe', '/platform:anycpu', '/out:' + output,
      ...['System.Core.dll', 'System.Drawing.dll', 'System.Web.Extensions.dll', 'WPF\\UIAutomationClient.dll', 'WPF\\UIAutomationTypes.dll', 'WPF\\WindowsBase.dll'].map(name => '/reference:' + path.join(framework, name)),
      source,
    ], { stdio: 'inherit', windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
    console.log('Built the Windows Desktop Use helper.');
  }
}
