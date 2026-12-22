param(
    [Parameter(Mandatory)][string]$Path,
    [ValidatePattern('^[a-fA-F0-9]{40}$')][string]$Thumbprint,
    [switch]$VerifyOnly,
    [string]$NsisSource
)
$ErrorActionPreference = 'Stop'
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1"
$tool = (Get-Command signtool.exe -CommandType Application).Source
if (!$VerifyOnly) {
    if (!$Thumbprint) { throw 'A publisher thumbprint is required' }
    $cert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert |
        Where-Object { $_.Thumbprint -eq $Thumbprint }
    if (!$cert -or !$cert.HasPrivateKey -or $cert.Subject -eq $cert.Issuer -or !$cert.Verify()) {
        throw 'No usable code signing certificate in CurrentUser\My'
    }
    # NSIS passes a temporary path. Sign and verify a PE with an .exe extension.
    if ($NsisSource) { Copy-Item -LiteralPath $NsisSource -Destination $Path }
    & $tool sign /sha1 $Thumbprint /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 $Path
    if ($LASTEXITCODE -ne 0) { throw 'Signing or timestamping failed' }
}
& $tool verify /pa /all /tw /v $Path
if ($LASTEXITCODE -ne 0) { throw 'Authenticode verification failed or timestamp missing' }
$sig = Get-AuthenticodeSignature -LiteralPath $Path
$signer = $sig.SignerCertificate
if ($sig.Status -ne 'Valid' -or !$sig.TimeStamperCertificate -or $signer.Subject -eq $signer.Issuer) {
    throw 'Expected a trusted signature and timestamp'
}
if ($Thumbprint) {
    if ($signer.Thumbprint -ne $Thumbprint) { throw 'Unexpected publisher' }
} elseif ((Split-Path -Leaf $Path) -ne 'WebView2Loader.dll' -or
          $signer.GetNameInfo('SimpleName', $false) -ne 'Microsoft Corporation') {
    throw 'Expected the Microsoft WebView2 loader'
}
if ($NsisSource) { Copy-Item -LiteralPath $Path -Destination $NsisSource -Force }
