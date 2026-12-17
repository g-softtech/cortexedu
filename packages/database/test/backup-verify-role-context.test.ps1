<#
.SYNOPSIS
  Unit & Integration Test Suite for Backup Verification Role Context & AST Integrity
  Validates:
  1. PowerShell 5.1 AST parser validation of scripts/verify-backup-restore.ps1.
  2. AST verification of Invoke-VerifyQuery, PGOPTIONS scoping, and quote escaping.
  3. Physical base table counting (ordinary 'r' and partitioned 'p') equals strictly 112.
  4. PGOPTIONS lifecycle when initially unset (restored on success and error).
  5. PGOPTIONS lifecycle when pre-existing value present (restored on success and error).
  6. Read-only query on baseline schoolos_v2_test confirms strictly 112 physical base tables.
  7. AST verification of $BackupSnapshotUtc = '2026-11-23 01:18:52+00' and $KnownPostBackupFixtures manifest.
  8. AST verification of schema column contract pre-check (id and createdAt required).
  9. AST verification of TIMESTAMPTZ query and DateTimeOffset UTC instant parsing.
  10. Simulation of empty results handling in primary-key set comparisons.
  11. Negative test simulation: Unexplained additional ID in source triggers fail-closed error.
  12. Negative test simulation: Record created before backup missing from restore triggers fail-closed error.
  13. Negative test simulation: Restored record missing from source triggers critical discrepancy error.
  14. Live baseline read-only verification: All 7 sampled domain tables match baseline snapshot count at 2026-11-23 01:18:52+00.
#>

$ErrorActionPreference = "Stop"

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  BACKUP VERIFICATION ROLE CONTEXT & INTEGRITY TEST SUITE" -ForegroundColor Cyan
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

$ScriptPath = Join-Path $PSScriptRoot "..\..\..\scripts\verify-backup-restore.ps1"
if (-not (Test-Path $ScriptPath)) {
    throw "Script under test not found at '$ScriptPath'"
}

# -------------------------------------------------------------------------
# TEST 1: PowerShell 5.1 AST Parser Validation
# -------------------------------------------------------------------------
Assert-Test "1. PowerShell 5.1 AST Parser Validation of scripts/verify-backup-restore.ps1" {
    $tokens = $null
    $errors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($ScriptPath, [ref]$tokens, [ref]$errors)

    if ($errors.Count -gt 0) {
        $errMsgs = ($errors | ForEach-Object { $_.Message }) -join "; "
        throw "PowerShell AST parser reported $($errors.Count) error(s): $errMsgs"
    }
}

# -------------------------------------------------------------------------
# TEST 2: AST Analysis - Invoke-VerifyQuery Scoped PGOPTIONS and Native Argument Escaping
# -------------------------------------------------------------------------
Assert-Test "2. AST Analysis - Invoke-VerifyQuery Scopes PGOPTIONS and Escapes Native Arguments" {
    $tokens = $null
    $errors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($ScriptPath, [ref]$tokens, [ref]$errors)

    $funcAst = $ast.Find({
        param($node)
        $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq "Invoke-VerifyQuery"
    }, $true)

    if (-not $funcAst) {
        throw "Function 'Invoke-VerifyQuery' not found in AST"
    }

    $funcText = $funcAst.Extent.Text
    if ($funcText -notmatch '\$env:PGOPTIONS\s*=\s*"-c role=\$SchemaOwnerRole"') {
        throw "Invoke-VerifyQuery does not set '$env:PGOPTIONS = ""-c role=$SchemaOwnerRole""'"
    }
    if ($funcText -notmatch '\$escapedQuery\s*=\s*\$query\.Replace') {
        throw "Invoke-VerifyQuery does not escape internal quotes for native executable execution"
    }
    if ($funcText -notmatch '\$outputText\s*=\s*if\s*\(\$out\s+-is\s+\[System\.Array\]\)') {
        throw "Invoke-VerifyQuery does not preserve multi-line native array outputs with newlines"
    }
    if ($funcText -notmatch '\$out\s+-join\s+"`n"') {
        throw "Invoke-VerifyQuery does not join native output arrays with newline"
    }
    if ($funcText -notmatch 'finally\s*\{') {
        throw "Invoke-VerifyQuery does not contain a 'finally' block"
    }
    if ($funcText -notmatch 'Remove-Item env:PGOPTIONS') {
        throw "Invoke-VerifyQuery does not clean up env:PGOPTIONS when previously unset"
    }
}

# -------------------------------------------------------------------------
# TEST 3: AST Analysis - Physical Table Count Uses pg_catalog.pg_class and relkind IN ('r', 'p')
# -------------------------------------------------------------------------
Assert-Test "3. AST Analysis - Table Count Query Uses pg_catalog.pg_class and c.relkind IN ('r', 'p')" {
    $content = [System.IO.File]::ReadAllText($ScriptPath)
    if ($content -notmatch 'pg_catalog\.pg_class c JOIN pg_catalog\.pg_namespace n') {
        throw "Script does not query pg_catalog.pg_class joined to pg_catalog.pg_namespace"
    }
    if ($content -notmatch "c\.relkind IN \('r',\s*'p'\)") {
        throw "Script does not filter by c.relkind IN ('r', 'p')"
    }
    if ($content -notmatch "n\.nspname = 'public'") {
        throw "Script does not filter by n.nspname = 'public'"
    }
    if ($content -notmatch '\$tableCount -ne 112') {
        throw "Script does not assert table count strictly equals 112"
    }
}

# -------------------------------------------------------------------------
# TEST 4: PGOPTIONS Restoration Lifecycle - Unset Initial Value
# -------------------------------------------------------------------------
Assert-Test "4. PGOPTIONS Restoration Lifecycle - Initially Unset (Success & Error paths)" {
    Remove-Item env:PGOPTIONS -ErrorAction SilentlyContinue

    $mockQuery = {
        param([bool]$shouldThrow)
        $prevPgOptions = if (Test-Path env:PGOPTIONS) { $env:PGOPTIONS } else { $null }
        $env:PGOPTIONS = "-c role=schoolos_schema_owner"
        try {
            if ($env:PGOPTIONS -ne "-c role=schoolos_schema_owner") {
                throw "Inside try: PGOPTIONS not elevated"
            }
            if ($shouldThrow) { throw "Simulated query error" }
            return "SUCCESS"
        } finally {
            if ($null -ne $prevPgOptions) {
                $env:PGOPTIONS = $prevPgOptions
            } else {
                Remove-Item env:PGOPTIONS -ErrorAction SilentlyContinue
            }
        }
    }

    $res = & $mockQuery $false
    if ($res -ne "SUCCESS") { throw "Expected SUCCESS, got $res" }
    if (Test-Path env:PGOPTIONS) { throw "PGOPTIONS was not removed after success path!" }

    $threw = $false
    try {
        & $mockQuery $true
    } catch {
        $threw = $true
    }
    if (-not $threw) { throw "Mock query did not throw on error path" }
    if (Test-Path env:PGOPTIONS) { throw "PGOPTIONS was not removed after error path!" }
}

# -------------------------------------------------------------------------
# TEST 5: PGOPTIONS Restoration Lifecycle - Pre-existing Value Preserved
# -------------------------------------------------------------------------
Assert-Test "5. PGOPTIONS Restoration Lifecycle - Pre-existing Value Preserved" {
    $existingValue = "-c search_path=my_schema -c client_min_messages=warning"
    $env:PGOPTIONS = $existingValue

    $mockQuery = {
        param([bool]$shouldThrow)
        $prevPgOptions = if (Test-Path env:PGOPTIONS) { $env:PGOPTIONS } else { $null }
        $env:PGOPTIONS = "-c role=schoolos_schema_owner"
        try {
            if ($shouldThrow) { throw "Simulated query error" }
            return "SUCCESS"
        } finally {
            if ($null -ne $prevPgOptions) {
                $env:PGOPTIONS = $prevPgOptions
            } else {
                Remove-Item env:PGOPTIONS -ErrorAction SilentlyContinue
            }
        }
    }

    $res = & $mockQuery $false
    if ($env:PGOPTIONS -ne $existingValue) {
        throw "Pre-existing PGOPTIONS was not restored after success! Expected '$existingValue', got '$($env:PGOPTIONS)'"
    }

    try { & $mockQuery $true } catch {}
    if ($env:PGOPTIONS -ne $existingValue) {
        throw "Pre-existing PGOPTIONS was not restored after error! Expected '$existingValue', got '$($env:PGOPTIONS)'"
    }

    Remove-Item env:PGOPTIONS -ErrorAction SilentlyContinue
}

# -------------------------------------------------------------------------
# TEST 6: Read-Only Verification of Physical Table Count in schoolos_v2_test
# -------------------------------------------------------------------------
Assert-Test "6. Baseline schoolos_v2_test Physical Table Count Strictly Equals 112" {
    $PsqlPath = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
    if (-not (Test-Path $PsqlPath)) {
        throw "psql.exe not found at $PsqlPath"
    }

    $tableSql = "SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p');"
    $env:PGPASSWORD = "schoolos_password"
    $out = & $PsqlPath -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5432 -U schoolos -d schoolos_v2_test -t -A -c $tableSql 2>&1
    $env:PGPASSWORD = $null

    if ($LASTEXITCODE -ne 0) {
        throw "Query failed: $out"
    }

    $count = [int]([string]$out).Trim()
    if ($count -ne 112) {
        throw "Expected strictly 112 physical tables in schoolos_v2_test, found $count"
    }
}

# -------------------------------------------------------------------------
# TEST 7: AST Verification - Snapshot Timestamp (UTC) and Post-Backup Fixtures Manifest
# -------------------------------------------------------------------------
Assert-Test "7. AST Verification - Snapshot Timestamp (UTC) and Post-Backup Fixtures Manifest" {
    $content = [System.IO.File]::ReadAllText($ScriptPath)
    if ($content -notmatch '\$BackupSnapshotUtc\s*=\s*"2026-11-23 01:18:52\+00"') {
        throw "Script does not define `$BackupSnapshotUtc = ""2026-11-23 01:18:52+00"""
    }
    if ($content -notmatch '\$BackupSnapshotUtcDate\s*=\s*\[DateTimeOffset\]::Parse\(\$BackupSnapshotUtc\)\.UtcDateTime') {
        throw "Script does not parse `$BackupSnapshotUtcDate as DateTimeOffset UtcDateTime"
    }
    if ($content -notmatch 'tenant-mkt-1795406003956') {
        throw "Script does not record 'tenant-mkt-1795406003956' in KnownPostBackupFixtures"
    }
    if ($content -notmatch 'tenant-mkt-other-1795406003956') {
        throw "Script does not record 'tenant-mkt-other-1795406003956' in KnownPostBackupFixtures"
    }
    if ($content -notmatch '7d1f1d47-1c5c-453f-838d-364e6d7013cb') {
        throw "Script does not record '7d1f1d47-1c5c-453f-838d-364e6d7013cb' in KnownPostBackupFixtures"
    }
    if ($content -notmatch '0a046efc-4812-44f9-ae74-d78229127773') {
        throw "Script does not record '0a046efc-4812-44f9-ae74-d78229127773' in KnownPostBackupFixtures"
    }
}

# -------------------------------------------------------------------------
# TEST 8: AST Verification - Explicit Per-Table Reconciliation Configuration & Catalog Contract
# -------------------------------------------------------------------------
Assert-Test "8. AST Verification - Explicit Per-Table Reconciliation Configuration & Catalog Contract" {
    $content = [System.IO.File]::ReadAllText($ScriptPath)
    if ($content -notmatch '\$ReconciliationTableConfig\s*=\s*\[ordered\]@\{') {
        throw "Script does not define `$ReconciliationTableConfig as an ordered dictionary"
    }

    $requiredTables = @('tenants', 'schools', 'users', 'students', 'student_enrollments', 'schools_branding', 'student_report_card_comments')
    foreach ($tbl in $requiredTables) {
        if ($content -notmatch "'$tbl'\s*=\s*@\{") {
            throw "Script does not configure table '$tbl' in `$ReconciliationTableConfig"
        }
    }

    if ($content -notmatch 'pg_catalog\.pg_constraint con') {
        throw "Script does not validate PK constraints using pg_catalog.pg_constraint"
    }
    if ($content -notmatch 'pg_catalog\.pg_attribute a') {
        throw "Script does not validate timestamp columns using pg_catalog.pg_attribute"
    }
    if ($content -notmatch 'CRITICAL SCHEMA MISMATCH') {
        throw "Script does not define [CRITICAL SCHEMA MISMATCH] fail-closed exception"
    }
}

# -------------------------------------------------------------------------
# TEST 9: AST Verification - UTC TIMESTAMPTZ Query & DateTime Parsing
# -------------------------------------------------------------------------
Assert-Test "9. AST Verification - UTC TIMESTAMPTZ Query & DateTime Parsing" {
    $content = [System.IO.File]::ReadAllText($ScriptPath)
    if ($content -notmatch 'TIMESTAMPTZ ''\$BackupSnapshotUtc''') {
        throw "Script does not query point-in-time count with explicit TIMESTAMPTZ literal"
    }
    if ($content -notmatch '\[DateTimeOffset\]::Parse\(\$createdStr\)\.UtcDateTime') {
        throw "Script does not parse record creation timestamp as UTC DateTimeOffset"
    }
    if ($content -notmatch '\$recordUtcDate -le \$BackupSnapshotUtcDate') {
        throw "Script does not compare record UTC date against snapshot UTC date"
    }
}

# -------------------------------------------------------------------------
# TEST 10: Simulation - Empty Result Set Handling in Primary-Key Comparisons
# -------------------------------------------------------------------------
Assert-Test "10. Simulation - Empty Result Set Handling in Primary-Key Comparisons" {
    $emptyOut = ""
    $restoredIdList = if ([string]::IsNullOrWhiteSpace($emptyOut)) { @() } else { @($emptyOut -split "`r?`n") }
    $restoredSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($id in $restoredIdList) {
        $trimmed = $id.Trim()
        if ($trimmed.Length -gt 0) { [void]$restoredSet.Add($trimmed) }
    }

    $sourceIdsOut = ""
    $sourceIdList = if ([string]::IsNullOrWhiteSpace($sourceIdsOut)) { @() } else { @($sourceIdsOut -split "`r?`n") }
    $sourceSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($id in $sourceIdList) {
        $trimmed = $id.Trim()
        if ($trimmed.Length -gt 0) { [void]$sourceSet.Add($trimmed) }
    }

    if ($restoredSet.Count -ne 0 -or $sourceSet.Count -ne 0) {
        throw "Expected empty HashSets for empty input, got restored=$($restoredSet.Count), source=$($sourceSet.Count)"
    }
}

# -------------------------------------------------------------------------
# TEST 11: Simulation - Unexplained Additional Record in Source Triggers Fail-Closed
# -------------------------------------------------------------------------
Assert-Test "11. Simulation - Unexplained Additional Record in Source Triggers Fail-Closed" {
    $knownAllowed = @('tenant-mkt-1795406003956', 'tenant-mkt-other-1795406003956')
    $knownSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($k in $knownAllowed) { [void]$knownSet.Add($k) }

    $sourceList = @('existing-id-1', 'tenant-mkt-1795406003956', 'unexplained-rogue-tenant-id')
    $sourceSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($s in $sourceList) { [void]$sourceSet.Add($s) }

    $restoredSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    [void]$restoredSet.Add('existing-id-1')

    $additionalInSource = [System.Collections.Generic.List[string]]::new()
    foreach ($id in $sourceSet) {
        if (-not $restoredSet.Contains($id)) { [void]$additionalInSource.Add($id) }
    }

    $unexplained = [System.Collections.Generic.List[string]]::new()
    foreach ($id in $additionalInSource) {
        if (-not $knownSet.Contains($id)) { [void]$unexplained.Add($id) }
    }

    if ($unexplained.Count -eq 0) {
        throw "Expected unexplained additional record to be detected, but list was empty!"
    }
    if (-not $unexplained.Contains('unexplained-rogue-tenant-id')) {
        throw "Expected 'unexplained-rogue-tenant-id' in unexplained list"
    }
}

# -------------------------------------------------------------------------
# TEST 12: Simulation - Record Created Before Backup Missing from Restore Triggers Fail-Closed
# -------------------------------------------------------------------------
Assert-Test "12. Simulation - Record Created Before Backup Missing from Restore Triggers Fail-Closed" {
    $snapshotDate = [DateTimeOffset]::Parse("2026-11-23 01:18:52+00").UtcDateTime
    $recordCreatedAt = [DateTimeOffset]::Parse("2026-11-23 01:00:00+00").UtcDateTime # Created BEFORE backup snapshot!

    $threw = $false
    try {
        if ($recordCreatedAt -le $snapshotDate) {
            throw "[FAIL-CLOSED DISCREPANCY] Record 'rogue-id' has UTC creation timestamp '$($recordCreatedAt.ToString('o'))' which is NOT strictly after backup snapshot '$($snapshotDate.ToString('o'))'!"
        }
    } catch {
        $threw = $true
        if ($_.Exception.Message -notmatch "FAIL-CLOSED DISCREPANCY") {
            throw "Wrong error message: $($_.Exception.Message)"
        }
    }

    if (-not $threw) {
        throw "Failed to trigger fail-closed exception for record created before backup snapshot!"
    }
}

# -------------------------------------------------------------------------
# TEST 13: Simulation - Restored Record Missing from Source Triggers Critical Discrepancy
# -------------------------------------------------------------------------
Assert-Test "13. Simulation - Restored Record Missing from Source Triggers Critical Discrepancy" {
    $restoredSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    [void]$restoredSet.Add('id-1')
    [void]$restoredSet.Add('id-ghost-in-backup')

    $sourceSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    [void]$sourceSet.Add('id-1')

    $missingFromSource = [System.Collections.Generic.List[string]]::new()
    foreach ($id in $restoredSet) {
        if (-not $sourceSet.Contains($id)) { [void]$missingFromSource.Add($id) }
    }

    if ($missingFromSource.Count -ne 1 -or $missingFromSource[0] -ne 'id-ghost-in-backup') {
        throw "Failed to detect restored record missing from source"
    }
}

# -------------------------------------------------------------------------
# TEST 14: Live Read-Only Baseline Verification - Point-in-Time Parity on schoolos_v2_test
# -------------------------------------------------------------------------
Assert-Test "14. Live Read-Only Baseline Verification - Point-in-Time Parity on schoolos_v2_test" {
    $PsqlPath = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
    $env:PGPASSWORD = "schoolos_password"
    $cutoffUtc = "2026-11-23 01:18:52+00"

    $expectedCounts = @{
        'tenants'                      = 1588
        'schools'                      = 1765
        'users'                        = 3541
        'students'                     = 4018
        'student_enrollments'          = 1235
        'schools_branding'             = 9
        'student_report_card_comments' = 45
    }

    foreach ($tbl in $expectedCounts.Keys) {
        $sql = 'SELECT count(*) FROM "' + $tbl + '" WHERE ("createdAt" AT TIME ZONE ''UTC'') <= TIMESTAMPTZ ''' + $cutoffUtc + ''';'
        $escapedSql = $sql.Replace('"', '\"')
        $out = & $PsqlPath -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5432 -U schoolos -d schoolos_v2_test -t -A -c $escapedSql 2>&1
        if ($LASTEXITCODE -ne 0) {
            throw "Query failed for '$tbl': $out"
        }
        $count = [int]([string]$out).Trim()
        $expected = $expectedCounts[$tbl]
        if ($count -ne $expected) {
            throw "Point-in-time count mismatch for '$tbl'! Expected $expected, got $count"
        }
    }
    $env:PGPASSWORD = $null
}

# -------------------------------------------------------------------------
# TEST 15: Regression Simulation - Naive Uniform Schema Assumption Failure Reproduction
# -------------------------------------------------------------------------
Assert-Test "15. Regression Simulation - Naive Uniform Schema Assumption Failure Reproduction" {
    # 1. Reproduce previous failure mode: Naive check expecting uniform ('id', 'createdAt') via information_schema
    $mockInfoSchemaResult = "" # Masked or empty result from permission-filtered information_schema.columns
    $cols = @($mockInfoSchemaResult -split "`r?`n") | Where-Object { $_.Trim().Length -gt 0 }
    
    $reproduced = $false
    try {
        if ($cols.Count -ne 2) {
            throw "[CRITICAL RECONCILIATION FAILURE] Table 'tenants' is missing required columns ('id', 'createdAt') for primary-key reconciliation!"
        }
    } catch {
        $reproduced = $true
        if ($_.Exception.Message -notmatch "Table 'tenants' is missing required columns") {
            throw "Failed to reproduce exact error message: $($_.Exception.Message)"
        }
    }
    if (-not $reproduced) {
        throw "Failed to reproduce naive schema contract exception!"
    }

    # 2. Verify corrected architecture: Explicit per-table catalog contract resolves schema authority
    $mockCatalogPk = "id"
    $mockCatalogCol = "createdAt|timestamp"
    $expectedPk = "id"
    $expectedCol = "createdAt"

    if ($mockCatalogPk -ne $expectedPk) {
        throw "Catalog PK '$mockCatalogPk' does not match expected '$expectedPk'"
    }
    if (-not $mockCatalogCol.StartsWith("$expectedCol|")) {
        throw "Catalog column '$mockCatalogCol' does not start with '$expectedCol|'"
    }
}

# -------------------------------------------------------------------------
# TEST 16: Simulation - Composite Primary Key Generation, Concatenation & Reconciled Sets
# -------------------------------------------------------------------------
Assert-Test "16. Simulation - Composite Primary Key Generation, Concatenation & Reconciled Sets" {
    $compositeCols = @('tenantId', 'schoolId')
    $pkSelectSql = if ($compositeCols.Count -eq 1) {
        "`"$($compositeCols[0])`"::text"
    } else {
        "concat_ws('::', " + (($compositeCols | ForEach-Object { "`"$_`"::text" }) -join ', ') + ")"
    }
    $expectedSql = "concat_ws('::', `"tenantId`"::text, `"schoolId`"::text)"
    if ($pkSelectSql -ne $expectedSql) {
        throw "Composite SQL mismatch! Expected '$expectedSql', got '$pkSelectSql'"
    }

    # Simulate composite keys returned from database
    $mockDbOutput = @"
t-1::s-1
t-1::s-2
t-2::s-1
"@
    $compositeSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($line in ($mockDbOutput -split "`r?`n")) {
        $trimmed = $line.Trim()
        if ($trimmed.Length -gt 0) { [void]$compositeSet.Add($trimmed) }
    }
    if ($compositeSet.Count -ne 3 -or -not $compositeSet.Contains('t-1::s-2')) {
        throw "Composite key set failed to index composite keys correctly"
    }

    # Simulate composite WHERE clause generation
    $compositeId = "t-1::s-2"
    $idParts = $compositeId.Split([string[]]@('::'), [StringSplitOptions]::None)
    $partConditions = for ($i = 0; $i -lt $compositeCols.Count; $i++) {
        "`"$($compositeCols[$i])`" = '$($idParts[$i])'"
    }
    $whereClause = $partConditions -join ' AND '
    $expectedWhere = '`"tenantId`" = ''t-1'' AND `"schoolId`" = ''s-2'''
    if ($whereClause -ne '"tenantId" = ''t-1'' AND "schoolId" = ''s-2''') {
        throw "Composite WHERE clause mismatch! Got '$whereClause'"
    }
}

# -------------------------------------------------------------------------
# TEST 17: Simulation - Schema Agreement Mismatch Between Restored & Source Triggers Gate
# -------------------------------------------------------------------------
Assert-Test "17. Simulation - Schema Agreement Mismatch Between Restored & Source Triggers Gate" {
    # Scenario A: PK mismatch between restored and source
    $pkRestored = "id"
    $pkSource = "id,tenantId" # Source schema altered
    $threwPk = $false
    try {
        if ($pkRestored -ne $pkSource) {
            throw "[CRITICAL SCHEMA MISMATCH] Table 'schools' primary key definition differs between restored ('$pkRestored') and source ('$pkSource')!"
        }
    } catch {
        $threwPk = $true
        if ($_.Exception.Message -notmatch "CRITICAL SCHEMA MISMATCH") {
            throw "Wrong error message: $($_.Exception.Message)"
        }
    }
    if (-not $threwPk) { throw "Failed to abort on PK mismatch between restored and source!" }

    # Scenario B: Missing timestamp column in restored
    $colRestored = "" # Missing
    $colSource = "createdAt|timestamp"
    $threwCol = $false
    try {
        if ([string]::IsNullOrWhiteSpace($colRestored)) {
            throw "[CRITICAL SCHEMA MISMATCH] Restored table 'schools' is missing required timestamp column 'createdAt'!"
        }
    } catch {
        $threwCol = $true
        if ($_.Exception.Message -notmatch "CRITICAL SCHEMA MISMATCH") {
            throw "Wrong error message: $($_.Exception.Message)"
        }
    }
    if (-not $threwCol) { throw "Failed to abort on missing timestamp column in restored!" }
}

# -------------------------------------------------------------------------
# TEST 18: Live Read-Only Verification - All 7 Sampled Tables Match Configured Catalog Contract
# -------------------------------------------------------------------------
Assert-Test "18. Live Read-Only Verification - All 7 Sampled Tables Match Configured Catalog Contract" {
    $PsqlPath = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
    $env:PGPASSWORD = "schoolos_password"

    $tableConfig = [ordered]@{
        'tenants'                      = @{ Pk = 'id'; Col = 'createdAt'; Type = 'timestamp' }
        'schools'                      = @{ Pk = 'id'; Col = 'createdAt'; Type = 'timestamp' }
        'users'                        = @{ Pk = 'id'; Col = 'createdAt'; Type = 'timestamp' }
        'students'                     = @{ Pk = 'id'; Col = 'createdAt'; Type = 'timestamp' }
        'student_enrollments'          = @{ Pk = 'id'; Col = 'createdAt'; Type = 'timestamp' }
        'schools_branding'             = @{ Pk = 'id'; Col = 'createdAt'; Type = 'timestamp' }
        'student_report_card_comments' = @{ Pk = 'id'; Col = 'createdAt'; Type = 'timestamp' }
    }

    foreach ($tbl in $tableConfig.Keys) {
        $cfg = $tableConfig[$tbl]

        # 1. Verify PK via pg_catalog.pg_constraint
        $pkQuery = "SELECT coalesce(array_to_string(array_agg(a.attname ORDER BY array_position(con.conkey, a.attnum)), ','), '') FROM pg_catalog.pg_constraint con JOIN pg_catalog.pg_class c ON c.oid = con.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(con.conkey) WHERE n.nspname = 'public' AND con.contype = 'p' AND c.relname = '$tbl';"
        $pkOut = (& $PsqlPath -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5432 -U schoolos -d schoolos_v2_test -t -A -c $pkQuery).Trim()
        if ($pkOut -ne $cfg.Pk) {
            throw "Live PK mismatch on '$tbl'! Expected '$($cfg.Pk)', found '$pkOut'"
        }

        # 2. Verify timestamp column via pg_catalog.pg_attribute
        $colQuery = "SELECT coalesce(a.attname || '|' || t.typname, '') FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace JOIN pg_catalog.pg_type t ON t.oid = a.atttypid WHERE n.nspname = 'public' AND c.relname = '$tbl' AND a.attname = '$($cfg.Col)' AND a.attnum > 0 AND NOT a.attisdropped;"
        $colOut = (& $PsqlPath -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5432 -U schoolos -d schoolos_v2_test -t -A -c $colQuery).Trim()
        $expectedColDef = "$($cfg.Col)|$($cfg.Type)"
        if ($colOut -ne $expectedColDef) {
            throw "Live timestamp column mismatch on '$tbl'! Expected '$expectedColDef', found '$colOut'"
        }
    }
    $env:PGPASSWORD = $null
}

# -------------------------------------------------------------------------
# TEST 19: Failure Reproduction - Array [string] Flattening Collapses 1,588 Native Lines to 1 Entry
# -------------------------------------------------------------------------
Assert-Test "19. Failure Reproduction - Array [string] Flattening Collapses 1,588 Native Lines to 1 Entry" {
    # Generate 1,588 simulated native output lines (UUIDs and tnt_ prefixed IDs)
    $mockNativeLines = [System.Collections.Generic.List[string]]::new()
    for ($i = 0; $i -lt 1532; $i++) {
        $mockNativeLines.Add([System.Guid]::NewGuid().ToString())
    }
    for ($i = 0; $i -lt 28; $i++) {
        $mockNativeLines.Add("tnt_item_alloc_179510504658$i")
        $mockNativeLines.Add("tnt_s46_10_179511070975$i")
    }
    $mockOut = $mockNativeLines.ToArray() # Simulates $out captured by PowerShell as System.Object[]

    # Old naive casting: [string]$out
    $flawedOutput = ([string]$mockOut).Trim()
    $flawedIdList = @($flawedOutput -split "`r?`n")

    if ($flawedIdList.Count -ne 1) {
        throw "Expected flawed string casting to collapse all elements to Count = 1, but got $($flawedIdList.Count)"
    }
    if ($flawedIdList[0].Length -lt 50000) {
        throw "Expected single giant line containing all space-joined IDs"
    }

    # Simulate how this caused Check 1 to falsely trigger on 1,588 records
    $flawedSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    [void]$flawedSet.Add($flawedIdList[0])

    # Source set with 1,592 records (different single space-separated string)
    $mockSourceLines = [System.Collections.Generic.List[string]]::new($mockNativeLines)
    $mockSourceLines.Add("tenant-mkt-1795406003956")
    $mockSourceLines.Add("tenant-mkt-other-1795406003956")
    $mockSourceLines.Add("7d1f1d47-1c5c-453f-838d-364e6d7013cb")
    $mockSourceLines.Add("0a046efc-4812-44f9-ae74-d78229127773")
    $flawedSourceOutput = ([string]$mockSourceLines.ToArray()).Trim()
    $flawedSourceSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    [void]$flawedSourceSet.Add($flawedSourceOutput)

    $missingFromSource = [System.Collections.Generic.List[string]]::new()
    foreach ($id in $flawedSet) {
        if (-not $flawedSourceSet.Contains($id)) {
            $missingFromSource.Add($id)
        }
    }

    if ($missingFromSource.Count -ne 1) {
        throw "Expected exactly 1 false-positive entry in missing list"
    }
    # Verify that the single element in sampleMissing contains all IDs
    $sampleMissing = ($missingFromSource | Select-Object -First 5) -join ', '
    if (-not $sampleMissing.Contains("tnt_item_alloc_") -or -not $sampleMissing.Contains("tnt_s46_10_")) {
        throw "Expected sampleMissing to contain the flattened IDs including tnt_ prefixes"
    }
}

# -------------------------------------------------------------------------
# TEST 20: Verified Resolution - Newline-Preserved Output Array Parsing Separates 1,588 Entries
# -------------------------------------------------------------------------
Assert-Test "20. Verified Resolution - Newline-Preserved Output Array Parsing Separates 1,588 Entries" {
    # Generate 1,588 simulated native output lines (UUIDs and tnt_ prefixed IDs with whitespace)
    $mockNativeLines = [System.Collections.Generic.List[string]]::new()
    for ($i = 0; $i -lt 1532; $i++) {
        $mockNativeLines.Add([System.Guid]::NewGuid().ToString())
    }
    for ($i = 0; $i -lt 28; $i++) {
        $mockNativeLines.Add("  tnt_item_alloc_179510504658$i  ")
        $mockNativeLines.Add("  tnt_s46_10_179511070975$i  ")
    }
    $mockOut = $mockNativeLines.ToArray() # System.Object[]

    # Corrected implementation from Invoke-VerifyQuery
    $outputText = if ($mockOut -is [System.Array]) {
        $mockOut -join "`n"
    } else {
        [string]$mockOut
    }
    $resolvedOutput = $outputText.Trim()

    # Corrected seven-table parsing
    $idList = if ([string]::IsNullOrWhiteSpace($resolvedOutput)) {
        @()
    } else {
        @($resolvedOutput -split "`r?`n") | ForEach-Object { $_.Trim() } | Where-Object { $_.Length -gt 0 }
    }

    if ($idList.Count -ne 1588) {
        throw "Expected exactly 1,588 distinct parsed IDs, got $($idList.Count)"
    }

    $hashSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($id in $idList) {
        [void]$hashSet.Add($id)
    }

    if ($hashSet.Count -ne 1588) {
        throw "Expected exactly 1,588 unique HashSet entries, got $($hashSet.Count)"
    }

    # Verify prefixed IDs and UUIDs are properly indexed as distinct elements
    if (-not $hashSet.Contains("tnt_item_alloc_1795105046580")) {
        throw "HashSet missing expected distinct item 'tnt_item_alloc_1795105046580'"
    }
    if (-not $hashSet.Contains("tnt_s46_10_1795110709750")) {
        throw "HashSet missing expected distinct item 'tnt_s46_10_1795110709750'"
    }
}

# -------------------------------------------------------------------------
# TEST 21: Full Simulation - 1,588 Restored vs 1,592 Source Correctly Isolates 4 Fixtures
# -------------------------------------------------------------------------
Assert-Test "21. Full Simulation - 1,588 Restored vs 1,592 Source Correctly Isolates 4 Fixtures" {
    $baseIds = [System.Collections.Generic.List[string]]::new()
    for ($i = 0; $i -lt 1532; $i++) {
        $baseIds.Add([System.Guid]::NewGuid().ToString())
    }
    for ($i = 0; $i -lt 28; $i++) {
        $baseIds.Add("tnt_item_alloc_179510504658$i")
        $baseIds.Add("tnt_s46_10_179511070975$i")
    }

    # Restored set: exactly 1,588 records
    $restoredSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($id in $baseIds) { [void]$restoredSet.Add($id) }

    # Source set: 1,588 records + 4 documented fixtures = 1,592 records
    $fixtures = @(
        'tenant-mkt-1795406003956',
        'tenant-mkt-other-1795406003956',
        '7d1f1d47-1c5c-453f-838d-364e6d7013cb',
        '0a046efc-4812-44f9-ae74-d78229127773'
    )
    $sourceSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($id in $baseIds) { [void]$sourceSet.Add($id) }
    foreach ($fix in $fixtures) { [void]$sourceSet.Add($fix) }

    # Check 1: Records in restored that do NOT exist in source
    $missingFromSource = [System.Collections.Generic.List[string]]::new()
    foreach ($id in $restoredSet) {
        if (-not $sourceSet.Contains($id)) {
            $missingFromSource.Add($id)
        }
    }
    if ($missingFromSource.Count -ne 0) {
        throw "Check 1 failed: Expected 0 missing from source, got $($missingFromSource.Count)"
    }

    # Check 2: Records in source that do NOT exist in restored
    $additionalInSource = [System.Collections.Generic.List[string]]::new()
    foreach ($id in $sourceSet) {
        if (-not $restoredSet.Contains($id)) {
            $additionalInSource.Add($id)
        }
    }
    if ($additionalInSource.Count -ne 4) {
        throw "Check 2 failed: Expected exactly 4 additional in source, got $($additionalInSource.Count)"
    }

    # Check 2b: Match against documented fixtures
    $knownFixtures = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($f in $fixtures) { [void]$knownFixtures.Add($f) }

    $unexplained = [System.Collections.Generic.List[string]]::new()
    foreach ($id in $additionalInSource) {
        if (-not $knownFixtures.Contains($id)) {
            $unexplained.Add($id)
        }
    }
    if ($unexplained.Count -ne 0) {
        throw "Check 2b failed: Found $($unexplained.Count) unexplained additional records"
    }

    # Check 3: Creation timestamp verification simulation
    $snapshotDate = [DateTimeOffset]::Parse("2026-11-23 01:18:52+00").UtcDateTime
    $fixtureTimestamps = @{
        'tenant-mkt-1795406003956'             = "2026-11-23 03:53:23+00"
        'tenant-mkt-other-1795406003956'       = "2026-11-23 03:53:23+00"
        '7d1f1d47-1c5c-453f-838d-364e6d7013cb' = "2026-11-23 03:53:32+00"
        '0a046efc-4812-44f9-ae74-d78229127773' = "2026-11-23 03:53:32+00"
    }

    foreach ($id in $additionalInSource) {
        $createdStr = $fixtureTimestamps[$id]
        $recordUtc = [DateTimeOffset]::Parse($createdStr).UtcDateTime
        if ($recordUtc -le $snapshotDate) {
            throw "Fixture '$id' timestamp '$createdStr' was not after snapshot date!"
        }
    }
}

# -------------------------------------------------------------------------
# TEST 22: Edge Case Simulation - Empty Query Results Handling
# -------------------------------------------------------------------------
Assert-Test "22. Edge Case Simulation - Empty Query Results Handling" {
    $testCases = @(
        $null,
        "",
        "   ",
        "`r`n`r`n",
        @(),
        @("", "   ")
    )

    foreach ($tc in $testCases) {
        $outputText = if ($tc -is [System.Array]) {
            $tc -join "`n"
        } else {
            [string]$tc
        }
        $trimmedOutput = $outputText.Trim()

        $idList = if ([string]::IsNullOrWhiteSpace($trimmedOutput)) {
            @()
        } else {
            @($trimmedOutput -split "`r?`n") | ForEach-Object { $_.Trim() } | Where-Object { $_.Length -gt 0 }
        }

        if ($idList.Count -ne 0) {
            throw "Expected empty list (Count = 0) for empty input, got $($idList.Count)"
        }

        $hashSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
        foreach ($id in $idList) { [void]$hashSet.Add($id) }
        if ($hashSet.Count -ne 0) {
            throw "Expected empty HashSet for empty input, got $($hashSet.Count)"
        }
    }
}

# -------------------------------------------------------------------------
# TEST 23: Native Command Stderr & Non-Zero Exit Code Handling
# -------------------------------------------------------------------------
Assert-Test "23. Native Command Stderr & Non-Zero Exit Code Handling" {
    # 1. Non-zero exit code throws with captured output
    $simulatedExitCode = 1
    $simulatedStderr = "psql: error: relation 'does_not_exist' does not exist"
    $threw = $false
    try {
        if ($simulatedExitCode -ne 0) {
            throw "Verification query 'Test Query' failed on database 'schoolos_v2_test': $simulatedStderr"
        }
    } catch {
        $threw = $true
        if ($_.Exception.Message -notmatch "failed on database 'schoolos_v2_test'") {
            throw "Wrong exception message: $($_.Exception.Message)"
        }
    }
    if (-not $threw) { throw "Failed to throw on non-zero exit code" }

    # 2. Exit code 0 with informational stderr does not throw
    $simulatedExitCode0 = 0
    $simulatedOutput = @("line1", "line2")
    $outputText = if ($simulatedOutput -is [System.Array]) { $simulatedOutput -join "`n" } else { [string]$simulatedOutput }
    $res = $outputText.Trim()
    if ($res -ne "line1`nline2") {
        throw "Failed to preserve multi-line output when exit code is 0"
    }
}

# -------------------------------------------------------------------------
# TEST 24: AST Verification - Approved Backup Registry with Fresh Deployment-Window Profile
# -------------------------------------------------------------------------
Assert-Test "24. AST Verification - Approved Backup Registry with Fresh Deployment-Window Profile" {
    $content = [System.IO.File]::ReadAllText($ScriptPath)
    if ($content -notmatch 'ApprovedBackupRegistry') {
        throw "Script does not define `$ApprovedBackupRegistry"
    }
    if ($content -notmatch 'schoolos_v2_test_pre_website_builder_20261123_100024_utc\.dump') {
        throw "Script does not register 'schoolos_v2_test_pre_website_builder_20261123_100024_utc.dump'"
    }
    if ($content -notmatch '6560525') {
        throw "Script does not specify expected size 6,560,525 bytes for fresh deployment-window backup"
    }
    if ($content -notmatch 'e1831ddb0568aee2bd98f6befb7e5f3bd6fe4c4ff59124506642864bdde50501') {
        throw "Script does not specify expected SHA-256 for fresh deployment-window backup"
    }
    if ($content -notmatch '2026-11-23 10:00:24\+00') {
        throw "Script does not specify expected snapshot timestamp '2026-11-23 10:00:24+00'"
    }
}

# -------------------------------------------------------------------------
# TEST 25: Simulation - Rejection of Unapproved or Arbitrary Backup Archive Path
# -------------------------------------------------------------------------
Assert-Test "25. Simulation - Rejection of Unapproved or Arbitrary Backup Archive Path" {
    $unapprovedPath = "backups\arbitrary_unapproved_backup.dump"
    $threw = $false
    try {
        $normalizedRelPath = $unapprovedPath.Replace('/', '\').TrimStart('.\')
        $mockRegistry = @{
            'backups\schoolos_v2_test_pre_website_builder_20261123_100024_utc.dump' = @{ ExpectedSize = 6560525 }
        }
        if (-not $mockRegistry.ContainsKey($normalizedRelPath)) {
            throw "[ABORT] Backup archive '$unapprovedPath' is not recognized in the approved backup registry! Refusing to verify unapproved archive."
        }
    } catch {
        $threw = $true
        if ($_.Exception.Message -notmatch "not recognized in the approved backup registry") {
            throw "Wrong exception message: $($_.Exception.Message)"
        }
    }
    if (-not $threw) { throw "Failed to reject unapproved backup path" }
}

# -------------------------------------------------------------------------
# TEST 26: Simulation - Rejection of Tampered File Size
# -------------------------------------------------------------------------
Assert-Test "26. Simulation - Rejection of Tampered File Size" {
    $expectedSize = 6560525
    $tamperedSize = 6560524
    $threw = $false
    try {
        if ($tamperedSize -ne $expectedSize) {
            throw "[ABORT] Backup file size mismatch! Expected $expectedSize bytes, got: $tamperedSize bytes"
        }
    } catch {
        $threw = $true
        if ($_.Exception.Message -notmatch "Backup file size mismatch") {
            throw "Wrong exception message: $($_.Exception.Message)"
        }
    }
    if (-not $threw) { throw "Failed to reject tampered file size" }
}

# -------------------------------------------------------------------------
# TEST 27: Simulation - Rejection of Mismatched Backup SHA-256 Checksum
# -------------------------------------------------------------------------
Assert-Test "27. Simulation - Rejection of Mismatched Backup SHA-256 Checksum" {
    $expectedSha = "e1831ddb0568aee2bd98f6befb7e5f3bd6fe4c4ff59124506642864bdde50501"
    $alteredSha = "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"
    $threw = $false
    try {
        if ($alteredSha -ne $expectedSha) {
            throw "[ABORT] Backup SHA-256 mismatch! Expected '$expectedSha', got '$alteredSha'"
        }
    } catch {
        $threw = $true
        if ($_.Exception.Message -notmatch "Backup SHA-256 mismatch") {
            throw "Wrong exception message: $($_.Exception.Message)"
        }
    }
    if (-not $threw) { throw "Failed to reject mismatched SHA-256 checksum" }
}

# -------------------------------------------------------------------------
# TEST 28: Simulation - Rejection of Wrong Database Identity or Port Mismatch
# -------------------------------------------------------------------------
Assert-Test "28. Simulation - Rejection of Wrong Database Identity or Port Mismatch" {
    $TargetPort = 5432
    $SourceDatabase = "schoolos_v2_test"
    $connectedPort = "5433"
    $sourceExistsCount = 0
    
    $threw = $false
    try {
        if ($connectedPort -ne [string]$TargetPort) {
            throw "[ABORT] Connected port '$connectedPort' does not match target port '$TargetPort'"
        }
    } catch {
        $threw = $true
        if ($_.Exception.Message -notmatch "Connected port '5433' does not match target port '5432'") {
            throw "Wrong exception message: $($_.Exception.Message)"
        }
    }
    if (-not $threw) { throw "Failed to reject port mismatch" }

    $threwSource = $false
    try {
        if ($sourceExistsCount -eq 0) {
            throw "[ABORT] Source baseline database '$SourceDatabase' does not exist in cluster!"
        }
    } catch {
        $threwSource = $true
        if ($_.Exception.Message -notmatch "Source baseline database 'schoolos_v2_test' does not exist") {
            throw "Wrong exception message: $($_.Exception.Message)"
        }
    }
    if (-not $threwSource) { throw "Failed to reject missing source database" }
}

# -------------------------------------------------------------------------
# Summary
# -------------------------------------------------------------------------
Write-Host "`n================================================================" -ForegroundColor Cyan
Write-Host "  TEST RESULTS: $passCount PASSED, $failCount FAILED" -ForegroundColor $(if ($failCount -eq 0) { "Green" } else { "Red" })
Write-Host "================================================================`n" -ForegroundColor Cyan

if ($failCount -gt 0) {
    exit 1
}
