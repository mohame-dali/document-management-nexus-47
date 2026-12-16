# ==============================================================================
# DMS Local Windows USB Scanner Bridge (WIA COM + HTTP Listener)
# Listens on http://127.0.0.1:17284/ for browser-initiated local USB scanning.
# Zero external dependencies - uses built-in Windows PowerShell, .NET & WIA.
# ==============================================================================

$ErrorActionPreference = 'Stop'

$Port = 17284
if ($env:DMS_SCANNER_PORT -and ($env:DMS_SCANNER_PORT -match '^\d+$')) {
    $Port = [int]$env:DMS_SCANNER_PORT
}

$Prefix = "http://127.0.0.1:$Port/"

Add-Type -AssemblyName System.Drawing

$AgentLogDir = Join-Path $env:LOCALAPPDATA 'DMS-Local-Scanner'
$AgentLogFile = Join-Path $AgentLogDir 'agent.log'

function Write-AgentLog {
    param([string]$Message)
    try {
        if (-not (Test-Path -LiteralPath $AgentLogDir)) {
            New-Item -ItemType Directory -Path $AgentLogDir -Force | Out-Null
        }
        $line = '{0} [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $PID, $Message
        Add-Content -LiteralPath $AgentLogFile -Value $line -Encoding UTF8 -ErrorAction SilentlyContinue
    } catch {}
}

Write-AgentLog "Agent starting on $Prefix"

# --- NAPS2.Console.exe bridge (optional): exposes TWAIN-only drivers (e.g. EPSON) ---
$Script:Naps2Exe = $null
try {
    $naps2Candidates = @(
        $env:DMS_NAPS2_EXE,
        (Join-Path $PSScriptRoot 'naps2\App\NAPS2.Console.exe'),
        (Join-Path $env:ProgramFiles 'NAPS2\App\NAPS2.Console.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'NAPS2\App\NAPS2.Console.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\NAPS2\App\NAPS2.Console.exe')
    )
    foreach ($cand in $naps2Candidates) {
        if ($cand -and (Test-Path -LiteralPath $cand)) {
            $Script:Naps2Exe = $cand
            break
        }
    }
} catch {}
Write-AgentLog "NAPS2.Console.exe: $(if ($Script:Naps2Exe) { $Script:Naps2Exe } else { 'not found - WIA COM only' })"

function Get-Naps2Devices {
    param([Parameter(Mandatory = $true)][string]$Exe)
    $devices = New-Object System.Collections.ArrayList
    foreach ($drv in @('wia', 'twain')) {
        try {
            $output = & $Exe --listdevices --driver $drv --noprofile 2>$null
            foreach ($line in @($output)) {
                $name = ([string]$line).Trim()
                if ([string]::IsNullOrWhiteSpace($name)) { continue }
                if ($name -match '^(no devices|no scanner|aucun)') { continue }
                $null = $devices.Add([PSCustomObject]@{
                    id           = "naps2::$drv::$name"
                    name         = $name
                    manufacturer = ''
                    type         = "NAPS2 ($drv)"
                    driver       = $drv
                    naps2        = $true
                    isScanner    = $true
                    source       = 'usb-local'
                    isDefault    = $false
                })
            }
        } catch {
            Write-AgentLog "NAPS2 --listdevices ($drv) failed: $($_.Exception.Message)"
        }
    }
    return ,$devices.ToArray()
}

function Get-AllLocalScanners {
    $wia = @(Get-WiaScanners)
    if (-not $Script:Naps2Exe) {
        return ,$wia
    }
    $naps = @(Get-Naps2Devices -Exe $Script:Naps2Exe)
    $result = New-Object System.Collections.ArrayList
    $seenKeys = @{}
    foreach ($d in @($naps) + @($wia)) {
        $key = "$($d.source)::$($d.name)"
        if ($seenKeys.ContainsKey($key)) { continue }
        $seenKeys[$key] = $true
        $null = $result.Add($d)
    }
    if ($result.Count -gt 0 -and -not ($result | Where-Object { $_.isDefault })) {
        $result[0].isDefault = $true
    }
    return ,$result.ToArray()
}

function Invoke-Naps2Scan {
    param(
        [Parameter(Mandatory = $true)][string]$Exe,
        [string]$DeviceId,
        [int]$Dpi = 300,
        [string]$ColorMode = 'Color',
        [string]$Source = 'Flatbed',
        [string]$Format = 'pdf'
    )

    $driver = $null
    $deviceName = $null
    if ($DeviceId -match '^naps2::([^:]+)::(.+)$') {
        $driver = $Matches[1]
        $deviceName = $Matches[2]
    } elseif (-not [string]::IsNullOrWhiteSpace($DeviceId) -and $DeviceId -ne 'Not selected') {
        $deviceName = $DeviceId
    }

    $bitdepth = switch -Regex ($ColorMode) {
        'gray' { 'gray'; break }
        'black|bw|mono' { 'bw'; break }
        default { 'color' }
    }
    $isFeeder = ($Source -match 'feeder|adf')
    $napsSource = if ($isFeeder) { 'feeder' } else { 'glass' }
    $ext = switch -Regex ($Format.ToLower()) {
        'jpeg|jpg' { 'jpg'; break }
        'png' { 'png'; break }
        default { 'pdf' }
    }

    $outDir = Join-Path $env:TEMP ("dms-scan-" + [guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $outDir -Force
    $timestamp = (Get-Date).ToString('yyyyMMdd_HHmmss')
    $outFile = Join-Path $outDir "scan_$timestamp.$ext"

    $cliArgs = @('--noprofile', '-o', $outFile, '--dpi', [string]$Dpi, '--bitdepth', $bitdepth, '--source', $napsSource, '--pagesize', 'a4')
    if ($driver) { $cliArgs += @('--driver', $driver) }
    if ($deviceName) { $cliArgs += @('--device', $deviceName) }

    Write-AgentLog "NAPS2 scan: driver=$driver device='$deviceName' dpi=$Dpi bitdepth=$bitdepth source=$napsSource out=$outFile"
    & $Exe @cliArgs 2>&1 | Out-Null
    $exitCode = $LASTEXITCODE

    if ($exitCode -ne 0 -or -not (Test-Path -LiteralPath $outFile)) {
        Remove-Item -LiteralPath $outDir -Recurse -Force -ErrorAction SilentlyContinue
        throw [System.Exception]::new("NAPS2 scan failed (exit code $exitCode)")
    }

    $bytes = [System.IO.File]::ReadAllBytes($outFile)
    Remove-Item -LiteralPath $outDir -Recurse -Force -ErrorAction SilentlyContinue

    if ($null -eq $bytes -or $bytes.Length -eq 0) {
        throw [System.Exception]::new('NAPS2 returned an empty scan file')
    }

    $mime = switch ($ext) { 'jpg' { 'image/jpeg' } 'png' { 'image/png' } default { 'application/pdf' } }
    $pageCount = 1
    if ($ext -eq 'pdf') {
        $ascii = [System.Text.Encoding]::GetEncoding('ISO-8859-1').GetString($bytes)
        $pageCount = ([regex]::Matches($ascii, '/Type\s*/Page[^s/]')).Count
        if ($pageCount -lt 1) { $pageCount = 1 }
    }

    return @{
        Bytes     = $bytes
        Format    = $ext
        MimeType  = $mime
        FileName  = "scan_usb_$timestamp.$ext"
        PageCount = $pageCount
    }
}

function Invoke-LocalScan {
    param(
        [string]$DeviceId,
        [int]$Dpi = 300,
        [string]$ColorMode = 'Color',
        [string]$Source = 'Flatbed',
        [string]$Format = 'pdf'
    )
    if ($Script:Naps2Exe) {
        try {
            return (Invoke-Naps2Scan -Exe $Script:Naps2Exe -DeviceId $DeviceId -Dpi $Dpi -ColorMode $ColorMode -Source $Source -Format $Format)
        } catch {
            Write-AgentLog "NAPS2 scan failed, falling back to WIA COM: $($_.Exception.Message)"
        }
    }
    return (Invoke-WiaScan -DeviceId $DeviceId -Dpi $Dpi -ColorMode $ColorMode -Source $Source -Format $Format)
}

function Add-CorsHeaders {
    param(
        [Parameter(Mandatory = $true)]$Response
    )
    $Response.Headers['Access-Control-Allow-Origin'] = '*'
    $Response.Headers['Access-Control-Allow-Private-Network'] = 'true'
    $Response.Headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    $Response.Headers['Access-Control-Allow-Headers'] = 'Content-Type, Accept, Authorization, X-Requested-With'
    $Response.Headers['Cache-Control'] = 'no-store, no-cache, must-revalidate'
}

function Send-JsonResponse {
    param(
        [Parameter(Mandatory = $true)]$Response,
        [Parameter(Mandatory = $true)][int]$StatusCode,
        [Parameter(Mandatory = $true)]$Payload
    )
    try {
        Add-CorsHeaders -Response $Response
        $Response.StatusCode = $StatusCode
        $Response.ContentType = 'application/json; charset=utf-8'
        $json = ConvertTo-Json -InputObject $Payload -Depth 6 -Compress
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
        $Response.ContentLength64 = $bytes.Length
        $Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } catch {
        # Client disconnected before response completed
    } finally {
        try { $Response.OutputStream.Close() } catch {}
    }
}

function Send-BinaryResponse {
    param(
        [Parameter(Mandatory = $true)]$Response,
        [Parameter(Mandatory = $true)][int]$StatusCode,
        [Parameter(Mandatory = $true)][byte[]]$Bytes,
        [Parameter(Mandatory = $true)][string]$ContentType,
        [Parameter(Mandatory = $true)][string]$FileName
    )
    try {
        Add-CorsHeaders -Response $Response
        $Response.StatusCode = $StatusCode
        $Response.ContentType = $ContentType
        $Response.Headers['Content-Disposition'] = "attachment; filename=`"$FileName`""
        $Response.ContentLength64 = $Bytes.Length
        $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
    } catch {
        # Client disconnected
    } finally {
        try { $Response.OutputStream.Close() } catch {}
    }
}

function Get-WiaPropertySafe {
    param($DeviceInfo, [string]$PropName, [string]$Fallback = '')
    try {
        $val = $DeviceInfo.Properties($PropName).Value
        if ($null -ne $val -and [string]::IsNullOrWhiteSpace([string]$val) -eq $false) {
            return [string]$val
        }
    } catch {}
    return $Fallback
}

function Get-WiaScanners {
    $devices = New-Object System.Collections.ArrayList
    $idx = 0
    $scannerSeen = $false
    try {
        $dm = New-Object -ComObject WIA.DeviceManager -ErrorAction Stop
    } catch {
        Write-AgentLog "WIA.DeviceManager unavailable: $($_.Exception.Message)"
        return ,$devices.ToArray()
    }

    foreach ($d in $dm.DeviceInfos) {
        try {
            # Include EVERY WIA device (Type 1 = scanner, but all-in-one units like
            # EPSON L3210 may report Type 2/other while still exposing scan items).
            $wiaType = 0
            try { $wiaType = [int]$d.Type } catch {}
            $name = Get-WiaPropertySafe -DeviceInfo $d -PropName 'Name' -Fallback 'Windows WIA Device'
            $manufacturer = Get-WiaPropertySafe -DeviceInfo $d -PropName 'Manufacturer' -Fallback ''
            $description = Get-WiaPropertySafe -DeviceInfo $d -PropName 'Description' -Fallback 'WIA Device'

            # Prefer real scanners (Type 1) for the default selection
            $isDefault = ($wiaType -eq 1 -and -not $scannerSeen)
            if ($wiaType -eq 1) { $scannerSeen = $true }

            $null = $devices.Add([PSCustomObject]@{
                id           = [string]$d.DeviceID
                name         = $name
                manufacturer = $manufacturer
                type         = $description
                wiaType      = $wiaType
                isScanner    = ($wiaType -eq 1)
                source       = 'usb-local'
                isDefault    = $isDefault
            })
            $idx++
        } catch {
            Write-AgentLog "Skipping WIA device enumeration error: $($_.Exception.Message)"
        }
    }

    if ($devices.Count -eq 0) {
        Write-AgentLog 'No WIA devices reported by DeviceManager (is stisvc running?)'
    } else {
        Write-AgentLog "WIA devices enumerated: $($devices.Count)"
        # If no Type-1 scanner exists, mark the first device as default anyway
        if (-not $scannerSeen -and $devices.Count -gt 0) {
            $devices[0].isDefault = $true
        }
    }
    return ,$devices.ToArray()
}

function Convert-ImageBytesToRgbJpeg {
    param(
        [Parameter(Mandatory = $true)][byte[]]$InputBytes,
        [int]$Quality = 88
    )
    $inMs = New-Object System.IO.MemoryStream(,$InputBytes)
    $srcImg = $null
    $rgbBmp = $null
    $graphics = $null
    $outMs = New-Object System.IO.MemoryStream
    try {
        $srcImg = [System.Drawing.Image]::FromStream($inMs)
        $width = $srcImg.Width
        $height = $srcImg.Height

        $rgbBmp = New-Object System.Drawing.Bitmap($width, $height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
        $graphics = [System.Drawing.Graphics]::FromImage($rgbBmp)
        $graphics.Clear([System.Drawing.Color]::White)
        $graphics.DrawImage($srcImg, 0, 0, $width, $height)

        $jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
            Where-Object { $_.MimeType -eq 'image/jpeg' } |
            Select-Object -First 1

        if ($null -ne $jpegCodec) {
            $encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
            $encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter(
                [System.Drawing.Imaging.Encoder]::Quality,
                [long]$Quality
            )
            $rgbBmp.Save($outMs, $jpegCodec, $encParams)
        } else {
            $rgbBmp.Save($outMs, [System.Drawing.Imaging.ImageFormat]::Jpeg)
        }

        return @{
            Bytes  = $outMs.ToArray()
            Width  = $width
            Height = $height
        }
    } finally {
        if ($null -ne $graphics) { $graphics.Dispose() }
        if ($null -ne $rgbBmp) { $rgbBmp.Dispose() }
        if ($null -ne $srcImg) { $srcImg.Dispose() }
        $inMs.Dispose()
        $outMs.Dispose()
    }
}

function Convert-ImageBytesToPng {
    param([Parameter(Mandatory = $true)][byte[]]$InputBytes)
    $inMs = New-Object System.IO.MemoryStream(,$InputBytes)
    $srcImg = $null
    $outMs = New-Object System.IO.MemoryStream
    try {
        $srcImg = [System.Drawing.Image]::FromStream($inMs)
        $srcImg.Save($outMs, [System.Drawing.Imaging.ImageFormat]::Png)
        return $outMs.ToArray()
    } finally {
        if ($null -ne $srcImg) { $srcImg.Dispose() }
        $inMs.Dispose()
        $outMs.Dispose()
    }
}

function Build-PdfFromJpegPages {
    param(
        [Parameter(Mandatory = $true)][array]$Pages,
        [int]$Dpi = 300
    )
    $inv = [System.Globalization.CultureInfo]::InvariantCulture
    $ascii = [System.Text.Encoding]::ASCII
    $pdfStream = New-Object System.IO.MemoryStream

    $offsets = New-Object System.Collections.Generic.List[long]
    # Object 0 unused placeholder
    $offsets.Add(0)

    $pdfHeaderPrefix = $ascii.GetBytes("%PDF-1.4`n%")
    $pdfBinaryMarker = [byte[]]@(0xE2, 0xE3, 0xCF, 0xD3, 0x0A)
    $pdfStream.Write($pdfHeaderPrefix, 0, $pdfHeaderPrefix.Length)
    $pdfStream.Write($pdfBinaryMarker, 0, $pdfBinaryMarker.Length)

    # Object 1: Catalog
    $offsets.Add($pdfStream.Position)
    $obj1 = $ascii.GetBytes("1 0 obj`n<< /Type /Catalog /Pages 2 0 R >>`nendobj`n")
    $pdfStream.Write($obj1, 0, $obj1.Length)

    # Page objects start at 3 (3 objects per page: Page, Image, Content)
    $kidsList = New-Object System.Collections.Generic.List[string]
    for ($i = 0; $i -lt $Pages.Count; $i++) {
        $pageObjNum = 3 + ($i * 3)
        $kidsList.Add("$pageObjNum 0 R")
    }
    $kidsStr = $kidsList -join ' '

    # Object 2: Pages
    $offsets.Add($pdfStream.Position)
    $obj2 = $ascii.GetBytes("2 0 obj`n<< /Type /Pages /Kids [ $kidsStr ] /Count $($Pages.Count) >>`nendobj`n")
    $pdfStream.Write($obj2, 0, $obj2.Length)

    for ($i = 0; $i -lt $Pages.Count; $i++) {
        $p = $Pages[$i]
        $jpegBytes = [byte[]]$p.Bytes
        $pxW = [int]$p.Width
        $pxH = [int]$p.Height
        $ptW = [Math]::Round(($pxW * 72.0) / [Math]::Max($Dpi, 72), 2).ToString('0.##', $inv)
        $ptH = [Math]::Round(($pxH * 72.0) / [Math]::Max($Dpi, 72), 2).ToString('0.##', $inv)

        $pageObjNum = 3 + ($i * 3)
        $imgObjNum = $pageObjNum + 1
        $cntObjNum = $pageObjNum + 2

        # Page Object
        $offsets.Add($pdfStream.Position)
        $pageObjStr = "$pageObjNum 0 obj`n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 $ptW $ptH] /Resources << /XObject << /Im0 $imgObjNum 0 R >> >> /Contents $cntObjNum 0 R >>`nendobj`n"
        $pageObjBytes = $ascii.GetBytes($pageObjStr)
        $pdfStream.Write($pageObjBytes, 0, $pageObjBytes.Length)

        # Image XObject
        $offsets.Add($pdfStream.Position)
        $imgHeaderStr = "$imgObjNum 0 obj`n<< /Type /XObject /Subtype /Image /Width $pxW /Height $pxH /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length $($jpegBytes.Length) >>`nstream`n"
        $imgHeaderBytes = $ascii.GetBytes($imgHeaderStr)
        $pdfStream.Write($imgHeaderBytes, 0, $imgHeaderBytes.Length)
        $pdfStream.Write($jpegBytes, 0, $jpegBytes.Length)
        $imgFooterBytes = $ascii.GetBytes("`nendstream`nendobj`n")
        $pdfStream.Write($imgFooterBytes, 0, $imgFooterBytes.Length)

        # Content Stream Object
        $contentCmd = "q $ptW 0 0 $ptH 0 0 cm /Im0 Do Q`n"
        $contentCmdBytes = $ascii.GetBytes($contentCmd)
        $offsets.Add($pdfStream.Position)
        $cntHeaderStr = "$cntObjNum 0 obj`n<< /Length $($contentCmdBytes.Length) >>`nstream`n"
        $cntHeaderBytes = $ascii.GetBytes($cntHeaderStr)
        $pdfStream.Write($cntHeaderBytes, 0, $cntHeaderBytes.Length)
        $pdfStream.Write($contentCmdBytes, 0, $contentCmdBytes.Length)
        $cntFooterBytes = $ascii.GetBytes("endstream`nendobj`n")
        $pdfStream.Write($cntFooterBytes, 0, $cntFooterBytes.Length)
    }

    # Cross-reference table
    $xrefPos = $pdfStream.Position
    $totalObjs = $offsets.Count
    $sb = New-Object System.Text.StringBuilder
    $null = $sb.Append("xref`n0 $totalObjs`n")
    $null = $sb.Append("0000000000 65535 f `n")
    for ($j = 1; $j -lt $totalObjs; $j++) {
        $null = $sb.Append(($offsets[$j].ToString('D10') + " 00000 n `n"))
    }
    $null = $sb.Append("trailer`n<< /Size $totalObjs /Root 1 0 R >>`nstartxref`n$xrefPos`n%%EOF")
    $xrefBytes = $ascii.GetBytes($sb.ToString())
    $pdfStream.Write($xrefBytes, 0, $xrefBytes.Length)

    $result = $pdfStream.ToArray()
    $pdfStream.Dispose()
    return $result
}

function Map-WiaException {
    param($Exception)
    $msg = [string]$Exception.Message
    if ($Exception.InnerException) {
        $msg = "$msg | $($Exception.InnerException.Message)"
    }
    if ($msg -match '0x80210009|COVER_OPEN') {
        return @{
            Status  = 409
            Code    = 'SCAN_FAILED'
            Message = 'Couvercle du scanner ouvert. Fermez le capot et réessayez. / غطاء الماسح الضوئي مفتوح، يرجى إغلاقه والمحاولة مجدداً.'
        }
    }
    if ($msg -match '0x80210002|PAPER_JAM') {
        return @{
            Status  = 409
            Code    = 'SCAN_FAILED'
            Message = 'Bourrage papier détecté dans le scanner. / تم اكتشاف انحشار الورق في الماسح الضوئي.'
        }
    }
    if ($msg -match '0x80210003|PAPER_EMPTY|NO_PAPER') {
        return @{
            Status  = 409
            Code    = 'SCANNER_NO_PAPER'
            Message = 'Aucun papier détecté dans le scanner ou le chargeur ADF. / لم يتم الكشف عن أي ورق في الماسح الضوئي أو وحدة التغذية.'
        }
    }
    if ($msg -match '0x80210006|BUSY|SCANNER_BUSY') {
        return @{
            Status  = 503
            Code    = 'SCANNER_BUSY'
            Message = 'Le scanner USB est actuellement occupé par une autre tâche. / الماسح الضوئي مشغول حالياً بعملية أخرى.'
        }
    }
    if ($msg -match '0x80210005|0x80210015|OFFLINE|SCANNER_NOT_FOUND|not found') {
        return @{
            Status  = 503
            Code    = 'SCANNER_NOT_FOUND'
            Message = 'Scanner USB introuvable ou hors ligne. Vérifiez le câble USB et l’alimentation. / الماسح الضوئي غير متصل أو مطفأ.'
        }
    }
    if ($msg -match '0x8021000A|WARMING_UP') {
        return @{
            Status  = 503
            Code    = 'SCANNER_BUSY'
            Message = 'Le scanner est en phase de préchauffage, réessayez dans quelques secondes. / الماسح الضوئي في طور التسخين، يرجى المحاولة بعد ثوانٍ.'
        }
    }
    return @{
        Status  = 500
        Code    = 'SCAN_FAILED'
        Message = "Erreur de numérisation locale (WIA) : $msg"
    }
}

function Invoke-WiaScan {
    param(
        [string]$DeviceId,
        [int]$Dpi = 300,
        [string]$ColorMode = 'Color',
        [string]$Source = 'Flatbed',
        [string]$Format = 'pdf'
    )

    if ($Dpi -notin @(150, 300, 600)) {
        if ($Dpi -lt 200) { $Dpi = 150 }
        elseif ($Dpi -gt 450) { $Dpi = 600 }
        else { $Dpi = 300 }
    }

    $colorIntent = switch -Regex ($ColorMode) {
        'gray' { 2; break }
        'black|bw|mono' { 4; break }
        default { 1 }
    }

    $isFeeder = ($Source -match 'feeder|adf')
    $handlingSelect = if ($isFeeder) { 1 } else { 2 }
    $normalizedFormat = switch -Regex ($Format.ToLower()) {
        'jpeg|jpg' { 'jpg'; break }
        'png' { 'png'; break }
        default { 'pdf' }
    }

    $dm = New-Object -ComObject WIA.DeviceManager -ErrorAction Stop
    $device = $null
    $matchedInfo = $null

    # Prefer Type-1 (scanner) devices; fall back to any WIA device that may
    # still expose scannable Items (all-in-one units like EPSON L3210).
    $fallbackInfo = $null
    foreach ($devInfo in $dm.DeviceInfos) {
        if (-not [string]::IsNullOrWhiteSpace($DeviceId) -and ($devInfo.DeviceID -ne $DeviceId)) { continue }
        $devType = 0
        try { $devType = [int]$devInfo.Type } catch {}
        if ($devType -eq 1) { $matchedInfo = $devInfo; break }
        if ($null -eq $fallbackInfo) { $fallbackInfo = $devInfo }
    }
    if ($null -eq $matchedInfo) { $matchedInfo = $fallbackInfo }

    if ($null -eq $matchedInfo) {
        throw [System.Exception]::new('SCANNER_NOT_FOUND')
    }

    $device = $matchedInfo.Connect()
    if ($null -eq $device) {
        throw [System.Exception]::new('SCANNER_NOT_FOUND')
    }

    # WIA_DPS_DOCUMENT_HANDLING_SELECT (3088): 1 = Feeder, 2 = Flatbed
    try { $device.Properties('3088').Value = [int]$handlingSelect } catch {}
    if ($isFeeder) {
        # WIA_DPS_PAGES (3096): 0 = scan all pages in feeder
        try { $device.Properties('3096').Value = 0 } catch {}
    }

    $item = $device.Items[1]
    try { $item.Properties('6146').Value = [int]$colorIntent } catch {}
    try { $item.Properties('6147').Value = [int]$Dpi } catch {}
    try { $item.Properties('6148').Value = [int]$Dpi } catch {}

    $jpgGuid = '{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}'
    $pngGuid = '{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}'
    $desiredGuid = if ($normalizedFormat -eq 'png') { $pngGuid } else { $jpgGuid }

    $rawPages = New-Object System.Collections.ArrayList
    $pageIndex = 0

    while ($true) {
        if ($isFeeder -and $pageIndex -gt 0) {
            try {
                $status = [int]$device.Properties('3087').Value
                if (($status -band 1) -eq 0) {
                    break
                }
            } catch {
                break
            }
        }

        $imgFile = $null
        try {
            $imgFile = $item.Transfer($desiredGuid)
        } catch {
            $errStr = $_.Exception.Message
            if ($errStr -match '0x80210003|PAPER_EMPTY|NO_PAPER') {
                if ($pageIndex -gt 0) { break }
                throw
            }
            # Fallback to default transfer format if driver rejects JPEG/PNG GUID directly
            try {
                $imgFile = $item.Transfer()
            } catch {
                $fallbackStr = $_.Exception.Message
                if ($fallbackStr -match '0x80210003|PAPER_EMPTY|NO_PAPER' -and $pageIndex -gt 0) {
                    break
                }
                throw
            }
        }

        if ($null -eq $imgFile) { break }

        $pageIndex++
        $rawBytes = [byte[]]$imgFile.FileData.BinaryData
        $null = $rawPages.Add($rawBytes)

        if (-not $isFeeder) {
            break
        }
    }

    if ($rawPages.Count -eq 0) {
        throw [System.Exception]::new('0x80210003 PAPER_EMPTY')
    }

    $timestamp = (Get-Date).ToString('yyyyMMdd_HHmmss')

    if ($normalizedFormat -eq 'pdf' -or $rawPages.Count -gt 1) {
        $jpegPages = @()
        foreach ($pageBytes in $rawPages) {
            $jpegPages += (Convert-ImageBytesToRgbJpeg -InputBytes $pageBytes -Quality 88)
        }
        $pdfBytes = Build-PdfFromJpegPages -Pages $jpegPages -Dpi $Dpi
        return @{
            Bytes     = $pdfBytes
            Format    = 'pdf'
            MimeType  = 'application/pdf'
            FileName  = "scan_usb_$timestamp.pdf"
            PageCount = $jpegPages.Count
        }
    }

    if ($normalizedFormat -eq 'png') {
        $pngBytes = Convert-ImageBytesToPng -InputBytes $rawPages[0]
        return @{
            Bytes     = $pngBytes
            Format    = 'png'
            MimeType  = 'image/png'
            FileName  = "scan_usb_$timestamp.png"
            PageCount = 1
        }
    }

    $jpgInfo = Convert-ImageBytesToRgbJpeg -InputBytes $rawPages[0] -Quality 90
    return @{
        Bytes     = [byte[]]$jpgInfo.Bytes
        Format    = 'jpg'
        MimeType  = 'image/jpeg'
        FileName  = "scan_usb_$timestamp.jpg"
        PageCount = 1
    }
}

# Start HTTP Listener strictly on 127.0.0.1:17284
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($Prefix)
$listener.Start()

Write-Host "[DMS Local Scanner] Listening on $Prefix (WIA COM bridge ready)"

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response
        $method = $request.HttpMethod.ToUpper()
        $path = $request.Url.AbsolutePath.TrimEnd('/').ToLower()
        if ([string]::IsNullOrEmpty($path)) { $path = '/' }

        try {
            if ($method -eq 'OPTIONS') {
                Add-CorsHeaders -Response $response
                $response.StatusCode = 204
                $response.ContentLength64 = 0
                $response.OutputStream.Close()
                continue
            }

            if ($method -eq 'GET' -and ($path -eq '/' -or $path -eq '/status' -or $path -eq '/health')) {
                $scanners = Get-AllLocalScanners
                $firstId = if ($scanners.Count -gt 0) { $scanners[0].id } else { 'Not selected' }
                Send-JsonResponse -Response $response -StatusCode 200 -Payload @{
                    success      = $true
                    enabled      = $true
                    platform     = 'win32'
                    source       = 'usb-local'
                    port         = $Port
                    version      = '1.0.0'
                    deviceId     = $firstId
                    devicesCount = $scanners.Count
                }
                continue
            }

            if ($method -eq 'GET' -and ($path -eq '/devices' -or $path -eq '/scanners')) {
                $scanners = Get-AllLocalScanners
                Send-JsonResponse -Response $response -StatusCode 200 -Payload @{
                    success = $true
                    count   = $scanners.Count
                    devices = @($scanners)
                }
                continue
            }

            if ($method -eq 'POST' -and $path -eq '/scan') {
                $reader = New-Object System.IO.StreamReader($request.InputStream, [System.Text.Encoding]::UTF8)
                $bodyText = $reader.ReadToEnd()
                $reader.Dispose()

                $bodyObj = $null
                if (-not [string]::IsNullOrWhiteSpace($bodyText)) {
                    $bodyObj = ConvertFrom-Json -InputObject $bodyText
                }

                $reqDeviceId = if ($bodyObj -and $bodyObj.deviceId) { [string]$bodyObj.deviceId } else { '' }
                $reqDpi = 300
                if ($bodyObj -and $bodyObj.dpi) { $reqDpi = [int]$bodyObj.dpi }
                elseif ($bodyObj -and $bodyObj.resolution) { $reqDpi = [int]$bodyObj.resolution }

                $reqColor = if ($bodyObj -and $bodyObj.colorMode) { [string]$bodyObj.colorMode } else { 'Color' }
                $reqSource = 'Flatbed'
                if ($bodyObj -and $bodyObj.source) { $reqSource = [string]$bodyObj.source }
                elseif ($bodyObj -and $bodyObj.documentSource) { $reqSource = [string]$bodyObj.documentSource }

                $reqFormat = if ($bodyObj -and $bodyObj.format) { [string]$bodyObj.format } else { 'pdf' }

                $scanOutput = Invoke-LocalScan -DeviceId $reqDeviceId -Dpi $reqDpi -ColorMode $reqColor -Source $reqSource -Format $reqFormat

                $wantsRaw = ($request.Url.Query -match 'raw=1')
                if ($wantsRaw) {
                    Send-BinaryResponse `
                        -Response $response `
                        -StatusCode 200 `
                        -Bytes $scanOutput.Bytes `
                        -ContentType $scanOutput.MimeType `
                        -FileName $scanOutput.FileName
                } else {
                    $b64 = [Convert]::ToBase64String($scanOutput.Bytes)
                    Send-JsonResponse -Response $response -StatusCode 200 -Payload @{
                        success    = $true
                        source     = 'usb-local'
                        fileName   = $scanOutput.FileName
                        mimeType   = $scanOutput.MimeType
                        format     = $scanOutput.Format
                        pageCount  = $scanOutput.PageCount
                        fileBase64 = $b64
                    }
                }
                continue
            }

            Send-JsonResponse -Response $response -StatusCode 404 -Payload @{
                success = $false
                code    = 'NOT_FOUND'
                message = 'Endpoint non supporté'
            }
        } catch {
            $mapped = Map-WiaException -Exception $_.Exception
            Write-AgentLog "Request $method $path failed [$($mapped.Code)] $($mapped.Status): $($_.Exception.Message)"
            Send-JsonResponse -Response $response -StatusCode $mapped.Status -Payload @{
                success = $false
                code    = $mapped.Code
                message = $mapped.Message
            }
        }
    }
} finally {
    if ($null -ne $listener) {
        try { $listener.Stop() } catch {}
        try { $listener.Close() } catch {}
    }
}
