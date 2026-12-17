$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:HUSKY = '0'
function Invoke-Step([scriptblock]$Command) {
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "Command failed: $LASTEXITCODE" }
}
Invoke-Step { node --version }
Invoke-Step { corepack pnpm --version }
Invoke-Step { corepack pnpm install --frozen-lockfile }
Invoke-Step { corepack pnpm type-check }
Invoke-Step { corepack pnpm test:sb }
Invoke-Step { python test/package-static-test.py }
Invoke-Step { python test/release-engineering-test.py }
Invoke-Step { corepack pnpm exec eslint . }
Invoke-Step { corepack pnpm build }
Invoke-Step { python scripts/release-inventory.py }
Invoke-Step { python scripts/package-static.py }
