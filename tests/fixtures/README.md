# Synthetic "Namuna" Test Fixtures

All files in this directory are **synthetic `"Namuna"` fixtures** generated locally on `2026-12-30` for automated Nodircuts Studio tests and Stage 1/5 benchmarks. They contain **zero** real client projects, faces, music, reviews, or production metrics.

- **License / Ownership**: Project-owned synthetic test data (zero third-party copyrighted audio, video, or imagery).
- **Important architectural note**: FFmpeg `drawtext` is used **only** to burn the synthetic `"NAMUNA"` label and `pts` timecode into the base video fixtures. All Uzbek captions in Stage 1 and production are rendered strictly as HTML/CSS inside HyperFrames/Chromium (never via FFmpeg `subtitles` or `drawtext`).

## File Inventory

| File | Bytes | SHA-256 | Spec |
|---|---:|---|---|
| `namuna-10s.mp4` | `764603` | `51a7ace702f2154d8a96c863f9490da0475995ca73d834fc119a40fc9e8476f1` | `1080x1920`, `30/1 fps`, `10.000000s` (`300` frames), H.264 High `yuv420p` + AAC-LC `48000 Hz` stereo (`470` frames), `-13.9 LUFS`, True peak `-10.8 dBFS`, `0` black, `0` frozen |
| `namuna-30s.mp4` | `1893359` | `b3a63ae7d0e037212bd51b551840f8dbb2a829f69e0b5501a92c73473be3b2d4` | `1080x1920`, `30/1 fps`, `30.000000s` (`900` frames), H.264 High `yuv420p` + AAC-LC `48000 Hz` stereo (`1408` frames), `-13.9 LUFS`, True peak `-11.1 dBFS`, `0` black, `0` frozen |
| `namuna-script.yaml` | `921` | `bc87727960696c8dab0fdb52bc1de323d49b46e0bed1a900a6ca5e77b591fe34` | Canonical Uzbek Latin (`U+02BB`: 8, `U+02BC`: 6), 5 cues aligned to `namuna-10s.mp4` |
| `namuna-script-mixed-apostrophes.yaml` | `1693` | `25ef386e75ec3c4a74180787651233db9509fbcd8a0efd8a1117ab6ce900d8f3` | All 6 apostrophe variants (`U+0027`, `U+0060`, `U+02BB`, `U+02BC`, `U+2018`, `U+2019`) + *tutuq belgisi* traps + `stressCases` |
| `namuna-captions.srt` | `294` | `ea813a6fb0c0ea0ee04849f495f2e9745df08cb973ce2fc375db98696e42eb64` | UTF-8 SRT (LF), canonical Uzbek Latin (`U+02BB`: 4, `U+02BC`: 3), aligned to `namuna-10s.mp4` |

Combined video footprint: `2,657,962` bytes (`~2.53 MiB`).

## Canonical Uzbek Apostrophe Convention

- `ʻ` (`U+02BB`): `oʻ` / `gʻ` / `Oʻ` / `Gʻ` (`oʻzgarish`, `gʻoya`, `qoʻllanma`, `koʻrsatiladi`, `Oʻzbekiston`).
- `ʼ` (`U+02BC`): *tutuq belgisi* and Uzbek suffixes on foreign names (`maʼlumot`, `eʼlon`, `taʼlim`, `sanʼat`, `Finderʼda`).
- `namuna-script-mixed-apostrophes.yaml` intentionally mixes `'`, `ʻ`, `ʼ`, `‘`, `’`, and `` ` `` (including wrong `U+02BC` on `oʼzgarish`/`gʼoya` and ASCII `'` on `ma'lumot`/`Finder'da`) to test normalization equivalence and *tutuq belgisi* preservation in Stages 2 and 4.

## Aligned Caption & Silence Intervals (`namuna-10s.mp4`)

`ffmpeg -hide_banner -i tests/fixtures/namuna-10s.mp4 -af "silencedetect=noise=-35dB:d=0.25" -f null -`

| Segment | Cue Window (s) | Caption Text | Parity Timestamp (s) | Words / Chars |
|---|---|---|---|---|
| `seg-1` | `0.15 -> 1.65` | `Namuna: yangi oʻzgarish` | `0.5s` (frame `15`) | 3 words / 23 chars |
| `seg-2` | `1.95 -> 3.65` | `Yangi gʻoya va qoʻllanma` | `2.5s` (frame `75`) | 4 words / 24 chars |
| `seg-3` | `4.05 -> 5.95` | `Muhim maʼlumot tekshirildi` | `5.0s` (frame `150`) | 3 words / 26 chars |
| `seg-4` | `6.35 -> 8.25` | `Qisqa eʼlon tayyor` | `7.5s` (frame `225`) | 3 words / 18 chars |
| `seg-5` | `8.65 -> 9.85` | `Fayl Finderʼda koʻrsatiladi` | `9.5s` (frame `285`) | 3 words / 27 chars |

Measured silence pauses (`silencedetect=noise=-35dB:d=0.25`):
- `1.64648 -> 1.95444` (`0.307958s`)
- `3.64735 -> 4.05275` (`0.405396s`)
- `5.94725 -> 6.35306` (`0.405812s`)
- `8.24575 -> 8.65344` (`0.407687s`)

Note: leading (`0.00 -> 0.15s`) and trailing (`9.85 -> 10.00s`) silence are shorter than `d=0.25s`, so they do not trigger the `0.25s` threshold.

Measured `namuna-10s.mp4` audio (`astats` / `ebur128`): Integrated `-13.9 LUFS` (LRA `1.0 LU`, threshold `-24.2 LUFS`), True peak `-10.8 dBFS`, RMS `-16.487852 dB`, Flat factor `0.000000`.

## Measured Silence Intervals (`namuna-30s.mp4`)

`ffmpeg -hide_banner -i tests/fixtures/namuna-30s.mp4 -af "silencedetect=noise=-35dB:d=0.25" -f null -`

- `0 -> 0.304771` (`0.304771s`)
- `4.19523 -> 5.30312` (`1.1079s`)
- `9.19688 -> 10.3033` (`1.10644s`)
- `14.1967 -> 15.3044` (`1.10771s`)
- `19.1956 -> 20.3031` (`1.1075s`)
- `24.1969 -> 25.3033` (`1.10637s`)
- `29.1967 -> 30.016` (`0.81925s` — includes AAC priming/padding beyond `30.000000s`; pause-alignment code should clamp `silence_end` to video duration)

Measured `namuna-30s.mp4` audio (`astats` / `ebur128`): Integrated `-13.9 LUFS` (LRA `2.1 LU`, threshold `-23.9 LUFS`), True peak `-11.1 dBFS`, RMS `-16.887783 dB`, Flat factor `0.000000`.

## Regeneration Commands (Ubuntu 24.04, FFmpeg `6.1.1-3ubuntu5`)

Note: FFmpeg `6.1.1-3ubuntu5` `drawbox` does not expose `eval=frame`, so moving bars are composited via `color` inputs + `overlay=x='...':shortest=1`. On macOS, replace `/usr/share/fonts/truetype/dejavu/*.ttf` paths with locally installed TTF fonts if regenerating.

### `namuna-10s.mp4`

```bash
AUDIO_10S="aevalsrc='(between(t,0.15,1.65)*(0.55*sin(2*PI*220*t)+0.25*sin(2*PI*440*t)+0.12*sin(2*PI*660*t))*min(1,(t-0.15)/0.04)*min(1,(1.65-t)/0.04)+between(t,1.95,3.65)*(0.55*sin(2*PI*247*t)+0.25*sin(2*PI*494*t)+0.12*sin(2*PI*741*t))*min(1,(t-1.95)/0.04)*min(1,(3.65-t)/0.04)+between(t,4.05,5.95)*(0.55*sin(2*PI*262*t)+0.25*sin(2*PI*524*t)+0.12*sin(2*PI*786*t))*min(1,(t-4.05)/0.04)*min(1,(5.95-t)/0.04)+between(t,6.35,8.25)*(0.55*sin(2*PI*294*t)+0.25*sin(2*PI*588*t)+0.12*sin(2*PI*882*t))*min(1,(t-6.35)/0.04)*min(1,(8.25-t)/0.04)+between(t,8.65,9.85)*(0.55*sin(2*PI*196*t)+0.25*sin(2*PI*392*t)+0.12*sin(2*PI*588*t))*min(1,(t-8.65)/0.04)*min(1,(9.85-t)/0.04))':s=48000:d=10:c=stereo,loudnorm=I=-14:TP=-1.5:LRA=7"

/usr/bin/ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "color=c=0x151517:s=1080x1920:r=30:d=10" \
  -f lavfi -i "testsrc2=s=640x360:r=30:d=10" \
  -f lavfi -i "color=c=0xd1fe17:s=160x16:r=30:d=10" \
  -f lavfi -i "color=c=0xd1fe17:s=1080x24:r=30:d=10" \
  -f lavfi -i "$AUDIO_10S" \
  -filter_complex "[0:v]drawbox=x=65:y=270:w=895:h=978:color=0x2b2b2e:t=3,drawbox=x=0:y=1896:w=1080:h=24:color=0x2b2b2e:t=fill[bg];[bg][2:v]overlay=x='65+mod(t*220,735)':y=520:shortest=1[b1];[b1][3:v]overlay=x='-1080+1080*(t/10)':y=1896:shortest=1[b2];[b2][1:v]overlay=x=220:y=590:shortest=1,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='NAMUNA':fontcolor=0xd1fe17:fontsize=64:x=(w-text_w)/2:y=340,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='Synthetic fixture 10s (no captions)':fontcolor=0xf7f7f5:fontsize=34:x=(w-text_w)/2:y=430,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf:text='%{pts\:hms}':fontcolor=0xf7f7f5:fontsize=56:x=(w-text_w)/2:y=1010:box=1:boxcolor=0x030304@0.85:boxborderw=14[v]" \
  -map "[v]" -map 4:a \
  -c:v libx264 -preset medium -crf 28 -pix_fmt yuv420p -g 60 -movflags +faststart \
  -c:a aac -b:a 128k -ar 48000 -ac 2 \
  -t 10 \
  tests/fixtures/namuna-10s.mp4
```

### `namuna-30s.mp4`

```bash
AUDIO_30S="aevalsrc='(between(mod(t,5),0.30,4.20)*(0.55*sin(2*PI*(196+22*floor(t/5))*t)+0.25*sin(2*PI*(392+44*floor(t/5))*t)+0.12*sin(2*PI*(588+66*floor(t/5))*t))*min(1,(mod(t,5)-0.30)/0.04)*min(1,(4.20-mod(t,5))/0.04))':s=48000:d=30:c=stereo,loudnorm=I=-14:TP=-1.5:LRA=7"

/usr/bin/ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "color=c=0x151517:s=1080x1920:r=30:d=30" \
  -f lavfi -i "testsrc2=s=640x360:r=30:d=30" \
  -f lavfi -i "color=c=0xd1fe17:s=160x16:r=30:d=30" \
  -f lavfi -i "color=c=0xd1fe17:s=1080x24:r=30:d=30" \
  -f lavfi -i "$AUDIO_30S" \
  -filter_complex "[0:v]drawbox=x=65:y=270:w=895:h=978:color=0x2b2b2e:t=3,drawbox=x=0:y=1896:w=1080:h=24:color=0x2b2b2e:t=fill[bg];[bg][2:v]overlay=x='65+mod(t*180,735)':y=520:shortest=1[b1];[b1][3:v]overlay=x='-1080+1080*(t/30)':y=1896:shortest=1[b2];[b2][1:v]overlay=x=220:y=590:shortest=1,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='NAMUNA':fontcolor=0xd1fe17:fontsize=64:x=(w-text_w)/2:y=340,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='Synthetic fixture 30s (benchmark)':fontcolor=0xf7f7f5:fontsize=34:x=(w-text_w)/2:y=430,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf:text='%{pts\:hms}':fontcolor=0xf7f7f5:fontsize=56:x=(w-text_w)/2:y=1010:box=1:boxcolor=0x030304@0.85:boxborderw=14[v]" \
  -map "[v]" -map 4:a \
  -c:v libx264 -preset medium -crf 30 -pix_fmt yuv420p -g 60 -movflags +faststart \
  -c:a aac -b:a 96k -ar 48000 -ac 2 \
  -t 30 \
  tests/fixtures/namuna-30s.mp4
```
