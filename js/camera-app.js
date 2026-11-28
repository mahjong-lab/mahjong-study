/**
 * 麻雀カメラ点数スキャナー PWA版コントローラー (js/camera-app.js)
 * - 依存: js/shared/tile-renderer.js, js/shared/mahjong-scorer.js
 * - APIキーは端末内 localStorage（MAHJONG_GEMINI_API_KEY）のみに保存し、GitHubへは一切含めない
 */
const CameraApp = (function() {
  const STORAGE_KEY = 'MAHJONG_GEMINI_API_KEY';
  const ACTIVE_MODEL_STORAGE_KEY = 'MAHJONG_GEMINI_ACTIVE_MODEL_V3';
  const TABLE_PREFS_STORAGE_KEY = 'MAHJONG_CAMERA_TABLE_PREFS';
  const MODEL_CANDIDATES = [
    'gemini-3-flash-preview',
    'gemini-2.5-flash',
    'gemini-flash-latest',
    'gemini-2.5-pro'
  ];
  const LOCATE_MODEL_CANDIDATES = [
    'gemini-3-flash-preview',
    'gemini-2.5-flash',
    'gemini-flash-latest'
  ];

  // 34種の標準牌のみ（赤ドラは人間が「ドラ合計 ＋/−」でカウントするため除外）
  const ALL_TILES = [
    '1m','2m','3m','4m','5m','6m','7m','8m','9m',
    '1p','2p','3p','4p','5p','6p','7p','8p','9p',
    '1s','2s','3s','4s','5s','6s','7s','8s','9s',
    '1z','2z','3z','4z','5z','6z','7z'
  ];

  const SAMPLE_RESULT = {
    isValidAgari: true,
    handTiles: ['3m','4m','5p','6p','7p','2s','3s','4s','6s','7s','8s','8p','8p'],
    winTile: '5m',
    melds: [],
    doraIndicator: null,
    advice: '牌タップで修正・アガリ牌入替、ドラ（表・裏・赤）と鳴きはボタンで即再計算できます✨'
  };

  const LOCATE_PROMPT = [
    '麻雀卓上の写真から「自分の手牌（横一列に並んだ牌＋独立アガリ牌）」の領域を検出し、0〜1000正規化座標 [ymin, xmin, ymax, xmax] のJSONのみを返してください。',
    '形式: {"handBox":[ymin,xmin,ymax,xmax]}',
    '※handBoxは手牌全体が余裕をもって収まる矩形にしてください。'
  ].join('\n');

  const SCAN_PROMPT = [
    'あなたは麻雀牌の超高精度視覚認識エキスパートです。',
    '提供された画像に写っている「自分の手牌（＋独立したアガリ牌）」を左から右へ1枚ずつ読み取り、JSONのみを返してください。',
    '※ドラ・赤ドラ・鳴き・リーチはすべてアプリ側で人間が入力するため推測不要です。34種の牌種判定だけに100%集中してください。',
    '',
    '【牌コード仕様（全34種のみ・0m/0p/0sは絶対に使わないこと）】',
    '- 萬子: 1m〜9m（赤五萬もすべて 5m）',
    '- 筒子: 1p〜9p（赤五筒もすべて 5p）',
    '- 索子: 1s〜9s（赤五索もすべて 5s）',
    '- 字牌: 1z(東), 2z(南), 3z(西), 4z(北), 5z(白), 6z(發), 7z(中)',
    '',
    '【超重要：ピンズ・ソーズの数え方ルール】',
    '1. 筒子（ピンズ）は丸(●)の個数を1個ずつ数えること：',
    '   - 2p: 縦2個 / 3p: 斜め対角線3個（2pと混同厳禁）',
    '   - 4p: 四隅4個(2x2) / 5p: 四隅4個+中央1個=5個',
    '   - 6p: 上段2個+下段4個(2x2)=計6個（4pと混同厳禁！上の2個を必ず確認）',
    '   - 7p: 上段斜め3個+下段4個(2x2)=計7個 / 8p: 2列x4段=8個 / 9p: 3列x3段=9個',
    '2. 索子（ソーズ）は竹棒の本数と配列を数えること：',
    '   - 1s: 鳥(孔雀) / 2s: 縦2本 / 3s: 上1本+下2本=3本 / 4s: 2x2=4本',
    '   - 5s: 四隅4本+中央1本=5本 / 6s: 上3本+下3本=6本',
    '   - 7s: 最上段中央1本+下に3本x2段=7本 / 8s: 上下にM字・W字の斜め接続=8本 / 9s: 3本x3段=9本',
    '3. 枚数捏造の厳禁：',
    '   - 左から右へ1枚ずつ確認し、実際に写っている牌だけを数えてください。',
    '   - 13枚しか写っていない場合（テンパイ手など）は14枚目を捏造せず handTiles に13枚、winTile は null にしてください。',
    '   - 鳴き等で手牌が少ない場合（10枚・7枚・4枚など）も写っている枚数だけを正確に返してください（右端に離れたアガリ牌があれば winTile に1枚、残りを handTiles へ）。',
    '',
    '【出力JSON形式】',
    '必ず tileAudit に左から右へ1枚ずつの視覚確認メモを書いてから handTiles を確定してください：',
    '{',
    '  "isValidAgari": true,',
    '  "tileAudit": ["1:斜め3丸=3p", "2:上2下4丸=6p", "3:5本棒=5s"],',
    '  "handTiles": ["3p", "6p", "5s"],',
    '  "winTile": null',
    '}',
    '※手牌が全く読み取れない場合のみ: {"isValidAgari":false,"errorMessage":"手牌が不鮮明です。ガイド枠に手牌が大きく収まるように撮り直してください。"}'
  ].join('\n');

  let mainBase64 = null;
  let mainRawImg = null;
  let mainIsGuideCropped = false;
  let liveStream = null;
  let activeScanToken = 0;
  let activeAbortController = null;
  let currentScanData = null;
  let activePlayer = 'child';
  let activeWin = 'ron';
  let isRiichiActive = true;
  let isDoubleRiichiActive = false;
  let isIppatsuActive = false;
  let isHaiteiActive = false;
  let isRinshanActive = false;
  let isChankanActive = false;
  let isKiriageMangan = true;
  let extraHanCount = 0;
  let honbaCount = 0;
  let kyotakuCount = 0;
  let currentBakaze = '1z';
  let currentJikaze = '2z';
  let pickerTarget = 'hand';
  let pickerIndex = -1;

  function renderTile(code, badgeText, extraClass) {
    const graphic = TileRenderer.getTileGraphic(code);
    const cls = 'mj-tile' + (extraClass ? (' ' + extraClass) : '');
    return '<div class="' + cls + '" title="' + TileRenderer.getTileNameJa(code) + '">' +
             '<svg viewBox="0 0 44 62" class="w-full h-full block pointer-events-none">' +
               '<rect x="1" y="1" width="42" height="57" rx="4" fill="#ffffff" />' +
               graphic +
             '</svg>' +
             (badgeText ? '<span class="absolute -top-1.5 -right-1 bg-rose-600 text-white font-black text-[9px] px-1 py-0.2 rounded-full shadow border border-white whitespace-nowrap z-10 leading-tight">' + badgeText + '</span>' : '') +
           '</div>';
  }

  function getApiKey() {
    try {
      return (localStorage.getItem(STORAGE_KEY) || '').trim();
    } catch (e) {
      return '';
    }
  }

  function updateApiKeyStatusUI() {
    const hasKey = Boolean(getApiKey());
    const btn = document.getElementById('apiKeyStatusBtn');
    const txt = document.getElementById('apiKeyStatusText');
    if (!btn || !txt) return;
    if (hasKey) {
      btn.className = 'text-[11px] font-bold px-2.5 py-1.5 rounded-full border transition flex items-center gap-1 cursor-pointer whitespace-nowrap flex-shrink-0 bg-emerald-950/90 text-emerald-300 border-emerald-600/70 hover:bg-emerald-900';
      txt.textContent = 'キー設定済';
    } else {
      btn.className = 'text-[11px] font-bold px-2.5 py-1.5 rounded-full border transition flex items-center gap-1 cursor-pointer whitespace-nowrap flex-shrink-0 bg-amber-950/90 text-amber-300 border-amber-500/70 hover:bg-amber-900';
      txt.textContent = 'APIキー設定';
    }
  }

  function openApiModal() {
    const input = document.getElementById('apiKeyInput');
    if (input) {
      input.value = getApiKey();
      input.type = 'password';
    }
    const visBtn = document.getElementById('btnToggleKeyVis');
    if (visBtn) visBtn.textContent = '表示';
    document.getElementById('apiKeyModal').classList.remove('hidden');
  }

  function closeApiModal() {
    document.getElementById('apiKeyModal').classList.add('hidden');
  }

  function toggleApiKeyVisibility() {
    const input = document.getElementById('apiKeyInput');
    const btn = document.getElementById('btnToggleKeyVis');
    if (!input || !btn) return;
    if (input.type === 'password') {
      input.type = 'text';
      btn.textContent = '隠す';
    } else {
      input.type = 'password';
      btn.textContent = '表示';
    }
  }

  function saveApiKey() {
    const input = document.getElementById('apiKeyInput');
    const val = (input ? input.value : '').trim();
    if (!val) {
      alert('APIキーを入力してください。');
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, val);
    } catch (e) {
      alert('ブラウザの保存領域に書き込めませんでした（プライベートブラウズ等を解除してお試しください）。');
      return;
    }
    updateApiKeyStatusUI();
    const box = document.getElementById('aiTestResultBox');
    if (box) {
      box.classList.remove('hidden');
      box.className = 'p-2.5 rounded-lg bg-emerald-950 border border-emerald-500 font-mono text-[11px] leading-relaxed text-emerald-200';
      box.textContent = '✅ この端末にAPIキーを保存しました！「⚡ 接続テストを実行」で疎通確認できます。';
    }
  }

  function deleteApiKey() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    const input = document.getElementById('apiKeyInput');
    if (input) input.value = '';
    updateApiKeyStatusUI();
    const box = document.getElementById('aiTestResultBox');
    if (box) {
      box.classList.remove('hidden');
      box.className = 'p-2.5 rounded-lg bg-slate-900 border border-slate-600 font-mono text-[11px] leading-relaxed text-slate-300';
      box.textContent = '🗑️ この端末のAPIキーを削除しました。';
    }
  }

  function extractApiErrorMessage(text) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.error && parsed.error.message) {
        return parsed.error.message;
      }
    } catch (e) {}
    return String(text || '').substring(0, 140);
  }

  function isInvalidKeyError(status, msg) {
    if (status !== 400 && status !== 403) return false;
    const lower = String(msg || '').toLowerCase();
    return lower.includes('api key') || lower.includes('api_key') || lower.includes('permission') || lower.includes('unregistered');
  }

  async function discoverAvailableModels(apiKey) {
    try {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(apiKey);
      const resp = await fetch(url);
      if (!resp.ok) return [];
      const data = await resp.json();
      const models = Array.isArray(data.models) ? data.models : [];
      const usable = models
        .filter(function(m) {
          if (!m || !m.name) return false;
          const methods = m.supportedGenerationMethods || [];
          if (!methods.includes('generateContent')) return false;
          const id = m.name.replace(/^models\//, '').toLowerCase();
          if (!id.startsWith('gemini-')) return false;
          if (id.includes('embedding') || id.includes('tts') || id.includes('image') || id.includes('audio') || id.includes('aqa') || id.includes('veo') || id.includes('learnlm')) return false;
          return true;
        })
        .map(function(m) { return m.name.replace(/^models\//, ''); });

      // Flash最新系を優先して並べ替え
      usable.sort(function(a, b) {
        const score = function(id) {
          let s = 0;
          if (id.includes('flash')) s += 100;
          if (id.includes('latest')) s += 40;
          if (id.includes('lite')) s -= 10;
          if (id.includes('pro')) s += 20;
          if (id.includes('exp')) s -= 20;
          const ver = id.match(/gemini-(\d+(?:\.\d+)?)/);
          if (ver) s += parseFloat(ver[1]) * 10;
          return s;
        };
        return score(b) - score(a);
      });
      return usable;
    } catch (e) {
      return [];
    }
  }

  async function callGemini(apiKey, payload, options) {
    const opts = options || {};
    const mode = opts.mode || 'accurate'; // 'accurate' | 'fast'
    const timeoutMs = opts.timeoutMs || (mode === 'fast' ? 12000 : 45000);
    const errors = [];
    const tried = new Set();

    const tryList = [];
    if (Array.isArray(opts.models) && opts.models.length > 0) {
      opts.models.forEach(function(m) {
        if (!tryList.includes(m)) tryList.push(m);
      });
    } else {
      try {
        const cachedModel = (localStorage.getItem(ACTIVE_MODEL_STORAGE_KEY) || '').trim();
        if (cachedModel) tryList.push(cachedModel);
      } catch (e) {}
      MODEL_CANDIDATES.forEach(function(m) {
        if (!tryList.includes(m)) tryList.push(m);
      });
    }

    function buildPayloadForModel(basePayload, model, flags) {
      const f = flags || {};
      const cloned = Object.assign({}, basePayload);
      const genCfg = Object.assign({}, basePayload.generationConfig || {});
      const lower = String(model || '').toLowerCase();

      if (!f.disableThinking) {
        if (mode === 'fast') {
          if (lower.includes('2.5')) {
            genCfg.thinkingConfig = { thinkingBudget: 0 };
          } else if (lower.includes('3.') || lower.includes('3-') || lower.includes('4.') || lower.includes('4-') || lower.includes('latest')) {
            genCfg.thinkingConfig = { thinkingLevel: 'minimal' };
          }
        } else {
          // 精度最優先モード: 十分な思考を許可して丸・棒の数を正確に数えさせる
          if (lower.includes('2.5')) {
            genCfg.thinkingConfig = { thinkingBudget: 4096 };
          } else if (lower.includes('3.') || lower.includes('3-') || lower.includes('4.') || lower.includes('4-') || lower.includes('latest')) {
            genCfg.thinkingConfig = { thinkingLevel: 'high' };
          }
        }
      } else {
        delete genCfg.thinkingConfig;
      }

      if (!f.disableMediaRes && opts.mediaResolution) {
        genCfg.mediaResolution = opts.mediaResolution;
      } else if (f.disableMediaRes) {
        delete genCfg.mediaResolution;
      }

      if (Object.keys(genCfg).length > 0) {
        cloned.generationConfig = genCfg;
      }
      return cloned;
    }

    async function tryModel(model, flags) {
      const f = flags || {};
      const isRetry = Boolean(f.disableThinking || f.disableMediaRes);
      if (!isRetry) {
        if (tried.has(model)) return null;
        tried.add(model);
      }
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
      const reqPayload = buildPayloadForModel(payload, model, f);
      const start = Date.now();
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      if (opts.trackAbort) activeAbortController = controller;
      const timerId = controller ? setTimeout(function() { controller.abort(); }, timeoutMs) : null;
      try {
        const fetchOpts = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reqPayload)
        };
        if (controller) fetchOpts.signal = controller.signal;
        const resp = await fetch(url, fetchOpts);
        const elapsed = Date.now() - start;
        const text = await resp.text();
        if (resp.ok) {
          const data = JSON.parse(text);
          const candidate = data.candidates && data.candidates[0];
          const parts = candidate && candidate.content && candidate.content.parts;
          let replyText = '';
          if (Array.isArray(parts)) {
            for (let p = parts.length - 1; p >= 0; p--) {
              if (parts[p] && typeof parts[p].text === 'string' && !parts[p].thought) {
                replyText = parts[p].text;
                break;
              }
            }
            if (!replyText && parts[0] && parts[0].text) replyText = parts[0].text;
          }
          if (replyText) {
            if (mode !== 'fast') {
              try { localStorage.setItem(ACTIVE_MODEL_STORAGE_KEY, model); } catch (e) {}
            }
            return { ok: true, model: model, elapsed: elapsed, text: replyText };
          }
          errors.push(model + ': 空の応答');
          return null;
        }
        const msg = extractApiErrorMessage(text);
        if (isInvalidKeyError(resp.status, msg)) {
          return {
            ok: false,
            fatal: true,
            error: 'APIキーが無効または権限エラーです（HTTP ' + resp.status + '）: ' + msg
          };
        }
        const lowerMsg = String(msg || '').toLowerCase();
        // mediaResolution / thinkingConfig 非対応モデルで400が返った場合は該当設定を外して即リトライ
        if (resp.status === 400 && !f.disableMediaRes && (lowerMsg.includes('media_resolution') || lowerMsg.includes('mediaresolution'))) {
          return await tryModel(model, Object.assign({}, f, { disableMediaRes: true }));
        }
        if (resp.status === 400 && !f.disableThinking && lowerMsg.includes('thinking')) {
          return await tryModel(model, Object.assign({}, f, { disableThinking: true }));
        }
        if (resp.status === 429) {
          errors.push(model + ': 無料枠上限(429)');
          return null;
        }
        errors.push(model + ': HTTP ' + resp.status + ' (' + msg.substring(0, 80) + ')');
        return null;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          errors.push(model + ': タイムアウト(' + Math.round(timeoutMs / 1000) + '秒)');
        } else {
          errors.push(model + ': ' + err.toString());
        }
        return null;
      } finally {
        if (timerId) clearTimeout(timerId);
        if (opts.trackAbort && activeAbortController === controller) {
          activeAbortController = null;
        }
      }
    }

    // 1) 固定候補リストを順に試行
    for (let i = 0; i < tryList.length; i++) {
      const r = await tryModel(tryList[i]);
      if (r && (r.ok || r.fatal)) return r;
    }

    // 2) 全候補が通らなかった場合は /v1beta/models から利用可能な最新モデルを自動検出して試行
    const discovered = await discoverAvailableModels(apiKey);
    let extraTried = 0;
    for (let j = 0; j < discovered.length && extraTried < 4; j++) {
      if (tried.has(discovered[j])) continue;
      extraTried++;
      const r = await tryModel(discovered[j]);
      if (r && (r.ok || r.fatal)) return r;
    }

    if (errors.length > 0 && errors.every(function(e) { return e.includes('429'); })) {
      return {
        ok: false,
        error: 'Google AIの無料利用上限に達しました。1分ほど待ってからもう一度お試しください。（課金は発生しません）'
      };
    }

    return {
      ok: false,
      error: errors.length > 0
        ? ('接続失敗:\n' + errors.slice(0, 4).join('\n'))
        : 'AIモデルへの接続に失敗しました。'
    };
  }

  async function runAiConnectionTest() {
    const input = document.getElementById('apiKeyInput');
    const apiKey = ((input && input.value.trim()) || getApiKey()).trim();
    const btn = document.getElementById('btnRunTest');
    const box = document.getElementById('aiTestResultBox');

    if (!apiKey) {
      box.classList.remove('hidden');
      box.className = 'p-2.5 rounded-lg bg-rose-950 border border-rose-500 font-mono text-[11px] leading-relaxed text-rose-200';
      box.textContent = '❌ まず上の入力欄に Gemini APIキーを貼り付けてください。';
      return;
    }

    btn.disabled = true;
    btn.textContent = '通信中…';
    box.classList.remove('hidden');
    box.className = 'p-2.5 rounded-lg bg-slate-900 border border-teal-500/50 font-mono text-[11px] leading-relaxed text-teal-300';
    box.textContent = 'Google AI (Gemini) との通信をテストしています…';

    const res = await callGemini(apiKey, {
      contents: [{ parts: [{ text: '麻雀の役「立直」は何飜ですか？1行で簡潔に答えてください。' }] }]
    }, { mode: 'fast', models: MODEL_CANDIDATES });

    btn.disabled = false;
    btn.textContent = '⚡ 接続テストを実行';

    if (res.ok) {
      try { localStorage.setItem(STORAGE_KEY, apiKey); } catch (e) {}
      updateApiKeyStatusUI();
      box.className = 'p-2.5 rounded-lg bg-emerald-950 border border-emerald-500 font-mono text-[11px] leading-relaxed text-emerald-200';
      box.innerHTML = '✅ <b>通信成功！正常に動作しています</b><br>' +
                      '・モデル: ' + res.model + '<br>' +
                      '・応答速度: ' + res.elapsed + 'ms<br>' +
                      '・AI返答: ' + res.text.trim().replace(/</g, '&lt;');
    } else {
      box.className = 'p-2.5 rounded-lg bg-rose-950 border border-rose-500 font-mono text-[11px] leading-relaxed text-rose-200';
      box.textContent = '❌ エラー: ' + res.error;
    }
  }

  function stripRedCode(code) {
    if (!code || typeof code !== 'string') return code;
    return code.charAt(0) === '0' ? ('5' + code.charAt(1)) : code;
  }

  function sortHandTiles(tiles) {
    if (!Array.isArray(tiles)) return [];
    const suitRank = { m: 0, p: 1, s: 2, z: 3 };
    return tiles.slice().sort(function(a, b) {
      const sa = suitRank[String(a || '').charAt(1)] ?? 9;
      const sb = suitRank[String(b || '').charAt(1)] ?? 9;
      if (sa !== sb) return sa - sb;
      const naRaw = parseInt(String(a || '').charAt(0), 10);
      const nbRaw = parseInt(String(b || '').charAt(0), 10);
      const na = naRaw === 0 ? 5.1 : (Number.isFinite(naRaw) ? naRaw : 99);
      const nb = nbRaw === 0 ? 5.1 : (Number.isFinite(nbRaw) ? nbRaw : 99);
      return na - nb;
    });
  }

  function normalizeScanData(raw) {
    if (!raw) return null;
    if (raw._normalized) return raw;

    const copy = JSON.parse(JSON.stringify(raw));
    const tiles = Array.isArray(copy.handTiles) ? copy.handTiles.map(stripRedCode) : [];
    const melds = Array.isArray(copy.melds) ? copy.melds.slice() : [];
    const expectedHandLen = Math.max(1, 13 - melds.length * 3);
    let winTile = copy.winTile ? stripRedCode(copy.winTile) : null;

    if (tiles.length >= expectedHandLen + 1) {
      if (winTile) {
        const matchIdx = tiles.lastIndexOf(winTile);
        if (matchIdx !== -1) tiles.splice(matchIdx, 1);
        else winTile = tiles.pop();
      } else {
        winTile = tiles.pop();
      }
      while (tiles.length > expectedHandLen) tiles.pop();
    }
    // 13枚だけ写っていた場合（winTile === null）は無理に13枚目をアガリ牌へ移さない

    copy.handTiles = sortHandTiles(tiles);
    copy.winTile = winTile || null;
    copy.melds = melds;
    copy.doraIndicator = null;
    copy._normalized = true;
    return copy;
  }

  function compressImage(dataUrl, maxEdge, quality, callback) {
    const img = new Image();
    img.onload = function() {
      let w = img.width;
      let h = img.height;
      if (w > maxEdge || h > maxEdge) {
        if (w > h) {
          h = Math.round((h * maxEdge) / w);
          w = maxEdge;
        } else {
          w = Math.round((w * maxEdge) / h);
          h = maxEdge;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL('image/jpeg', quality), img);
    };
    img.src = dataUrl;
  }

  function cropNormalizedBox(img, box, targetMaxWidth, padRatio, quality) {
    if (!img || !Array.isArray(box) || box.length !== 4) return null;
    const y0 = Number(box[0]), x0 = Number(box[1]), y1 = Number(box[2]), x1 = Number(box[3]);
    if (![y0, x0, y1, x1].every(Number.isFinite)) return null;
    if (y1 <= y0 || x1 <= x0) return null;
    const bw = x1 - x0;
    const bh = y1 - y0;
    if (bw < 25 || bh < 20) return null;

    const padX = Math.max(20, bw * (padRatio || 0.06));
    const padY = Math.max(25, bh * (padRatio || 0.18));
    const sx = Math.max(0, Math.floor(((x0 - padX) / 1000) * img.width));
    const sy = Math.max(0, Math.floor(((y0 - padY) / 1000) * img.height));
    const ex = Math.min(img.width, Math.ceil(((x1 + padX) / 1000) * img.width));
    const ey = Math.min(img.height, Math.ceil(((y1 + padY) / 1000) * img.height));
    const sw = ex - sx;
    const sh = ey - sy;
    if (sw < 30 || sh < 20) return null;

    let dw = sw;
    let dh = sh;
    if (dw > targetMaxWidth) {
      dh = Math.round((dh * targetMaxWidth) / dw);
      dw = targetMaxWidth;
    } else if (dw < 1200) {
      // 小さな切り出しは最大2倍（上限1400px）まで高画質拡大してドットを視認しやすくする
      const scale = Math.min(2.0, 1400 / dw);
      dw = Math.round(dw * scale);
      dh = Math.round(dh * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
    return canvas.toDataURL('image/jpeg', quality || 0.94);
  }

  async function openLiveCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      document.getElementById('mainCameraInput').click();
      return;
    }
    const overlay = document.getElementById('liveCameraOverlay');
    const video = document.getElementById('liveCameraVideo');
    if (!overlay || !video) {
      document.getElementById('mainCameraInput').click();
      return;
    }
    try {
      closeLiveCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        },
        audio: false
      });
      liveStream = stream;
      video.srcObject = stream;
      overlay.classList.remove('hidden');
      await video.play().catch(function() {});
    } catch (err) {
      // 権限拒否やiframe制約時はシームレスに標準カメラへフォールバック
      closeLiveCamera();
      document.getElementById('mainCameraInput').click();
    }
  }

  function closeLiveCamera() {
    if (liveStream) {
      try {
        liveStream.getTracks().forEach(function(t) { t.stop(); });
      } catch (e) {}
      liveStream = null;
    }
    const video = document.getElementById('liveCameraVideo');
    if (video) {
      try { video.srcObject = null; } catch (e) {}
    }
    const overlay = document.getElementById('liveCameraOverlay');
    if (overlay) overlay.classList.add('hidden');
  }

  function switchToNativeCamera() {
    closeLiveCamera();
    document.getElementById('mainCameraInput').click();
  }

  function captureLiveFrame() {
    const video = document.getElementById('liveCameraVideo');
    const guideBox = document.getElementById('cameraGuideBox');
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    let sx = 0, sy = 0, sw = vw, sh = vh;

    if (guideBox) {
      const vidRect = video.getBoundingClientRect();
      const boxRect = guideBox.getBoundingClientRect();
      if (vidRect.width > 0 && vidRect.height > 0 && boxRect.width > 0 && boxRect.height > 0) {
        const scale = Math.max(vidRect.width / vw, vidRect.height / vh);
        const renderedW = vw * scale;
        const renderedH = vh * scale;
        const offsetX = (vidRect.width - renderedW) / 2;
        const offsetY = (vidRect.height - renderedH) / 2;
        const padX = boxRect.width * 0.04;
        const padY = boxRect.height * 0.14;
        const relLeft = (boxRect.left - padX) - vidRect.left;
        const relTop = (boxRect.top - padY) - vidRect.top;
        const relRight = (boxRect.right + padX) - vidRect.left;
        const relBottom = (boxRect.bottom + padY) - vidRect.top;
        sx = Math.max(0, Math.floor((relLeft - offsetX) / scale));
        sy = Math.max(0, Math.floor((relTop - offsetY) / scale));
        const ex = Math.min(vw, Math.ceil((relRight - offsetX) / scale));
        const ey = Math.min(vh, Math.ceil((relBottom - offsetY) / scale));
        if (ex - sx >= 80 && ey - sy >= 40) {
          sw = ex - sx;
          sh = ey - sy;
        }
      }
    }

    let dw = sw;
    let dh = sh;
    if (dw > 2048) {
      dh = Math.round((dh * 2048) / dw);
      dw = 2048;
    } else if (dw < 1200) {
      const up = Math.min(1.8, 1600 / dw);
      dw = Math.round(dw * up);
      dh = Math.round(dh * up);
    }

    const canvas = document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
    const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.94);

    closeLiveCamera();
    mainBase64 = croppedDataUrl;
    mainRawImg = null;
    mainIsGuideCropped = true;
    document.getElementById('mainPreviewImg').src = croppedDataUrl;
    document.getElementById('uploadPrompt').classList.add('hidden');
    if (getApiKey()) {
      executeScan();
    } else {
      document.getElementById('previewArea').classList.remove('hidden');
    }
  }

  function handleMainFileSelect(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
      compressImage(evt.target.result, 2048, 0.92, function(compressed, rawImg) {
        mainBase64 = compressed;
        mainRawImg = rawImg;
        mainIsGuideCropped = false;
        document.getElementById('mainPreviewImg').src = compressed;
        document.getElementById('uploadPrompt').classList.add('hidden');
        if (getApiKey()) {
          executeScan();
        } else {
          document.getElementById('previewArea').classList.remove('hidden');
        }
      });
    };
    reader.readAsDataURL(file);
  }

  function resetMainPhoto() {
    resetAll();
  }

  function resetAll() {
    closeLiveCamera();
    mainBase64 = null;
    mainRawImg = null;
    mainIsGuideCropped = false;
    const mainIn = document.getElementById('mainCameraInput');
    const galIn = document.getElementById('galleryInput');
    if (mainIn) mainIn.value = '';
    if (galIn) galIn.value = '';
    document.getElementById('previewArea').classList.add('hidden');
    document.getElementById('loadingArea').classList.add('hidden');
    document.getElementById('resultCard').classList.add('hidden');
    document.getElementById('uploadPrompt').classList.remove('hidden');
  }

  function setLoadingStage(title, sub) {
    const tEl = document.getElementById('loadingStatusTitle');
    const sEl = document.getElementById('loadingStatusSub');
    if (tEl) tEl.textContent = title;
    if (sEl) sEl.textContent = sub;
  }

  function cancelScan() {
    activeScanToken++;
    if (activeAbortController) {
      try { activeAbortController.abort(); } catch (e) {}
      activeAbortController = null;
    }
    document.getElementById('loadingArea').classList.add('hidden');
    if (mainBase64) {
      document.getElementById('previewArea').classList.remove('hidden');
    } else {
      document.getElementById('uploadPrompt').classList.remove('hidden');
    }
  }

  async function executeScan() {
    if (!mainBase64) return;
    const apiKey = getApiKey();
    if (!apiKey) {
      alert('カメラ判定を使うには、まず右上の「🔑 APIキー設定」から無料のGemini APIキーをこの端末に保存してください。');
      openApiModal();
      return;
    }

    const myToken = ++activeScanToken;
    const totalStart = Date.now();
    document.getElementById('previewArea').classList.add('hidden');
    document.getElementById('loadingArea').classList.remove('hidden');

    // アルバム・標準カメラ経由の俯瞰写真のみ、Stage 1で手牌領域を自動ズーム切り出し
    let handCropBase64 = null;
    if (!mainIsGuideCropped && mainRawImg) {
      setLoadingStage('🔍 手牌の位置を検出して拡大切り出し中… (1/2)', '手牌部分をズーム切り出しして認識精度を極限まで高めています');
      try {
        const locateCanvas = document.createElement('canvas');
        const lMax = 800;
        let lw = mainRawImg.width, lh = mainRawImg.height;
        if (lw > lMax || lh > lMax) {
          if (lw > lh) { lh = Math.round((lh * lMax) / lw); lw = lMax; }
          else { lw = Math.round((lw * lMax) / lh); lh = lMax; }
        }
        locateCanvas.width = lw;
        locateCanvas.height = lh;
        locateCanvas.getContext('2d').drawImage(mainRawImg, 0, 0, lw, lh);
        const smallClean = locateCanvas.toDataURL('image/jpeg', 0.75).replace(/^data:image\/[a-zA-Z]+;base64,/, '');
        const locRes = await callGemini(apiKey, {
          contents: [{
            parts: [
              { text: LOCATE_PROMPT },
              { inline_data: { mime_type: 'image/jpeg', data: smallClean } }
            ]
          }],
          generationConfig: {
            temperature: 0.0,
            response_mime_type: 'application/json'
          }
        }, { mode: 'fast', models: LOCATE_MODEL_CANDIDATES, timeoutMs: 12000, trackAbort: true });

        if (myToken !== activeScanToken) return;
        if (locRes && locRes.ok) {
          const locJson = JSON.parse(locRes.text.replace(/```json/g, '').replace(/```/g, '').trim());
          if (locJson && locJson.handBox) {
            handCropBase64 = cropNormalizedBox(mainRawImg, locJson.handBox, 2048, 0.06, 0.94);
          }
        }
      } catch (e) {}
    }

    if (myToken !== activeScanToken) return;

    // Stage 2: 高解像度＋精密思考モードで1牌ずつ厳密認識（ガイド枠撮影時はここ1回だけで完了！）
    if (mainIsGuideCropped) {
      setLoadingStage('🧠 ガイド枠内の手牌を精密カウント中…', 'ピンズの丸・ソーズの棒・赤ドラを1枚ずつ厳密に判定しています');
    } else {
      setLoadingStage('🧠 高解像度・高精度モードで1牌ずつ解析中… (2/2)', 'ピンズの丸・ソーズの棒・赤ドラを1枚ずつ厳密に判定しています');
    }

    const parts = [{ text: SCAN_PROMPT }];
    const images = mainIsGuideCropped
      ? [{ label: '【手牌の拡大写真（左から右へ1枚ずつ確認してください）】', data: mainBase64 }]
      : [{ label: '【画像1: 撮影した写真】', data: mainBase64 }].concat(
          handCropBase64 ? [{ label: '【画像2: 手牌の拡大ズーム写真（左から右へ1枚ずつ確認してください）】', data: handCropBase64 }] : []
        );

    images.forEach(function(item) {
      parts.push({ text: item.label });
      const cleanBase64 = item.data.replace(/^data:image\/[a-zA-Z]+;base64,/, '');
      parts.push({
        inline_data: { mime_type: 'image/jpeg', data: cleanBase64 }
      });
    });

    const res = await callGemini(apiKey, {
      contents: [{ parts: parts }],
      generationConfig: {
        temperature: 0.0,
        response_mime_type: 'application/json'
      }
    }, { mode: 'accurate', mediaResolution: 'MEDIA_RESOLUTION_HIGH', timeoutMs: 45000, trackAbort: true });

    if (myToken !== activeScanToken) return;
    document.getElementById('loadingArea').classList.add('hidden');

    if (!res.ok) {
      alert('AI判定エラー: ' + res.error);
      document.getElementById('previewArea').classList.remove('hidden');
      return;
    }

    try {
      const cleaned = res.text.replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed.isValidAgari === false) {
        alert(parsed.errorMessage || '手牌の認識に失敗しました。もう一度撮影してください。');
        document.getElementById('previewArea').classList.remove('hidden');
        return;
      }
      // ドラ・鳴きは人間が手動入力するためAI推測値はクリア
      parsed.doraIndicator = null;
      parsed.melds = [];
      const totalSec = ((Date.now() - totalStart) / 1000).toFixed(1);
      const modeTag = mainIsGuideCropped ? 'ガイド枠切り抜き' : (handCropBase64 ? '手牌自動ズーム' : '高解像度');
      parsed.advice = '🎯 ' + totalSec + '秒（' + (res.model || 'Gemini') + '・' + modeTag + '）｜ドラ合計(表・裏・赤)と鳴きはボタンで追加、牌タップで修正・アガリ牌入替できます';
      if (typeof gtag === 'function') {
        gtag('event', 'camera_scan', { model: res.model || 'gemini', elapsed_ms: Date.now() - totalStart, guide_crop: mainIsGuideCropped, auto_zoom: Boolean(handCropBase64) });
      }
      renderResult(parsed, true);
    } catch (err) {
      alert('AI応答の解析に失敗しました: ' + err.toString());
      document.getElementById('previewArea').classList.remove('hidden');
    }
  }

  function loadSampleDemo() {
    if (typeof gtag === 'function') {
      gtag('event', 'camera_sample', { app_section: 'camera' });
    }
    renderResult(SAMPLE_RESULT, true);
  }

  function hasOpenMelds(melds) {
    if (!Array.isArray(melds) || melds.length === 0) return false;
    return melds.some(function(m) {
      return !(m && !Array.isArray(m) && m.type === 'ankan');
    });
  }

  function inferMeldMeta(meldGroup) {
    const tiles = Array.isArray(meldGroup) ? meldGroup.slice() : ((meldGroup && Array.isArray(meldGroup.tiles)) ? meldGroup.tiles.slice() : []);
    let type = (!Array.isArray(meldGroup) && meldGroup && meldGroup.type) ? meldGroup.type : null;
    if (!type) {
      const norm = tiles.map(function(t) { return t && t.charAt(0) === '0' ? ('5' + t.charAt(1)) : t; });
      if (tiles.length === 4) type = 'minkan';
      else if (norm.length >= 3 && norm[0] === norm[1] && norm[1] === norm[2]) type = 'pon';
      else type = 'chi';
    }
    const labelMap = { pon: 'ポン', chi: 'チー', minkan: '明槓', ankan: '暗槓' };
    return { type: type, label: labelMap[type] || '鳴き', tiles: tiles };
  }

  function buildMeldFromPick(meldType, code) {
    const norm = (code && code.charAt(0) === '0') ? ('5' + code.charAt(1)) : code;
    if (meldType === 'pon') {
      return { type: 'pon', tiles: [code, norm, norm] };
    }
    if (meldType === 'minkan') {
      return { type: 'minkan', tiles: [code, norm, norm, norm] };
    }
    if (meldType === 'ankan') {
      return { type: 'ankan', tiles: [code, norm, norm, norm] };
    }
    if (meldType === 'chi') {
      const suit = norm.charAt(1);
      const num = parseInt(norm.charAt(0), 10);
      if (suit === 'z' || !Number.isFinite(num) || num < 1 || num > 7) return null;
      return { type: 'chi', tiles: [num + suit, (num + 1) + suit, (num + 2) + suit] };
    }
    return null;
  }

  function saveTablePrefs() {
    try {
      localStorage.setItem(TABLE_PREFS_STORAGE_KEY, JSON.stringify({
        bakaze: currentBakaze,
        jikaze: currentJikaze,
        player: activePlayer,
        kiriageMangan: isKiriageMangan
      }));
    } catch (e) {}
  }

  function applyTablePrefsUI() {
    const bTon = document.getElementById('btnBakazeTon');
    const bNan = document.getElementById('btnBakazeNan');
    if (bTon && bNan) {
      bTon.className = currentBakaze === '1z' ? 'px-2 py-0.5 rounded font-bold bg-teal-600 text-white transition cursor-pointer' : 'px-2 py-0.5 rounded font-bold bg-slate-800 text-slate-400 transition cursor-pointer';
      bNan.className = currentBakaze === '2z' ? 'px-2 py-0.5 rounded font-bold bg-teal-600 text-white transition cursor-pointer' : 'px-2 py-0.5 rounded font-bold bg-slate-800 text-slate-400 transition cursor-pointer';
    }
    updateJikazeButtonsUI(currentJikaze);
    const tChild = document.getElementById('tabChild');
    const tParent = document.getElementById('tabParent');
    if (tChild && tParent) {
      tChild.className = activePlayer === 'child' ? 'flex-1 py-1.5 font-bold text-xs rounded-md bg-teal-500 text-slate-950 shadow transition cursor-pointer' : 'flex-1 py-1.5 font-bold text-xs rounded-md text-slate-400 transition cursor-pointer';
      tParent.className = activePlayer === 'parent' ? 'flex-1 py-1.5 font-bold text-xs rounded-md bg-teal-500 text-slate-950 shadow transition cursor-pointer' : 'flex-1 py-1.5 font-bold text-xs rounded-md text-slate-400 transition cursor-pointer';
    }
  }

  function loadTablePrefs() {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.bakaze === '1z' || p.bakaze === '2z') currentBakaze = p.bakaze;
      if (['1z', '2z', '3z', '4z'].includes(p.jikaze)) currentJikaze = p.jikaze;
      if (p.player === 'parent' || p.player === 'child') activePlayer = p.player;
      if (typeof p.kiriageMangan === 'boolean') isKiriageMangan = p.kiriageMangan;
    } catch (e) {}
    applyTablePrefsUI();
  }

  function clearWinTile() {
    if (!currentScanData) return;
    currentScanData.winTile = null;
    recalculateAndRender();
  }

  function selectWaitTile(code) {
    if (!currentScanData || !code) return;
    currentScanData.winTile = code;
    recalculateAndRender();
  }

  function discardTileToTenpai(code) {
    if (!currentScanData || !code) return;
    const pool = (currentScanData.handTiles || []).concat(currentScanData.winTile ? [currentScanData.winTile] : []);
    const idx = pool.indexOf(code);
    if (idx !== -1) {
      pool.splice(idx, 1);
      currentScanData.handTiles = sortHandTiles(pool);
      currentScanData.winTile = null;
      recalculateAndRender();
    }
  }

  function buildScorerParams() {
    return {
      handTiles: currentScanData.handTiles,
      winTile: currentScanData.winTile,
      melds: currentScanData.melds,
      doraIndicators: currentScanData.doraIndicator ? [currentScanData.doraIndicator] : [],
      isParent: activePlayer === 'parent',
      isTsumo: activeWin === 'tsumo',
      bakaze: currentBakaze,
      jikaze: currentJikaze,
      isRiichi: isRiichiActive,
      isDoubleRiichi: isDoubleRiichiActive,
      isIppatsu: isIppatsuActive,
      isHaitei: isHaiteiActive,
      isRinshan: isRinshanActive,
      isChankan: isChankanActive,
      extraHan: extraHanCount,
      kiriageMangan: isKiriageMangan
    };
  }

  function renderTenpaiGuide(calc) {
    const box = document.getElementById('tenpaiGuideBox');
    if (!box || !currentScanData) return false;
    if (typeof MahjongScorer.analyzeWaits !== 'function') {
      box.classList.add('hidden');
      return false;
    }

    const baseParams = buildScorerParams();

    // ケース1: 13枚（アガリ牌なし）→ 待ち牌チェッカー
    if (calc.needsWinTile) {
      const waitRes = MahjongScorer.analyzeWaits(baseParams);
      box.classList.remove('hidden');
      if (waitRes.isTenpai) {
        let html =
          '<div class="flex items-center justify-between gap-2 border-b border-emerald-700/70 pb-2">' +
            '<div class="text-xs sm:text-sm font-black text-amber-300">🎯 テンパイ！ 当たり牌は ' + waitRes.waits.length + '種類（最大' + waitRes.totalMaxLeft + '枚）</div>' +
            '<span class="text-[10px] font-bold text-emerald-200 bg-emerald-900/90 px-2 py-0.5 rounded-full">牌タップで点数詳細</span>' +
          '</div>' +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">';

        waitRes.waits.forEach(function(w) {
          const yakuShort = (w.yakuNames || []).slice(0, 3).map(function(n) {
            return n.replace(/（[^）]*）/g, '');
          }).join('・');
          let scoreLine = '';
          let warnLine = '';
          if (w.ronOk) {
            scoreLine = '<span class="text-amber-300 font-black">ロン ' + Number(w.ronPoints || 0).toLocaleString() + '点</span>' +
              (w.tsumoOk ? (' <span class="text-emerald-300 font-bold">/ ツモ ' + w.tsumoText + '</span>') : '');
          } else if (w.tsumoOk) {
            scoreLine = '<span class="text-emerald-300 font-black">ツモ ' + w.tsumoText + '</span>';
            warnLine = '<div class="text-[10px] font-bold text-rose-300 mt-0.5">⚠️ ロンは役なし注意（リーチするかツモのみOK）</div>';
          } else {
            scoreLine = '<span class="text-rose-300 font-black">役なし</span>';
            warnLine = '<div class="text-[10px] font-bold text-rose-300 mt-0.5">⚠️ リーチしないとアガれません</div>';
          }

          html +=
            '<button type="button" onclick="CameraApp.selectWaitTile(\'' + w.tile + '\')" class="w-full text-left bg-slate-900/90 hover:bg-slate-800 border border-emerald-600/60 hover:border-amber-400 rounded-xl p-2 flex items-center gap-2.5 transition cursor-pointer active:scale-[0.98]">' +
              '<div class="flex-shrink-0">' + renderTile(w.tile) + '</div>' +
              '<div class="min-w-0 flex-1">' +
                '<div class="flex items-center justify-between gap-1">' +
                  '<span class="text-xs font-black text-white">' + TileRenderer.getTileNameJa(w.tile) + '</span>' +
                  '<span class="text-[10px] font-bold text-emerald-300 bg-emerald-950 px-1.5 py-0.5 rounded border border-emerald-700/60">残り最大' + w.maxLeft + '枚</span>' +
                '</div>' +
                '<div class="text-[11px] mt-0.5 leading-snug">' + scoreLine + '</div>' +
                (yakuShort ? '<div class="text-[10px] text-slate-400 truncate mt-0.5">' + yakuShort + '</div>' : '') +
                warnLine +
              '</div>' +
            '</button>';
        });
        html += '</div>';
        box.innerHTML = html;
      } else {
        box.innerHTML =
          '<div class="text-xs font-bold text-amber-200 text-center py-1">' +
            '🤔 まだテンパイしていません（読み間違いの牌があれば、上の牌をタップして修正できます）' +
          '</div>';
      }
      return true;
    }

    // ケース2: 14枚でアガリ形未完成 → 何を切ればテンパイ？ガイド
    if (!calc.isValidAgari && typeof MahjongScorer.analyzeDiscardsForTenpai === 'function') {
      const discards = MahjongScorer.analyzeDiscardsForTenpai(baseParams);
      if (discards.length > 0) {
        box.classList.remove('hidden');
        let html =
          '<div class="flex items-center justify-between gap-2 border-b border-emerald-700/70 pb-2">' +
            '<div class="text-xs sm:text-sm font-black text-amber-300">💡 これを切るとテンパイ（リーチできる形）！</div>' +
            '<span class="text-[10px] font-bold text-emerald-200">広い順</span>' +
          '</div>' +
          '<div class="space-y-2">';

        discards.slice(0, 6).forEach(function(item) {
          const waitTilesHtml = item.waits.map(function(w) {
            return renderTile(w.tile, '', 'mj-tile-xs');
          }).join('');
          html +=
            '<div class="bg-slate-900/90 border border-emerald-700/60 rounded-xl p-2 flex items-center justify-between gap-2">' +
              '<div class="flex items-center gap-2 min-w-0">' +
                '<div class="flex flex-col items-center flex-shrink-0">' +
                  renderTile(item.discardTile, '打', 'mj-tile-xs') +
                  '<span class="text-[9px] font-bold text-rose-300 mt-0.5">切る</span>' +
                '</div>' +
                '<span class="text-slate-400 text-xs font-black">→</span>' +
                '<div class="min-w-0">' +
                  '<div class="text-[10px] font-bold text-emerald-300 mb-1">🎯 待ち ' + item.waits.length + '種（最大' + item.totalMaxLeft + '枚）</div>' +
                  '<div class="flex items-center gap-1 flex-wrap">' + waitTilesHtml + '</div>' +
                '</div>' +
              '</div>' +
              '<button type="button" onclick="CameraApp.discardTileToTenpai(\'' + item.discardTile + '\')" class="flex-shrink-0 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] px-2.5 py-2 rounded-lg cursor-pointer active:scale-95 transition whitespace-nowrap">この牌を切る</button>' +
            '</div>';
        });
        html += '</div>';
        box.innerHTML = html;
        return true;
      }
    }

    box.classList.add('hidden');
    return false;
  }

  function swapWithWinTile() {
    if (!currentScanData || pickerTarget !== 'hand') return;
    if (pickerIndex < 0 || pickerIndex >= currentScanData.handTiles.length) return;
    const chosen = currentScanData.handTiles[pickerIndex];
    if (currentScanData.winTile) {
      currentScanData.handTiles[pickerIndex] = currentScanData.winTile;
      currentScanData.winTile = chosen;
    } else {
      currentScanData.handTiles.splice(pickerIndex, 1);
      currentScanData.winTile = chosen;
    }
    currentScanData.handTiles = sortHandTiles(currentScanData.handTiles);
    closePicker();
    recalculateAndRender();
  }

  function toggleSituationYaku(key) {
    const openMeldsExist = hasOpenMelds(currentScanData && currentScanData.melds);
    if (key === 'ippatsu') {
      if (openMeldsExist) return;
      isIppatsuActive = !isIppatsuActive;
      if (isIppatsuActive && !isRiichiActive && !isDoubleRiichiActive) {
        isRiichiActive = true;
      }
    } else if (key === 'doubleRiichi') {
      if (openMeldsExist) return;
      isDoubleRiichiActive = !isDoubleRiichiActive;
      if (isDoubleRiichiActive) isRiichiActive = true;
    } else if (key === 'haitei') {
      isHaiteiActive = !isHaiteiActive;
    } else if (key === 'rinshan') {
      if (activeWin !== 'tsumo') activeWin = 'tsumo';
      isRinshanActive = !isRinshanActive;
      if (isRinshanActive) isChankanActive = false;
    } else if (key === 'chankan') {
      if (activeWin !== 'ron') activeWin = 'ron';
      isChankanActive = !isChankanActive;
      if (isChankanActive) isRinshanActive = false;
    }
    recalculateAndRender();
  }

  function removeMeld(idx) {
    if (!currentScanData || !Array.isArray(currentScanData.melds)) return;
    currentScanData.melds.splice(idx, 1);
    recalculateAndRender();
  }

  function deleteEditingHandTile() {
    if (!currentScanData || pickerTarget !== 'hand') return;
    if (pickerIndex >= 0 && pickerIndex < currentScanData.handTiles.length && currentScanData.handTiles.length > 1) {
      currentScanData.handTiles.splice(pickerIndex, 1);
      currentScanData.handTiles = sortHandTiles(currentScanData.handTiles);
    }
    closePicker();
    recalculateAndRender();
  }

  function syncOptionButtonsUI() {
    const openMeldsExist = hasOpenMelds(currentScanData && currentScanData.melds);
    if (openMeldsExist) {
      isRiichiActive = false;
      isDoubleRiichiActive = false;
      isIppatsuActive = false;
    }
    if (!isRiichiActive && !isDoubleRiichiActive) {
      isIppatsuActive = false;
    }
    if (activeWin !== 'tsumo') isRinshanActive = false;
    if (activeWin !== 'ron') isChankanActive = false;

    const btnROn = document.getElementById('btnRiichiOn');
    const btnROff = document.getElementById('btnRiichiOff');
    if (btnROn && btnROff) {
      btnROn.disabled = Boolean(openMeldsExist);
      btnROn.className = (isRiichiActive || isDoubleRiichiActive)
        ? 'px-2 py-0.5 rounded font-bold bg-teal-600 text-white transition cursor-pointer'
        : ('px-2 py-0.5 rounded font-bold text-slate-400 transition ' + (openMeldsExist ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer'));
      btnROff.className = !(isRiichiActive || isDoubleRiichiActive)
        ? 'px-2 py-0.5 rounded font-bold bg-slate-600 text-white transition cursor-pointer'
        : 'px-2 py-0.5 rounded font-bold text-slate-400 transition cursor-pointer';
    }

    const tabRon = document.getElementById('tabRon');
    const tabTsumo = document.getElementById('tabTsumo');
    if (tabRon && tabTsumo) {
      tabRon.className = activeWin === 'ron' ? 'flex-1 py-1.5 font-bold text-xs rounded-md bg-teal-500 text-slate-950 shadow transition cursor-pointer' : 'flex-1 py-1.5 font-bold text-xs rounded-md text-slate-400 transition cursor-pointer';
      tabTsumo.className = activeWin === 'tsumo' ? 'flex-1 py-1.5 font-bold text-xs rounded-md bg-teal-500 text-slate-950 shadow transition cursor-pointer' : 'flex-1 py-1.5 font-bold text-xs rounded-md text-slate-400 transition cursor-pointer';
    }

    const sitBtns = [
      { id: 'btnSitIppatsu', on: isIppatsuActive, disabled: openMeldsExist },
      { id: 'btnSitHaitei', on: isHaiteiActive, disabled: false, label: activeWin === 'tsumo' ? '海底ツモ' : '河底ロン' },
      { id: 'btnSitRinshan', on: isRinshanActive, disabled: false },
      { id: 'btnSitChankan', on: isChankanActive, disabled: false },
      { id: 'btnSitDoubleRiichi', on: isDoubleRiichiActive, disabled: openMeldsExist }
    ];
    sitBtns.forEach(function(item) {
      const el = document.getElementById(item.id);
      if (!el) return;
      if (item.label) el.textContent = item.label;
      el.disabled = Boolean(item.disabled);
      el.className = item.on
        ? 'px-2 py-0.5 rounded-full font-bold bg-amber-500 text-slate-950 border border-amber-300 shadow transition cursor-pointer'
        : ('px-2 py-0.5 rounded-full font-bold bg-slate-800 text-slate-400 border border-slate-700 transition ' + (item.disabled ? 'opacity-35 cursor-not-allowed' : 'hover:text-slate-200 cursor-pointer'));
    });

    const meldCount = (currentScanData && Array.isArray(currentScanData.melds)) ? currentScanData.melds.length : 0;
    ['btnAddPon', 'btnAddChi', 'btnAddMinkan', 'btnAddAnkan'].forEach(function(id) {
      const b = document.getElementById(id);
      if (b) {
        b.disabled = meldCount >= 4;
        b.classList.toggle('opacity-40', meldCount >= 4);
      }
    });

    const btnK = document.getElementById('btnKiriageToggle');
    if (btnK) {
      btnK.textContent = isKiriageMangan ? 'あり' : 'なし';
      btnK.className = isKiriageMangan
        ? 'px-2.5 py-0.5 rounded font-bold bg-teal-600 text-white transition cursor-pointer'
        : 'px-2.5 py-0.5 rounded font-bold bg-slate-700 text-slate-300 transition cursor-pointer';
    }
  }

  function renderResult(data, shouldScroll) {
    currentScanData = normalizeScanData(data);
    extraHanCount = 0;
    honbaCount = 0;
    kyotakuCount = 0;
    const hDisp = document.getElementById('honbaDisplay');
    const kDisp = document.getElementById('kyotakuDisplay');
    if (hDisp) hDisp.textContent = '0';
    if (kDisp) kDisp.textContent = '0';
    isDoubleRiichiActive = false;
    isIppatsuActive = false;
    isHaiteiActive = false;
    isRinshanActive = false;
    isChankanActive = false;
    if (typeof data.isRiichi === 'boolean') {
      isRiichiActive = hasOpenMelds(currentScanData.melds) ? false : data.isRiichi;
    } else {
      isRiichiActive = !hasOpenMelds(currentScanData.melds);
    }
    applyTablePrefsUI();
    document.getElementById('resultCard').classList.remove('hidden');
    recalculateAndRender();
    if (shouldScroll) {
      document.getElementById('resultCard').scrollIntoView({ behavior: 'smooth' });
    }
  }

  function recalculateAndRender() {
    if (!currentScanData) return;
    syncOptionButtonsUI();

    const calc = currentScanData.winTile
      ? MahjongScorer.score({
          handTiles: currentScanData.handTiles,
          winTile: currentScanData.winTile,
          melds: currentScanData.melds,
          doraIndicators: currentScanData.doraIndicator ? [currentScanData.doraIndicator] : [],
          isParent: activePlayer === 'parent',
          isTsumo: activeWin === 'tsumo',
          bakaze: currentBakaze,
          jikaze: currentJikaze,
          isRiichi: isRiichiActive,
          isDoubleRiichi: isDoubleRiichiActive,
          isIppatsu: isIppatsuActive,
          isHaitei: isHaiteiActive,
          isRinshan: isRinshanActive,
          isChankan: isChankanActive,
          extraHan: extraHanCount,
          kiriageMangan: isKiriageMangan
        })
      : {
          isValidAgari: false,
          isYakunashi: false,
          needsWinTile: true,
          errorReason: '手牌13枚を認識しました！右の「ロン牌／ツモ牌」をタップしてアガリ牌を選ぶと点数計算されます✨',
          han: 0,
          fu: 0,
          scoreTitle: '',
          yakuList: [],
          scores: null,
          doraCount: 0,
          fuBreakdown: []
        };

    currentScanData._lastCalc = calc;
    currentScanData.han = calc.han;
    currentScanData.fu = calc.fu;
    currentScanData.scoreTitle = calc.scoreTitle;
    currentScanData.yakuList = calc.yakuList;
    currentScanData.scores = calc.scores;

    const rowTop = document.getElementById('handRowTop');
    const rowBottom = document.getElementById('handRowBottom');
    const winTileBox = document.getElementById('independentWinTileBox');
    const meldsBox = document.getElementById('meldsContainer');
    rowTop.innerHTML = '';
    rowBottom.innerHTML = '';
    if (winTileBox) winTileBox.innerHTML = '';
    meldsBox.innerHTML = '';

    const handTiles = currentScanData.handTiles || [];
    const meldsArr = Array.isArray(currentScanData.melds) ? currentScanData.melds : [];
    const openMeldsExist = hasOpenMelds(meldsArr);
    document.getElementById('agariTypeLabel').textContent = openMeldsExist ? '鳴き手' : (meldsArr.length > 0 ? '門前(暗槓)' : '門前');

    const topCount = 7;
    handTiles.forEach(function(tile, idx) {
      const span = document.createElement('span');
      span.className = 'cursor-pointer hover:scale-105 active:scale-95 transition inline-block';
      span.title = 'タップして牌を修正・削除';
      span.onclick = function() { openPicker('hand', idx); };
      span.innerHTML = renderTile(tile);
      if (idx < topCount) rowTop.appendChild(span);
      else rowBottom.appendChild(span);
    });

    const expectedHandLen = Math.max(1, 13 - meldsArr.length * 3);
    if (handTiles.length < expectedHandLen) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'w-[28px] sm:w-[34px] h-[40px] sm:h-[50px] rounded border border-dashed border-emerald-400/80 bg-emerald-900/60 hover:bg-emerald-800 text-emerald-200 text-xs font-black flex items-center justify-center cursor-pointer active:scale-95 transition';
      addBtn.title = '不足している手牌を追加';
      addBtn.textContent = '＋';
      addBtn.onclick = function() { openPicker('hand-add', -1); };
      if (handTiles.length < topCount) rowTop.appendChild(addBtn);
      else rowBottom.appendChild(addBtn);
    }

    const targetWinTile = currentScanData.winTile;
    const clearWinBtn = document.getElementById('btnClearWinTile');
    if (clearWinBtn) clearWinBtn.classList.toggle('hidden', !targetWinTile);
    if (winTileBox) {
      if (targetWinTile) {
        const winSpan = document.createElement('span');
        winSpan.className = 'cursor-pointer hover:scale-105 active:scale-95 transition inline-block relative ring-2 ring-rose-500 rounded shadow-md';
        winSpan.title = 'アガリ牌（タップして修正）';
        winSpan.onclick = function() { openPicker('win', -1); };
        winSpan.innerHTML = renderTile(targetWinTile, '和');
        winTileBox.appendChild(winSpan);
      } else {
        const pickBtn = document.createElement('button');
        pickBtn.type = 'button';
        pickBtn.className = 'w-[34px] sm:w-[40px] h-[46px] sm:h-[54px] rounded border-2 border-dashed border-amber-400 bg-amber-950/60 hover:bg-amber-900/70 text-amber-200 text-[9px] font-black leading-tight flex flex-col items-center justify-center cursor-pointer active:scale-95 transition';
        pickBtn.title = 'タップしてアガリ牌を選択';
        pickBtn.onclick = function() { openPicker('win', -1); };
        pickBtn.innerHTML = '<span class="text-sm leading-none">＋</span><span>選択</span>';
        winTileBox.appendChild(pickBtn);
      }
    }

    const winLabel = document.getElementById('winTileTypeLabel');
    if (winLabel) winLabel.textContent = activeWin === 'ron' ? 'ロン牌 🎯' : 'ツモ牌 ✨';

    if (meldsArr.length > 0) {
      meldsBox.classList.remove('hidden');
      meldsArr.forEach(function(meldGroup, mIdx) {
        const meta = inferMeldMeta(meldGroup);
        const mDiv = document.createElement('div');
        mDiv.className = 'inline-flex items-center gap-1 ' + (meta.type === 'ankan' ? 'bg-indigo-950/80 border-indigo-500/60' : 'bg-emerald-900/80 border-emerald-700/70') + ' px-1.5 py-1 rounded-lg border shadow-sm';
        const tag = document.createElement('span');
        tag.className = 'text-[9px] font-bold px-1 py-0.5 rounded ' + (meta.type === 'ankan' ? 'bg-indigo-800 text-indigo-100' : 'bg-emerald-800 text-emerald-100');
        tag.textContent = meta.label;
        mDiv.appendChild(tag);
        meta.tiles.forEach(function(mTile) {
          const mSpan = document.createElement('span');
          mSpan.innerHTML = renderTile(mTile, '', 'mj-tile-xs');
          mDiv.appendChild(mSpan);
        });
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'ml-0.5 w-4 h-4 rounded-full bg-rose-900/90 hover:bg-rose-700 text-rose-100 text-[9px] font-bold flex items-center justify-center cursor-pointer';
        delBtn.title = 'この鳴きを削除';
        delBtn.textContent = '✕';
        delBtn.onclick = function() { removeMeld(mIdx); };
        mDiv.appendChild(delBtn);
        meldsBox.appendChild(mDiv);
      });
    } else {
      meldsBox.classList.add('hidden');
    }

    const manualDoraEl = document.getElementById('manualDoraCountDisplay');
    if (manualDoraEl) {
      manualDoraEl.textContent = extraHanCount + '枚';
    }

    const guideShown = renderTenpaiGuide(calc);

    const warnBox = document.getElementById('handWarningBanner');
    if (warnBox) {
      if (guideShown) {
        warnBox.classList.add('hidden');
      } else if (!calc.isValidAgari) {
        warnBox.classList.remove('hidden');
        warnBox.textContent = '⚠️ ' + (calc.errorReason || 'アガリ形が未完成です。誤認識された牌をタップして修正してください。');
      } else if (calc.isYakunashi) {
        warnBox.classList.remove('hidden');
        warnBox.textContent = '⚠️ 役なしのためアガれません（立直を「あり」にするか、ツモ・場風/自風・牌の修正を確認してください）';
      } else {
        warnBox.classList.add('hidden');
      }
    }

    const yakuBox = document.getElementById('yakuListDisplay');
    yakuBox.innerHTML = '';
    if (calc.yakuList && calc.yakuList.length > 0) {
      calc.yakuList.forEach(function(y) {
        const div = document.createElement('div');
        div.className = 'bg-slate-900/90 border border-slate-700/80 px-2.5 py-1.5 rounded-lg flex items-center justify-between text-slate-200';
        div.innerHTML = '<span class="font-bold">' + y.name + '</span><span class="text-teal-400 font-mono font-bold">' + (calc.isYakuman ? '役満' : (y.han + '飜')) + '</span>';
        yakuBox.appendChild(div);
      });
    } else {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'col-span-full bg-slate-900/70 border border-slate-700/60 px-3 py-2 rounded-lg text-slate-400 text-center';
      emptyDiv.textContent = calc.isValidAgari ? '成立している役がありません' : '牌を修正すると自動で役が表示されます';
      yakuBox.appendChild(emptyDiv);
    }

    const fuBreakEl = document.getElementById('fuBreakdownDisplay');
    if (fuBreakEl) {
      fuBreakEl.textContent = (calc.isValidAgari && calc.fuBreakdown && calc.fuBreakdown.length > 0)
        ? ('符内訳: ' + calc.fuBreakdown.join(' / '))
        : '';
    }

    const adviceEl = document.getElementById('adviceDisplay');
    if (adviceEl) {
      if (calc.needsWinTile) {
        adviceEl.textContent = (currentScanData.advice ? (currentScanData.advice + ' ／ ') : '') + '写真が手牌13枚のため、右の「＋選択」からアガリ牌を選ぶと即座に点数が出ます！';
      } else if (!calc.isValidAgari) {
        adviceEl.textContent = (currentScanData.advice ? (currentScanData.advice + ' ／ ') : '') + 'AIの読み間違いがある場合は、上の牌をタップして差し替えると即座に点数が出ます！';
      } else if (calc.isYakunashi) {
        adviceEl.textContent = '形は揃っていますが役がありません。リーチしている場合は「立直：あり」をタップしてください！';
      } else {
        adviceEl.textContent = currentScanData.advice || '牌やドラ・場風/自風を変更するとリアルタイムで自動再計算されます！';
      }
    }

    updateScoreDisplay();
  }

  function updateScoreDisplay() {
    if (!currentScanData) return;
    const calc = currentScanData._lastCalc;
    if (!calc || !calc.isValidAgari || calc.isYakunashi) {
      document.getElementById('hanFuBadge').textContent = calc && calc.isYakunashi ? ('0飜 ' + (calc.fu || 30) + '符') : '---';
      document.getElementById('scoreTitleBadge').textContent = calc && calc.needsWinTile ? 'テンパイ(13枚)' : (calc && calc.isYakunashi ? '役なし' : '未完成');
      document.getElementById('scoreValue').textContent = '---';
      document.getElementById('speechCall').textContent = calc && calc.needsWinTile ? 'アガリ牌を選択してください' : (calc && calc.isYakunashi ? '役がありません' : '牌を修正してください');
      document.getElementById('paymentDetail').textContent = calc && calc.needsWinTile ? '右の「＋選択」をタップすると即座に計算されます' : (calc && calc.isYakunashi ? '立直ONまたは手牌の確認をしてください' : 'タップして正しい牌を選ぶと自動計算されます');
      return;
    }

    const key = activePlayer + (activeWin === 'ron' ? 'Ron' : 'Tsumo');
    const baseScoreVal = currentScanData.scores ? currentScanData.scores[key] : '---';

    document.getElementById('hanFuBadge').textContent = calc.isYakuman
      ? '役満'
      : (currentScanData.han + '飜 ' + (currentScanData.fu || 30) + '符');
    document.getElementById('scoreTitleBadge').textContent = currentScanData.scoreTitle || '';

    let displayValue = '';
    let speechText = '';
    let paymentText = '';
    const kyotakuBonus = kyotakuCount * 1000;
    const kyotakuSpeech = kyotakuCount > 0 ? ('、リーチ棒' + kyotakuCount + '本') : '';

    if (activeWin === 'ron') {
      if (typeof baseScoreVal === 'number') {
        const honbaAdd = honbaCount * 300;
        const totalPay = baseScoreVal + honbaAdd;
        const totalReceipt = totalPay + kyotakuBonus;
        displayValue = totalPay.toLocaleString() + ' 点';
        speechText = honbaCount > 0
          ? ('「ロン！ ' + baseScoreVal + 'は' + totalPay + '点' + kyotakuSpeech + 'です！」')
          : ('「ロン！ ' + baseScoreVal + '点' + kyotakuSpeech + 'です！」');
        paymentText = '放銃者から ' + totalPay.toLocaleString() + '点';
        if (kyotakuCount > 0) {
          paymentText += ' ＋ 供託リーチ棒 ' + kyotakuBonus.toLocaleString() + '点（合計 ' + totalReceipt.toLocaleString() + '点）';
        }
      } else {
        displayValue = baseScoreVal;
        speechText = 'ロン！';
      }
    } else {
      const honbaPerPlayer = honbaCount * 100;
      if (activePlayer === 'parent') {
        const match = String(baseScoreVal).match(/^(\d+)オール$/);
        if (match) {
          const eachBase = parseInt(match[1], 10);
          const eachPay = eachBase + honbaPerPlayer;
          displayValue = eachPay + 'オール';
          speechText = honbaCount > 0
            ? ('「ツモ！ ' + eachBase + 'オールは' + eachPay + 'オール' + kyotakuSpeech + 'です！」')
            : ('「ツモ！ ' + eachBase + 'オール' + kyotakuSpeech + 'です！」');
          paymentText = '子3人が各自 ' + eachPay.toLocaleString() + '点ずつ支払い';
        } else {
          displayValue = baseScoreVal;
          speechText = '「ツモ！ ' + baseScoreVal + kyotakuSpeech + 'です！」';
        }
      } else {
        const match = String(baseScoreVal).match(/^(\d+)[・/](\d+)$/);
        if (match) {
          const childBase = parseInt(match[1], 10);
          const parentBase = parseInt(match[2], 10);
          const childPay = childBase + honbaPerPlayer;
          const parentPay = parentBase + honbaPerPlayer;
          displayValue = childPay + '・' + parentPay;
          speechText = honbaCount > 0
            ? ('「ツモ！ ' + childBase + '・' + parentBase + 'は' + childPay + '・' + parentPay + kyotakuSpeech + 'です！」')
            : ('「ツモ！ ' + childBase + '・' + parentBase + kyotakuSpeech + 'です！」');
          paymentText = '親が ' + parentPay.toLocaleString() + '点、子2人が各自 ' + childPay.toLocaleString() + '点支払い';
        } else {
          displayValue = baseScoreVal;
          speechText = '「ツモ！ ' + baseScoreVal + kyotakuSpeech + 'です！」';
        }
      }
      if (kyotakuCount > 0) {
        paymentText += ' ＋ 供託リーチ棒 ' + kyotakuBonus.toLocaleString() + '点 受取';
      }
    }

    document.getElementById('scoreValue').textContent = displayValue;
    document.getElementById('speechCall').textContent = speechText;
    document.getElementById('paymentDetail').textContent = paymentText;
  }

  function changeExtraHan(delta) {
    if (!currentScanData) return;
    extraHanCount = Math.max(0, Math.min(12, extraHanCount + delta));
    recalculateAndRender();
  }

  function setRiichi(flag) {
    const openMeldsExist = hasOpenMelds(currentScanData && currentScanData.melds);
    isRiichiActive = openMeldsExist ? false : Boolean(flag);
    if (!isRiichiActive) {
      isDoubleRiichiActive = false;
      isIppatsuActive = false;
    }
    recalculateAndRender();
  }

  function toggleKiriageMangan() {
    isKiriageMangan = !isKiriageMangan;
    saveTablePrefs();
    recalculateAndRender();
  }

  function changeHonba(delta) {
    honbaCount = Math.max(0, honbaCount + delta);
    document.getElementById('honbaDisplay').textContent = honbaCount;
    updateScoreDisplay();
  }

  function changeKyotaku(delta) {
    kyotakuCount = Math.max(0, kyotakuCount + delta);
    document.getElementById('kyotakuDisplay').textContent = kyotakuCount;
    updateScoreDisplay();
  }

  function setBakaze(z) {
    currentBakaze = z;
    saveTablePrefs();
    applyTablePrefsUI();
    recalculateAndRender();
  }

  function updateJikazeButtonsUI(z) {
    const ids = ['btnJikazeTon', 'btnJikazeNan', 'btnJikazeSha', 'btnJikazePei'];
    const zCodes = ['1z', '2z', '3z', '4z'];
    ids.forEach(function(id, idx) {
      const el = document.getElementById(id);
      if (el) el.className = zCodes[idx] === z ? 'px-1.5 py-0.5 rounded font-bold bg-teal-600 text-white transition cursor-pointer' : 'px-1.5 py-0.5 rounded font-bold bg-slate-800 text-slate-400 transition cursor-pointer';
    });
  }

  function setJikaze(z) {
    currentJikaze = z;
    activePlayer = (z === '1z') ? 'parent' : 'child';
    saveTablePrefs();
    applyTablePrefsUI();
    recalculateAndRender();
  }

  function setPlayerType(p) {
    activePlayer = p;
    if (p === 'parent' && currentJikaze !== '1z') {
      currentJikaze = '1z';
    } else if (p === 'child' && currentJikaze === '1z') {
      currentJikaze = '2z';
    }
    saveTablePrefs();
    applyTablePrefsUI();
    recalculateAndRender();
  }

  function setWinType(w) {
    activeWin = w;
    document.getElementById('tabRon').className = w === 'ron' ? 'flex-1 py-1.5 font-bold text-xs rounded-md bg-teal-500 text-slate-950 shadow transition cursor-pointer' : 'flex-1 py-1.5 font-bold text-xs rounded-md text-slate-400 transition cursor-pointer';
    document.getElementById('tabTsumo').className = w === 'tsumo' ? 'flex-1 py-1.5 font-bold text-xs rounded-md bg-teal-500 text-slate-950 shadow transition cursor-pointer' : 'flex-1 py-1.5 font-bold text-xs rounded-md text-slate-400 transition cursor-pointer';
    const label = document.getElementById('winTileTypeLabel');
    if (label) label.textContent = w === 'ron' ? 'ロン牌 🎯' : 'ツモ牌 ✨';
    recalculateAndRender();
  }

  function openPicker(target, idx) {
    pickerTarget = target;
    pickerIndex = idx;
    const titleEl = document.getElementById('pickerModalTitle');
    const hintEl = document.getElementById('pickerSubHint');
    const winSwapBtn = document.getElementById('btnMakeWinTile');
    const delBtn = document.getElementById('btnDeleteHandTile');

    const titleMap = {
      win: 'アガリ牌を選択してください',
      hand: '正しい牌を選択してください',
      'hand-add': '追加する手牌を選択してください',
      'meld-pon': 'ポンした牌を1枚選択（3枚組を追加）',
      'meld-chi': 'チーの先頭の牌を選択（例: 4筒→4・5・6筒）',
      'meld-minkan': '明槓した牌を1枚選択（4枚組を追加）',
      'meld-ankan': '暗槓した牌を1枚選択（門前維持・4枚組）'
    };
    if (titleEl) titleEl.textContent = titleMap[target] || '牌を選択してください';
    if (hintEl) {
      if (target === 'meld-chi') {
        hintEl.textContent = '順子のいちばん小さい数牌（1〜7）を1枚タップしてください。赤ドラがある場合は「ドラ合計」を＋1してください。';
        hintEl.classList.remove('hidden');
      } else if (target === 'meld-pon' || target === 'meld-minkan' || target === 'meld-ankan') {
        hintEl.textContent = '赤ドラを含む場合も通常の5を選び、「ドラ合計（表・裏・赤）」で＋1してください。';
        hintEl.classList.remove('hidden');
      } else {
        hintEl.classList.add('hidden');
      }
    }
    if (winSwapBtn) {
      winSwapBtn.classList.toggle('hidden', target !== 'hand');
      if (target === 'hand') {
        winSwapBtn.textContent = (currentScanData && currentScanData.winTile)
          ? '🎯 この牌をアガリ牌と入れ替える'
          : '🎯 この牌をアガリ牌にセットする';
      }
    }
    if (delBtn) delBtn.classList.toggle('hidden', !(target === 'hand' && currentScanData && currentScanData.handTiles.length > 1));

    const candidates = (target === 'meld-chi')
      ? ALL_TILES.filter(function(c) {
          const suit = c.charAt(1);
          const n = parseInt(c.charAt(0), 10);
          return suit !== 'z' && n >= 1 && n <= 7;
        })
      : ALL_TILES;

    const grid = document.getElementById('pickerGrid');
    grid.innerHTML = '';
    candidates.forEach(function(code) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'p-0.5 hover:scale-105 transition cursor-pointer flex justify-center';
      btn.innerHTML = renderTile(code);
      btn.onclick = function() {
        if (!currentScanData) return;
        if (pickerTarget === 'win') {
          currentScanData.winTile = code;
        } else if (pickerTarget === 'hand-add') {
          currentScanData.handTiles.push(code);
          currentScanData.handTiles = sortHandTiles(currentScanData.handTiles);
        } else if (pickerTarget.indexOf('meld-') === 0) {
          const mType = pickerTarget.replace('meld-', '');
          const meldObj = buildMeldFromPick(mType, code);
          if (meldObj) {
            if (!Array.isArray(currentScanData.melds)) currentScanData.melds = [];
            if (currentScanData.melds.length < 4) {
              currentScanData.melds.push(meldObj);
              const maxHand = Math.max(1, 13 - currentScanData.melds.length * 3);
              for (let mi = 0; mi < meldObj.tiles.length && currentScanData.handTiles.length > maxHand; mi++) {
                const foundIdx = currentScanData.handTiles.indexOf(meldObj.tiles[mi]);
                if (foundIdx !== -1) currentScanData.handTiles.splice(foundIdx, 1);
              }
              while (currentScanData.handTiles.length > maxHand) {
                currentScanData.handTiles.pop();
              }
              currentScanData.handTiles = sortHandTiles(currentScanData.handTiles);
            }
          }
        } else {
          currentScanData.handTiles[pickerIndex] = code;
          currentScanData.handTiles = sortHandTiles(currentScanData.handTiles);
        }
        closePicker();
        recalculateAndRender();
      };
      grid.appendChild(btn);
    });
    document.getElementById('pickerModal').classList.remove('hidden');
  }

  function closePicker() {
    document.getElementById('pickerModal').classList.add('hidden');
  }

  function init() {
    updateApiKeyStatusUI();
    loadTablePrefs();
    const mainInput = document.getElementById('mainCameraInput');
    const galleryInput = document.getElementById('galleryInput');
    if (mainInput) {
      mainInput.addEventListener('change', function(e) {
        if (e.target.files && e.target.files[0]) handleMainFileSelect(e.target.files[0]);
      });
    }
    if (galleryInput) {
      galleryInput.addEventListener('change', function(e) {
        if (e.target.files && e.target.files[0]) handleMainFileSelect(e.target.files[0]);
      });
    }
    window.addEventListener('pagehide', closeLiveCamera);
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', init);
  }

  return {
    openApiModal,
    closeApiModal,
    toggleApiKeyVisibility,
    saveApiKey,
    deleteApiKey,
    runAiConnectionTest,
    openLiveCamera,
    closeLiveCamera,
    switchToNativeCamera,
    captureLiveFrame,
    loadSampleDemo,
    executeScan,
    cancelScan,
    resetMainPhoto,
    resetAll,
    setPlayerType,
    setWinType,
    setBakaze,
    setJikaze,
    setRiichi,
    toggleSituationYaku,
    toggleKiriageMangan,
    changeExtraHan,
    changeHonba,
    changeKyotaku,
    openPicker,
    swapWithWinTile,
    clearWinTile,
    selectWaitTile,
    discardTileToTenpai,
    removeMeld,
    deleteEditingHandTile,
    closePicker
  };
})();
