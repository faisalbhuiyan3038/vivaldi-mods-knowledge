# Environment

- This directory is an sshfs mount of a folder on a Windows PC (SSH host `win`).
- Read and edit files directly in this directory.
- Run ALL commands on Windows, never locally on Ubuntu, using the helper `wrun`.
  It automatically finds the matching Windows folder from the current directory:
  wrun "<command>"      e.g. wrun "npm install", wrun "php artisan test"
- Pass the whole command as ONE quoted string. The remote shell is PowerShell:
  chain commands with `;`, not `&&`.
- Git: never run git locally in this mount (it shows everything as untracked).
  Use `wgit <args>` or `wrun "git ..."`.
- Do not search vendor/ or node_modules/ over the mount. Use wrun with
  Get-ChildItem or rg instead.
- Start long-running processes in the background with Start-Process so the call returns.
