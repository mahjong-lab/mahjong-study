/**
 * 麻雀カンペ統合版 カメラ・手牌・待ち牌判定コントローラー (js/kanpe-camera.js)
 * - kanpe.html の「⚡ 計算」タブ内でネイティブ動作（iframe不要・白牌高コントラストUI完全統一）
 * - 依存: MahjongScorer (js/shared/mahjong-scorer.js), Kanpe (kanpe.html)
 * - APIキーは既存と同じ localStorage（MAHJONG_GEMINI_API_KEY）を自動引き継ぎ
 */
const KanpeCamera = (function() {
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

  const ALL_TILES = [
    '1m','2m','3m','4m','5m','6m','7m','8m','9m',
    '1p','2p','3p','4p','5p','6p','7p','8p','9p',
    '1s','2s','3s','4s','5s','6s','7s','8s','9s',
    '1z','2z','3z','4z','5z','6z','7z'
  ];

  const TILE_NAMES_JA = {
    '1m':'一萬','2m':'二萬','3m':'三萬','4m':'四萬','5m':'五萬','6m':'六萬','7m':'七萬','8m':'八萬','9m':'九萬',
    '1p':'一筒','2p':'二筒','3p':'三筒','4p':'四筒','5p':'五筒','6p':'六筒','7p':'七筒','8p':'八筒','9p':'九筒',
    '1s':'一索','2s':'二索','3s':'三索','4s':'四索','5s':'五索','6s':'六索','7s':'七索','8s':'八索','9s':'九索',
    '1z':'東','2z':'南','3z':'西','4z':'北','5z':'白','6z':'發','7z':'中'
  };

  const SAMPLE_RESULT = {
    isValidAgari: true,
    handTiles: ['3m','4m','5p','6p','7p','2s','3s','4s','6s','7s','8s','8p','8p'],
    winTile: '5m',
    melds: [],
    doraIndicator: null,
    advice: '牌タップで修正・入替、「待ち確認へ」で13枚の当たり牌チェッカーも試せます'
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

  let activeWin = 'ron';
  let isRiichiActive = true;
  let isDoubleRiichiActive = false;
  let isIppatsuActive = false;
  let isHaiteiActive = false;
  let isRinshanActive = false;
  let isChankanActive = false;
  let isKiriageMangan = true;
  let extraHanCount = 0;
  let kyotakuCount = 0;
  let currentBakaze = '1z';
  let currentJikaze = '2z';
  let extraOptsOpen = false;

  let pickerTarget = 'hand';
  let pickerIndex = -1;
  let initialized = false;

  function tileHtml(code, sizeCls) {
    if (typeof Kanpe !== 'undefined' && typeof Kanpe.tileSvg === 'function') {
      return Kanpe.tileSvg(code, sizeCls || 'cam');
    }
    return '<span class="mtile">' + code + '</span>';
  }

  function tileNameJa(code) {
    return TILE_NAMES_JA[code] || code;
  }

  function getRole() {
    return (typeof Kanpe !== 'undefined' && typeof Kanpe.getRole === 'function') ? Kanpe.getRole() : 'child';
  }

  function getHonba() {
    return (typeof Kanpe !== 'undefined' && typeof Kanpe.getHonba === 'function') ? Kanpe.getHonba() : 0;
  }

  function getApiKey() {
    try { return (localStorage.getItem(STORAGE_KEY) || '').trim(); } catch (e) { return ''; }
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
      const na = parseInt(String(a || '').charAt(0), 10) || 99;
      const nb = parseInt(String(b || '').charAt(0), 10) || 99;
      return na - nb;
    });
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
      if (tiles.length === 4) type = 'minkan';
      else if (tiles.length >= 3 && tiles[0] === tiles[1] && tiles[1] === tiles[2]) type = 'pon';
      else type = 'chi';
    }
    const labelMap = { pon: 'ポン', chi: 'チー', minkan: '明槓', ankan: '暗槓' };
    return { type: type, label: labelMap[type] || '鳴き', tiles: tiles };
  }

  function buildMeldFromPick(meldType, code) {
    const norm = stripRedCode(code);
    if (meldType === 'pon') return { type: 'pon', tiles: [norm, norm, norm] };
    if (meldType === 'minkan') return { type: 'minkan', tiles: [norm, norm, norm, norm] };
    if (meldType === 'ankan') return { type: 'ankan', tiles: [norm, norm, norm, norm] };
    if (meldType === 'chi') {
      const suit = norm.charAt(1);
      const num = parseInt(norm.charAt(0), 10);
      if (suit === 'z' || !Number.isFinite(num) || num < 1 || num > 7) return null;
      return { type: 'chi', tiles: [num + suit, (num + 1) + suit, (num + 2) + suit] };
    }
    return null;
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
    copy.handTiles = sortHandTiles(tiles);
    copy.winTile = winTile || null;
    copy.melds = melds;
    copy.doraIndicator = null;
    copy._normalized = true;
    return copy;
  }

  function loadTablePrefs() {
    try {
      const raw = localStorage.getItem(TABLE_PREFS_STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p.bakaze === '1z' || p.bakaze === '2z') currentBakaze = p.bakaze;
        if (['1z', '2z', '3z', '4z'].indexOf(p.jikaze) >= 0) currentJikaze = p.jikaze;
        if (typeof p.kiriageMangan === 'boolean') isKiriageMangan = p.kiriageMangan;
      }
      if (typeof Kanpe !== 'undefined' && typeof Kanpe.getKiriageMangan === 'function') {
        isKiriageMangan = Kanpe.getKiriageMangan();
      }
    } catch (e) {}
  }

  function saveTablePrefs() {
    try {
      localStorage.setItem(TABLE_PREFS_STORAGE_KEY, JSON.stringify({
        bakaze: currentBakaze,
        jikaze: currentJikaze,
        player: getRole(),
        kiriageMangan: isKiriageMangan
      }));
    } catch (e) {}
  }

  // === APIキー設定モーダル ===
  function openApiModal() {
    const input = document.getElementById('apiKeyInput');
    if (input) {
      input.value = getApiKey();
      input.type = 'password';
    }
    const vis = document.getElementById('btnToggleKeyVis');
    if (vis) vis.textContent = '表示';
    document.getElementById('apiKeyModal').classList.remove('hidden');
  }

  function closeApiModal() {
    document.getElementById('apiKeyModal').classList.add('hidden');
  }

  function toggleApiKeyVisibility() {
    const input = document.getElementById('apiKeyInput');
    const vis = document.getElementById('btnToggleKeyVis');
    if (!input || !vis) return;
    if (input.type === 'password') { input.type = 'text'; vis.textContent = '隠す'; }
    else { input.type = 'password'; vis.textContent = '表示'; }
  }

  function saveApiKey() {
    const input = document.getElementById('apiKeyInput');
    const val = (input ? input.value : '').trim();
    if (!val) { alert('APIキーを入力してください。'); return; }
    try { localStorage.setItem(STORAGE_KEY, val); } catch (e) {
      alert('保存できませんでした（プライベートブラウズを解除してお試しください）。');
      return;
    }
    const box = document.getElementById('aiTestResultBox');
    if (box) {
      box.classList.remove('hidden');
      box.className = 'cam-test-box ok';
      box.textContent = '✅ APIキーをこの端末に保存しました！「接続テスト」で確認できます。';
    }
    renderCameraUI();
  }

  function deleteApiKey() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    const input = document.getElementById('apiKeyInput');
    if (input) input.value = '';
    const box = document.getElementById('aiTestResultBox');
    if (box) {
      box.classList.remove('hidden');
      box.className = 'cam-test-box';
      box.textContent = '🗑️ この端末のAPIキーを削除しました。';
    }
    renderCameraUI();
  }

  function extractApiErrorMessage(text) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.error && parsed.error.message) return parsed.error.message;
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
      const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
        headers: { 'x-goog-api-key': apiKey }
      });
      if (!resp.ok) return [];
      const data = await resp.json();
      const models = Array.isArray(data.models) ? data.models : [];
      const usable = models
        .filter(function(m) {
          if (!m || !m.name) return false;
          if (!(m.supportedGenerationMethods || []).includes('generateContent')) return false;
          const id = m.name.replace(/^models\//, '').toLowerCase();
          if (!id.startsWith('gemini-')) return false;
          if (id.includes('embedding') || id.includes('tts') || id.includes('image') || id.includes('audio') || id.includes('aqa') || id.includes('veo') || id.includes('learnlm')) return false;
          return true;
        })
        .map(function(m) { return m.name.replace(/^models\//, ''); });
      usable.sort(function(a, b) {
        const sc = function(id) {
          let s = 0;
          if (id.includes('flash')) s += 100;
          if (id.includes('latest')) s += 40;
          if (id.includes('lite')) s -= 10;
          if (id.includes('pro')) s += 20;
          const ver = id.match(/gemini-(\d+(?:\.\d+)?)/);
          if (ver) s += parseFloat(ver[1]) * 10;
          return s;
        };
        return sc(b) - sc(a);
      });
      return usable;
    } catch (e) { return []; }
  }

  async function callGemini(apiKey, payload, options) {
    const opts = options || {};
    const mode = opts.mode || 'accurate';
    const timeoutMs = opts.timeoutMs || (mode === 'fast' ? 12000 : 45000);
    const errors = [];
    const tried = new Set();

    const tryList = [];
    if (Array.isArray(opts.models) && opts.models.length > 0) {
      opts.models.forEach(function(m) { if (!tryList.includes(m)) tryList.push(m); });
    } else {
      try {
        const cached = (localStorage.getItem(ACTIVE_MODEL_STORAGE_KEY) || '').trim();
        if (cached) tryList.push(cached);
      } catch (e) {}
      MODEL_CANDIDATES.forEach(function(m) { if (!tryList.includes(m)) tryList.push(m); });
    }

    function buildPayloadForModel(basePayload, model, flags) {
      const f = flags || {};
      const cloned = Object.assign({}, basePayload);
      const genCfg = Object.assign({}, basePayload.generationConfig || {});
      const lower = String(model || '').toLowerCase();
      if (!f.disableThinking) {
        if (mode === 'fast') {
          if (lower.includes('2.5')) genCfg.thinkingConfig = { thinkingBudget: 0 };
          else if (lower.includes('3.') || lower.includes('3-') || lower.includes('4.') || lower.includes('4-') || lower.includes('latest')) genCfg.thinkingConfig = { thinkingLevel: 'minimal' };
        } else {
          if (lower.includes('2.5')) genCfg.thinkingConfig = { thinkingBudget: 4096 };
          else if (lower.includes('3.') || lower.includes('3-') || lower.includes('4.') || lower.includes('4-') || lower.includes('latest')) genCfg.thinkingConfig = { thinkingLevel: 'high' };
        }
      } else {
        delete genCfg.thinkingConfig;
      }
      if (!f.disableMediaRes && opts.mediaResolution) genCfg.mediaResolution = opts.mediaResolution;
      else if (f.disableMediaRes) delete genCfg.mediaResolution;
      if (Object.keys(genCfg).length > 0) cloned.generationConfig = genCfg;
      return cloned;
    }

    async function tryModel(model, flags) {
      const f = flags || {};
      const isRetry = Boolean(f.disableThinking || f.disableMediaRes);
      if (!isRetry) {
        if (tried.has(model)) return null;
        tried.add(model);
      }
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
      const reqPayload = buildPayloadForModel(payload, model, f);
      const start = Date.now();
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      if (opts.trackAbort) activeAbortController = controller;
      const timerId = controller ? setTimeout(function() { controller.abort(); }, timeoutMs) : null;
      try {
        const fetchOpts = { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(reqPayload) };
        if (controller) fetchOpts.signal = controller.signal;
        const resp = await fetch(url, fetchOpts);
        const elapsed = Date.now() - start;
        const text = await resp.text();
        if (resp.ok) {
          const data = JSON.parse(text);
          const parts = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
          let replyText = '';
          if (Array.isArray(parts)) {
            for (let p = parts.length - 1; p >= 0; p--) {
              if (parts[p] && typeof parts[p].text === 'string' && !parts[p].thought) { replyText = parts[p].text; break; }
            }
            if (!replyText && parts[0] && parts[0].text) replyText = parts[0].text;
          }
          if (replyText) {
            if (mode !== 'fast') { try { localStorage.setItem(ACTIVE_MODEL_STORAGE_KEY, model); } catch (e) {} }
            return { ok: true, model: model, elapsed: elapsed, text: replyText };
          }
          errors.push(model + ': 空の応答');
          return null;
        }
        const msg = extractApiErrorMessage(text);
        if (isInvalidKeyError(resp.status, msg)) return { ok: false, fatal: true, error: 'APIキーが無効です（HTTP ' + resp.status + '）' };
        const lowerMsg = String(msg || '').toLowerCase();
        if (resp.status === 400 && !f.disableMediaRes && (lowerMsg.includes('media_resolution') || lowerMsg.includes('mediaresolution'))) {
          return await tryModel(model, Object.assign({}, f, { disableMediaRes: true }));
        }
        if (resp.status === 400 && !f.disableThinking && lowerMsg.includes('thinking')) {
          return await tryModel(model, Object.assign({}, f, { disableThinking: true }));
        }
        errors.push(model + ': HTTP ' + resp.status);
        return null;
      } catch (err) {
        errors.push(model + ': ' + (err && err.name === 'AbortError' ? 'タイムアウト' : String(err)));
        return null;
      } finally {
        if (timerId) clearTimeout(timerId);
        if (opts.trackAbort && activeAbortController === controller) activeAbortController = null;
      }
    }

    for (let i = 0; i < tryList.length; i++) {
      const r = await tryModel(tryList[i]);
      if (r && (r.ok || r.fatal)) return r;
    }
    const discovered = await discoverAvailableModels(apiKey);
    for (let j = 0; j < discovered.length && j < 4; j++) {
      if (tried.has(discovered[j])) continue;
      const r = await tryModel(discovered[j]);
      if (r && (r.ok || r.fatal)) return r;
    }
    return { ok: false, error: errors.slice(0, 3).join(' / ') || '通信に失敗しました' };
  }

  async function runAiConnectionTest() {
    const input = document.getElementById('apiKeyInput');
    const apiKey = ((input && input.value.trim()) || getApiKey()).trim();
    const btn = document.getElementById('btnRunTest');
    const box = document.getElementById('aiTestResultBox');
    if (!apiKey) {
      box.classList.remove('hidden');
      box.className = 'cam-test-box err';
      box.textContent = '❌ まず上の欄にGemini APIキーを貼り付けてください。';
      return;
    }
    btn.disabled = true;
    btn.textContent = '通信中…';
    box.classList.remove('hidden');
    box.className = 'cam-test-box';
    box.textContent = 'Google AIと接続テスト中…';
    const res = await callGemini(apiKey, {
      contents: [{ parts: [{ text: '麻雀の立直は何飜？1行で答えて。' }] }]
    }, { mode: 'fast', models: MODEL_CANDIDATES });
    btn.disabled = false;
    btn.textContent = '⚡ 接続テスト';
    if (res.ok) {
      try { localStorage.setItem(STORAGE_KEY, apiKey); } catch (e) {}
      box.className = 'cam-test-box ok';
      box.textContent = '✅ 接続成功！（' + res.model + ' / ' + res.elapsed + 'ms）';
      renderCameraUI();
    } else {
      box.className = 'cam-test-box err';
      box.textContent = '❌ エラー: ' + res.error;
    }
  }

  // === 画像処理＆ライブカメラ ===
  function compressImage(dataUrl, maxEdge, quality, callback) {
    const img = new Image();
    img.onload = function() {
      let w = img.width, h = img.height;
      if (w > maxEdge || h > maxEdge) {
        if (w > h) { h = Math.round((h * maxEdge) / w); w = maxEdge; }
        else { w = Math.round((w * maxEdge) / h); h = maxEdge; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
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
    if (![y0, x0, y1, x1].every(Number.isFinite) || y1 <= y0 || x1 <= x0) return null;
    const bw = x1 - x0, bh = y1 - y0;
    if (bw < 25 || bh < 20) return null;
    const padX = Math.max(20, bw * (padRatio || 0.06));
    const padY = Math.max(25, bh * (padRatio || 0.18));
    const sx = Math.max(0, Math.floor(((x0 - padX) / 1000) * img.width));
    const sy = Math.max(0, Math.floor(((y0 - padY) / 1000) * img.height));
    const ex = Math.min(img.width, Math.ceil(((x1 + padX) / 1000) * img.width));
    const ey = Math.min(img.height, Math.ceil(((y1 + padY) / 1000) * img.height));
    const sw = ex - sx, sh = ey - sy;
    if (sw < 30 || sh < 20) return null;
    let dw = sw, dh = sh;
    if (dw > targetMaxWidth) { dh = Math.round((dh * targetMaxWidth) / dw); dw = targetMaxWidth; }
    else if (dw < 1200) { const sc = Math.min(2.0, 1400 / dw); dw = Math.round(dw * sc); dh = Math.round(dh * sc); }
    const canvas = document.createElement('canvas');
    canvas.width = dw; canvas.height = dh;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
    return canvas.toDataURL('image/jpeg', quality || 0.94);
  }

  async function openLiveCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      document.getElementById('camNativeInput').click();
      return;
    }
    const overlay = document.getElementById('liveCamOverlay');
    const video = document.getElementById('liveCamVideo');
    if (!overlay || !video) { document.getElementById('camNativeInput').click(); return; }
    try {
      closeLiveCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      liveStream = stream;
      video.srcObject = stream;
      overlay.classList.remove('hidden');
      await video.play().catch(function() {});
    } catch (err) {
      closeLiveCamera();
      document.getElementById('camNativeInput').click();
    }
  }

  function closeLiveCamera() {
    if (liveStream) {
      try { liveStream.getTracks().forEach(function(t) { t.stop(); }); } catch (e) {}
      liveStream = null;
    }
    const video = document.getElementById('liveCamVideo');
    if (video) { try { video.srcObject = null; } catch (e) {} }
    const overlay = document.getElementById('liveCamOverlay');
    if (overlay) overlay.classList.add('hidden');
  }

  function switchToNativeCamera() {
    closeLiveCamera();
    document.getElementById('camNativeInput').click();
  }

  function captureLiveFrame() {
    const video = document.getElementById('liveCamVideo');
    const guideBox = document.getElementById('camGuideBox');
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const vw = video.videoWidth, vh = video.videoHeight;
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (guideBox) {
      const vidRect = video.getBoundingClientRect();
      const boxRect = guideBox.getBoundingClientRect();
      if (vidRect.width > 0 && vidRect.height > 0 && boxRect.width > 0 && boxRect.height > 0) {
        const scale = Math.max(vidRect.width / vw, vidRect.height / vh);
        const offsetX = (vidRect.width - vw * scale) / 2;
        const offsetY = (vidRect.height - vh * scale) / 2;
        const padX = boxRect.width * 0.04, padY = boxRect.height * 0.14;
        sx = Math.max(0, Math.floor(((boxRect.left - padX - vidRect.left) - offsetX) / scale));
        sy = Math.max(0, Math.floor(((boxRect.top - padY - vidRect.top) - offsetY) / scale));
        const ex = Math.min(vw, Math.ceil(((boxRect.right + padX - vidRect.left) - offsetX) / scale));
        const ey = Math.min(vh, Math.ceil(((boxRect.bottom + padY - vidRect.top) - offsetY) / scale));
        if (ex - sx >= 80 && ey - sy >= 40) { sw = ex - sx; sh = ey - sy; }
      }
    }
    let dw = sw, dh = sh;
    if (dw > 2048) { dh = Math.round((dh * 2048) / dw); dw = 2048; }
    else if (dw < 1200) { const up = Math.min(1.8, 1600 / dw); dw = Math.round(dw * up); dh = Math.round(dh * up); }
    const canvas = document.createElement('canvas');
    canvas.width = dw; canvas.height = dh;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
    const cropped = canvas.toDataURL('image/jpeg', 0.94);
    closeLiveCamera();
    mainBase64 = cropped;
    mainRawImg = null;
    mainIsGuideCropped = true;
    if (getApiKey()) executeScan();
    else { openApiModal(); }
  }

  function handleFileSelect(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
      compressImage(evt.target.result, 2048, 0.92, function(compressed, rawImg) {
        mainBase64 = compressed;
        mainRawImg = rawImg;
        mainIsGuideCropped = false;
        if (getApiKey()) executeScan();
        else openApiModal();
      });
    };
    reader.readAsDataURL(file);
  }

  function setLoadingState(isLoading, title, sub) {
    const up = document.getElementById('camUploadCard');
    const ld = document.getElementById('camLoadingCard');
    const res = document.getElementById('camResultWrap');
    if (isLoading) {
      if (up) up.classList.add('hidden');
      if (res) res.classList.add('hidden');
      if (ld) ld.classList.remove('hidden');
      const tEl = document.getElementById('camLoadTitle');
      const sEl = document.getElementById('camLoadSub');
      if (tEl && title) tEl.textContent = title;
      if (sEl && sub) sEl.textContent = sub;
    } else {
      if (ld) ld.classList.add('hidden');
    }
  }

  function cancelScan() {
    activeScanToken++;
    if (activeAbortController) { try { activeAbortController.abort(); } catch (e) {} activeAbortController = null; }
    setLoadingState(false);
    renderCameraUI();
  }

  async function executeScan() {
    if (!mainBase64) return;
    const apiKey = getApiKey();
    if (!apiKey) {
      alert('カメラ判定を使うには、先に無料のGemini APIキーを設定してください。');
      openApiModal();
      return;
    }
    const myToken = ++activeScanToken;
    const totalStart = Date.now();
    setLoadingState(true, '🔍 手牌の位置を確認中…', '手牌を拡大して認識精度を高めています');

    let handCropBase64 = null;
    if (!mainIsGuideCropped && mainRawImg) {
      try {
        const lc = document.createElement('canvas');
        let lw = mainRawImg.width, lh = mainRawImg.height;
        if (lw > 800 || lh > 800) {
          if (lw > lh) { lh = Math.round((lh * 800) / lw); lw = 800; }
          else { lw = Math.round((lw * 800) / lh); lh = 800; }
        }
        lc.width = lw; lc.height = lh;
        lc.getContext('2d').drawImage(mainRawImg, 0, 0, lw, lh);
        const smallClean = lc.toDataURL('image/jpeg', 0.75).replace(/^data:image\/[a-zA-Z]+;base64,/, '');
        const locRes = await callGemini(apiKey, {
          contents: [{ parts: [{ text: LOCATE_PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: smallClean } }] }],
          generationConfig: { temperature: 0.0, response_mime_type: 'application/json' }
        }, { mode: 'fast', models: LOCATE_MODEL_CANDIDATES, timeoutMs: 12000, trackAbort: true });
        if (myToken !== activeScanToken) return;
        if (locRes && locRes.ok) {
          const locJson = JSON.parse(locRes.text.replace(/```json/g, '').replace(/```/g, '').trim());
          if (locJson && locJson.handBox) handCropBase64 = cropNormalizedBox(mainRawImg, locJson.handBox, 2048, 0.06, 0.94);
        }
      } catch (e) {}
    }
    if (myToken !== activeScanToken) return;

    setLoadingState(true, '🀄 AIが手牌を1枚ずつ読み取り中…', '丸や棒の本数を精密にカウントしています');
    const parts = [{ text: SCAN_PROMPT }];
    const images = mainIsGuideCropped
      ? [{ label: '【手牌の拡大写真（左から右へ1枚ずつ確認）】', data: mainBase64 }]
      : [{ label: '【画像1: 撮影した写真】', data: mainBase64 }].concat(
          handCropBase64 ? [{ label: '【画像2: 手牌の拡大写真】', data: handCropBase64 }] : []
        );
    images.forEach(function(item) {
      parts.push({ text: item.label });
      parts.push({ inline_data: { mime_type: 'image/jpeg', data: item.data.replace(/^data:image\/[a-zA-Z]+;base64,/, '') } });
    });

    const res = await callGemini(apiKey, {
      contents: [{ parts: parts }],
      generationConfig: { temperature: 0.0, response_mime_type: 'application/json' }
    }, { mode: 'accurate', mediaResolution: 'MEDIA_RESOLUTION_HIGH', timeoutMs: 45000, trackAbort: true });

    if (myToken !== activeScanToken) return;
    setLoadingState(false);

    if (!res.ok) {
      alert('AI読み取りエラー: ' + res.error);
      renderCameraUI();
      return;
    }
    try {
      const parsed = JSON.parse(res.text.replace(/```json/g, '').replace(/```/g, '').trim());
      if (parsed.isValidAgari === false) {
        alert(parsed.errorMessage || '手牌の読み取りに失敗しました。もう一度撮影してください。');
        renderCameraUI();
        return;
      }
      parsed.doraIndicator = null;
      parsed.melds = [];
      const sec = ((Date.now() - totalStart) / 1000).toFixed(1);
      parsed.advice = '🎯 ' + sec + '秒で認識完了｜間違いがあれば牌をタップして修正できます';
      loadScanData(parsed);
    } catch (err) {
      alert('AI応答の解析に失敗しました: ' + String(err));
      renderCameraUI();
    }
  }

  function loadScanData(raw) {
    currentScanData = normalizeScanData(raw);
    extraHanCount = 0;
    kyotakuCount = 0;
    isDoubleRiichiActive = false;
    isIppatsuActive = false;
    isHaiteiActive = false;
    isRinshanActive = false;
    isChankanActive = false;
    isRiichiActive = !hasOpenMelds(currentScanData.melds);
    renderCameraUI();
  }

  function loadSampleDemo() {
    loadScanData(SAMPLE_RESULT);
  }

  function resetCamera() {
    closeLiveCamera();
    currentScanData = null;
    mainBase64 = null;
    mainRawImg = null;
    mainIsGuideCropped = false;
    const nIn = document.getElementById('camNativeInput');
    const gIn = document.getElementById('camGalleryInput');
    if (nIn) nIn.value = '';
    if (gIn) gIn.value = '';
    renderCameraUI();
  }

  // === スコア計算＆共通スコアボード＋白牌UI描画 ===
  function buildScorerParams() {
    return {
      handTiles: currentScanData.handTiles,
      winTile: currentScanData.winTile,
      melds: currentScanData.melds,
      doraIndicators: [],
      isParent: getRole() === 'parent',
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

  function updateSharedScoreboard(calc, waitRes, discardRes) {
    if (typeof Kanpe === 'undefined' || Kanpe.getCalcMode() !== 'camera') return;
    const card = document.getElementById('resultCard');
    const resMeta = document.getElementById('resMeta');
    const resBody = document.getElementById('resBody');
    const actBtn = document.getElementById('btnBoardAction');
    const isParent = getRole() === 'parent';
    const honba = getHonba();

    if (!currentScanData) {
      card.className = 'result-card is-empty';
      resMeta.className = 'res-meta';
      resMeta.innerHTML = '<span class="res-badge">📷 カメラ・手牌判定</span><span>13枚待ち・14枚点数に対応</span>';
      resBody.innerHTML = '<div class="res-empty-msg">下のボタンから手牌を撮影（またはサンプル）してください</div>';
      if (actBtn) {
        actBtn.textContent = getApiKey() ? '🔑 キー済' : '🔑 キー設定';
        actBtn.onclick = openApiModal;
      }
      return;
    }

    if (actBtn) {
      actBtn.textContent = '撮り直す';
      actBtn.onclick = resetCamera;
    }

    // 13枚モード
    if (calc.needsWinTile) {
      if (waitRes && waitRes.isTenpai) {
        card.className = 'result-card is-limit';
        resMeta.className = 'res-meta amber';
        resMeta.innerHTML = '<span class="res-badge limit">🎯 テンパイ（13枚）</span><span>' + (isParent ? '親' : '子') + '</span>';
        resBody.innerHTML =
          '<div class="res-score">当たり牌 ' + waitRes.waits.length + '種（最大' + waitRes.totalMaxLeft + '枚）</div>' +
          '<div class="res-call">下の当たり牌をタップすると確定点数が出ます</div>';
      } else {
        card.className = 'result-card is-empty';
        resMeta.className = 'res-meta';
        resMeta.innerHTML = '<span class="res-badge">13枚（ノーテン）</span>';
        resBody.innerHTML = '<div class="res-empty-msg">まだテンパイしていません（誤認識牌はタップで修正できます）</div>';
      }
      return;
    }

    // 14枚未完成（テンパイ打牌候補あり/なし）
    if (!calc.isValidAgari) {
      if (discardRes && discardRes.length > 0) {
        card.className = 'result-card is-limit';
        resMeta.className = 'res-meta amber';
        resMeta.innerHTML = '<span class="res-badge limit">💡 あと1枚でテンパイ！</span>';
        resBody.innerHTML =
          '<div class="res-score">切る候補 ' + discardRes.length + '個</div>' +
          '<div class="res-call">下の「これを切る」で待ち牌一覧へ進めます</div>';
      } else {
        card.className = 'result-card is-empty';
        resMeta.className = 'res-meta';
        resMeta.innerHTML = '<span class="res-badge">未完成（14枚）</span>';
        resBody.innerHTML = '<div class="res-warn">⚠️ アガリ形になっていません（読み間違い牌をタップで修正してください）</div>';
      }
      return;
    }

    // 14枚 役なし
    if (calc.isYakunashi) {
      card.className = 'result-card is-empty';
      resMeta.className = 'res-meta';
      resMeta.innerHTML = '<span class="res-badge">形は完成</span><span>役なし</span>';
      resBody.innerHTML = '<div class="res-warn">⚠️ 役がありません（立直を「あり」にするか、ツモ/場風を確認してください）</div>';
      return;
    }

    // 14枚 アガリ確定！
    const isLim = calc.isYakuman || ['満貫','跳満','倍満','三倍満','役満','数え役満'].indexOf(calc.scoreTitle) >= 0;
    card.className = 'result-card' + (isLim ? ' is-limit' : '');
    resMeta.className = 'res-meta' + (isLim ? ' amber' : '');
    const hanFuStr = calc.isYakuman ? '役満' : ((isLim ? (calc.scoreTitle + '・') : '') + calc.han + '飜 ' + calc.fu + '符');
    resMeta.innerHTML = '<span class="res-badge' + (isLim ? ' limit' : '') + '">' + (isParent ? '親' : '子') + '・' + (activeWin === 'tsumo' ? 'ツモ' : 'ロン') + '</span>' +
      '<span>' + hanFuStr + '</span>' +
      (honba > 0 ? '<span class="res-badge limit">' + honba + '本場</span>' : '');

    const key = (isParent ? 'parent' : 'child') + (activeWin === 'ron' ? 'Ron' : 'Tsumo');
    const baseVal = calc.scores ? calc.scores[key] : '';
    const kyoTxt = kyotakuCount > 0 ? ('＋供託' + (kyotakuCount * 1000) + '点') : '';
    let mainText = '', callText = '';

    if (activeWin === 'ron' && typeof baseVal === 'number') {
      const totalPay = baseVal + honba * 300;
      mainText = totalPay.toLocaleString() + '点';
      callText = honba > 0
        ? ('「ロン！ ' + baseVal + 'は ' + totalPay + '点' + kyoTxt + '」')
        : ('「ロン！ ' + baseVal + '点' + kyoTxt + '」');
    } else if (isParent) {
      const m = String(baseVal).match(/^(\d+)オール$/);
      if (m) {
        const eb = parseInt(m[1], 10), ep = eb + honba * 100;
        mainText = ep.toLocaleString() + ' オール';
        callText = honba > 0 ? ('「ツモ！ ' + eb + 'オールは ' + ep + 'オール' + kyoTxt + '」') : ('「ツモ！ ' + eb + 'オール' + kyoTxt + '」');
      } else { mainText = String(baseVal); callText = '「ツモ！ ' + baseVal + '」'; }
    } else {
      const m = String(baseVal).match(/^(\d+)[・/](\d+)$/);
      if (m) {
        const cb = parseInt(m[1], 10), pb = parseInt(m[2], 10);
        const cp = cb + honba * 100, pp = pb + honba * 100;
        mainText = cp.toLocaleString() + '・' + pp.toLocaleString();
        callText = honba > 0 ? ('「ツモ！ ' + cb + '・' + pb + 'は ' + cp + '・' + pp + kyoTxt + '」') : ('「ツモ！ ' + cb + '・' + pb + kyoTxt + '」');
      } else { mainText = String(baseVal); callText = '「ツモ！ ' + baseVal + '」'; }
    }
    resBody.innerHTML = '<div class="res-score">' + mainText + '</div><div class="res-call">💬 ' + callText + '</div>';
  }

  function renderCameraUI() {
    const upCard = document.getElementById('camUploadCard');
    const resWrap = document.getElementById('camResultWrap');
    const keyStat = document.getElementById('camApiStatusLine');
    if (keyStat) {
      keyStat.innerHTML = getApiKey()
        ? '<span style="color:#166534;font-weight:900;">✅ Gemini APIキー設定済</span>'
        : '<span style="color:#b91c1c;font-weight:900;">⚠️ 初回のみ無料APIキー設定が必要です</span>';
    }

    if (!currentScanData) {
      if (upCard) upCard.classList.remove('hidden');
      if (resWrap) resWrap.classList.add('hidden');
      updateSharedScoreboard(null, null, null);
      return;
    }

    if (upCard) upCard.classList.add('hidden');
    if (resWrap) resWrap.classList.remove('hidden');

    const openMeldsExist = hasOpenMelds(currentScanData.melds);
    if (openMeldsExist) { isRiichiActive = false; isDoubleRiichiActive = false; isIppatsuActive = false; }
    if (!isRiichiActive && !isDoubleRiichiActive) isIppatsuActive = false;
    if (activeWin !== 'tsumo') isRinshanActive = false;
    if (activeWin !== 'ron') isChankanActive = false;

    const params = buildScorerParams();
    const calc = currentScanData.winTile
      ? MahjongScorer.score(params)
      : { isValidAgari: false, isYakunashi: false, needsWinTile: true, han: 0, fu: 0, yakuList: [], fuBreakdown: [] };

    let waitRes = null;
    let discardRes = null;
    if (calc.needsWinTile) {
      waitRes = MahjongScorer.analyzeWaits(params);
    } else if (!calc.isValidAgari) {
      discardRes = MahjongScorer.analyzeDiscardsForTenpai(params);
    }

    updateSharedScoreboard(calc, waitRes, discardRes);

    // 1. 手牌描画
    const handTiles = currentScanData.handTiles || [];
    const meldsArr = currentScanData.melds || [];
    const expectedHandLen = Math.max(1, 13 - meldsArr.length * 3);

    const topEl = document.getElementById('camHandTop');
    const botEl = document.getElementById('camHandBot');
    let topH = '', botH = '';
    handTiles.forEach(function(code, idx) {
      const btn = '<button type="button" class="cam-tile-btn" onclick="KanpeCamera.openPicker(\'hand\',' + idx + ')">' + tileHtml(code, 'cam') + '</button>';
      if (idx < 7) topH += btn; else botH += btn;
    });
    if (handTiles.length < expectedHandLen) {
      const addB = '<button type="button" class="cam-add-tile" onclick="KanpeCamera.openPicker(\'hand-add\',-1)">＋</button>';
      if (handTiles.length < 7) topH += addB; else botH += addB;
    }
    topEl.innerHTML = topH;
    botEl.innerHTML = botH;

    // 独立アガリ牌枠
    const winBox = document.getElementById('camWinBox');
    if (currentScanData.winTile) {
      winBox.innerHTML =
        '<div class="cam-win-lbl">' + (activeWin === 'ron' ? 'ロン牌' : 'ツモ牌') + '</div>' +
        '<button type="button" class="cam-tile-btn win" onclick="KanpeCamera.openPicker(\'win\',-1)">' + tileHtml(currentScanData.winTile, 'cam') + '</button>' +
        '<button type="button" class="cam-wait-btn" onclick="KanpeCamera.clearWinTile()">待ち確認へ</button>';
    } else {
      winBox.innerHTML =
        '<div class="cam-win-lbl">アガリ牌</div>' +
        '<button type="button" class="cam-pick-win" onclick="KanpeCamera.openPicker(\'win\',-1)">＋<br>選ぶ</button>';
    }

    // 鳴き表示
    const meldsBox = document.getElementById('camMeldsBox');
    if (meldsArr.length > 0) {
      meldsBox.classList.remove('hidden');
      meldsBox.innerHTML = meldsArr.map(function(mg, i) {
        const meta = inferMeldMeta(mg);
        return '<div class="cam-meld-pill"><span class="cam-meld-tag">' + meta.label + '</span>' +
          meta.tiles.map(function(t) { return tileHtml(t, 'xs'); }).join('') +
          '<button type="button" class="cam-meld-del" onclick="KanpeCamera.removeMeld(' + i + ')">✕</button></div>';
      }).join('');
    } else {
      meldsBox.classList.add('hidden');
      meldsBox.innerHTML = '';
    }

    // 2. 待ち牌 / 何切るガイドカード
    const guideCard = document.getElementById('camGuideCard');
    if (calc.needsWinTile) {
      guideCard.classList.remove('hidden');
      if (waitRes && waitRes.isTenpai) {
        let gH = '<div class="c-hd"><span>🎯 当たり牌（' + waitRes.waits.length + '種類・最大' + waitRes.totalMaxLeft + '枚）</span><span class="sub">タップで点数確定</span></div><div class="wait-list">';
        waitRes.waits.forEach(function(w) {
          const yShort = (w.yakuNames || []).slice(0, 3).map(function(n) { return n.replace(/（[^）]*）/g, ''); }).join('・');
          let scLine = '', warn = '';
          if (w.ronOk) {
            scLine = '<span class="w-ron">ロン ' + Number(w.ronPoints || 0).toLocaleString() + '点</span>' + (w.tsumoOk ? (' ／ <span class="w-tsumo">ツモ ' + w.tsumoText + '</span>') : '');
          } else if (w.tsumoOk) {
            scLine = '<span class="w-tsumo">ツモ ' + w.tsumoText + '</span>';
            warn = '<div class="w-warn">⚠️ ロンは役なし（リーチかツモのみOK）</div>';
          } else {
            scLine = '<span class="w-warn">役なし</span>';
            warn = '<div class="w-warn">⚠️ リーチしないとアガれません</div>';
          }
          gH += '<button type="button" class="wait-item" onclick="KanpeCamera.selectWaitTile(\'' + w.tile + '\')">' +
            tileHtml(w.tile, 'lg') +
            '<div class="w-info"><div class="w-top"><span class="w-name">' + tileNameJa(w.tile) + '</span><span class="w-left">残り最大' + w.maxLeft + '枚</span></div>' +
            '<div class="w-score">' + scLine + '</div>' +
            (yShort ? '<div class="w-yaku">' + yShort + '</div>' : '') + warn + '</div></button>';
        });
        gH += '</div>';
        guideCard.innerHTML = gH;
      } else {
        guideCard.innerHTML = '<div class="c-hd"><span>🤔 まだテンパイしていません</span></div><div style="font-size:13.5px;font-weight:800;color:#475569;">読み間違いの牌があれば、上の牌をタップして修正できます。</div>';
      }
    } else if (!calc.isValidAgari && discardRes && discardRes.length > 0) {
      guideCard.classList.remove('hidden');
      let dH = '<div class="c-hd"><span>💡 これを切るとテンパイ！</span><span class="sub">待ちが広い順</span></div><div class="wait-list">';
      discardRes.slice(0, 6).forEach(function(item) {
        const wTiles = item.waits.map(function(w) { return tileHtml(w.tile, 'xs'); }).join('');
        dH += '<div class="discard-item"><div class="d-left">' +
          '<div class="d-cut">' + tileHtml(item.discardTile, 'cam') + '<span>切る</span></div>' +
          '<span style="font-weight:900;color:#475569;">→</span>' +
          '<div class="d-waits"><div class="d-wlbl">待ち ' + item.waits.length + '種（最大' + item.totalMaxLeft + '枚）</div><div class="t-strip">' + wTiles + '</div></div>' +
          '</div><button type="button" class="d-btn" onclick="KanpeCamera.discardTile(\'' + item.discardTile + '\')">これを切る</button></div>';
      });
      dH += '</div>';
      guideCard.innerHTML = dH;
    } else {
      guideCard.classList.add('hidden');
      guideCard.innerHTML = '';
    }

    // 3. 卓上状況カード（子/親・本場はKanpeと完全同期）
    const isParent = getRole() === 'parent';
    const honba = getHonba();
    document.getElementById('camBtnChild').className = !isParent ? 'active-green' : '';
    document.getElementById('camBtnParent').className = isParent ? 'active-amber' : '';
    document.getElementById('camBtnRon').className = activeWin === 'ron' ? 'active-amber' : '';
    document.getElementById('camBtnTsumo').className = activeWin === 'tsumo' ? 'active-green' : '';
    document.getElementById('camBtnRiichiOn').className = (isRiichiActive || isDoubleRiichiActive) ? 'active-red' : (openMeldsExist ? 'disabled' : '');
    document.getElementById('camBtnRiichiOff').className = !(isRiichiActive || isDoubleRiichiActive) ? 'active-green' : '';
    const hbEl = document.getElementById('camHonbaVal');
    hbEl.textContent = honba + '本場';
    hbEl.className = 'hb-val' + (honba === 0 ? ' zero' : '');
    const dEl = document.getElementById('camDoraVal');
    dEl.textContent = extraHanCount + '枚';
    dEl.className = 'dora-val' + (extraHanCount === 0 ? ' zero' : '');

    document.getElementById('camBaka1').className = currentBakaze === '1z' ? 'active-green' : '';
    document.getElementById('camBaka2').className = currentBakaze === '2z' ? 'active-green' : '';
    ['1z','2z','3z','4z'].forEach(function(z, i) {
      document.getElementById('camJika' + (i + 1)).className = currentJikaze === z ? 'active-amber' : '';
    });

    // 状況役・供託折りたたみ
    const exBox = document.getElementById('camExtraOptsBox');
    const exBtn = document.getElementById('btnCamExtraToggle');
    exBox.classList.toggle('hidden', !extraOptsOpen);
    const activeSitCnt = [isIppatsuActive, isHaiteiActive, isRinshanActive, isChankanActive, isDoubleRiichiActive].filter(Boolean).length + (kyotakuCount > 0 ? 1 : 0);
    exBtn.textContent = extraOptsOpen
      ? '▲ 状況役・供託を閉じる'
      : ('＋ 状況役・供託をひらく' + (activeSitCnt > 0 ? ('（' + activeSitCnt + '件設定中）') : ''));

    const sitBtns = [
      { id: 'cSitIppatsu', on: isIppatsuActive, dis: openMeldsExist },
      { id: 'cSitHaitei', on: isHaiteiActive, dis: false, lbl: activeWin === 'tsumo' ? '海底ツモ' : '河底ロン' },
      { id: 'cSitRinshan', on: isRinshanActive, dis: false },
      { id: 'cSitChankan', on: isChankanActive, dis: false },
      { id: 'cSitDaburi', on: isDoubleRiichiActive, dis: openMeldsExist }
    ];
    sitBtns.forEach(function(s) {
      const el = document.getElementById(s.id);
      if (!el) return;
      if (s.lbl) el.textContent = (s.on ? '✓ ' : '') + s.lbl;
      else el.textContent = (s.on ? '✓ ' : '') + el.getAttribute('data-base');
      el.className = 'y-chip' + (s.on ? ' on' : '') + (s.dis ? ' disabled' : '');
    });
    const kyEl = document.getElementById('camKyotakuVal');
    if (kyEl) { kyEl.textContent = kyotakuCount + '本'; kyEl.className = 'hb-val' + (kyotakuCount === 0 ? ' zero' : ''); }
    const ckOn = document.getElementById('camBtnKiriageOn'), ckOff = document.getElementById('camBtnKiriageOff');
    if (ckOn) ckOn.className = isKiriageMangan ? 'active-green' : '';
    if (ckOff) ckOff.className = !isKiriageMangan ? 'active-amber' : '';

    // 4. ついた役・符内訳カード
    const yakuCard = document.getElementById('camYakuCard');
    if (calc.isValidAgari && !calc.isYakunashi) {
      yakuCard.classList.remove('hidden');
      const listHtml = (calc.yakuList || []).map(function(y) {
        return '<div class="cam-yaku-row"><span>' + y.name + '</span><b>' + (calc.isYakuman ? '役満' : (y.han + '飜')) + '</b></div>';
      }).join('');
      const fuTxt = (calc.fuBreakdown && calc.fuBreakdown.length > 0) ? ('<div class="cam-fu-line">符の内訳：' + calc.fuBreakdown.join(' ／ ') + '</div>') : '';
      yakuCard.innerHTML = '<div class="c-hd"><span>📜 ついた役・符の内訳</span><span class="sub">' + (calc.isYakuman ? '役満' : (calc.han + '飜 ' + calc.fu + '符')) + '</span></div><div class="cam-yaku-list">' + listHtml + '</div>' + fuTxt;
    } else {
      yakuCard.classList.add('hidden');
      yakuCard.innerHTML = '';
    }
  }

  // === ピッカーモーダル ===
  function openPicker(target, idx) {
    pickerTarget = target;
    pickerIndex = idx;
    const titleMap = {
      win: 'アガリ牌を選択してください',
      hand: '正しい牌を選択してください',
      'hand-add': '追加する手牌を選択',
      'meld-pon': 'ポンした牌を選択（3枚追加）',
      'meld-chi': 'チーの先頭の牌（1〜7）を選択',
      'meld-minkan': '明槓した牌を選択（4枚追加）',
      'meld-ankan': '暗槓した牌を選択（門前維持）'
    };
    document.getElementById('tilePickerTitle').textContent = titleMap[target] || '牌を選択';
    const swapBtn = document.getElementById('btnPickerSwapWin');
    const delBtn = document.getElementById('btnPickerDel');
    swapBtn.classList.toggle('hidden', target !== 'hand');
    delBtn.classList.toggle('hidden', !(target === 'hand' && currentScanData && currentScanData.handTiles.length > 1));

    const list = (target === 'meld-chi')
      ? ALL_TILES.filter(function(c) { const n = parseInt(c.charAt(0), 10); return c.charAt(1) !== 'z' && n >= 1 && n <= 7; })
      : ALL_TILES;
    document.getElementById('tilePickerGrid').innerHTML = list.map(function(code) {
      return '<button type="button" class="cam-pick-cell" onclick="KanpeCamera.pickTile(\'' + code + '\')">' + tileHtml(code, 'cam') + '</button>';
    }).join('');
    document.getElementById('tilePickerModal').classList.remove('hidden');
  }

  function closePicker() {
    document.getElementById('tilePickerModal').classList.add('hidden');
  }

  function pickTile(code) {
    if (!currentScanData) return;
    if (pickerTarget === 'win') {
      currentScanData.winTile = code;
    } else if (pickerTarget === 'hand-add') {
      currentScanData.handTiles.push(code);
      currentScanData.handTiles = sortHandTiles(currentScanData.handTiles);
    } else if (pickerTarget.indexOf('meld-') === 0) {
      const mObj = buildMeldFromPick(pickerTarget.replace('meld-', ''), code);
      if (mObj && currentScanData.melds.length < 4) {
        currentScanData.melds.push(mObj);
        const maxHand = Math.max(1, 13 - currentScanData.melds.length * 3);
        for (let i = 0; i < mObj.tiles.length && currentScanData.handTiles.length > maxHand; i++) {
          const fi = currentScanData.handTiles.indexOf(mObj.tiles[i]);
          if (fi !== -1) currentScanData.handTiles.splice(fi, 1);
        }
        while (currentScanData.handTiles.length > maxHand) currentScanData.handTiles.pop();
        currentScanData.handTiles = sortHandTiles(currentScanData.handTiles);
      }
    } else {
      currentScanData.handTiles[pickerIndex] = code;
      currentScanData.handTiles = sortHandTiles(currentScanData.handTiles);
    }
    closePicker();
    renderCameraUI();
  }

  function swapWithWinTile() {
    if (!currentScanData || pickerTarget !== 'hand' || pickerIndex < 0) return;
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
    renderCameraUI();
  }

  function deleteEditingTile() {
    if (!currentScanData || pickerTarget !== 'hand' || currentScanData.handTiles.length <= 1) return;
    currentScanData.handTiles.splice(pickerIndex, 1);
    currentScanData.handTiles = sortHandTiles(currentScanData.handTiles);
    closePicker();
    renderCameraUI();
  }

  // === 操作ハンドラ ===
  function clearWinTile() { if (!currentScanData) return; currentScanData.winTile = null; renderCameraUI(); }
  function selectWaitTile(code) { if (!currentScanData) return; currentScanData.winTile = code; renderCameraUI(); }
  function discardTile(code) {
    if (!currentScanData) return;
    const pool = (currentScanData.handTiles || []).concat(currentScanData.winTile ? [currentScanData.winTile] : []);
    const i = pool.indexOf(code);
    if (i !== -1) {
      pool.splice(i, 1);
      currentScanData.handTiles = sortHandTiles(pool);
      currentScanData.winTile = null;
      renderCameraUI();
    }
  }
  function removeMeld(i) { if (!currentScanData) return; currentScanData.melds.splice(i, 1); renderCameraUI(); }
  function setRoleSync(r) {
    if (r === 'parent' && currentJikaze !== '1z') currentJikaze = '1z';
    else if (r === 'child' && currentJikaze === '1z') currentJikaze = '2z';
    if (typeof Kanpe !== 'undefined') Kanpe.setRole(r);
    saveTablePrefs();
    renderCameraUI();
  }
  function setWin(w) { activeWin = w; renderCameraUI(); }
  function setRiichi(flag) {
    if (hasOpenMelds(currentScanData && currentScanData.melds)) { isRiichiActive = false; }
    else { isRiichiActive = !!flag; if (!isRiichiActive) { isDoubleRiichiActive = false; isIppatsuActive = false; } }
    renderCameraUI();
  }
  function addDora(d) { extraHanCount = Math.max(0, Math.min(13, extraHanCount + d)); renderCameraUI(); }
  function addHonbaSync(d) { if (typeof Kanpe !== 'undefined') Kanpe.addHonba(d); renderCameraUI(); }
  function setKiriageManganSync(val) { isKiriageMangan = !!val; saveTablePrefs(); renderCameraUI(); }
  function addKyotaku(d) { kyotakuCount = Math.max(0, Math.min(8, kyotakuCount + d)); renderCameraUI(); }
  function setBakaze(z) { currentBakaze = z; saveTablePrefs(); renderCameraUI(); }
  function setJikaze(z) {
    currentJikaze = z;
    if (typeof Kanpe !== 'undefined') Kanpe.setRole(z === '1z' ? 'parent' : 'child');
    saveTablePrefs();
    renderCameraUI();
  }
  function toggleExtraOpts() { extraOptsOpen = !extraOptsOpen; renderCameraUI(); }
  function toggleSit(k) {
    const openM = hasOpenMelds(currentScanData && currentScanData.melds);
    if (k === 'ippatsu') { if (openM) return; isIppatsuActive = !isIppatsuActive; if (isIppatsuActive) isRiichiActive = true; }
    else if (k === 'daburi') { if (openM) return; isDoubleRiichiActive = !isDoubleRiichiActive; if (isDoubleRiichiActive) isRiichiActive = true; }
    else if (k === 'haitei') { isHaiteiActive = !isHaiteiActive; }
    else if (k === 'rinshan') { activeWin = 'tsumo'; isRinshanActive = !isRinshanActive; if (isRinshanActive) isChankanActive = false; }
    else if (k === 'chankan') { activeWin = 'ron'; isChankanActive = !isChankanActive; if (isChankanActive) isRinshanActive = false; }
    renderCameraUI();
  }

  function init() {
    if (initialized) { renderCameraUI(); return; }
    initialized = true;
    loadTablePrefs();
    const nIn = document.getElementById('camNativeInput');
    const gIn = document.getElementById('camGalleryInput');
    if (nIn) nIn.addEventListener('change', function(e) { if (e.target.files && e.target.files[0]) handleFileSelect(e.target.files[0]); });
    if (gIn) gIn.addEventListener('change', function(e) { if (e.target.files && e.target.files[0]) handleFileSelect(e.target.files[0]); });
    window.addEventListener('pagehide', closeLiveCamera);
    renderCameraUI();
  }

  return {
    init, renderCameraUI,
    openLiveCamera, closeLiveCamera, switchToNativeCamera, captureLiveFrame, cancelScan,
    loadSampleDemo, resetCamera,
    openApiModal, closeApiModal, toggleApiKeyVisibility, saveApiKey, deleteApiKey, runAiConnectionTest,
    openPicker, closePicker, pickTile, swapWithWinTile, deleteEditingTile,
    clearWinTile, selectWaitTile, discardTile, removeMeld,
    setRoleSync, setWin, setRiichi, addDora, addHonbaSync, setKiriageManganSync, addKyotaku, setBakaze, setJikaze,
    toggleExtraOpts, toggleSit
  };
})();
