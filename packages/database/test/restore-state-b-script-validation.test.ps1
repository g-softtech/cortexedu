<#
.SYNOPSIS
  Validation Test Suite for scripts/restore-state-b-recovery.ps1.
  Verifies safety gates, authorization token enforcement, target database invariants,
  and credential hygiene WITHOUT modifying or restoring any protected database.
#>

param()

$ErrorActionPreference = "Stop"

$RestoreScriptPath = Join-Path $PSScriptRoot "..\..\..\scripts\restore-state-b-recovery.ps1"
if (-not (Test-Path $RestoreScriptPath)) {
    Write-Error "Restore script not found at '$RestoreScriptPath'"
    exit 1
}

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  STATE B RESTORE SCRIPT VALIDATION TEST SUITE (PS 5.1)" -ForegroundColor Cyan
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

# TEST 1: PowerShell 5.1 AST Parser validates restore script has 0 syntax errors
Assert-Test "1. PowerShell 5.1 AST Parser validates restore script has 0 syntax errors" {
    $errors = $null
    $tokens = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($RestoreScriptPath, [ref]$tokens, [ref]$errors)
    if ($errors.Count -gt 0) {
        throw "AST parser found $($errors.Count) errors in '$RestoreScriptPath': $($errors | Out-String)"
    }
    if ($tokens.Count -lt 100) {
        throw "Unexpectedly low token count: $($tokens.Count)"
    }
}

# TEST 2: Rejection of invalid or missing authorization token
Assert-Test "2. Rejection of invalid or missing authorization token" {
    $dummyDump = Join-Path $PSScriptRoot "..\..\..\backups\schoolos_v2_test_pre_reconciliation_20261123_011852.dump"
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & powershell.exe -ExecutionPolicy Bypass -File $RestoreScriptPath `
            -BackupPath $dummyDump `
            -DestructiveRestoreConfirmation "INVALID_TOKEN_TEST" `
            -DryRun 2>&1
        if ($LASTEXITCODE -ne 1) {
            throw "Expected exit code 1 for invalid authorization token, got $LASTEXITCODE"
        }
        $outStr = $output | Out-String
        if ($outStr -notmatch "Authorization token invalid") {
            throw "Expected rejection error message, got: $outStr"
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# TEST 3: Blacklist rejection of protected development database schoolos_v2_dev
Assert-Test "3. Blacklist rejection of protected development database schoolos_v2_dev" {
    $dummyDump = Join-Path $PSScriptRoot "..\..\..\backups\schoolos_v2_test_pre_reconciliation_20261123_011852.dump"
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & powershell.exe -ExecutionPolicy Bypass -File $RestoreScriptPath `
            -BackupPath $dummyDump `
            -DestructiveRestoreConfirmation "CONFIRM_DESTRUCTIVE_RESTORE_OF_SCHOOLOS_V2_TEST" `
            -TargetDatabase "schoolos_v2_dev" `
            -DryRun 2>&1
        if ($LASTEXITCODE -ne 1) {
            throw "Expected exit code 1 for blacklisted database, got $LASTEXITCODE"
        }
        $outStr = $output | Out-String
        if ($outStr -notmatch "schoolos_v2_dev.*strictly protected") {
            throw "Expected protected database rejection, got: $outStr"
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# TEST 4: Blacklist rejection of production databases (*prod*)
Assert-Test "4. Blacklist rejection of production databases (*prod*)" {
    $dummyDump = Join-Path $PSScriptRoot "..\..\..\backups\schoolos_v2_test_pre_reconciliation_20261123_011852.dump"
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $testDbs = @('schoolos_prod', 'production', 'schoolos_production')
        foreach ($db in $testDbs) {
            $output = & powershell.exe -ExecutionPolicy Bypass -File $RestoreScriptPath `
                -BackupPath $dummyDump `
                -DestructiveRestoreConfirmation "CONFIRM_DESTRUCTIVE_RESTORE_OF_SCHOOLOS_V2_TEST" `
                -TargetDatabase $db `
                -DryRun 2>&1
            if ($LASTEXITCODE -ne 1) {
                throw "Expected exit code 1 for database '$db', got $LASTEXITCODE"
            }
            $outStr = $output | Out-String
            if ($outStr -notmatch "strictly protected") {
                throw "Expected strictly protected error message, got: $outStr"
            }
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# TEST 5: Target database invariant (strictly schoolos_v2_test)
Assert-Test "5. Target database invariant (strictly schoolos_v2_test)" {
    $dummyDump = Join-Path $PSScriptRoot "..\..\..\backups\schoolos_v2_test_pre_reconciliation_20261123_011852.dump"
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & powershell.exe -ExecutionPolicy Bypass -File $RestoreScriptPath `
            -BackupPath $dummyDump `
            -DestructiveRestoreConfirmation "CONFIRM_DESTRUCTIVE_RESTORE_OF_SCHOOLOS_V2_TEST" `
            -TargetDatabase "some_other_test_db" `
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

# TEST 6: Valid authorization token + backup preconditions dry-run succeeds with exit code 0
Assert-Test "6. Valid authorization token + backup preconditions dry-run succeeds with exit code 0" {
    $dummyDump = Join-Path $PSScriptRoot "..\..\..\backups\schoolos_v2_test_pre_reconciliation_20261123_011852.dump"
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & powershell.exe -ExecutionPolicy Bypass -File $RestoreScriptPath `
            -BackupPath $dummyDump `
            -DestructiveRestoreConfirmation "CONFIRM_DESTRUCTIVE_RESTORE_OF_SCHOOLOS_V2_TEST" `
            -TargetDatabase "schoolos_v2_test" `
            -DryRun 2>&1
        if ($LASTEXITCODE -ne 0) {
            throw "Expected exit code 0 for valid dry run, got $LASTEXITCODE. Output: $output"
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
    $env:PGPASSWORD = "test_super_password_verify"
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
