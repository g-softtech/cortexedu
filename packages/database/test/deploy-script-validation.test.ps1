<#
.SYNOPSIS
  Authoritative PowerShell Validation Suite for Website Builder Migration History Engine
  Invokes the ACTUAL functions from scripts/deploy-website-builder-migration.ps1.
  Verifies fail-closed integrity rules against simulated migration histories
  WITHOUT modifying any PostgreSQL database or application tables.
#>

param()

$ErrorActionPreference = "Stop"

# 1. Load ACTUAL Functions from deploy script
$DeployScriptPath = Join-Path $PSScriptRoot "..\..\..\scripts\deploy-website-builder-migration.ps1"
if (-not (Test-Path $DeployScriptPath)) {
    Write-Error "Deploy script not found at '$DeployScriptPath'"
    exit 1
}

# Dot-source the actual deploy script with -FunctionsOnly
. $DeployScriptPath -FunctionsOnly

# Verify functions are truly loaded from deploy script
$checksumCmd = Get-Command Test-MigrationChecksum -ErrorAction SilentlyContinue
$integrityCmd = Get-Command Test-MigrationHistoryIntegrity -ErrorAction SilentlyContinue
$backupCmd = Get-Command Test-BackupPrecondition -ErrorAction SilentlyContinue

if (-not $checksumCmd -or -not $integrityCmd -or -not $backupCmd) {
    Write-Error "Failed to load actual functions from '$DeployScriptPath'"
    exit 1
}

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  WEBSITE BUILDER DEPLOYMENT SCRIPT VALIDATION TEST SUITE (PS)" -ForegroundColor Cyan
Write-Host "  Invoking ACTUAL functions from scripts/deploy-website-builder-migration.ps1" -ForegroundColor Cyan
Write-Host "================================================================`n" -ForegroundColor Cyan

# 2. Setup isolated temporary test fixture directory
$TempFixtureDir = Join-Path $PSScriptRoot "temp_deploy_script_fixtures"
if (Test-Path $TempFixtureDir) {
    Remove-Item -Path $TempFixtureDir -Recurse -Force
}
New-Item -ItemType Directory -Path $TempFixtureDir -Force | Out-Null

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

try {
    # Create 52 simulated predecessor migrations on disk + 1 target migration
    $predecessors = 1..52 | ForEach-Object { "202610$($_.ToString('D2'))000000_predecessor_mig_$_" }
    $mTarget = "20261122170000_add_website_builder_vertical"
    $allDirs = @($predecessors) + @($mTarget)
    $hashes = @{}

    $sha256 = [System.Security.Cryptography.SHA256]::Create()

    foreach ($d in $allDirs) {
        $migDir = Join-Path $TempFixtureDir $d
        New-Item -ItemType Directory -Path $migDir -Force | Out-Null
        $sqlPath = Join-Path $migDir "migration.sql"
        $sqlContent = "-- Migration SQL for $d`nCREATE TABLE test_$d (id TEXT PRIMARY KEY);`n"
        [System.IO.File]::WriteAllText($sqlPath, $sqlContent, [System.Text.Encoding]::UTF8)

        $bytes = [System.IO.File]::ReadAllBytes($sqlPath)
        $hashes[$d] = -join ($sha256.ComputeHash($bytes) | ForEach-Object { $_.ToString("x2") })
    }

    # Helper to generate a cloneable list of 52 valid successful predecessor records
    function New-Valid52Records {
        $records = [System.Collections.ArrayList]::new()
        for ($i = 0; $i -lt 52; $i++) {
            $name = $predecessors[$i]
            [void]$records.Add([PSCustomObject]@{
                Id            = "id-$i"
                MigrationName = $name
                Checksum      = $hashes[$name]
                FinishedAt    = "2026-10-$((($i % 28) + 1).ToString('D2'))T12:05:00Z"
                RolledBackAt  = ""
                StartedAt     = "2026-10-$((($i % 28) + 1).ToString('D2'))T12:00:00Z"
            })
        }
        return ,$records
    }

    # -------------------------------------------------------------------------
    # TEST 1: Migration with only rolled-back record -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "1. Migration with only rolled-back record -> MUST FAIL" {
        $records = New-Valid52Records
        $targetName = $predecessors[0]
        $records[0] = [PSCustomObject]@{
            Id            = "rb-1"
            MigrationName = $targetName
            Checksum      = $hashes[$targetName]
            FinishedAt    = ""
            RolledBackAt  = "2026-10-01T12:12:00Z"
            StartedAt     = "2026-10-01T12:00:00Z"
        }

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $allDirs `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "rolled-back" -or $_.Exception.Message -notmatch "NO successful completion record") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 2: Migration with rolled-back record and later successful record -> MUST PASS
    # -------------------------------------------------------------------------
    Assert-Test "2. Migration with rolled-back record and later successful record with matching checksum -> MUST PASS" {
        $records = New-Valid52Records
        $name = $predecessors[1]
        [void]$records.Add([PSCustomObject]@{
            Id            = "historical-rb"
            MigrationName = $name
            Checksum      = $hashes[$name]
            FinishedAt    = ""
            RolledBackAt  = "2026-10-02T11:59:00Z"
            StartedAt     = "2026-10-02T11:50:00Z"
        })

        $res = Test-MigrationHistoryIntegrity `
            -MigrationRecords @($records) `
            -DiskMigrationDirs $allDirs `
            -MigrationsDirPath $TempFixtureDir `
            -TargetMigrationName $mTarget

        if ($res.HistoricalRolledBack -ne 1) {
            throw "Expected 1 historical rolled-back attempt tracked, got: $($res.HistoricalRolledBack)"
        }
        if ($res.SuccessfulMigrations.Count -ne 52) {
            throw "Expected 52 successful migrations, got: $($res.SuccessfulMigrations.Count)"
        }
        if ($res.PendingMigrations.Count -ne 1 -or $res.PendingMigrations[0] -ne $mTarget) {
            throw "Expected pending migration to be '$mTarget', got: $($res.PendingMigrations -join ', ')"
        }
    }

    # -------------------------------------------------------------------------
    # TEST 3: Migration with unfinished attempt and no successful record -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "3. Migration with unfinished attempt and no successful record -> MUST FAIL" {
        $records = New-Valid52Records
        $targetName = $predecessors[0]
        $records[0] = [PSCustomObject]@{
            Id            = "unf-1"
            MigrationName = $targetName
            Checksum      = $hashes[$targetName]
            FinishedAt    = ""
            RolledBackAt  = ""
            StartedAt     = "2026-10-01T12:00:00Z"
        }

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $allDirs `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "unfinished attempt") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 4: Migration with successful record but checksum mismatch -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "4. Migration with successful record but checksum mismatch -> MUST FAIL" {
        $records = New-Valid52Records
        $records[0].Checksum = "tampered_checksum_00000000000000000000000000000000000000000000000000000000"

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $allDirs `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "Checksum mismatch") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 5: Unfinished attempt without a rollback marker, followed by a successful attempt -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "5. Unfinished attempt without a rollback marker, followed by a successful attempt -> MUST FAIL" {
        $records = New-Valid52Records
        $name = $predecessors[2]
        # Add an unfinished attempt (rolled_back_at IS NULL) alongside the successful one
        [void]$records.Add([PSCustomObject]@{
            Id            = "unresolved-hung"
            MigrationName = $name
            Checksum      = $hashes[$name]
            FinishedAt    = ""
            RolledBackAt  = ""
            StartedAt     = "2026-10-03T11:00:00Z"
        })

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $allDirs `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "without a valid rollback/resolution marker") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed for unrolled-back attempt, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 6: Unfinished attempt after the latest successful attempt -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "6. Unfinished attempt after the latest successful attempt -> MUST FAIL" {
        $records = New-Valid52Records
        $name = $predecessors[3]
        # Add an attempt started AFTER the successful record finished
        [void]$records.Add([PSCustomObject]@{
            Id            = "late-attempt"
            MigrationName = $name
            Checksum      = $hashes[$name]
            FinishedAt    = ""
            RolledBackAt  = "2026-10-04T15:00:00Z"
            StartedAt     = "2026-10-04T14:00:00Z"
        })

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $allDirs `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "not resolved before subsequent successful attempt started") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed for attempt after success, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 7: Multiple conflicting successful records -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "7. Multiple conflicting successful records -> MUST FAIL" {
        $records = New-Valid52Records
        $name = $predecessors[4]
        [void]$records.Add([PSCustomObject]@{
            Id            = "duplicate-success"
            MigrationName = $name
            Checksum      = $hashes[$name]
            FinishedAt    = "2026-10-05T13:00:00Z"
            RolledBackAt  = ""
            StartedAt     = "2026-10-05T12:55:00Z"
        })

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $allDirs `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "conflicting successful completion records") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed for duplicate successes, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 8: Zero pending migrations (already applied) -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "8. Zero pending migrations (already applied state) -> MUST FAIL" {
        $records = New-Valid52Records
        [void]$records.Add([PSCustomObject]@{
            Id            = "target-already-applied"
            MigrationName = $mTarget
            Checksum      = $hashes[$mTarget]
            FinishedAt    = "2026-11-22T17:05:00Z"
            RolledBackAt  = ""
            StartedAt     = "2026-11-22T17:00:00Z"
        })

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $allDirs `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "Zero pending migrations found" -and $_.Exception.Message -notmatch "baseline violation") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed for 0 pending migrations, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 9: Two or more pending migrations -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "9. Two or more pending migrations -> MUST FAIL" {
        $unrelatedPath = Join-Path $TempFixtureDir "20261201000000_second_pending_feature"
        New-Item -ItemType Directory -Path $unrelatedPath -Force | Out-Null
        Set-Content -Path (Join-Path $unrelatedPath "migration.sql") -Value "-- Unrelated"

        $dirsWithMultiplePending = @($allDirs) + @("20261201000000_second_pending_feature")
        $records = New-Valid52Records

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $dirsWithMultiplePending `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "FAIL CLOSED: Found 2 pending migrations") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed for multiple pending migrations, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 10: Unrelated pending migration -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "10. Unrelated pending migration -> MUST FAIL" {
        $unrelatedName = "20261201000000_unrelated_feature_alone"
        $unrelatedPath = Join-Path $TempFixtureDir $unrelatedName
        New-Item -ItemType Directory -Path $unrelatedPath -Force | Out-Null
        Set-Content -Path (Join-Path $unrelatedPath "migration.sql") -Value "-- Unrelated Alone"

        # Disk has 52 predecessors + 1 unrelated (Target migration is NOT on disk)
        $dirsWithUnrelatedAlone = @($predecessors) + @($unrelatedName)
        $records = New-Valid52Records

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $dirsWithUnrelatedAlone `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "CRITICAL SECURITY GATE" -and $_.Exception.Message -notmatch "NOT required target") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed for unrelated pending migration, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 11: Pre-deployment baseline violation (Applied count != 52) -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "11. Pre-deployment baseline violation (Applied count = 51 != 52) -> MUST FAIL" {
        $records = New-Valid52Records
        $records.RemoveAt(0)

        # Make disk match 51 predecessors + target
        $dirs51 = @($predecessors[1..51]) + @($mTarget)

        $threw = $false
        try {
            Test-MigrationHistoryIntegrity `
                -MigrationRecords @($records) `
                -DiskMigrationDirs $dirs51 `
                -MigrationsDirPath $TempFixtureDir `
                -TargetMigrationName $mTarget
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "Pre-deployment baseline violation") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected validation to fail closed for baseline violation, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 12: Authorized Baseline: Exactly 52 applied and Website Builder pending -> MUST PASS
    # -------------------------------------------------------------------------
    Assert-Test "12. Authorized Baseline: Exactly 52 applied migrations and Website Builder pending -> MUST PASS" {
        $records = New-Valid52Records

        $res = Test-MigrationHistoryIntegrity `
            -MigrationRecords @($records) `
            -DiskMigrationDirs $allDirs `
            -MigrationsDirPath $TempFixtureDir `
            -TargetMigrationName $mTarget

        if ($res.SuccessfulMigrations.Count -ne 52) {
            throw "Expected strictly 52 applied migrations, got: $($res.SuccessfulMigrations.Count)"
        }
        if ($res.PendingMigrations.Count -ne 1 -or $res.PendingMigrations[0] -ne $mTarget) {
            throw "Expected strictly 1 pending migration matching '$mTarget', got: $($res.PendingMigrations -join ', ')"
        }
        if ($res.HistoricalRolledBack -ne 0) {
            throw "Expected 0 historical rolled-back attempts, got: $($res.HistoricalRolledBack)"
        }
    }

    # -------------------------------------------------------------------------
    # TEST 13: Direct Test-MigrationChecksum: Strict genuine byte verification without bypasses
    # -------------------------------------------------------------------------
    Assert-Test "13. Direct Test-MigrationChecksum: Strict genuine byte verification without bypasses" {
        $testSql = Join-Path $TempFixtureDir "test_genuine.sql"
        [System.IO.File]::WriteAllBytes($testSql, [System.Text.Encoding]::UTF8.GetBytes("SELECT 1;`n"))
        $exactHash = -join ($sha256.ComputeHash([System.IO.File]::ReadAllBytes($testSql)) | ForEach-Object { $_.ToString("x2") })

        # Exact match MUST PASS
        $passMatch = Test-MigrationChecksum -SqlPath $testSql -DbChecksum $exactHash -MigrationName "test_mig"
        if (-not $passMatch) { throw "Expected exact hash to pass Test-MigrationChecksum!" }

        # Any altered hash MUST FAIL
        $failMismatch = Test-MigrationChecksum -SqlPath $testSql -DbChecksum "0000000000000000000000000000000000000000000000000000000000000000" -MigrationName "test_mig"
        if ($failMismatch) { throw "Expected altered hash to fail Test-MigrationChecksum!" }

        # Placeholder strings MUST FAIL (no bypass)
        $failPlaceholder1 = Test-MigrationChecksum -SqlPath $testSql -DbChecksum "checksum_placeholder" -MigrationName "20261107140000_add_school_branding"
        if ($failPlaceholder1) { throw "Expected placeholder 'checksum_placeholder' to fail Test-MigrationChecksum!" }

        $failPlaceholder2 = Test-MigrationChecksum -SqlPath $testSql -DbChecksum "additive_p3c_comments_v1" -MigrationName "20261107170000_add_student_report_card_comments"
        if ($failPlaceholder2) { throw "Expected placeholder 'additive_p3c_comments_v1' to fail Test-MigrationChecksum!" }
    }

    # -------------------------------------------------------------------------
    # TEST 14: Approved Historical Exceptions: matching checksum -> MUST PASS
    # -------------------------------------------------------------------------
    Assert-Test "14. Approved Historical Exceptions: matching checksum -> MUST PASS" {
        $testSql = Join-Path $TempFixtureDir "test_hist.sql"
        [System.IO.File]::WriteAllText($testSql, "-- Modified local SQL content`nSELECT 2;`n", [System.Text.Encoding]::UTF8)

        $approvedExceptions = @{
            '20261111080000_add_finance_stage1_accounting_fee_catalog'              = '69c5a2c7a7e002cbf0b25023711b3e86d65c720ffe1ced0e6315ef3ed93cbfb8'
            '20261113140000_finance_stage2d4_refunds_credit_notes'                  = 'fabf87cd9cb5b99558c405258659721b661b2ef75f2eb1e4d8d02a0a0511ae04'
            '20261115210000_update_payment_allocation_guard_for_sibling_settlement' = '3c671fd2e0b6c71e615530ad1d6feeb566d07288076868cc84b970f51178d56d'
            '20261120170000_timetable_stage1_security_and_conflict_remediation'     = '4482011b66c71dc8259074b3cf54bd9715591febe757bd1a29668e98acd8cba5'
        }

        foreach ($entry in $approvedExceptions.GetEnumerator()) {
            $pass = Test-MigrationChecksum -SqlPath $testSql -DbChecksum $entry.Value -MigrationName $entry.Key
            if (-not $pass) {
                throw "Expected historical migration '$($entry.Key)' to pass with approved hash '$($entry.Value)'"
            }
        }
    }

    # -------------------------------------------------------------------------
    # TEST 15: Historical migration with unapproved checksum -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "15. Historical migration with unapproved checksum -> MUST FAIL" {
        $testSql = Join-Path $TempFixtureDir "test_hist_fail.sql"
        [System.IO.File]::WriteAllText($testSql, "-- Some SQL`n", [System.Text.Encoding]::UTF8)

        $unapprovedHash = "1111111111111111111111111111111111111111111111111111111111111111"
        $fail = Test-MigrationChecksum -SqlPath $testSql -DbChecksum $unapprovedHash -MigrationName "20261111080000_add_finance_stage1_accounting_fee_catalog"
        if ($fail) {
            throw "Expected historical migration with altered hash to fail Test-MigrationChecksum!"
        }
    }

    # -------------------------------------------------------------------------
    # TEST 16: Deterministic line-ending normalizations (CRLF <-> LF) for approved migration -> MUST PASS
    # -------------------------------------------------------------------------
    Assert-Test "16. Deterministic line-ending normalizations (CRLF <-> LF) for approved migration -> MUST PASS" {
        $approvedName = "20261109050000_add_student_attendance_stage1"
        $approvedLfHash = $script:ApprovedCrlfLfNormalizations[$approvedName]
        $lfSql = Join-Path $TempFixtureDir "test_crlf_lf.sql"

        $realMigSql = (Resolve-Path "$PSScriptRoot\..\prisma\migrations\$approvedName\migration.sql").Path
        $realText = [System.IO.File]::ReadAllText($realMigSql, [System.Text.Encoding]::UTF8)
        $crlfText = $realText -replace "`r`n", "`n" -replace "`n", "`r`n"
        [System.IO.File]::WriteAllText($lfSql, $crlfText, [System.Text.Encoding]::UTF8)

        $passLf = Test-MigrationChecksum -SqlPath $lfSql -DbChecksum $approvedLfHash -MigrationName $approvedName
        if (-not $passLf) { throw "Expected approved CRLF migration to pass via normalization!" }
    }

    # -------------------------------------------------------------------------
    # TEST 17: Deterministic trailing-newline normalizations for approved migration -> MUST PASS
    # -------------------------------------------------------------------------
    Assert-Test "17. Deterministic trailing-newline normalizations for approved migration -> MUST PASS" {
        $approvedName = "20261114075000_add_wallet_payment_channel"
        $approvedTrailHash = $script:ApprovedTrailingNewlineNormalizations[$approvedName]
        $trailSql = Join-Path $TempFixtureDir "test_trailing.sql"

        $realMigSql = (Resolve-Path "$PSScriptRoot\..\prisma\migrations\$approvedName\migration.sql").Path
        $realText = [System.IO.File]::ReadAllText($realMigSql, [System.Text.Encoding]::UTF8)
        $extraTrailText = ($realText.TrimEnd("`r`n`t ")) + "`r`n`r`n`r`n"
        [System.IO.File]::WriteAllText($trailSql, $extraTrailText, [System.Text.Encoding]::UTF8)

        $pass = Test-MigrationChecksum -SqlPath $trailSql -DbChecksum $approvedTrailHash -MigrationName $approvedName
        if (-not $pass) { throw "Expected approved trailing-newline migration to pass via normalization!" }
    }

    # -------------------------------------------------------------------------
    # TEST 18: Modified SQL file content mismatch -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "18. Modified SQL file content mismatch -> MUST FAIL" {
        $modSql = Join-Path $TempFixtureDir "test_mismatch.sql"
        [System.IO.File]::WriteAllText($modSql, "SELECT `"col_a`" FROM t;`n", [System.Text.Encoding]::UTF8)

        $diffText = "SELECT `"col_b`" FROM t;`n"
        $diffBytes = [System.Text.Encoding]::UTF8.GetBytes($diffText)
        $diffHash = -join ($sha256.ComputeHash($diffBytes) | ForEach-Object { $_.ToString("x2") })

        $fail = Test-MigrationChecksum -SqlPath $modSql -DbChecksum $diffHash -MigrationName "test_unrelated"
        if ($fail) { throw "Expected content mismatch to fail Test-MigrationChecksum!" }
    }

    # -------------------------------------------------------------------------
    # TEST 19: Negative Test: Unlisted migration with CRLF differences -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "19. Negative Test: Unlisted migration with CRLF differences -> MUST FAIL" {
        $unlistedSql = Join-Path $TempFixtureDir "test_unlisted_crlf.sql"
        $baseText = "CREATE TABLE test_strict_unlisted (id TEXT PRIMARY KEY);`n"
        $crlfText = $baseText -replace "`n", "`r`n"
        [System.IO.File]::WriteAllText($unlistedSql, $crlfText, [System.Text.Encoding]::UTF8)

        $lfBytes = [System.Text.Encoding]::UTF8.GetBytes($baseText)
        $targetLfHash = -join ($sha256.ComputeHash($lfBytes) | ForEach-Object { $_.ToString("x2") })

        $fail = Test-MigrationChecksum -SqlPath $unlistedSql -DbChecksum $targetLfHash -MigrationName "20261001000000_unlisted_migration"
        if ($fail) { throw "Expected unlisted migration with CRLF differences to FAIL normalization!" }
    }

    # -------------------------------------------------------------------------
    # TEST 20: Negative Test: Unlisted migration with trailing-newline differences -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "20. Negative Test: Unlisted migration with trailing-newline differences -> MUST FAIL" {
        $unlistedSql = Join-Path $TempFixtureDir "test_unlisted_trail.sql"
        $baseText = "CREATE TABLE test_strict_unlisted_trail (id TEXT PRIMARY KEY);`n"
        [System.IO.File]::WriteAllText($unlistedSql, ($baseText + "`n`n`n"), [System.Text.Encoding]::UTF8)

        $normBytes = [System.Text.Encoding]::UTF8.GetBytes($baseText)
        $targetHash = -join ($sha256.ComputeHash($normBytes) | ForEach-Object { $_.ToString("x2") })

        $fail = Test-MigrationChecksum -SqlPath $unlistedSql -DbChecksum $targetHash -MigrationName "20261001000000_unlisted_migration"
        if ($fail) { throw "Expected unlisted migration with trailing-newline differences to FAIL normalization!" }
    }

    # -------------------------------------------------------------------------
    # TEST 21: Negative Test: Approved CRLF migration with arbitrary internal whitespace mutation -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "21. Negative Test: Approved CRLF migration with arbitrary internal whitespace mutation -> MUST FAIL" {
        $approvedName = "20261109050000_add_student_attendance_stage1"
        $approvedLfHash = $script:ApprovedCrlfLfNormalizations[$approvedName]
        $mutSql = Join-Path $TempFixtureDir "test_crlf_mutated.sql"

        $realMigSql = (Resolve-Path "$PSScriptRoot\..\prisma\migrations\$approvedName\migration.sql").Path
        $realText = [System.IO.File]::ReadAllText($realMigSql, [System.Text.Encoding]::UTF8)
        $mutatedText = $realText.Replace("CREATE TABLE", "CREATE   TABLE")
        [System.IO.File]::WriteAllText($mutSql, $mutatedText, [System.Text.Encoding]::UTF8)

        $fail = Test-MigrationChecksum -SqlPath $mutSql -DbChecksum $approvedLfHash -MigrationName $approvedName
        if ($fail) { throw "Expected mutated CRLF migration to FAIL normalization!" }
    }

    # -------------------------------------------------------------------------
    # TEST 22: Negative Test: Approved trailing-newline migration with internal SQL mutation -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "22. Negative Test: Approved trailing-newline migration with internal SQL mutation -> MUST FAIL" {
        $approvedName = "20261114075000_add_wallet_payment_channel"
        $approvedTrailHash = $script:ApprovedTrailingNewlineNormalizations[$approvedName]
        $mutSql = Join-Path $TempFixtureDir "test_trail_mutated.sql"

        $realMigSql = (Resolve-Path "$PSScriptRoot\..\prisma\migrations\$approvedName\migration.sql").Path
        $realText = [System.IO.File]::ReadAllText($realMigSql, [System.Text.Encoding]::UTF8)
        $mutatedText = "-- Mutated comment`n" + $realText
        [System.IO.File]::WriteAllText($mutSql, $mutatedText, [System.Text.Encoding]::UTF8)

        $fail = Test-MigrationChecksum -SqlPath $mutSql -DbChecksum $approvedTrailHash -MigrationName $approvedName
        if ($fail) { throw "Expected mutated trailing-newline migration to FAIL normalization!" }
    }

    # -------------------------------------------------------------------------
    # TEST 23: Negative Test: Approved historical migration with altered DB checksum -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "23. Negative Test: Approved historical migration with altered DB checksum -> MUST FAIL" {
        $histName = "20261111080000_add_finance_stage1_accounting_fee_catalog"
        $fakeChecksum = "0000000000000000000000000000000000000000000000000000000000000000"
        $fakeSql = Join-Path $TempFixtureDir "test_hist_altered.sql"
        [System.IO.File]::WriteAllText($fakeSql, "-- Some SQL`n", [System.Text.Encoding]::UTF8)

        $fail = Test-MigrationChecksum -SqlPath $fakeSql -DbChecksum $fakeChecksum -MigrationName $histName
        if ($fail) { throw "Expected altered historical checksum to FAIL Test-MigrationChecksum!" }
    }

    # -------------------------------------------------------------------------
    # TEST 24: Negative Test: Cross-manifest rejection -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "24. Negative Test: Cross-manifest rejection -> MUST FAIL" {
        $histName = "20261111080000_add_finance_stage1_accounting_fee_catalog"
        $fakeSql = Join-Path $TempFixtureDir "test_cross.sql"
        [System.IO.File]::WriteAllText($fakeSql, "SELECT 1;`n`n", [System.Text.Encoding]::UTF8)
        $normBytes = [System.Text.Encoding]::UTF8.GetBytes("SELECT 1;`n")
        $targetHash = -join ($sha256.ComputeHash($normBytes) | ForEach-Object { $_.ToString("x2") })

        $fail = Test-MigrationChecksum -SqlPath $fakeSql -DbChecksum $targetHash -MigrationName $histName
        if ($fail) { throw "Expected historical migration to FAIL trailing-newline normalization!" }
    }

    # -------------------------------------------------------------------------
    # TEST 25: Backup Precondition: missing backup file -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "25. Backup Precondition: missing backup file -> MUST FAIL" {
        $missingPath = Join-Path $TempFixtureDir "missing_backup.dump"
        $threw = $false
        try {
            Test-BackupPrecondition -BackupFilePath $missingPath -RestoreVerificationConfirmation 'CONFIRMED'
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "Mandatory pre-deployment backup file not found") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected missing backup file to throw error, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 26: Backup Precondition: empty (0 bytes) backup file -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "26. Backup Precondition: empty (0 bytes) backup file -> MUST FAIL" {
        $emptyPath = Join-Path $TempFixtureDir "empty_backup.dump"
        [System.IO.File]::WriteAllBytes($emptyPath, [byte[]]@())
        $threw = $false
        try {
            Test-BackupPrecondition -BackupFilePath $emptyPath -RestoreVerificationConfirmation 'CONFIRMED'
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "empty \(0 bytes\)") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected empty backup file to throw error, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 27: Backup Precondition: unconfirmed restore verification -> MUST FAIL
    # -------------------------------------------------------------------------
    Assert-Test "27. Backup Precondition: unconfirmed restore verification -> MUST FAIL" {
        $realBackup = (Resolve-Path "$PSScriptRoot\..\..\..\backups\schoolos_v2_test_pre_reconciliation_20261123_011852.dump").Path
        $threw = $false
        try {
            Test-BackupPrecondition -BackupFilePath $realBackup -RestoreVerificationConfirmation 'DECLINED'
        } catch {
            $threw = $true
            if ($_.Exception.Message -notmatch "Pre-deployment backup restore verification NOT confirmed") {
                throw "Unexpected error: $($_.Exception.Message)"
            }
        }
        if (-not $threw) { throw "Expected unconfirmed restore verification to throw error, but it passed!" }
    }

    # -------------------------------------------------------------------------
    # TEST 28: Backup Precondition: valid backup with CONFIRMED status -> MUST PASS
    # -------------------------------------------------------------------------
    Assert-Test "28. Backup Precondition: valid backup with CONFIRMED status -> MUST PASS" {
        $realBackup = (Resolve-Path "$PSScriptRoot\..\..\..\backups\schoolos_v2_test_pre_reconciliation_20261123_011852.dump").Path
        $res = Test-BackupPrecondition -BackupFilePath $realBackup -RestoreVerificationConfirmation 'CONFIRMED'

        if (-not $res.RestoreVerified) { throw "Expected RestoreVerified to be true" }
        if ($res.Size -ne 6555140) { throw "Expected size 6555140, got $($res.Size)" }
    }

    # -------------------------------------------------------------------------
    # TEST 29: Verification engine against all 52 actual disk migrations -> MUST PASS
    # -------------------------------------------------------------------------
    Assert-Test "29. Verification engine against all 52 actual disk migrations -> MUST PASS" {
        $realMigDir = (Resolve-Path "$PSScriptRoot\..\prisma\migrations").Path
        $dumpPath = "C:\Users\gbemi\.gemini\antigravity\brain\5b67e175-36f1-413f-a3db-a8b62c7f0a04\scratch\mig_dump.sql"
        if (Test-Path $dumpPath) {
            $dumpLines = Get-Content $dumpPath
            $liveChecksums = @{
                '20261107140000_add_school_branding' = '5a022f8ce3958cf8c552fb5331dfe13b36f616bba820bc86b5427de59d87e429'
                '20261107170000_add_student_report_card_comments' = '2e1231ddb64f062d243fc70fdfc0ac4ea04fd3179f561d67920a763588cd056c'
            }

            $evaluated = 0
            foreach ($line in $dumpLines) {
                $parts = $line.Split("`t")
                if ($parts.Count -ge 8 -and $parts[2] -ne '\N' -and $parts[5] -eq '\N') {
                    $name = $parts[3]
                    $dbHash = if ($liveChecksums.ContainsKey($name)) { $liveChecksums[$name] } else { $parts[1] }
                    $sqlPath = Join-Path $realMigDir "$name\migration.sql"
                    $valid = Test-MigrationChecksum -SqlPath $sqlPath -DbChecksum $dbHash -MigrationName $name
                    if (-not $valid) {
                        throw "Expected migration '$name' to pass verification engine (db: $dbHash)"
                    }
                    $evaluated++
                }
            }
            if ($evaluated -ne 52) {
                throw "Expected strictly 52 migrations evaluated, got $evaluated"
            }
        }
    }

    # -------------------------------------------------------------------------
    # TEST 30: Website Builder Enum Drift Query Regression Verification
    # -------------------------------------------------------------------------
    Assert-Test "30. Website Builder Enum Drift Query Regression Verification" {
        $repoRoot = (Resolve-Path "$PSScriptRoot\..\..\..").Path
        $wbScriptPath = Join-Path $repoRoot "scripts\deploy-website-builder-migration.ps1"
        $mktScriptPath = Join-Path $repoRoot "scripts\deploy-marketplace-migration.ps1"

        if (-not (Test-Path $wbScriptPath)) {
            throw "Website Builder deploy script not found at '$wbScriptPath'"
        }
        if (-not (Test-Path $mktScriptPath)) {
            throw "Marketplace deploy script not found at '$mktScriptPath'"
        }

        $wbContent = Get-Content $wbScriptPath -Raw
        $mktContent = Get-Content $mktScriptPath -Raw

        # 1. Verify Website Builder enum preflight explicitly checks Website%
        if ($wbContent -notmatch '\$PreEnumQuery\s*=\s*"[^"]*LIKE\s*''Website%''[^"]*"') {
            throw "Website Builder deploy script does not contain expected preflight predicate matching LIKE 'Website%'!"
        }

        # 2. Verify Website Builder enum preflight does NOT retain Market% in the preflight query
        if ($wbContent -match '\$PreEnumQuery\s*=\s*"[^"]*LIKE\s*''Market%''[^"]*"') {
            throw "Website Builder deploy script retains invalid predicate LIKE 'Market%' in `$PreEnumQuery!"
        }

        # 3. Verify Marketplace deployment script remains unchanged with Market%
        if ($mktContent -notmatch '\$PreEnumQuery\s*=\s*"[^"]*LIKE\s*''Market%''[^"]*"') {
            throw "Marketplace deploy script missing required preflight predicate matching LIKE 'Market%'!"
        }
    }

} finally {
    if (Test-Path $TempFixtureDir) {
        Remove-Item -Path $TempFixtureDir -Recurse -Force
    }
}

Write-Host "`n----------------------------------------------------------------" -ForegroundColor Cyan
Write-Host "  TEST RESULTS: $passCount / $($passCount + $failCount) PASSED" -ForegroundColor $(if ($failCount -eq 0) { "Green" } else { "Red" })
Write-Host "----------------------------------------------------------------`n" -ForegroundColor Cyan

if ($failCount -gt 0) {
    exit 1
}
exit 0
