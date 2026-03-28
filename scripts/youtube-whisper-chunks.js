#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function parseArgs(argv) {
  const out = {
    url: null,
    workdir: '/tmp/fo2test',
    chunkSeconds: 60,
    maxChunks: 4,
    container: 'faster-whisper'
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--url') out.url = argv[++i];
    else if (a === '--workdir') out.workdir = argv[++i];
    else if (a === '--chunk-seconds') out.chunkSeconds = Number(argv[++i]);
    else if (a === '--max-chunks') out.maxChunks = Number(argv[++i]);
    else if (a === '--container') out.container = argv[++i];
  }

  return out;
}

function which(bin) {
  const r = spawnSync('bash', ['-lc', `command -v ${bin}`], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const p = (r.stdout || '').trim();
  return p || null;
}

function resolveBins(env = process.env) {
  const ytDlp = env.YTDLP_BIN || which('yt-dlp') || which('~/.local/bin/yt-dlp');
  const ffmpeg = env.FFMPEG_BIN || which('ffmpeg');
  return { ytDlp, ffmpeg };
}

function runOrThrow(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts });
  if (r.status !== 0) {
    const err = new Error(`Command failed: ${cmd} ${args.join(' ')}`);
    err.stdout = r.stdout;
    err.stderr = r.stderr;
    err.code = r.status;
    throw err;
  }
  return r;
}

function listChunkFiles(workdir) {
  return fs
    .readdirSync(workdir)
    .filter((f) => /^chunk_\d{3}\.wav$/.test(f))
    .sort()
    .map((f) => path.join(workdir, f));
}

function pickChunks(files, maxChunks) {
  return files.slice(0, Math.max(1, maxChunks));
}

function writeWyomingScript(workdir) {
  const py = `import asyncio\nimport wave\nimport sys\nfrom wyoming.client import AsyncClient\nfrom wyoming.asr import Transcribe, Transcript\nfrom wyoming.audio import wav_to_chunks\n\nasync def run(file_path, timeout=45):\n    c = AsyncClient.from_uri('tcp://127.0.0.1:10300')\n    await c.connect()\n    await c.write_event(Transcribe(language='en').event())\n    with wave.open(file_path, 'rb') as wf:\n        for ev in wav_to_chunks(wf, samples_per_chunk=1600, start_event=True, stop_event=True):\n            await c.write_event(ev.event())\n    text = ''\n    try:\n        while True:\n            ev = await asyncio.wait_for(c.read_event(), timeout=timeout)\n            if ev is None:\n                break\n            if ev.type == 'transcript':\n                text = Transcript.from_event(ev).text\n                break\n    except Exception:\n        pass\n    await c.disconnect()\n    print(text)\n\nif __name__ == '__main__':\n    file_path = sys.argv[1]\n    timeout = int(sys.argv[2]) if len(sys.argv) > 2 else 45\n    asyncio.run(run(file_path, timeout))\n`;

  const scriptPath = path.join(workdir, 'wyoming_transcribe.py');
  fs.writeFileSync(scriptPath, py, 'utf8');
  return scriptPath;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.url) {
    console.log(JSON.stringify({ ok: false, error: { code: 'USAGE_ERROR', message: 'Pass --url <youtube-url>' } }, null, 2));
    process.exit(1);
  }

  const bins = resolveBins();
  if (!bins.ytDlp || !bins.ffmpeg) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          error: {
            code: 'BIN_MISSING',
            message: 'This script requires yt-dlp and ffmpeg (or set YTDLP_BIN/FFMPEG_BIN).',
            found: bins
          }
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  fs.mkdirSync(args.workdir, { recursive: true });
  for (const f of fs.readdirSync(args.workdir)) {
    if (/^(input\.|chunk_\d{3}\.wav|wyoming_transcribe\.py)/.test(f)) {
      fs.rmSync(path.join(args.workdir, f), { force: true });
    }
  }

  const t0 = Date.now();
  runOrThrow(bins.ytDlp, ['-f', 'bestaudio', '-o', path.join(args.workdir, 'input.%(ext)s'), args.url]);
  const tDownload = Date.now();

  const inputFile = fs
    .readdirSync(args.workdir)
    .filter((f) => /^input\./.test(f) && !f.endsWith('.part'))
    .map((f) => path.join(args.workdir, f))[0];

  if (!inputFile) {
    throw new Error('Downloaded input file not found');
  }

  runOrThrow(bins.ffmpeg, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    inputFile,
    '-ar',
    '16000',
    '-ac',
    '1',
    '-f',
    'segment',
    '-segment_time',
    String(args.chunkSeconds),
    '-c:a',
    'pcm_s16le',
    path.join(args.workdir, 'chunk_%03d.wav')
  ]);
  const tChunk = Date.now();

  const chunks = pickChunks(listChunkFiles(args.workdir), args.maxChunks);
  if (!chunks.length) throw new Error('No chunks produced');

  const pyScript = writeWyomingScript(args.workdir);
  runOrThrow('docker', ['cp', pyScript, `${args.container}:/tmp/wyoming_transcribe.py`]);

  const results = [];
  for (const chunkPath of chunks) {
    const base = path.basename(chunkPath);
    runOrThrow('docker', ['cp', chunkPath, `${args.container}:/tmp/${base}`]);
    const transcribed = runOrThrow('docker', [
      'exec',
      args.container,
      'python3',
      '/tmp/wyoming_transcribe.py',
      `/tmp/${base}`,
      '45'
    ]);

    const text = (transcribed.stdout || '').trim();
    results.push({
      chunk: base,
      bytes: fs.statSync(chunkPath).size,
      textLength: text.length,
      transcriptPreview: text.slice(0, 220),
      transcript: text
    });
  }
  const tDone = Date.now();

  console.log(
    JSON.stringify(
      {
        ok: true,
        url: args.url,
        used: {
          ytDlp: bins.ytDlp,
          ffmpeg: bins.ffmpeg,
          whisperContainer: args.container
        },
        metricsMs: {
          download: tDownload - t0,
          chunking: tChunk - tDownload,
          transcribe: tDone - tChunk,
          total: tDone - t0
        },
        chunkCount: listChunkFiles(args.workdir).length,
        processedChunks: results.length,
        results
      },
      null,
      2
    )
  );
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          error: {
            code: 'RUN_FAILED',
            message: String(err.message || err),
            stderr: err.stderr || null
          }
        },
        null,
        2
      )
    );
    process.exit(1);
  }
}

module.exports = { parseArgs, resolveBins, listChunkFiles, pickChunks };
