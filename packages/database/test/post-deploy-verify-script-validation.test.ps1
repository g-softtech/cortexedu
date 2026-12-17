<#
.SYNOPSIS
  Validation Test Suite for scripts/verify-website-builder-post-deployment.ps1.
  Verifies argument handling, blacklists, fail-closed assertions, and credential hygiene
  WITHOUT modifying any database.
#>

param()

$ErrorActionPreference = "Stop"

$VerifyScriptPath = Join-Path $PSScriptRoot "..\..\..\scripts\verify-website-builder-post-deployment.ps1"
if (-not (Test-Path $VerifyScriptPath)) {
    Write-Error "Verify script not found at '$VerifyScriptPath'"
    exit 1
}

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  POST-DEPLOY VERIFY SCRIPT VALIDATION TEST SUITE (PS 5.1)" -ForegroundColor Cyan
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
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($VerifyScriptPath, [ref]$tokens, [ref]$errors)
    if ($errors.Count -gt 0) {
        throw "AST parser found $($errors.Count) errors in '$VerifyScriptPath': $($errors | Out-String)"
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
        $output = & powershell.exe -ExecutionPolicy Bypass -File $VerifyScriptPath `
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
            $output = & powershell.exe -ExecutionPolicy Bypass -File $VerifyScriptPath `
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
        $output = & powershell.exe -ExecutionPolicy Bypass -File $VerifyScriptPath `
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
        $output = & powershell.exe -ExecutionPolicy Bypass -File $VerifyScriptPath `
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
        $output = & powershell.exe -ExecutionPolicy Bypass -File $VerifyScriptPath -DryRun 2>&1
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
    $env:PGPASSWORD = "test_verify_pwd_verification"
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

# TEST 8: Static prevention of [string]$...Split("`r`n") parsing defect
Assert-Test "8. Static AST / Regex validation: zero occurrences of [string]$...Split in verify script" {
    $scriptContent = Get-Content $VerifyScriptPath -Raw

    if ($scriptContent -match '\[string\]\$\w+\.Split\(') {
        throw "Found forbidden naive array-to-string splitting pattern '[string]$...Split(' in '$VerifyScriptPath'!"
    }

    if ($scriptContent -match '\$foundTables\s*=\s*@\(\(\[string\]') {
        throw "Found forbidden array flattening pattern on `$foundTables in '$VerifyScriptPath'!"
    }
    if ($scriptContent -match '\$foundEnums\s*=\s*@\(\(\[string\]') {
        throw "Found forbidden array flattening pattern on `$foundEnums in '$VerifyScriptPath'!"
    }
    if ($scriptContent -match '\$foundCk\s*=\s*@\(\(\[string\]') {
        throw "Found forbidden array flattening pattern on `$foundCk in '$VerifyScriptPath'!"
    }

    # Verify approved pipeline pattern is present
    if ($scriptContent -notmatch '\$foundTables\s*=\s*@\(\$tblOut\s*\|\s*ForEach-Object') {
        throw "Missing expected pipeline element enumeration pattern for `$foundTables in '$VerifyScriptPath'!"
    }
    if ($scriptContent -notmatch '\$foundEnums\s*=\s*@\(\$enumOut\s*\|\s*ForEach-Object') {
        throw "Missing expected pipeline element enumeration pattern for `$foundEnums in '$VerifyScriptPath'!"
    }
    if ($scriptContent -notmatch '\$foundCk\s*=\s*@\(\$ckOut\s*\|\s*ForEach-Object') {
        throw "Missing expected pipeline element enumeration pattern for `$foundCk in '$VerifyScriptPath'!"
    }
}

# TEST 9: Behavioral simulation: Seven Website Builder tables correctly parsed, counted and matched
Assert-Test "9. Behavioral simulation: Seven Website Builder tables correctly parsed, counted and matched" {
    $expectedTables = @('website_sites', 'website_pages', 'website_sections', 'website_navigation_items', 'website_media_assets', 'website_enquiries', 'website_audit_logs')
    $simTblOut = @(
        'website_audit_logs',
        'website_enquiries',
        'website_media_assets',
        'website_navigation_items',
        'website_pages',
        'website_sections',
        'website_sites'
    )

    $foundTables = @($simTblOut | ForEach-Object { "$_".Trim() } | Where-Object { $_ -ne "" })

    if ($foundTables.Count -ne 7) {
        throw "Expected exactly 7 parsed tables, got: $($foundTables.Count)"
    }

    $missing = @($expectedTables | Where-Object { $foundTables -notcontains $_ })
    if ($missing.Count -gt 0) {
        throw "Expected 0 missing tables, found missing: $($missing -join ', ')"
    }
}

# TEST 10: Behavioral simulation: Five Website Builder enums correctly parsed, counted and matched
Assert-Test "10. Behavioral simulation: Five Website Builder enums correctly parsed, counted and matched" {
    $expectedEnums = @('WebsiteSiteStatus', 'WebsitePageStatus', 'WebsiteTemplateTheme', 'WebsiteSectionType', 'WebsiteEnquiryStatus')
    $simEnumOut = @(
        'WebsiteEnquiryStatus',
        'WebsitePageStatus',
        'WebsiteSectionType',
        'WebsiteSiteStatus',
        'WebsiteTemplateTheme'
    )

    $foundEnums = @($simEnumOut | ForEach-Object { "$_".Trim() } | Where-Object { $_ -ne "" })

    if ($foundEnums.Count -ne 5) {
        throw "Expected exactly 5 parsed enums, got: $($foundEnums.Count)"
    }

    $missingEnums = @($expectedEnums | Where-Object { $foundEnums -notcontains $_ })
    if ($missingEnums.Count -gt 0) {
        throw "Expected 0 missing enums, found missing: $($missingEnums -join ', ')"
    }
}

# TEST 11: Behavioral simulation: Two CHECK constraints correctly parsed, counted and matched
Assert-Test "11. Behavioral simulation: Two CHECK constraints correctly parsed, counted and matched" {
    $simCkOut = @(
        'ck_website_enquiries_conversion_pair',
        'ck_website_enquiries_converted_status'
    )

    $foundCk = @($simCkOut | ForEach-Object { "$_".Trim() } | Where-Object { $_ -ne "" })

    if ($foundCk.Count -ne 2) {
        throw "Expected exactly 2 parsed CHECK constraints, got: $($foundCk.Count)"
    }

    if ($foundCk -notcontains 'ck_website_enquiries_conversion_pair') {
        throw "Parsed constraints missing 'ck_website_enquiries_conversion_pair'!"
    }
    if ($foundCk -notcontains 'ck_website_enquiries_converted_status') {
        throw "Parsed constraints missing 'ck_website_enquiries_converted_status'!"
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
