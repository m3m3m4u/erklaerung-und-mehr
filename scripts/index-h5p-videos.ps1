# Run from the repository root with the local H5P collection available.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$encoded = node -e "console.log(Buffer.from(JSON.stringify([...new Set(Object.values(require('./src/lib/h5p-mappings.json')))])).toString('base64'))"
if ($LASTEXITCODE -ne 0) { throw 'Cannot load H5P mappings' }
$paths = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded)) | ConvertFrom-Json
$videos = [ordered]@{}
$pattern = '(?i)(?<![\w.-])(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch\?(?:[^\s"<>]*?&)?v=|(?:embed|shorts|live|v)/))([a-z0-9_-]{11})(?![a-z0-9_-])'
foreach ($file in $paths) {
    if ($file.EndsWith('.h5p')) {
        $zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $file).Path)
        try {
            $reader = [IO.StreamReader]::new($zip.GetEntry('content/content.json').Open())
            try { $json = $reader.ReadToEnd() } finally { $reader.Dispose() }
        } finally { $zip.Dispose() }
    } else {
        $content = Join-Path "public/$file" 'content/content.json'
        if (!(Test-Path -LiteralPath $content)) { Write-Warning "Missing $content"; continue }
        $json = Get-Content -LiteralPath $content -Raw -Encoding UTF8
    }
    $decoded = [Net.WebUtility]::HtmlDecode($json.Replace('\/','/').Replace('\u0026','&'))
    $ids = @([regex]::Matches($decoded, $pattern) | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique)
    if ($ids.Count) { $videos[$file] = $ids }
}
[IO.File]::WriteAllText((Join-Path $PWD 'src/lib/h5p-video-index.json'), ($videos | ConvertTo-Json -Depth 3), [Text.UTF8Encoding]::new($false))
Write-Output "Indexed videos in $($videos.Count) H5P resources."
