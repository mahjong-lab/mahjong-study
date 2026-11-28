/**
 * 日本式リーチ麻雀 役判定・符計算・点数計算エンジン (js/shared/mahjong-scorer.js)
 * - 4面子1雀頭（高点法）・七対子・国士無双に対応
 * - 厳密な符計算（20符ピンフツモ / 25符七対子 / 喰いピンフ30符 / 連風牌雀頭 / 待ち符 / 暗刻・明刻・槓子符）
 * - 切り上げ満貫（デフォルトON）対応
 * - ブラウザ / Node.js 両対応
 */
const MahjongScorer = (function() {
  const SUITS = ['m', 'p', 's', 'z'];
  const WIND_NAMES = { '1z': '東', '2z': '南', '3z': '西', '4z': '北' };
  const DRAGON_NAMES = { '5z': '白', '6z': '發', '7z': '中' };
  const GREEN_INDICES = new Set([19, 20, 21, 23, 25, 32]); // 2s,3s,4s,6s,8s,發
  const KOKUSHI_INDICES = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

  function isRedTile(code) {
    if (!code || typeof code !== 'string') return false;
    return code.charAt(0) === '0' || code.endsWith('r');
  }

  function normalizeTile(code) {
    if (!code || typeof code !== 'string') return '';
    let c = code.trim();
    if (c.endsWith('r')) c = c.slice(0, -1);
    if (c.charAt(0) === '0') c = '5' + c.charAt(1);
    return c;
  }

  function tileToIndex(code) {
    const norm = normalizeTile(code);
    if (norm.length < 2) return -1;
    const num = parseInt(norm.charAt(0), 10);
    const suit = norm.charAt(1);
    if (suit === 'm' && num >= 1 && num <= 9) return num - 1;
    if (suit === 'p' && num >= 1 && num <= 9) return 9 + (num - 1);
    if (suit === 's' && num >= 1 && num <= 9) return 18 + (num - 1);
    if (suit === 'z' && num >= 1 && num <= 7) return 27 + (num - 1);
    return -1;
  }

  function indexToTile(idx) {
    if (idx < 0 || idx > 33) return '';
    if (idx < 9) return (idx + 1) + 'm';
    if (idx < 18) return (idx - 8) + 'p';
    if (idx < 27) return (idx - 17) + 's';
    return (idx - 26) + 'z';
  }

  function isTerminal(idx) {
    if (idx < 0 || idx >= 27) return false;
    const n = idx % 9;
    return n === 0 || n === 8;
  }

  function isHonor(idx) {
    return idx >= 27 && idx <= 33;
  }

  function isYaochu(idx) {
    return isTerminal(idx) || isHonor(idx);
  }

  function suitOf(idx) {
    if (idx < 9) return 0; // m
    if (idx < 18) return 1; // p
    if (idx < 27) return 2; // s
    return 3; // z
  }

  function getNextDora(indicatorCode) {
    const norm = normalizeTile(indicatorCode);
    if (!norm || norm.length < 2) return '';
    const num = parseInt(norm.charAt(0), 10);
    const suit = norm.charAt(1);
    if (suit === 'm' || suit === 'p' || suit === 's') {
      return (num >= 9 ? 1 : num + 1) + suit;
    }
    if (suit === 'z') {
      if (num >= 1 && num <= 4) return (num === 4 ? 1 : num + 1) + 'z';
      if (num >= 5 && num <= 7) return (num === 7 ? 5 : num + 1) + 'z';
    }
    return '';
  }

  function ceil100(val) {
    return Math.ceil(val / 100) * 100;
  }

  function parseMelds(rawMelds) {
    const melds = [];
    if (!Array.isArray(rawMelds)) return melds;
    rawMelds.forEach(function(m) {
      let tiles = [];
      let explicitType = null;
      if (Array.isArray(m)) {
        tiles = m.slice();
      } else if (m && Array.isArray(m.tiles)) {
        tiles = m.tiles.slice();
        explicitType = m.type || null;
      }
      if (tiles.length < 3) return;
      const indices = tiles.map(tileToIndex).filter(function(x) { return x >= 0; }).sort(function(a, b) { return a - b; });
      if (indices.length < 3) return;

      let type = explicitType;
      if (!type) {
        if (indices.length === 4 && indices[0] === indices[3]) {
          type = 'minkan';
        } else if (indices[0] === indices[1] && indices[1] === indices[2]) {
          type = 'pon';
        } else {
          type = 'chi';
        }
      }
      const isOpen = type !== 'ankan';
      const kind = (type === 'chi') ? 'shuntsu' : ((type === 'minkan' || type === 'ankan') ? 'kantsu' : 'koutsu');
      melds.push({
        type: type,
        kind: kind,
        isOpen: isOpen,
        baseIdx: indices[0],
        indices: indices,
        rawTiles: tiles
      });
    });
    return melds;
  }

  /**
   * 残り牌カウントから指定数の面子（刻子/順子）を再帰探索
   */
  function findClosedMentsu(counts, needed, startIdx, current, results) {
    if (needed === 0) {
      results.push(current.slice());
      return;
    }
    let idx = startIdx;
    while (idx < 34 && counts[idx] === 0) idx++;
    if (idx >= 34) return;

    // 1) 暗刻候補
    if (counts[idx] >= 3) {
      counts[idx] -= 3;
      current.push({ kind: 'koutsu', baseIdx: idx, isOpen: false, indices: [idx, idx, idx] });
      findClosedMentsu(counts, needed - 1, idx, current, results);
      current.pop();
      counts[idx] += 3;
    }

    // 2) 順子候補（数牌の1〜7のみ）
    if (idx < 27 && (idx % 9) <= 6) {
      if (counts[idx] >= 1 && counts[idx + 1] >= 1 && counts[idx + 2] >= 1) {
        counts[idx]--;
        counts[idx + 1]--;
        counts[idx + 2]--;
        current.push({ kind: 'shuntsu', baseIdx: idx, isOpen: false, indices: [idx, idx + 1, idx + 2] });
        findClosedMentsu(counts, needed - 1, idx, current, results);
        current.pop();
        counts[idx]++;
        counts[idx + 1]++;
        counts[idx + 2]++;
      }
    }
  }

  /**
   * 点数計算（基本点ベース）
   */
  function calculatePayments(han, fu, isYakuman, isParent, isTsumo, kiriageMangan) {
    let base = 0;
    let scoreTitle = '';

    if (isYakuman) {
      base = 8000;
      scoreTitle = '役満';
    } else if (han >= 13) {
      base = 8000;
      scoreTitle = '数え役満';
    } else if (han >= 11) {
      base = 6000;
      scoreTitle = '三倍満';
    } else if (han >= 8) {
      base = 4000;
      scoreTitle = '倍満';
    } else if (han >= 6) {
      base = 3000;
      scoreTitle = '跳満';
    } else if (han >= 5) {
      base = 2000;
      scoreTitle = '満貫';
    } else {
      const calcBase = fu * Math.pow(2, han + 2);
      if (calcBase >= 2000) {
        base = 2000;
        scoreTitle = '満貫';
      } else if (kiriageMangan && calcBase === 1920) {
        // 4飜30符 / 3飜60符 を満貫へ切り上げ
        base = 2000;
        scoreTitle = '満貫';
      } else {
        base = calcBase;
        scoreTitle = han + '飜';
      }
    }

    const childRon = ceil100(base * 4);
    const parentRon = ceil100(base * 6);
    const childTsumoChild = ceil100(base * 1);
    const childTsumoParent = ceil100(base * 2);
    const parentTsumoEach = ceil100(base * 2);

    const activeTotal = isParent
      ? (isTsumo ? parentTsumoEach * 3 : parentRon)
      : (isTsumo ? childTsumoParent + childTsumoChild * 2 : childRon);

    return {
      base: base,
      scoreTitle: scoreTitle,
      activeTotal: activeTotal,
      scores: {
        childRon: childRon,
        childTsumo: childTsumoChild + '・' + childTsumoParent,
        parentRon: parentRon,
        parentTsumo: parentTsumoEach + 'オール'
      }
    };
  }

  /**
   * 役判定と符計算（標準4面子1雀頭）
   */
  function evaluateStandard(pairIdx, closedMentsu, openMelds, winIdx, waitType, winKoutsuOpenIdx, ctx) {
    const allMentsu = [];
    closedMentsu.forEach(function(m, i) {
      const isMinkouByRon = (m.kind === 'koutsu' && i === winKoutsuOpenIdx);
      allMentsu.push({
        kind: m.kind,
        baseIdx: m.baseIdx,
        indices: m.indices,
        isOpen: isMinkouByRon,
        isConcealedKoutsu: m.kind === 'koutsu' && !isMinkouByRon
      });
    });
    openMelds.forEach(function(m) {
      allMentsu.push({
        kind: m.kind,
        baseIdx: m.baseIdx,
        indices: m.indices,
        isOpen: m.isOpen,
        isConcealedKoutsu: (m.type === 'ankan')
      });
    });

    const isMenzen = ctx.isMenzen;
    const isTsumo = ctx.isTsumo;
    const bakazeIdx = tileToIndex(ctx.bakaze);
    const jikazeIdx = tileToIndex(ctx.jikaze);

    // 全牌インデックス一覧
    const allIndices = [pairIdx, pairIdx];
    allMentsu.forEach(function(m) {
      m.indices.forEach(function(x) { allIndices.push(x); });
    });

    // === 役満チェック ===
    const yakumanList = [];
    const ankouCount = allMentsu.filter(function(m) { return m.isConcealedKoutsu; }).length;
    if (ankouCount === 4) {
      yakumanList.push({ name: '四暗刻（スーアンコウ）', han: 13 });
    }
    const dragonKoutsu = allMentsu.filter(function(m) {
      return (m.kind === 'koutsu' || m.kind === 'kantsu') && m.baseIdx >= 31 && m.baseIdx <= 33;
    }).length;
    if (dragonKoutsu === 3) {
      yakumanList.push({ name: '大三元（ダイサンゲン）', han: 13 });
    }
    if (allIndices.every(isHonor)) {
      yakumanList.push({ name: '字一色（ツーイーソー）', han: 13 });
    }
    const windKoutsu = allMentsu.filter(function(m) {
      return (m.kind === 'koutsu' || m.kind === 'kantsu') && m.baseIdx >= 27 && m.baseIdx <= 30;
    }).length;
    if (windKoutsu === 4) {
      yakumanList.push({ name: '大四喜（ダイスーシー）', han: 13 });
    } else if (windKoutsu === 3 && pairIdx >= 27 && pairIdx <= 30) {
      yakumanList.push({ name: '小四喜（ショースーシー）', han: 13 });
    }
    if (allIndices.every(function(x) { return GREEN_INDICES.has(x); })) {
      yakumanList.push({ name: '緑一色（リューイーソー）', han: 13 });
    }
    if (allIndices.every(isTerminal)) {
      yakumanList.push({ name: '清老頭（チンロウトウ）', han: 13 });
    }
    const kantsuCount = allMentsu.filter(function(m) { return m.kind === 'kantsu'; }).length;
    if (kantsuCount === 4) {
      yakumanList.push({ name: '四槓子（スーカンツ）', han: 13 });
    }

    if (yakumanList.length > 0) {
      const pay = calculatePayments(13, 30, true, ctx.isParent, isTsumo, ctx.kiriageMangan);
      return {
        isValidAgari: true,
        isYakuman: true,
        yakuList: yakumanList,
        yakuHan: 13,
        han: 13,
        fu: 30,
        fuBreakdown: ['役満（符計算不要）'],
        scoreTitle: pay.scoreTitle,
        scores: pay.scores,
        activeTotal: pay.activeTotal
      };
    }

    // === 通常役判定 ===
    const yakuList = [];
    const shuntsuList = allMentsu.filter(function(m) { return m.kind === 'shuntsu'; });
    const koutsuList = allMentsu.filter(function(m) { return m.kind === 'koutsu' || m.kind === 'kantsu'; });

    if (isMenzen && ctx.isDoubleRiichi) {
      yakuList.push({ name: 'ダブル立直（ダブリー）', han: 2 });
      if (ctx.isIppatsu) {
        yakuList.push({ name: '一発（イッパツ）', han: 1 });
      }
    } else if (isMenzen && ctx.isRiichi) {
      yakuList.push({ name: '立直（リーチ）', han: 1 });
      if (ctx.isIppatsu) {
        yakuList.push({ name: '一発（イッパツ）', han: 1 });
      }
    }
    if (isMenzen && isTsumo) {
      yakuList.push({ name: '門前清自摸和（ツモ）', han: 1 });
    }
    if (ctx.isHaitei) {
      yakuList.push({ name: isTsumo ? '海底摸月（ハイテイ）' : '河底撈魚（ホウテイ）', han: 1 });
    }
    if (isTsumo && ctx.isRinshan) {
      yakuList.push({ name: '嶺上開花（リンシャン）', han: 1 });
    }
    if (!isTsumo && ctx.isChankan) {
      yakuList.push({ name: '槍槓（チャンカン）', han: 1 });
    }

    // 断么九（タンヤオ）
    if (allIndices.every(function(x) { return !isYaochu(x); })) {
      yakuList.push({ name: '断么九（タンヤオ）', han: 1 });
    }

    // 平和（ピンフ）
    const isYakuhaiPair = (pairIdx >= 31 && pairIdx <= 33) || pairIdx === bakazeIdx || pairIdx === jikazeIdx;
    const hasPinfu = isMenzen && shuntsuList.length === 4 && !isYakuhaiPair && waitType === 'ryanmen';
    if (hasPinfu) {
      yakuList.push({ name: '平和（ピンフ）', han: 1 });
    }

    // 一盃口 / 二盃口（門前限定）
    if (isMenzen && shuntsuList.length >= 2) {
      const freq = {};
      shuntsuList.forEach(function(m) { freq[m.baseIdx] = (freq[m.baseIdx] || 0) + 1; });
      let pairSets = 0;
      Object.keys(freq).forEach(function(k) { pairSets += Math.floor(freq[k] / 2); });
      if (pairSets >= 2) {
        yakuList.push({ name: '二盃口（リャンペーコー）', han: 3 });
      } else if (pairSets === 1) {
        yakuList.push({ name: '一盃口（イーペーコー）', han: 1 });
      }
    }

    // 役牌（三元牌・場風・自風）
    koutsuList.forEach(function(m) {
      const code = indexToTile(m.baseIdx);
      if (DRAGON_NAMES[code]) {
        yakuList.push({ name: '役牌（' + DRAGON_NAMES[code] + '）', han: 1 });
      }
      if (m.baseIdx === bakazeIdx && m.baseIdx === jikazeIdx) {
        yakuList.push({ name: '連風牌（ダブ' + (WIND_NAMES[code] || '') + '）', han: 2 });
      } else if (m.baseIdx === bakazeIdx) {
        yakuList.push({ name: '場風（' + (WIND_NAMES[code] || '') + '）', han: 1 });
      } else if (m.baseIdx === jikazeIdx) {
        yakuList.push({ name: '自風（' + (WIND_NAMES[code] || '') + '）', han: 1 });
      }
    });

    // 対々和
    if (koutsuList.length === 4) {
      yakuList.push({ name: '対々和（トイトイ）', han: 2 });
    }

    // 三暗刻
    if (ankouCount === 3) {
      yakuList.push({ name: '三暗刻（サンアンコウ）', han: 2 });
    }

    // 三槓子
    if (kantsuCount === 3) {
      yakuList.push({ name: '三槓子（サンカンツ）', han: 2 });
    }

    // 小三元
    if (dragonKoutsu === 2 && pairIdx >= 31 && pairIdx <= 33) {
      yakuList.push({ name: '小三元（ショウサンゲン）', han: 2 });
    }

    // 三色同順
    if (shuntsuList.length >= 3) {
      const suitNums = [new Set(), new Set(), new Set()];
      shuntsuList.forEach(function(m) {
        suitNums[suitOf(m.baseIdx)].add(m.baseIdx % 9);
      });
      for (let n = 0; n <= 6; n++) {
        if (suitNums[0].has(n) && suitNums[1].has(n) && suitNums[2].has(n)) {
          yakuList.push({ name: '三色同順（サンショク）', han: isMenzen ? 2 : 1 });
          break;
        }
      }
    }

    // 三色同刻
    if (koutsuList.length >= 3) {
      const kSuitNums = [new Set(), new Set(), new Set()];
      koutsuList.forEach(function(m) {
        if (m.baseIdx < 27) kSuitNums[suitOf(m.baseIdx)].add(m.baseIdx % 9);
      });
      for (let n = 0; n <= 8; n++) {
        if (kSuitNums[0].has(n) && kSuitNums[1].has(n) && kSuitNums[2].has(n)) {
          yakuList.push({ name: '三色同刻（サンショクドウコウ）', han: 2 });
          break;
        }
      }
    }

    // 一気通貫
    if (shuntsuList.length >= 3) {
      for (let s = 0; s < 3; s++) {
        const base = s * 9;
        const has123 = shuntsuList.some(function(m) { return m.baseIdx === base; });
        const has456 = shuntsuList.some(function(m) { return m.baseIdx === base + 3; });
        const has789 = shuntsuList.some(function(m) { return m.baseIdx === base + 6; });
        if (has123 && has456 && has789) {
          yakuList.push({ name: '一気通貫（イッツー）', han: isMenzen ? 2 : 1 });
          break;
        }
      }
    }

    // 混老頭 / 純全帯么九 / 混全帯么九
    const hasHonorAny = allIndices.some(isHonor);
    if (allIndices.every(isYaochu) && hasHonorAny) {
      yakuList.push({ name: '混老頭（ホンロウトウ）', han: 2 });
    } else if (shuntsuList.length >= 1) {
      const allBlocksHaveTerminal = isTerminal(pairIdx) && allMentsu.every(function(m) {
        return m.indices.some(isTerminal);
      });
      const allBlocksHaveYaochu = isYaochu(pairIdx) && allMentsu.every(function(m) {
        return m.indices.some(isYaochu);
      });
      if (allBlocksHaveTerminal && !hasHonorAny) {
        yakuList.push({ name: '純全帯么九（ジュンチャン）', han: isMenzen ? 3 : 2 });
      } else if (allBlocksHaveYaochu && hasHonorAny) {
        yakuList.push({ name: '混全帯么九（チャンタ）', han: isMenzen ? 2 : 1 });
      }
    }

    // 清一色 / 混一色
    const numberSuits = new Set();
    allIndices.forEach(function(x) {
      if (x < 27) numberSuits.add(suitOf(x));
    });
    if (numberSuits.size === 1) {
      if (!hasHonorAny) {
        yakuList.push({ name: '清一色（チンイツ）', han: isMenzen ? 6 : 5 });
      } else {
        yakuList.push({ name: '混一色（ホンイツ）', han: isMenzen ? 3 : 2 });
      }
    }

    const yakuHan = yakuList.reduce(function(sum, y) { return sum + y.han; }, 0);

    // === 符計算 ===
    let fu = 30;
    const fuBreakdown = [];
    if (hasPinfu && isTsumo) {
      fu = 20;
      fuBreakdown.push('平和ツモ固定 20符');
    } else {
      let rawFu = 20;
      fuBreakdown.push('副底 20');
      if (isMenzen && !isTsumo) {
        rawFu += 10;
        fuBreakdown.push('門前ロン +10');
      }
      if (isTsumo && !hasPinfu) {
        rawFu += 2;
        fuBreakdown.push('ツモ +2');
      }
      if (waitType === 'kanchan' || waitType === 'penchan' || waitType === 'tanki') {
        const wLabel = waitType === 'kanchan' ? '嵌張待ち' : (waitType === 'penchan' ? '辺張待ち' : '単騎待ち');
        rawFu += 2;
        fuBreakdown.push(wLabel + ' +2');
      }
      if (pairIdx >= 31 && pairIdx <= 33) {
        rawFu += 2;
        fuBreakdown.push('役牌アタマ +2');
      } else if (pairIdx === bakazeIdx && pairIdx === jikazeIdx) {
        rawFu += 4;
        fuBreakdown.push('連風牌アタマ +4');
      } else if (pairIdx === bakazeIdx) {
        rawFu += 2;
        fuBreakdown.push('場風アタマ +2');
      } else if (pairIdx === jikazeIdx) {
        rawFu += 2;
        fuBreakdown.push('自風アタマ +2');
      }
      allMentsu.forEach(function(m) {
        if (m.kind === 'shuntsu') return;
        const yao = isYaochu(m.baseIdx);
        let add = 0;
        let label = '';
        if (m.kind === 'kantsu') {
          if (m.isConcealedKoutsu) {
            add = yao ? 32 : 16;
            label = (yao ? '么九暗槓' : '中張暗槓');
          } else {
            add = yao ? 16 : 8;
            label = (yao ? '么九明槓' : '中張明槓');
          }
        } else {
          if (m.isConcealedKoutsu) {
            add = yao ? 8 : 4;
            label = (yao ? '么九暗刻' : '中張暗刻');
          } else {
            add = yao ? 4 : 2;
            label = (yao ? '么九明刻' : '中張明刻');
          }
        }
        rawFu += add;
        fuBreakdown.push(label + ' +' + add);
      });

      if (!isMenzen && rawFu === 20) {
        fu = 30;
        fuBreakdown.push('喰いピンフ形 → 30符');
      } else {
        fu = Math.ceil(rawFu / 10) * 10;
        if (rawFu !== fu) {
          fuBreakdown.push('計' + rawFu + ' → 切上' + fu + '符');
        } else {
          fuBreakdown.push('計' + fu + '符');
        }
      }
    }

    // ドラ・追加飜の合算（役が1つ以上ある場合のみアガリ成立）
    const totalList = yakuList.slice();
    if (ctx.doraCount > 0) totalList.push({ name: 'ドラ', han: ctx.doraCount });
    if (ctx.redDoraCount > 0) totalList.push({ name: '赤ドラ', han: ctx.redDoraCount });
    if (ctx.extraHan > 0) totalList.push({ name: 'ドラ（表・裏・赤）', han: ctx.extraHan });

    const totalHan = yakuHan > 0
      ? Math.max(1, yakuHan + ctx.doraCount + ctx.redDoraCount + ctx.extraHan)
      : 0;

    if (yakuHan === 0) {
      return {
        isValidAgari: true,
        isYakunashi: true,
        isYakuman: false,
        yakuList: totalList,
        yakuHan: 0,
        han: 0,
        fu: fu,
        fuBreakdown: fuBreakdown,
        scoreTitle: '役なし',
        scores: { childRon: 0, childTsumo: '---', parentRon: 0, parentTsumo: '---' },
        activeTotal: 0
      };
    }

    const pay = calculatePayments(totalHan, fu, false, ctx.isParent, isTsumo, ctx.kiriageMangan);
    return {
      isValidAgari: true,
      isYakunashi: false,
      isYakuman: false,
      yakuList: totalList,
      yakuHan: yakuHan,
      han: totalHan,
      fu: fu,
      fuBreakdown: fuBreakdown,
      scoreTitle: pay.scoreTitle,
      scores: pay.scores,
      activeTotal: pay.activeTotal
    };
  }

  /**
   * 七対子（チートイツ）評価
   */
  function evaluateChiitoitsu(counts, ctx) {
    let pairCount = 0;
    const allIndices = [];
    for (let i = 0; i < 34; i++) {
      if (counts[i] === 2) {
        pairCount++;
        allIndices.push(i, i);
      } else if (counts[i] !== 0) {
        return null;
      }
    }
    if (pairCount !== 7) return null;

    if (allIndices.every(isHonor)) {
      const payY = calculatePayments(13, 25, true, ctx.isParent, ctx.isTsumo, ctx.kiriageMangan);
      return {
        isValidAgari: true,
        isYakuman: true,
        yakuList: [{ name: '字一色（ツーイーソー）', han: 13 }],
        yakuHan: 13,
        han: 13,
        fu: 25,
        fuBreakdown: ['役満（符計算不要）'],
        scoreTitle: payY.scoreTitle,
        scores: payY.scores,
        activeTotal: payY.activeTotal
      };
    }

    const yakuList = [{ name: '七対子（チートイツ）', han: 2 }];
    if (ctx.isDoubleRiichi) {
      yakuList.push({ name: 'ダブル立直（ダブリー）', han: 2 });
      if (ctx.isIppatsu) yakuList.push({ name: '一発（イッパツ）', han: 1 });
    } else if (ctx.isRiichi) {
      yakuList.push({ name: '立直（リーチ）', han: 1 });
      if (ctx.isIppatsu) yakuList.push({ name: '一発（イッパツ）', han: 1 });
    }
    if (ctx.isTsumo) {
      yakuList.push({ name: '門前清自摸和（ツモ）', han: 1 });
    }
    if (ctx.isHaitei) {
      yakuList.push({ name: ctx.isTsumo ? '海底摸月（ハイテイ）' : '河底撈魚（ホウテイ）', han: 1 });
    }
    if (!ctx.isTsumo && ctx.isChankan) {
      yakuList.push({ name: '槍槓（チャンカン）', han: 1 });
    }
    if (allIndices.every(function(x) { return !isYaochu(x); })) {
      yakuList.push({ name: '断么九（タンヤオ）', han: 1 });
    }
    const hasHonorAny = allIndices.some(isHonor);
    if (allIndices.every(isYaochu) && hasHonorAny) {
      yakuList.push({ name: '混老頭（ホンロウトウ）', han: 2 });
    }
    const numberSuits = new Set();
    allIndices.forEach(function(x) { if (x < 27) numberSuits.add(suitOf(x)); });
    if (numberSuits.size === 1) {
      if (!hasHonorAny) yakuList.push({ name: '清一色（チンイツ）', han: 6 });
      else yakuList.push({ name: '混一色（ホンイツ）', han: 3 });
    }

    const yakuHan = yakuList.reduce(function(sum, y) { return sum + y.han; }, 0);
    if (ctx.doraCount > 0) yakuList.push({ name: 'ドラ', han: ctx.doraCount });
    if (ctx.redDoraCount > 0) yakuList.push({ name: '赤ドラ', han: ctx.redDoraCount });
    if (ctx.extraHan > 0) yakuList.push({ name: 'ドラ（表・裏・赤）', han: ctx.extraHan });

    const totalHan = Math.max(1, yakuHan + ctx.doraCount + ctx.redDoraCount + ctx.extraHan);
    const pay = calculatePayments(totalHan, 25, false, ctx.isParent, ctx.isTsumo, ctx.kiriageMangan);
    return {
      isValidAgari: true,
      isYakunashi: false,
      isYakuman: false,
      yakuList: yakuList,
      yakuHan: yakuHan,
      han: totalHan,
      fu: 25,
      fuBreakdown: ['七対子固定 25符'],
      scoreTitle: pay.scoreTitle,
      scores: pay.scores,
      activeTotal: pay.activeTotal
    };
  }

  /**
   * 国士無双チェック
   */
  function evaluateKokushi(counts, ctx) {
    let sum = 0;
    for (let i = 0; i < KOKUSHI_INDICES.length; i++) {
      const c = counts[KOKUSHI_INDICES[i]];
      if (c < 1 || c > 2) return null;
      sum += c;
    }
    if (sum !== 14) return null;
    const pay = calculatePayments(13, 30, true, ctx.isParent, ctx.isTsumo, ctx.kiriageMangan);
    return {
      isValidAgari: true,
      isYakuman: true,
      yakuList: [{ name: '国士無双（コクシムソウ）', han: 13 }],
      yakuHan: 13,
      han: 13,
      fu: 30,
      fuBreakdown: ['役満（符計算不要）'],
      scoreTitle: pay.scoreTitle,
      scores: pay.scores,
      activeTotal: pay.activeTotal
    };
  }

  /**
   * 九蓮宝燈（チューレンポウトウ）チェック
   */
  function evaluateChuuren(counts, ctx) {
    for (let s = 0; s < 3; s++) {
      const base = s * 9;
      let suitSum = 0;
      let ok = true;
      for (let i = 0; i < 34; i++) {
        if (i >= base && i < base + 9) {
          suitSum += counts[i];
        } else if (counts[i] > 0) {
          ok = false;
          break;
        }
      }
      if (!ok || suitSum !== 14) continue;
      if (counts[base] < 3 || counts[base + 8] < 3) continue;
      let middleOk = true;
      for (let n = 1; n <= 7; n++) {
        if (counts[base + n] < 1) {
          middleOk = false;
          break;
        }
      }
      if (!middleOk) continue;
      const pay = calculatePayments(13, 30, true, ctx.isParent, ctx.isTsumo, ctx.kiriageMangan);
      return {
        isValidAgari: true,
        isYakuman: true,
        yakuList: [{ name: '九蓮宝燈（チューレンポウトウ）', han: 13 }],
        yakuHan: 13,
        han: 13,
        fu: 30,
        fuBreakdown: ['役満（符計算不要）'],
        scoreTitle: pay.scoreTitle,
        scores: pay.scores,
        activeTotal: pay.activeTotal
      };
    }
    return null;
  }

  /**
   * メインエントリ: 手牌＋アガリ牌＋鳴き牌＋状況から完全計算
   */
  function score(params) {
    const p = params || {};
    const handTiles = Array.isArray(p.handTiles) ? p.handTiles.filter(Boolean) : [];
    const winTile = p.winTile || '';
    const openMelds = parseMelds(p.melds);
    const isMenzen = openMelds.every(function(m) { return !m.isOpen; });

    const closedAll = winTile ? handTiles.concat([winTile]) : handTiles.slice();
    const expectedClosedCount = 14 - openMelds.length * 3;
    const winIdx = tileToIndex(winTile);

    // ドラ枚数カウント（手牌＋アガリ牌＋鳴き牌すべて対象）
    const allRawTiles = closedAll.slice();
    openMelds.forEach(function(m) {
      m.rawTiles.forEach(function(t) { allRawTiles.push(t); });
    });

    const indicators = [];
    if (Array.isArray(p.doraIndicators)) {
      p.doraIndicators.forEach(function(x) { if (x) indicators.push(x); });
    } else if (p.doraIndicator) {
      indicators.push(p.doraIndicator);
    }

    const doraTargets = indicators.map(getNextDora).filter(Boolean);
    let doraCount = 0;
    let redDoraCount = 0;
    allRawTiles.forEach(function(t) {
      if (isRedTile(t)) redDoraCount++;
      const norm = normalizeTile(t);
      doraTargets.forEach(function(dt) {
        if (norm === dt) doraCount++;
      });
    });

    const ctx = {
      isMenzen: isMenzen,
      isParent: Boolean(p.isParent),
      isTsumo: Boolean(p.isTsumo),
      bakaze: p.bakaze || '1z',
      jikaze: p.jikaze || (p.isParent ? '1z' : '2z'),
      isRiichi: Boolean(p.isRiichi),
      isDoubleRiichi: Boolean(p.isDoubleRiichi),
      isIppatsu: Boolean(p.isIppatsu),
      isHaitei: Boolean(p.isHaitei),
      isRinshan: Boolean(p.isRinshan),
      isChankan: Boolean(p.isChankan),
      doraCount: doraCount,
      redDoraCount: redDoraCount,
      extraHan: Number(p.extraHan) || 0,
      kiriageMangan: p.kiriageMangan !== false
    };

    if (!winTile || winIdx < 0 || closedAll.length !== expectedClosedCount) {
      return {
        isValidAgari: false,
        errorReason: '手牌の枚数がアガリ形（計14枚）と一致していません。タップして牌を修正してください。',
        han: 0,
        fu: 0,
        fuBreakdown: [],
        yakuList: [],
        scoreTitle: '未完成',
        scores: { childRon: 0, childTsumo: '---', parentRon: 0, parentTsumo: '---' },
        doraTiles: doraTargets
      };
    }

    // 手牌＋アガリ牌＋鳴き牌すべての合算で同一牌5枚以上をチェック
    const totalCounts = new Array(34).fill(0);
    for (let k = 0; k < allRawTiles.length; k++) {
      const tIdx = tileToIndex(allRawTiles[k]);
      if (tIdx < 0) {
        return {
          isValidAgari: false,
          errorReason: '不正な牌コードが含まれています。',
          han: 0, fu: 0, fuBreakdown: [], yakuList: [], scoreTitle: '未完成',
          scores: { childRon: 0, childTsumo: '---', parentRon: 0, parentTsumo: '---' },
          doraTiles: doraTargets
        };
      }
      totalCounts[tIdx]++;
      if (totalCounts[tIdx] > 4) {
        return {
          isValidAgari: false,
          errorReason: '同じ牌が5枚以上（手牌＋鳴き）使われています。タップして修正してください。',
          han: 0, fu: 0, fuBreakdown: [], yakuList: [], scoreTitle: '未完成',
          scores: { childRon: 0, childTsumo: '---', parentRon: 0, parentTsumo: '---' },
          doraTiles: doraTargets
        };
      }
    }

    const counts = new Array(34).fill(0);
    for (let i = 0; i < closedAll.length; i++) {
      const idx = tileToIndex(closedAll[i]);
      counts[idx]++;
    }

    const candidates = [];

    // 1) 門前14枚なら国士無双・九蓮宝燈・七対子をチェック
    if (openMelds.length === 0) {
      const kokushi = evaluateKokushi(counts, ctx);
      if (kokushi) candidates.push(kokushi);

      const chuuren = evaluateChuuren(counts, ctx);
      if (chuuren) candidates.push(chuuren);

      const chiitoi = evaluateChiitoitsu(counts, ctx);
      if (chiitoi) candidates.push(chiitoi);
    }

    // 2) 標準4面子1雀頭を全探索（高点法）
    const neededMentsu = 4 - openMelds.length;
    for (let pairIdx = 0; pairIdx < 34; pairIdx++) {
      if (counts[pairIdx] < 2) continue;
      counts[pairIdx] -= 2;
      const mentsuCombos = [];
      findClosedMentsu(counts, neededMentsu, 0, [], mentsuCombos);
      counts[pairIdx] += 2;

      mentsuCombos.forEach(function(closedMentsu) {
        // アガリ牌がどのブロックを完成させたかを全パターン評価
        // A: 雀頭単騎
        if (winIdx === pairIdx) {
          candidates.push(evaluateStandard(pairIdx, closedMentsu, openMelds, winIdx, 'tanki', -1, ctx));
        }
        // B: 各門前面子
        closedMentsu.forEach(function(m, mIdx) {
          if (m.kind === 'koutsu' && m.baseIdx === winIdx) {
            const ronOpenIdx = ctx.isTsumo ? -1 : mIdx;
            candidates.push(evaluateStandard(pairIdx, closedMentsu, openMelds, winIdx, 'shabo', ronOpenIdx, ctx));
          } else if (m.kind === 'shuntsu' && winIdx >= m.baseIdx && winIdx <= m.baseIdx + 2) {
            const pos = winIdx - m.baseIdx;
            const num = (m.baseIdx % 9) + 1;
            let waitType = 'ryanmen';
            if (pos === 1) waitType = 'kanchan';
            else if ((pos === 2 && num === 1) || (pos === 0 && num === 7)) waitType = 'penchan';
            candidates.push(evaluateStandard(pairIdx, closedMentsu, openMelds, winIdx, waitType, -1, ctx));
          }
        });
      });
    }

    if (candidates.length === 0) {
      return {
        isValidAgari: false,
        errorReason: 'アガリ形（4面子1雀頭・七対子）が成立していません。誤認識された牌をタップして修正してください。',
        han: 0,
        fu: 0,
        fuBreakdown: [],
        yakuList: [],
        scoreTitle: '未完成',
        scores: { childRon: 0, childTsumo: '---', parentRon: 0, parentTsumo: '---' },
        doraTiles: doraTargets
      };
    }

    // 高点法: activeTotal -> han -> fu -> yakuHan の降順で最高点を採用
    candidates.sort(function(a, b) {
      if (b.activeTotal !== a.activeTotal) return b.activeTotal - a.activeTotal;
      if (b.han !== a.han) return b.han - a.han;
      if (b.fu !== a.fu) return b.fu - a.fu;
      return b.yakuHan - a.yakuHan;
    });

    const best = candidates[0];
    best.doraTiles = doraTargets;
    best.doraCount = doraCount;
    best.redDoraCount = redDoraCount;
    best.isMenzen = isMenzen;
    return best;
  }

  /**
   * 13枚（副露ありなら 13 - melds*3 枚）から待ち牌と各待ちの点数を全探索
   */
  function analyzeWaits(params) {
    const p = params || {};
    const handTiles = Array.isArray(p.handTiles) ? p.handTiles.filter(Boolean) : [];
    const openMelds = parseMelds(p.melds);
    const expectedHandLen = 13 - openMelds.length * 3;
    if (handTiles.length !== expectedHandLen) {
      return { isTenpai: false, waits: [], totalMaxLeft: 0 };
    }

    const usedCounts = new Array(34).fill(0);
    for (let i = 0; i < handTiles.length; i++) {
      const idx = tileToIndex(handTiles[i]);
      if (idx < 0) return { isTenpai: false, waits: [], totalMaxLeft: 0 };
      usedCounts[idx]++;
      if (usedCounts[idx] > 4) return { isTenpai: false, waits: [], totalMaxLeft: 0 };
    }
    for (let m = 0; m < openMelds.length; m++) {
      const raw = openMelds[m].rawTiles;
      for (let j = 0; j < raw.length; j++) {
        const idx = tileToIndex(raw[j]);
        if (idx >= 0) {
          usedCounts[idx]++;
          if (usedCounts[idx] > 4) return { isTenpai: false, waits: [], totalMaxLeft: 0 };
        }
      }
    }

    const isParent = Boolean(p.isParent);
    const waits = [];
    for (let idx = 0; idx < 34; idx++) {
      if (usedCounts[idx] >= 4) continue;
      const code = indexToTile(idx);
      const ronRes = score(Object.assign({}, p, { handTiles: handTiles, winTile: code, isTsumo: false }));
      const tsumoRes = score(Object.assign({}, p, { handTiles: handTiles, winTile: code, isTsumo: true }));
      if (ronRes.isValidAgari || tsumoRes.isValidAgari) {
        const maxLeft = 4 - usedCounts[idx];
        const ronOk = Boolean(ronRes.isValidAgari && !ronRes.isYakunashi);
        const tsumoOk = Boolean(tsumoRes.isValidAgari && !tsumoRes.isYakunashi);
        const refYaku = ronOk ? ronRes.yakuList : (tsumoOk ? tsumoRes.yakuList : []);
        waits.push({
          tile: code,
          maxLeft: maxLeft,
          ronOk: ronOk,
          ronPoints: ronRes.scores ? (isParent ? ronRes.scores.parentRon : ronRes.scores.childRon) : 0,
          ronTitle: ronRes.scoreTitle || '',
          ronHan: ronRes.han || 0,
          ronFu: ronRes.fu || 0,
          tsumoOk: tsumoOk,
          tsumoText: tsumoRes.scores ? (isParent ? tsumoRes.scores.parentTsumo : tsumoRes.scores.childTsumo) : '---',
          tsumoTitle: tsumoRes.scoreTitle || '',
          tsumoHan: tsumoRes.han || 0,
          tsumoFu: tsumoRes.fu || 0,
          yakuNames: (refYaku || []).map(function(y) { return y.name; })
        });
      }
    }

    const totalMaxLeft = waits.reduce(function(sum, w) { return sum + w.maxLeft; }, 0);
    return {
      isTenpai: waits.length > 0,
      waits: waits,
      totalMaxLeft: totalMaxLeft
    };
  }

  /**
   * 14枚（副露ありなら 14 - melds*3 枚）から「1枚切ればテンパイになる打牌候補」を全探索
   */
  function analyzeDiscardsForTenpai(params) {
    const p = params || {};
    const handTiles = Array.isArray(p.handTiles) ? p.handTiles.filter(Boolean) : [];
    const winTile = p.winTile || '';
    const openMelds = parseMelds(p.melds);
    const pool = winTile ? handTiles.concat([winTile]) : handTiles.slice();
    const expectedPoolLen = 14 - openMelds.length * 3;
    if (pool.length !== expectedPoolLen) return [];

    const seen = {};
    const candidates = [];
    for (let i = 0; i < pool.length; i++) {
      const norm = normalizeTile(pool[i]);
      if (!norm || seen[norm]) continue;
      seen[norm] = true;
      const rem = pool.slice(0, i).concat(pool.slice(i + 1));
      const wRes = analyzeWaits(Object.assign({}, p, { handTiles: rem, winTile: '' }));
      if (wRes.isTenpai) {
        const validWaitCount = wRes.waits.filter(function(w) { return w.ronOk || w.tsumoOk; }).length;
        candidates.push({
          discardTile: pool[i],
          waits: wRes.waits,
          totalMaxLeft: wRes.totalMaxLeft,
          validWaitCount: validWaitCount
        });
      }
    }

    candidates.sort(function(a, b) {
      if (b.totalMaxLeft !== a.totalMaxLeft) return b.totalMaxLeft - a.totalMaxLeft;
      if (b.validWaitCount !== a.validWaitCount) return b.validWaitCount - a.validWaitCount;
      return b.waits.length - a.waits.length;
    });
    return candidates;
  }

  return {
    score: score,
    analyzeWaits: analyzeWaits,
    analyzeDiscardsForTenpai: analyzeDiscardsForTenpai,
    calculatePayments: calculatePayments,
    getNextDora: getNextDora,
    normalizeTile: normalizeTile,
    isRedTile: isRedTile
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = MahjongScorer;
}
