param(
    [string]$Vault = "",
    [switch]$KeepMcp,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$UninstallScript = Join-Path $ScriptDir "uninstall.mjs"

$ArgsList = @($UninstallScript)
if ($Vault -ne "") {
    $ArgsList += @("--vault", $Vault)
}
if ($KeepMcp) {
    $ArgsList += "--keep-mcp"
}
if ($DryRun) {
    $ArgsList += "--dry-run"
}

& node @ArgsList
