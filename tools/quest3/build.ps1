<#
Buduje i podpisuje BagaBoo dla Quest 3 jednym poleceniem (Windows, Linux, macOS). Wymaga edytora Unity 6000.3.31f1 z modułem Android Build Support (SDK, NDK, OpenJDK) i aktywnej licencji.
Kroki: klucz podpisu (tylko gdy go nie ma) -> konfiguracja projektu -> testy EditMode -> APK -> kontrola podpisu -> suma SHA-256.
Klucz i hasło leżą w katalogu -KeyDir na tym komputerze: nie trafiają do repozytorium, logów ani wiersza poleceń. Zrób ich kopię, bo bez nich nie da się wydać aktualizacji.
Użycie: powershell -ExecutionPolicy Bypass -File tools\quest3\build.ps1 [-Unity <ścieżka edytora>] [-Out <katalog>] [-SkipTests]
#>
param([string]$Unity, [string]$Out = (Join-Path $HOME 'BagaBoo-Builds/Quest3'), [string]$KeyDir = (Join-Path $HOME 'BagaBoo-Klucz-Quest'), [string]$Name = 'BagaBoo-Quest3-Preview', [switch]$SkipTests)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path; $project = Join-Path $root 'unity/BagaBooQuest'; $version = '6000.3.31f1'; $exe = if ($env:OS -eq 'Windows_NT') { '.exe' } else { '' }
function Stop-With([string]$text) { Write-Host ''; Write-Host "PRZERWANE: $text" -ForegroundColor Red; exit 1 }
function Step([string]$text) { Write-Host "== $text" -ForegroundColor Cyan }
function Quote([string]$a) { if ($a -match '\s') { '"' + $a + '"' } else { $a } }
function Invoke-Tool([string]$file, [string[]]$list) { $p = Start-Process -FilePath $file -ArgumentList (($list | ForEach-Object { Quote $_ }) -join ' ') -Wait -PassThru -NoNewWindow; return $p.ExitCode }

if (-not $Unity) {
    $places = @("$env:ProgramFiles/Unity/Hub/Editor/$version/Editor/Unity.exe", "$HOME/Unity/Hub/Editor/$version/Editor/Unity", "/Applications/Unity/Hub/Editor/$version/Unity.app/Contents/MacOS/Unity")
    $Unity = $places | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $Unity -or -not (Test-Path $Unity)) { Stop-With "nie widzę Unity $version. Zainstaluj je w Unity Hub (Installs, Install Editor, Archive) z modułem Android Build Support albo podaj -Unity <ścieżka>." }
$data = if ($Unity -like '*.app/*') { Join-Path (Split-Path (Split-Path (Split-Path (Split-Path $Unity)))) 'PlaybackEngines/AndroidPlayer' } else { Join-Path (Split-Path $Unity) 'Data/PlaybackEngines/AndroidPlayer' }
if (-not (Test-Path (Join-Path $data 'SDK/build-tools'))) { Stop-With 'ta instalacja Unity nie ma Android SDK. W Unity Hub dodaj moduły Android Build Support, Android SDK & NDK Tools i OpenJDK.' }

New-Item -ItemType Directory -Force -Path $Out, $KeyDir | Out-Null
$keystore = Join-Path $KeyDir 'bagaboo-quest.keystore'; $pass = Join-Path $KeyDir 'haslo.txt'; $alias = 'bagaboo'
if (Test-Path $keystore) { if (-not (Test-Path $pass)) { Stop-With "jest klucz $keystore, ale brakuje pliku z hasłem $pass. Niczego nie nadpisuję." } }
else {
    if (Test-Path $pass) { Stop-With "jest plik $pass bez klucza. Niczego nie nadpisuję." }
    Step 'Tworzę klucz podpisu (tylko raz)'
    $b = New-Object byte[] 24; $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($b); [IO.File]::WriteAllText($pass, [Convert]::ToBase64String($b).Replace('+', 'x').Replace('/', 'y').Replace('=', ''))
    if ($exe) { & icacls $KeyDir /inheritance:r /grant:r "$($env:USERNAME):(OI)(CI)F" | Out-Null } else { & chmod 700 $KeyDir; & chmod 600 $pass }
    $code = Invoke-Tool (Join-Path $data "OpenJDK/bin/keytool$exe") @('-genkeypair', '-keystore', $keystore, '-storetype', 'PKCS12', '-alias', $alias, '-keyalg', 'RSA', '-keysize', '4096', '-validity', '10950', '-dname', 'CN=BagaBoo', '-storepass:file', $pass, '-keypass:file', $pass)
    if ($code -ne 0 -or -not (Test-Path $keystore)) { Stop-With 'nie udało się utworzyć klucza' }
}

function Invoke-Unity([string]$what, [string[]]$more) {
    Step $what; $log = Join-Path $Out ('log-' + ($what -replace '\W+', '-') + '.txt'); $code = Invoke-Tool $Unity (@('-batchmode', '-nographics', '-projectPath', $project, '-buildTarget', 'Android', '-logFile', $log) + $more)
    if ($code -eq 0) { return }
    $text = if (Test-Path $log) { Get-Content $log } else { @() }
    if ($text -match 'No valid Unity Editor license') { Stop-With 'Unity nie ma aktywnej licencji. Otwórz Unity Hub, zaloguj się i aktywuj bezpłatną licencję Personal (Preferences, Licenses, Add), potem uruchom skrypt ponownie.' }
    $text | Select-String -Pattern 'error CS|Shader error|BuildFailedException|^Error ' | Select-Object -First 15 | ForEach-Object { Write-Host "   $_" }; Stop-With "$what, kod $code. Pełny log: $log"
}
Invoke-Unity 'Konfiguracja projektu' @('-quit', '-executeMethod', 'BagaBoo.EditorTools.BuildTool.Setup')
if (-not $SkipTests) { Invoke-Unity 'Testy EditMode' @('-runTests', '-testPlatform', 'EditMode', '-testResults', (Join-Path $Out 'testy-editmode.xml')) }
$apk = Join-Path $Out "$Name.apk"; $env:BAGABOO_KEYSTORE = $keystore; $env:BAGABOO_KEYSTORE_PASS_FILE = $pass; $env:BAGABOO_KEY_ALIAS = $alias
Invoke-Unity 'Budowanie APK' @('-quit', '-executeMethod', 'BagaBoo.EditorTools.BuildTool.Preview', '-out', $apk)
if (-not (Test-Path $apk)) { Stop-With 'Unity zakończyło pracę, ale nie ma pliku APK' }

Step 'Kontrola podpisu'
$tools = Get-ChildItem (Join-Path $data 'SDK/build-tools') -Directory | Sort-Object { [version]($_.Name -replace '[^\d.].*', '') } | Select-Object -Last 1; $jar = Join-Path $tools.FullName 'lib/apksigner.jar'
$code = Invoke-Tool (Join-Path $data "OpenJDK/bin/java$exe") @('-jar', $jar, 'verify', '--min-sdk-version', '32', '--print-certs', $apk); if ($code -ne 0) { Stop-With 'podpis APK jest nieprawidłowy' }
$sum = (Get-FileHash $apk -Algorithm SHA256).Hash.ToLower(); [IO.File]::WriteAllText("$apk.sha256", "$sum  $Name.apk`n")
$guide = @("BagaBoo dla Quest 3: instalacja", '', "1. W aplikacji Meta Horizon na telefonie włącz tryb programisty dla swoich gogli (wymaga konta programisty Meta).", "2. Podłącz gogle kablem USB i potwierdź w goglach zgodę na debugowanie.", "3. Otwórz SideQuest albo Meta Quest Developer Hub i przeciągnij plik $Name.apk. Można też wpisać: adb install -r $Name.apk", "4. W goglach otwórz Bibliotekę, wybierz Nieznane źródła i uruchom BagaBoo.", '', 'Aktualizacja: instaluj nową wersję na starą (install -r), wtedy zapis gry zostaje. Odinstalowanie usuwa zapis.', "Suma SHA-256: $sum")
[IO.File]::WriteAllLines((Join-Path $Out 'INSTALACJA_PL.txt'), $guide)
Write-Host ''; Write-Host "GOTOWE: $apk" -ForegroundColor Green; Write-Host ("Rozmiar: {0:N1} MB, SHA-256: {1}" -f ((Get-Item $apk).Length / 1MB), $sum); Write-Host "Zrób kopię katalogu z kluczem: $KeyDir"
