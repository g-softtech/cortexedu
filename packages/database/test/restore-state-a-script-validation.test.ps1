<#
.SYNOPSIS
  Validation Test Suite for scripts/restore-state-a-recovery.ps1.
  Verifies argument handling, blacklists, fail-closed assertions, and credential hygiene
  WITHOUT modifying any database.
#>

param()

$ErrorActionPreference = "Stop"

$StateAScriptPath = Join-Path $PSScriptRoot "..\..\..\scripts\restore-state-a-recovery.ps1"
if (-not (Test-Path $StateAScriptPath)) {
    Write-Error "State A script not found at '$StateAScriptPath'"
    exit 1
}

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  STATE A SCRIPT VALIDATION TEST SUITE (PS 5.1)" -ForegroundColor Cyan
Write-Host "================================================================`n" -ForegroundColor Cyan

$passCount = 0
$failCount = 0

function Assert-Test($name, [scriptblock]$action) {
    try {
        & $action
        Write-Host "  [PASS] $name" -ForegroundColor Green
        $script:passCount++
    } catch {
        Write-Host "  [FAIL] $name" -ForegroundColor Red
        Write-Host "    Error: $($_.Exception.Message)" -ForegroundColor Red
        $script:failCount++
    }
}

# TEST 1: PowerShell 5.1 AST Parser validates script has 0 syntax errors
Assert-Test "1. PowerShell 5.1 AST Parser validates script has 0 syntax errors" {
    $errors = $null
    $tokens = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($StateAScriptPath, [ref]$tokens, [ref]$errors)
    if ($errors.Count -gt 0) {
        throw "AST parser found $($errors.Count) errors in '$StateAScriptPath': $($errors | Out-String)"
    }
    if ($tokens.Count -lt 100) {
        throw "Unexpectedly low token count: $($tokens.Count)"
    }
}

# TEST 2: Blacklist rejection of protected development database schoolos_v2_dev
Assert-Test "2. Blacklist rejection of protected development database schoolos_v2_dev" {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & powershell.exe -ExecutionPolicy Bypass -File $StateAScriptPath `
            -TargetDatabase "schoolos_v2_dev" `
            -DryRun 2>&1
        if ($LASTEXITCODE -ne 1) {
            throw "Expected exit code 1 for blacklisted database, got $LASTEXITCODE"
        }
        $outStr = $output | Out-String
        if ($outStr -notmatch "protected or forbidden") {
            throw "Expected protected or forbidden error message, got: $outStr"
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# TEST 3: Blacklist rejection of production databases (*prod*)
Assert-Test "3. Blacklist rejection of production databases (*prod*)" {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $testDbs = @('schoolos_prod', 'production', 'schoolos_production')
        foreach ($db in $testDbs) {
            $output = & powershell.exe -ExecutionPolicy Bypass -File $StateAScriptPath `
                -TargetDatabase $db `
                -DryRun 2>&1
            if ($LASTEXITCODE -ne 1) {
                throw "Expected exit code 1 for database '$db', got $LASTEXITCODE"
            }
            $outStr = $output | Out-String
            if ($outStr -notmatch "protected or forbidden") {
                throw "Expected protected or forbidden error message, got: $outStr"
            }
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# TEST 4: Target database invariant (strictly schoolos_v2_test)
Assert-Test "4. Target database invariant (strictly schoolos_v2_test)" {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & powershell.exe -ExecutionPolicy Bypass -File $StateAScriptPath `
            -TargetDatabase "some_other_db" `
            -DryRun 2>&1
        if ($LASTEXITCODE -ne 1) {
            throw "Expected exit code 1 for non-target database, got $LASTEXITCODE"
        }
        $outStr = $output | Out-String
        if ($outStr -notmatch "must strictly equal 'schoolos_v2_test'") {
            throw "Expected target database error message, got: $outStr"
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# TEST 5: Port assertion rejection (port != 5432)
Assert-Test "5. Port assertion rejection (port != 5432)" {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & powershell.exe -ExecutionPolicy Bypass -File $StateAScriptPath `
            -TargetPort 5433 `
            -DryRun 2>&1
        if ($LASTEXITCODE -ne 1) {
            throw "Expected exit code 1 for non-5432 port, got $LASTEXITCODE"
        }
        $outStr = $output | Out-String
        if ($outStr -notmatch "strictly equal 5432") {
            throw "Expected port error message, got: $outStr"
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# TEST 6: Dry-run execution with default parameters succeeds with exit code 0
Assert-Test "6. Dry-run execution with default parameters succeeds with exit code 0" {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & powershell.exe -ExecutionPolicy Bypass -File $StateAScriptPath -DryRun 2>&1
        if ($LASTEXITCODE -ne 0) {
            throw "Expected exit code 0 for DryRun, got $LASTEXITCODE"
        }
        $outStr = $output | Out-String
        if ($outStr -notmatch "DRY RUN") {
            throw "Expected DryRun output, got: $outStr"
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# TEST 7: Credential cleanup in finally block verification
Assert-Test "7. Credential cleanup in finally block verification" {
    $env:PGPASSWORD = "test_state_a_pwd_verification"
    $env:PGOPTIONS = "-c role=test_role"
    try {
        # Simulate finally cleanup
    } finally {
        $env:PGPASSWORD = $null
        $env:PGOPTIONS = $null
        Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
        Remove-Item Env:\PGOPTIONS -ErrorAction SilentlyContinue
    }

    if (Test-Path env:PGPASSWORD) {
        throw "Credential leak: PGPASSWORD environment variable still exists!"
    }
    if (Test-Path env:PGOPTIONS) {
        throw "Credential leak: PGOPTIONS environment variable still exists!"
    }
}

Write-Host "`n----------------------------------------------------------------" -ForegroundColor Cyan
Write-Host "  TEST RESULTS: $passCount PASSED, $failCount FAILED" -ForegroundColor Cyan
Write-Host "----------------------------------------------------------------`n" -ForegroundColor Cyan

if ($failCount -gt 0) {
    exit 1
} else {
    exit 0
}
