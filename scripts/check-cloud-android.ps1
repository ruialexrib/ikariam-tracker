# Read-only diagnostic for the configured private Worker. Do not log secrets or response bodies.
$ErrorActionPreference = 'Stop'
$config = Join-Path (Split-Path -Parent $PSScriptRoot) 'secrets/cloud.env'
try {
    $line = Get-Content -LiteralPath $config | Where-Object { $_ -match '^\s*TRACKER_API_URL\s*=' } | Select-Object -First 1
    if (!$line) { throw 'configuration' }
    $value = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")
    $uri = [Uri]$value
    if (!$uri.IsAbsoluteUri -or $uri.Scheme -ne 'https' -or !$uri.IsDefaultPort -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.Host -match '(^|\.)gameforge\.com$' -or $uri.AbsolutePath.TrimEnd('/') -notin @('', '/api/v1')) {
        throw 'configuration'
    }
    $base = $uri.GetLeftPart([UriPartial]::Authority) + '/api/v1'
} catch {
    Write-Output 'Invalid or missing private Worker configuration in secrets/cloud.env.'
    exit 1
}
Add-Type -AssemblyName System.Net.Http
$secret = Read-Host 'Introduce a credencial ANDROID_TOKEN (nao sera mostrada)' -AsSecureString
if ($secret.Length -eq 0) { Write-Output 'Credential missing.'; exit 1 }
$handler = [System.Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect = $false
$client = [System.Net.Http.HttpClient]::new($handler)
$client.Timeout = [TimeSpan]::FromSeconds(15)
try {
    $credential = [Net.NetworkCredential]::new('', $secret).Password
    $client.DefaultRequestHeaders.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $credential)
    foreach ($path in @('/accounts', '/android/update')) {
        $response = $null
        try {
            $response = $client.GetAsync($base + $path, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
            $status = [int]$response.StatusCode
            Write-Output ('{0}: HTTP {1}' -f $path, $status)
            if ($response.Headers.Contains('X-Tracker-Diagnostic')) {
                $code = @($response.Headers.GetValues('X-Tracker-Diagnostic'))[0]
                if ($code -match '^(accounts-list|accounts-dates|accounts-latest|accounts-reference|accounts-result|internal|github-network|github-rate-limit|github-status-[1-5][0-9]{2}|github-metadata)$') {
                    Write-Output ('Diagnostic: ' + $code)
                }
            }
            if ($path -eq '/android/update' -and $status -eq 200) {
                try {
                    $stream = $response.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
                    $buffer = New-Object byte[] 16385
                    $length = 0
                    while ($length -lt $buffer.Length) {
                        $n = $stream.Read($buffer, $length, $buffer.Length - $length)
                        if ($n -eq 0) { break }
                        $length += $n
                    }
                    if ($length -gt 16384) { throw 'response limit' }
                    $data = [Text.Encoding]::UTF8.GetString($buffer, 0, $length) | ConvertFrom-Json
                    if ($data.tag -match '^android-v\d{1,9}\.\d{1,9}\.\d{1,9}$') {
                        Write-Output ('Release: ' + $data.tag)
                    } else { Write-Output 'Release metadata: invalid' }
                } catch { Write-Output 'Release metadata: unavailable or invalid' }
            }
        } catch { Write-Output ('{0}: connection failed or timed out' -f $path) }
        finally { if ($null -ne $response) { $response.Dispose() } }
    }
} catch {
    Write-Output 'Diagnostic could not initialize.'
} finally {
    $client.Dispose()
    $secret.Dispose()
    Remove-Variable credential, secret -ErrorAction SilentlyContinue
}
