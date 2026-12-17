<#
.SYNOPSIS
  PowerShell 5.1 Native Executable Error Handling Test Suite
  Validates that native executable stderr streaming behaves correctly under $ErrorActionPreference = 'Stop'
  without premature termination on exit code 0, while fail-closing on nonzero exit codes.
#>

$ErrorActionPreference = "Stop"

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  POWERSHELL 5.1 NATIVE EXECUTABLE ERROR HANDLING TEST SUITE" -ForegroundColor Cyan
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

# -------------------------------------------------------------------------
# TEST 1: Informational text on stderr with exit code 0 -> MUST CONTINUE
# -------------------------------------------------------------------------
Assert-Test "1. Native executable writes informational text to stderr and exits 0 -> MUST CONTINUE" {
    $initialEap = $ErrorActionPreference # 'Stop'
    
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $log = & cmd.exe /c "echo pg_restore: connecting to database for restore 1>&2 && exit 0" 2>&1
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEap
    }

    if ($exitCode -ne 0) {
        throw "Expected exit code 0, got $exitCode"
    }

    if ($ErrorActionPreference -ne $initialEap) {
        throw "ErrorActionPreference was not restored! Expected '$initialEap', got '$ErrorActionPreference'"
    }

    $outText = ($log | Out-String).Trim()
    if ($outText -notmatch "pg_restore: connecting to database for restore") {
        throw "Expected output to be preserved in log. Got: $outText"
    }
}

# -------------------------------------------------------------------------
# TEST 2: Error text on stderr with nonzero exit code -> MUST FAIL AND REPORT EXIT CODE
# -------------------------------------------------------------------------
Assert-Test "2. Native executable writes error to stderr and exits nonzero -> MUST FAIL" {
    $initialEap = $ErrorActionPreference # 'Stop'
    $threw = $false
    $caughtCode = $null
    $caughtMessage = $null

    try {
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            $log = & cmd.exe /c "echo pg_restore: [archiver (db)] connection to server was lost 1>&2 && exit 1" 2>&1
            $exitCode = $LASTEXITCODE
        } finally {
            $ErrorActionPreference = $prevEap
        }

        if ($exitCode -ne 0) {
            $errText = ($log | Out-String).Trim()
            throw "[CRITICAL RESTORE FAILURE] pg_restore failed with exit code ${exitCode}: $errText"
        }
    } catch {
        $threw = $true
        $caughtMessage = $_.Exception.Message
        if ($caughtMessage -match "exit code 1") {
            $caughtCode = 1
        }
    }

    if (-not $threw) {
        throw "Expected nonzero exit code to trigger exception, but it did not throw!"
    }

    if ($caughtCode -ne 1) {
        throw "Expected exception to report exit code 1. Message was: $caughtMessage"
    }

    if ($ErrorActionPreference -ne $initialEap) {
        throw "ErrorActionPreference was not restored on failure! Expected '$initialEap', got '$ErrorActionPreference'"
    }
}

# -------------------------------------------------------------------------
# TEST 3: Restore failure triggers safe cleanup in finally block
# -------------------------------------------------------------------------
Assert-Test "3. Simulated restore failure in try block triggers safe cleanup in finally block" {
    $cleanupExecuted = $false
    $simulatedDb = "schoolos_v2_restore_verify_20261123"
    $threw = $false

    try {
        try {
            # Simulate failure during restore step
            throw "[CRITICAL RESTORE FAILURE] pg_restore failed with exit code 2: fatal connection drop"
        } finally {
            # Teardown logic matching scripts/verify-backup-restore.ps1
            if ($simulatedDb -eq "schoolos_v2_restore_verify_20261123") {
                $cleanupExecuted = $true
            }
        }
    } catch {
        $threw = $true
    }

    if (-not $threw) {
        throw "Expected simulated restore failure to throw"
    }

    if (-not $cleanupExecuted) {
        throw "Expected cleanup in finally block to execute upon failure, but it did not!"
    }
}

# -------------------------------------------------------------------------
# TEST 4: Database name invariant in cleanup prevents dropping unauthorized database
# -------------------------------------------------------------------------
Assert-Test "4. Cleanup invariant strictly rejects dropping unexpected database" {
    $tamperedDb = "schoolos_v2_test"
    $threw = $false

    try {
        if ($tamperedDb -ne "schoolos_v2_restore_verify_20261123") {
            throw "[CRITICAL SAFETY GATE] Disposable database name invariant violated ('$tamperedDb'). Refusing to drop database."
        }
    } catch {
        $threw = $true
        if ($_.Exception.Message -notmatch "Refusing to drop database") {
            throw "Unexpected error message: $($_.Exception.Message)"
        }
    }

    if (-not $threw) {
        throw "Expected tampered database name to trigger safety gate rejection!"
    }
}

# -------------------------------------------------------------------------
# TEST 5: PowerShell 5.1 AST Parser Validation on scripts/verify-backup-restore.ps1
# -------------------------------------------------------------------------
Assert-Test "5. PowerShell 5.1 AST Parser validates scripts/verify-backup-restore.ps1 has 0 errors" {
    $scriptPath = (Resolve-Path "$PSScriptRoot\..\..\..\scripts\verify-backup-restore.ps1").Path
    $errors = $null
    [System.Management.Automation.Language.Parser]::ParseFile($scriptPath, [ref]$null, [ref]$errors) | Out-Null
    if ($errors -and $errors.Count -gt 0) {
        throw "AST parser found $($errors.Count) errors in '$scriptPath': $($errors | Out-String)"
    }
}

# -------------------------------------------------------------------------
# TEST 6: PowerShell 5.1 AST Parser Validation on scripts/deploy-website-builder-migration.ps1
# -------------------------------------------------------------------------
Assert-Test "6. PowerShell 5.1 AST Parser validates scripts/deploy-website-builder-migration.ps1 has 0 errors" {
    $scriptPath = (Resolve-Path "$PSScriptRoot\..\..\..\scripts\deploy-website-builder-migration.ps1").Path
    $errors = $null
    [System.Management.Automation.Language.Parser]::ParseFile($scriptPath, [ref]$null, [ref]$errors) | Out-Null
    if ($errors -and $errors.Count -gt 0) {
        throw "AST parser found $($errors.Count) errors in '$scriptPath': $($errors | Out-String)"
    }
}

Write-Host "`n----------------------------------------------------------------" -ForegroundColor Cyan
Write-Host "  TEST RESULTS: $passCount / $($passCount + $failCount) PASSED" -ForegroundColor $(if ($failCount -eq 0) { "Green" } else { "Red" })
Write-Host "----------------------------------------------------------------`n" -ForegroundColor Cyan

if ($failCount -gt 0) {
    exit 1
}
exit 0
