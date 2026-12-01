# Phase 2 configuration and payload drills

Run these from the repository root in PowerShell. They exercise the same application
bootstrap used by `npm run start:dev`.

## Environment boot drills (AC2.1)

Each invalid configuration should print all applicable validation messages and exit
with code `1` before the server listens.

### Invalid `PORT`

```powershell
$env:PORT = 'abc'
npm run start:dev
$LASTEXITCODE
Remove-Item Env:PORT
```

Expected: a `PORT` validation error and exit code `1`.

### Report multiple invalid variables

```powershell
$env:PORT = 'abc'
$env:MAX_PAGE_SIZE = '0'
npm run start:dev
$LASTEXITCODE
Remove-Item Env:PORT
Remove-Item Env:MAX_PAGE_SIZE
```

Expected: both `PORT` and `MAX_PAGE_SIZE` errors appear, with exit code `1`.

### Cross-field page-size validation

```powershell
$env:DEFAULT_PAGE_SIZE = '50'
$env:MAX_PAGE_SIZE = '10'
npm run start:dev
$LASTEXITCODE
Remove-Item Env:DEFAULT_PAGE_SIZE
Remove-Item Env:MAX_PAGE_SIZE
```

Expected: the `DEFAULT_PAGE_SIZE must not exceed MAX_PAGE_SIZE` error and exit
code `1`.

### Valid configuration

```powershell
$env:PORT = '3000'
$env:DEFAULT_PAGE_SIZE = '20'
$env:MAX_PAGE_SIZE = '100'
npm run start:dev
```

Expected: the app starts and listens on port 3000. Stop it with Ctrl+C, then remove
the temporary overrides:

```powershell
Remove-Item Env:PORT
Remove-Item Env:DEFAULT_PAGE_SIZE
Remove-Item Env:MAX_PAGE_SIZE
```

## Oversized JSON request (AC2.2)

The explicit JSON limit is 256 KiB. To generate a request body larger than that
without committing a huge literal to the `.http` file, run this in PowerShell while
the app is listening on port 3000:

```powershell
$body = @{ key = 'BIG01'; name = ('x' * (256 * 1024)) } | ConvertTo-Json -Compress
try {
  Invoke-WebRequest `
    -Uri 'http://127.0.0.1:3000/api/v1/projects' `
    -Method Post `
    -ContentType 'application/json' `
    -Headers @{ 'X-Org-Id' = '11111111-1111-4111-8111-111111111111' } `
    -Body $body
} catch {
  $_.Exception.Response.StatusCode
}
```

Expected: HTTP 413 Payload Too Large. The matching scenario is referenced from
`docs/http/phase2.http`.
