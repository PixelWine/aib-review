# Push aib-review main and enable GitHub Pages.
# Reads the stored GitHub credential from Windows Credential Manager locally and never prints it.
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class CredManAibPub {
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "CredReadW")]
  public static extern bool CredRead(string target, int type, int flags, out IntPtr cred);
  [DllImport("advapi32.dll", SetLastError = true)]
  public static extern void CredFree(IntPtr cred);
}
"@

$ptr = [IntPtr]::Zero
if (-not [CredManAibPub]::CredRead('git:https://github.com', 1, 0, [ref]$ptr)) { Write-Output 'CREDREAD FAILED'; exit 1 }
try {
  $blobSize = [System.Runtime.InteropServices.Marshal]::ReadInt32($ptr, 32)
  $blobPtr = [System.Runtime.InteropServices.Marshal]::ReadIntPtr($ptr, 40)
  $userPtr = [System.Runtime.InteropServices.Marshal]::ReadIntPtr($ptr, 72)
  $user = [System.Runtime.InteropServices.Marshal]::PtrToStringUni($userPtr)
  $token = ''
  if ($blobSize -gt 0 -and $blobPtr -ne [IntPtr]::Zero) {
    $bytes = New-Object byte[] $blobSize
    [System.Runtime.InteropServices.Marshal]::Copy($blobPtr, $bytes, 0, $blobSize)
    $token = [System.Text.Encoding]::Unicode.GetString($bytes).TrimEnd([char]0)
    if (-not $token -or $token -match '[^\u0020-\u007E]') { $token = [System.Text.Encoding]::UTF8.GetString($bytes).TrimEnd([char]0) }
  }
} finally { [CredManAibPub]::CredFree($ptr) }
if (-not $token) { Write-Output 'NO TOKEN IN CREDENTIAL'; exit 1 }
if ($token.Contains(':')) { $parts = $token.Split(':', 2); if (-not $user) { $user = $parts[0] }; $token = $parts[1] }
Write-Output ("user: " + $user + " token-length: " + $token.Length)

$repo = Split-Path -Parent $PSScriptRoot
$pushUrl = "https://${user}:${token}@github.com/PixelWine/aib-review.git"
$pushed = $false
for ($i = 1; $i -le 5 -and -not $pushed; $i++) {
  Write-Output "push attempt $i"
  # git writes progress to stderr; capture it without letting $ErrorActionPreference treat it as a failure.
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $out = git -C $repo -c http.sslBackend=openssl -c http.proxy=http://127.0.0.1:7890 push $pushUrl main:main 2>&1
  $code = $LASTEXITCODE
  $ErrorActionPreference = $prevPref
  if ($code -ne 0) { $out | ForEach-Object { "$_" } | Where-Object { $_ -notmatch 'github\.com|token|@' } | Select-Object -First 4 | ForEach-Object { "  $_" } }
  if ($code -eq 0) { $pushed = $true } else { Start-Sleep -Seconds 3 }
}
if (-not $pushed) { Write-Output 'PUSH FAILED'; exit 1 }
Write-Output 'PUSH OK'

$env:GH_TOKEN = $token
$nodeExe = 'C:\Users\tyrosine\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
if (-not (Test-Path $nodeExe)) { $nodeExe = 'node' }
$js = @'
const h = {'Authorization':'Bearer '+process.env.GH_TOKEN,'Accept':'application/vnd.github+json','User-Agent':'aib-review-publisher','Content-Type':'application/json'};
const call = async (method, path, body) => {
  const r = await fetch('https://api.github.com'+path, {method, headers:h, body: body ? JSON.stringify(body) : undefined});
  let j = null; try { j = await r.json(); } catch (e) {}
  return {status:r.status, j};
};
(async () => {
  let r = await call('PUT', '/repos/PixelWine/aib-review/pages', {build_type:'legacy', source:{branch:'main', path:'/'}});
  console.log('pages create:', r.status, JSON.stringify(r.j).slice(0,300));
  for (let i=0;i<10;i++) {
    r = await call('GET', '/repos/PixelWine/aib-review/pages');
    console.log('pages status:', r.status, r.j && r.j.status, r.j && r.j.html_url);
    if (r.status === 200 && r.j && r.j.status === 'built') break;
    await new Promise(x => setTimeout(x, 4000));
  }
  r = await call('GET', '/repos/PixelWine/aib-review');
  console.log('repo:', r.status, r.j && r.j.html_url, 'has_pages:', r.j && r.j.has_pages, 'default_branch:', r.j && r.j.default_branch);
})();
'@
$jsPath = Join-Path $env:TEMP 'aib_enable_pages.mjs'
Set-Content -Path $jsPath -Value $js -Encoding utf8
& $nodeExe $jsPath
Remove-Item $jsPath -Force -ErrorAction SilentlyContinue
$env:GH_TOKEN = ''
