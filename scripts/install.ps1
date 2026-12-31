param(
    [string]$Vault = "",
    [switch]$AllVaults,
    [switch]$Antigravity = $true
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$InstallScript = Join-Path $ScriptDir "install.mjs"

$ArgsList = @($InstallScript)
if ($Vault -ne "") {
    $ArgsList += @("--vault", $Vault)
}
if ($AllVaults) {
    $ArgsList += "--all-vaults"
}
if ($Antigravity) {
    $ArgsList += "--antigravity"
}

& node @ArgsList
