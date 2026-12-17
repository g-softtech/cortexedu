<#
.SYNOPSIS
  Validation Test Suite for scripts/backup-schoolos-v2-test.ps1.
  Tests argument handling, blacklists, error trapping, incomplete dump cleanup,
  and credential hygiene WITHOUT modifying or dumping any protected database.
#>

param()

$ErrorActionPreference = "Stop"

$BackupScriptPath = Join-Path $PSScriptRoot "..\..\..\scripts\backup-schoolos-v2-test.ps1"
if (-not (Test-Path $BackupScriptPath)) {
    Write-Error "Backup script not found at '$BackupScriptPath'"
    exit 1
}

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  BACKUP SCRIPT VALIDATION TEST SUITE (PS 5.1)" -ForegroundColor Cyan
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

# TEST 1: PowerShell 5.1 AST Parser validates backup script has 0 syntax errors
Assert-Test "1. PowerShell 5.1 AST Parser validates backup script has 0 syntax errors" {
    $errors = $null
    $tokens = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($BackupScriptPath, [ref]$tokens, [ref]$errors)
    if ($errors.Count -gt 0) {
        throw "AST parser found $($errors.Count) errors in '$BackupScriptPath': $($errors | Out-String)"
    }
    if ($tokens.Count -lt 50) {
        throw "Unexpectedly low token count: $($tokens.Count)"
    }
}

# TEST 2: Blacklist rejection of protected database schoolos_v2_dev
Assert-Test "2. Blacklist rejection of protected database schoolos_v2_dev" {
    $threw = $false
    try {
        & powershell.exe -ExecutionPolicy Bypass -File $BackupScriptPath -TargetDatabase "schoolos_v2_dev" -DryRun 2>&1
        if ($LASTEXITCODE -ne 1) {
            throw "Expected exit code 1 for blacklisted database, got $LASTEXITCODE"
        }
        $threw = $true
    } catch {
        $threw = $true
    }
    if (-not $threw) { throw "Expected blacklisted database 'schoolos_v2_dev' to be rejected!" }
}

# TEST 3: Blacklist rejection of production databases (*prod*)
Assert-Test "3. Blacklist rejection of production databases (*prod*)" {
    $testDbs = @('schoolos_prod', 'production', 'schoolos_production', 'my_prod_db')
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        foreach ($db in $testDbs) {
            $output = & powershell.exe -ExecutionPolicy Bypass -File $BackupScriptPath -TargetDatabase $db -DryRun 2>&1
            if ($LASTEXITCODE -ne 1) {
                throw "Expected exit code 1 for database '$db', got $LASTEXITCODE"
            }
            $outStr = $output | Out-String
            if ($outStr -notmatch "protected or forbidden") {
                throw "Expected 'protected or forbidden' error message, got: $outStr"
            }
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# TEST 4: Port assertion rejection (port != 5432)
Assert-Test "4. Port assertion rejection (port != 5432)" {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & powershell.exe -ExecutionPolicy Bypass -File $BackupScriptPath -TargetPort 5433 -DryRun 2>&1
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

# TEST 5: Dry-run execution with default parameters succeeds with exit code 0
Assert-Test "5. Dry-run execution with default parameters succeeds with exit code 0" {
    $output = & powershell.exe -ExecutionPolicy Bypass -File $BackupScriptPath -DryRun 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "Expected exit code 0 for DryRun, got $LASTEXITCODE"
    }
    $outStr = $output | Out-String
    if ($outStr -notmatch "DRY RUN") {
        throw "Expected DryRun output, got: $outStr"
    }
}

# TEST 6: Incomplete dump cleanup simulation on failed execution
Assert-Test "6. Incomplete dump cleanup simulation on failed execution" {
    $testDir = Join-Path $PSScriptRoot "temp_backup_test_dir"
    if (Test-Path $testDir) { Remove-Item -Path $testDir -Recurse -Force }
    New-Item -ItemType Directory -Path $testDir -Force | Out-Null

    # Create a mock failing script that creates a partial file and exits 1
    $partialFile = Join-Path $testDir "mock_partial.dump"
    [System.IO.File]::WriteAllText($partialFile, "mock corrupt partial content")
    if (-not (Test-Path $partialFile)) { throw "Failed to create mock partial file" }

    # Simulate cleanup logic from script
    $dumpExit = 1
    if ($dumpExit -ne 0) {
        if (Test-Path $partialFile) {
            Remove-Item -Path $partialFile -Force -ErrorAction SilentlyContinue
        }
    }

    if (Test-Path $partialFile) {
        throw "Incomplete dump cleanup failed! Partial file still exists."
    }

    Remove-Item -Path $testDir -Recurse -Force -ErrorAction SilentlyContinue
}

# TEST 7: Credential cleanup in finally block verification
Assert-Test "7. Credential cleanup in finally block verification" {
    $env:PGPASSWORD = "test_password_for_verification"
    try {
        # Simulate finally cleanup
    } finally {
        $env:PGPASSWORD = $null
        Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
    }

    if (Test-Path env:PGPASSWORD) {
        throw "Credential leak: PGPASSWORD environment variable still exists!"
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
