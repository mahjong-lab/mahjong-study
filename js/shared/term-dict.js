/**
 * ワンタップ麻雀用語ミニ辞典＆用語ハイライトエンジン (js/shared/term-dict.js)
 * - 問題文・補足・解説内の麻雀用語に点線リンクを自動付与
 * - 選択肢内の単語も調べられる「📖 わからない単語をタップ」チップバーを生成
 * - 「💡 ざっくり言うと…」の1秒要約で初心者の認知負荷をゼロに
 */
const MAHJONG_DICT = [
  { key: 'manzu', word: 'マンズ（萬子）', reading: 'マンズ', tiles: ['1m', '5m', '9m'], match: ['マンズ（萬子）', '萬子（マンズ）', 'マンズ', '萬子'], summary: '漢数字（一〜九）に「萬」と書かれた牌グループ！', desc: '漢数字の「一〜九」に「萬」と書かれた数牌グループです。1〜9までの数字として階段や3枚組を作れます。' },
  { key: 'pinzu', word: 'ピンズ（筒子）', reading: 'ピンズ', tiles: ['1p', '5p', '9p'], match: ['ピンズ（筒子）', '筒子（ピンズ）', 'ピンズ', '筒子'], summary: '丸いボール模様！丸の数をそのまま数えればOK！', desc: '丸い模様の数で「1〜9」を表す数牌グループです。丸の数をそのまま数えればOK！' },
  { key: 'souzu', word: 'ソーズ（索子）', reading: 'ソーズ', tiles: ['1s', '5s', '9s'], match: ['ソーズ（索子）', '索子（ソーズ）', 'ソーズ', '索子'], summary: '緑の竹模様！1索だけ鳥（クジャク）のイラスト！', desc: '緑の竹の本数で「1〜9」を表す数牌グループです。イーソー（1索）だけは鳥のイラストになっています！' },
  { key: 'isou', word: 'イーソー（1索）', reading: 'イーソー', tiles: ['1s'], match: ['イーソー（1索）', '一索（イーソー）', 'イーソー', '1索', '一索'], summary: '竹の「1」！これだけ特別に鳥の絵が描かれています！', desc: 'ソーズ（竹のグループ）の「1」の牌です。これだけ竹ではなく鳥（クジャク）の絵が描かれています。端っこの1なのでタンヤオには使えません！' },
  { key: 'ipin', word: 'イーピン（1筒）', reading: 'イーピン', tiles: ['1p'], match: ['イーピン（1筒）', '一筒（イーピン）', 'イーピン', '1筒', '一筒'], summary: '大きな丸が1つ描かれたピンズの「1」の牌！', desc: 'ピンズ（丸のグループ）の「1」の牌です。大きな丸が1つ描かれた端っこの牌です。' },
  { key: 'iman', word: 'イーマン（一萬）', reading: 'イーマン', tiles: ['1m'], match: ['イーマン（一萬）', '一萬（イーマン）', 'イーマン', '1萬', '一萬'], summary: '漢数字の「一」と「萬」が描かれたマンズの「1」の牌！', desc: 'マンズ（漢字のグループ）の「1」の牌です。漢数字の「一」と「萬」が描かれた端っこの牌です。' },
  { key: 'shupai', word: 'シュウパイ（数牌）', reading: 'シュウパイ', tiles: ['2m', '5p', '8s'], match: ['シュウパイ（数牌）', '数牌（シュウパイ）', 'シュウパイ', '数牌'], summary: '数字の1〜9がついた牌（マンズ・ピンズ・ソーズ）のこと！', desc: '数字の1〜9がついた牌（マンズ・ピンズ・ソーズ）の総称です。ジハイと違い「2・3・4」のような階段が作れます！' },
  { key: 'jihai', word: 'ジハイ（字牌）', reading: 'ジハイ', tiles: ['1z', '5z', '7z'], match: ['ジハイ（字牌）', '字牌（ジハイ）', 'ジハイ', '字牌'], summary: '「東南西北」と「白發中」！数字じゃないから階段は作れない！', desc: '東南西北・白發中の7種類の漢字牌です。数字ではないので階段（順子）は作れず、同じ牌を2枚・3枚集めて使います。' },
  { key: 'kazehai', word: 'フォンパイ（風牌）', reading: 'フォンパイ', tiles: ['1z', '2z', '3z', '4z'], match: ['風牌'], summary: '「東・南・西・北」の方角を表す4種類の字牌！', desc: '「東・南・西・北」の方角を表す4種類の字牌です。場の風や自分の席の風と一致するときだけ3枚で役になります。' },
  { key: 'sangenpai', word: 'サンゲンパイ（三元牌）', reading: 'サンゲンパイ', tiles: ['5z', '6z', '7z'], match: ['三元牌', '白・發・中', '白發中'], summary: '白・發・中！誰でも3枚揃えれば役になる最強の味方！', desc: '「白（真っ白な牌）・發・中」の3種類のこと。席に関係なく、誰でも3枚集める（ポンする）だけで1飜の役がつく最強の味方です！' },
  { key: 'yakuhai', word: 'ヤクハイ（役牌）', reading: 'ヤクハイ', tiles: ['5z', '6z', '7z'], match: ['役牌', 'ヤクハイ'], summary: '3枚集める（ポンでもOK）だけで無条件でアガれる特別な字牌！', desc: '3枚集める（ポンでもOK！）だけで1飜の「役」が確定する特別な字牌（白・發・中・場風・自風）のことです。' },
  { key: 'yaochu', word: 'ヤオチューハイ（么九牌 / 端牌）', reading: 'ヤオチューハイ', tiles: ['1m', '9p', '1z'], match: ['么九牌', '端牌'], summary: '数字の「1」「9」と「字牌」をまとめた呼び方！', desc: '数字の「1」「9」と「字牌」をまとめた呼び方です。これが1枚でもあるとタンヤオにはなりません。' },
  { key: 'shuntsu', word: 'シュンツ（順子 / 階段）', reading: 'シュンツ', tiles: ['2p', '3p', '4p'], match: ['順子', 'シュンツ', '階段'], summary: '同じ絵柄で「2-3-4」のように数字が連続する3枚組！', desc: '同じ種類で数字が連続する3枚組（例：リャンピン・サンピン・スーピン（2・3・4筒））のこと。アガリに必要な3枚ブロックの基本形です！' },
  { key: 'koutsu', word: 'コーツ（刻子）', reading: 'コーツ', tiles: ['7z', '7z', '7z'], match: ['刻子', 'コーツ'], summary: '「中・中・中」みたいに全く同じ牌を3枚集めたブロック！', desc: 'まったく同じ牌を3枚揃えたブロック（例：中・中・中）のこと。自分で引いても、ポンして作ってもOKです！' },
  { key: 'anko', word: 'アンコ（暗刻）', reading: 'アンコ', tiles: ['6m', '6m', '6m'], match: ['暗刻', 'アンコ'], summary: 'ポンを使わず、自分のツモだけで同じ3枚を揃えたブロック！', desc: 'ポンを使わず、自分のツモだけで同じ牌を3枚揃えたブロックのことです。' },
  { key: 'kantsu', word: 'カンツ（槓子）', reading: 'カンツ', tiles: ['8p', '8p', '8p', '8p'], match: ['槓子', 'カンツ'], summary: '同じ牌4枚を「カン！」して1組にした形！ドラが増えます！', desc: '同じ牌4枚を「カン！」して1つの3枚ブロック扱いにした形です。新しいドラが1枚増えます！' },
  { key: 'ankan', word: 'アンカン（暗槓）', reading: 'アンカン', tiles: ['6m', '6m', '6m', '6m'], match: ['暗槓', 'アンカン'], summary: '誰からも鳴かず手牌だけで4枚揃えたカン！リーチもできます！', desc: '自分の手牌だけで4枚揃えて行うカンです。鳴いた扱いにならず、門前（リーチ可能）を維持したままドラを増やせます！' },
  { key: 'mentsu', word: 'メンツ（面子 / 3枚組）', reading: 'ヨンメンツ・イチジャントウ', tiles: ['2m', '3m', '4m', '8s', '8s'], match: ['4面子1雀頭', '面子', 'メンツ'], summary: '麻雀の基本ゴール：3枚組×4つ ＋ 2枚ペア×1つ ＝ 計14枚！', desc: '麻雀の基本ゴールである「3枚ブロック（面子）×4つ ＋ 2枚ペア（雀頭/アタマ）×1つ ＝ 計14枚」の形のことです。' },
  { key: 'atama', word: 'アタマ（雀頭 / ジャントウ）', reading: 'アタマ / ジャントウ', tiles: ['8s', '8s'], match: ['雀頭', 'アタマ'], summary: 'アガリ形に必ず1組だけ必要な「同じ牌2枚のペア」のこと！', desc: 'アガリ形に必ず1組だけ必要な「同じ牌2枚のペア」のことです。3枚ブロック4つとアタマ1つで完成します！' },
  { key: 'toitsu', word: 'トイツ（対子）', reading: 'トイツ', tiles: ['6m', '6m'], match: ['対子', 'トイツ'], summary: '同じ牌が2枚揃ったペア！アタマの素になります！', desc: '同じ牌が2枚揃ったペアの形です。そのままアタマにもなるし、ポンして3枚組にもできる便利なパーツです。' },
  { key: 'taatsu', word: 'ターツ（塔子）', reading: 'ターツ', tiles: ['3m', '4m'], match: ['塔子', 'ターツ'], summary: 'あと1枚来れば3枚の階段になる「2枚組パーツ」のこと！', desc: '「3・4」や「6・8」のように、あと1枚来れば3枚の階段（順子）になる2枚組パーツのことです。' },
  { key: 'tenpai', word: 'テンパイ（聴牌）', reading: 'テンパイ', tiles: ['3s', '4s'], match: ['テンパイ', '聴牌'], summary: '「あと1枚でアガリ完成！」という王手の状態！', desc: '「あと1枚、欲しい牌が来ればアガリ完成！」という王手の状態です。' },
  { key: 'ryanmen', word: 'リャンメン待ち（両面待ち）', reading: 'リャンメンマチ', tiles: ['3s', '4s'], match: ['両面待ち', 'リャンメン待ち', '両面'], summary: '「3・4」を持っていて「2」と「5」のどっちでもアガれる最強の待ち！', desc: '「3・4」のように並んだ2枚を持っていて、両側の「2」と「5」どちらが来てもアガれる一番強い待ちです！' },
  { key: 'kanchan', word: 'カンチャン待ち（嵌張待ち）', reading: 'カンチャンマチ', tiles: ['6p', '8p'], match: ['嵌張待ち', 'カンチャン待ち', 'カンチャン'], summary: '「6・8」の間の「7」だけを1種類待つ形！', desc: '「6・8」のように1つ飛んだ数字の真ん中（7）1種類を待つ形です。' },
  { key: 'penchan', word: 'ペンチャン待ち（辺張待ち）', reading: 'ペンチャンマチ', tiles: ['8s', '9s'], match: ['辺張待ち', 'ペンチャン待ち', 'ペンチャン', '片側待ち'], summary: '「1・2」で3だけ、「8・9」で7だけを待つ端っこの片側待ち！', desc: '端っこの「1・2」で3だけを待つ形や、「8・9」で7だけを待つ片側待ちのことです。' },
  { key: 'tanki', word: 'タンキ待ち（単騎待ち）', reading: 'タンキマチ', tiles: ['2z'], match: ['単騎待ち', '単騎'], summary: '3枚組が4つ揃い、最後の2枚ペアになる相方1枚を待つ形！', desc: '3枚組が4つ完成していて、最後のアタマ（2枚ペア）になる相方1枚だけを待っている状態です。' },
  { key: 'shabo', word: 'シャボ待ち（双碰待ち）', reading: 'シャボマチ', tiles: ['4m', '4m', '6z', '6z'], match: ['双碰待ち', 'シャボ待ち', 'シャンポン待ち'], summary: 'ペアが2組あり、どちらかが3枚目になればアガれる待ち！', desc: '2枚ペアが2組あり、どちらか片方が3枚目になって刻子になればアガれる待ちです。' },
  { key: 'nobetan', word: 'ノベタン（延べ単騎）', reading: 'ノベタン', tiles: ['2m', '3m', '4m', '5m'], match: ['ノベタン', '延べ単騎'], summary: '「2345」と並び、両端の「2」でも「5」でもアガれる待ち！', desc: '「2・3・4・5」と4枚連続しているとき、両端の「2」か「5」どちらが重なっても3枚組＋アタマになる待ちです。' },
  { key: 'agarihai', word: 'アガリ牌（当たり牌）', reading: 'アガリハイ', tiles: ['4s'], match: ['アガリ牌', '当たり牌'], summary: 'テンパイを完成させる最後の1枚のこと！ツモかロンでもらいます！', desc: 'テンパイしている手牌を完成させる最後の1枚のこと。自分で引けば「ツモ」、相手から出れば「ロン」です！' },
  { key: 'naki', word: 'ナキ（鳴き / 副露）', reading: 'ナキ / フーロ', tiles: ['7z', '7z', '7z'], match: ['副露', '鳴き手', '鳴き', '鳴いて', '鳴く', '鳴いちゃ', 'ナキ'], summary: '相手が捨てた牌をポン・チーでもらって素早く揃える技！', desc: '他人が捨てた牌を「ポン・チー・カン」でもらって3枚組を素早く作ること。便利ですが、リーチやピンフは使えなくなります！' },
  { key: 'menzen', word: 'メンゼン（門前）', reading: 'メンゼン', tiles: ['2m', '3m', '4m'], match: ['門前', 'メンゼン'], summary: '1回もポン・チーせずに自分の力だけで揃えている状態！', desc: '1回もポン・チーせずに、自分の力だけで手牌を進めている状態のこと。門前なら「リーチ」でいつでも役がつきます！' },
  { key: 'pon', word: 'ポン（碰）', reading: 'ポン', tiles: ['6z', '6z', '6z'], match: ['ポン'], summary: '手牌に2枚あるとき、誰から出ても3枚目を奪って3枚組にする技！', desc: '手牌に同じ牌が2枚あるとき、誰かが捨てた3枚目をもらって「同じ牌3枚組」を作る技。左・正面・右の誰からでも鳴けます！' },
  { key: 'chi', word: 'チー（吃）', reading: 'チー', tiles: ['4p', '5p', '6p'], match: ['チー'], summary: '左隣の人（上家）が捨てた牌をもらって「階段3枚組」を作る技！', desc: '自分のすぐ左隣の人（上家）が捨てた牌をもらって「数字の階段3枚組」を作る技。左隣の人からしかできないのがポイントです！' },
  { key: 'kan', word: 'カン（槓）', reading: 'カン', tiles: ['8p', '8p', '8p', '8p'], match: ['カン'], summary: '同じ牌4枚を1組にする大技！全員のドラが1つ増えます！', desc: '同じ牌を4枚集めて1つのブロックにする大技。山から1枚補充し、全員のドラが1つ増えます！' },
  { key: 'tsumo', word: 'ツモ / 門前清自摸和', reading: 'ツモ / メンゼンツモ', tiles: ['4s'], match: ['門前清自摸和', 'メンゼンツモ', 'ツモアガリ', 'ツモり', 'ツモっ', 'ツモ'], summary: '自分で山から引いてアガること！鳴いてなければ役もつきます！', desc: '自分の番に山から引いた牌でアガること！さらに1回も鳴いていなければ（門前）、それだけで「門前清自摸和（1飜）」という役がつきます。' },
  { key: 'ron', word: 'ロン（栄和）', reading: 'ロン', tiles: ['5s'], match: ['ロンアガリ', 'ロン牌', 'ロン'], summary: '他の人が捨てたアガリ牌をもらってアガること！捨てた人から全額！', desc: '他のプレイヤーが捨てた当たり牌をもらってアガること。捨てた人1人から点数をすべてもらいます！' },
  { key: 'kamicha', word: 'カミチャ（上家 / 左隣）', reading: 'カミチャ', tiles: ['2m', '3m', '4m'], match: ['上家', 'カミチャ'], summary: 'あなたの「すぐ左隣」の人！「チー」はこの人からだけ！', desc: '自分から見て「すぐ左隣」に座っている人のこと。「チー」ができるのはこの上家が捨てた牌だけです！' },
  { key: 'shimocha', word: 'シモチャ（下家 / 右隣）', reading: 'シモチャ', tiles: ['1z', '2z'], match: ['下家', 'シモチャ'], summary: 'あなたの「すぐ右隣」の人（次にツモる人）のこと！', desc: '自分から見て「すぐ右隣」に座っている人（自分の次に番が回る人）のことです。' },
  { key: 'toimen', word: 'トイメン（対面 / 正面）', reading: 'トイメン', tiles: ['1z', '3z'], match: ['対面', 'トイメン'], summary: 'あなたの「真正面」に座っている人のこと！', desc: '自分の正面（向かい側）に座っている人のことです。ポンやロンはできますが、チーはできません。' },
  { key: 'tacha', word: 'ターチャ（他家）', reading: 'ターチャ', tiles: ['2z', '3z', '4z'], match: ['他家', 'ターチャ'], summary: '自分以外の3人のプレイヤー全員のこと！', desc: '自分以外の3人のプレイヤー全員のことです。' },
  { key: 'bakaze', word: 'バカゼ（場風・東場）', reading: 'トンバ / バカゼ', tiles: ['1z', '1z', '1z'], match: ['東1局', '東場', '場風'], summary: 'ゲーム全体の風！東場なら全員「東」を3枚揃えると1飜！', desc: 'そのゲームの全員共通の風のこと。「東場（トンバ）」のときは、全員にとって『東』が3枚で1飜の役牌になります！' },
  { key: 'jikaze', word: 'ジカゼ（自風）', reading: 'ジカゼ', tiles: ['2z', '2z', '2z'], match: ['自風', '南家', '東家', '西家', '北家'], summary: 'あなたの席の風！あなたが南家なら「南」3枚で1飜！', desc: 'あなたの席に割り当てられた風のこと。あなたが「南家（ナンチャ）」なら、『南』を3枚集めると1飜の役牌になります！' },
  { key: 'otakaze', word: 'オタ風（客風牌）', reading: 'オタカゼ', tiles: ['3z', '4z'], match: ['オタ風', '客風牌'], summary: '場風でも自分の席の風でもない風牌！揃えても役になりません！', desc: '場風でも自分の席の風でもない風牌のこと（例：東場・南家のときの西と北）。ポンして3枚集めても役にならないので注意！' },
  { key: 'oya', word: 'オヤ（親）とコ（子）', reading: 'オヤ / コ', tiles: ['1z'], match: ['【親】', '【子】', '親の', '子の'], summary: '親がアガると点数が子の1.5倍（満貫なら12000点）！', desc: '4人のうち「東家」の1人が『親』、残り3人が『子』です。親がアガると点数が子の1.5倍（満貫なら12,000点！）になります。' },
  { key: 'kawa', word: 'ホー（河 / 捨て牌）', reading: 'ホー', tiles: ['9m', '1z', '2s'], match: ['捨て牌', '河'], summary: '捨てた牌を並べる場所！ここに自分が捨てた牌ではロンできません！', desc: '各プレイヤーが捨てた牌を順番に並べる場所のことです。自分がここに捨てた牌では相手からロンできません（フリテン）。' },
  { key: 'furiten', word: 'フリテン（振聴）', reading: 'フリテン', tiles: ['2s'], match: ['見逃しフリテン', 'フリテン', '振聴'], summary: '自分の待ち牌を過去に自分で捨てている状態！ツモならアガれます！', desc: '自分の待ち牌のうち1種類でも自分の捨て牌（河）にある状態。相手から「ロン」できませんが、自分で引く「ツモ」ならアガれます！' },
  { key: 'yaku', word: 'ヤク（役）・役なし', reading: 'ヤク', tiles: ['5z', '6z', '7z'], match: ['役なし', '基本役', '役'], summary: 'アガるために最低1つ必要な条件！形が揃っても役がないとダメ！', desc: '麻雀でアガるために最低1つ必要な「特定のそろえ方（リーチ・タンヤオ・役牌など）」のこと。形が14枚揃っても役が0個だとアガれません！' },
  { key: 'riichi', word: 'リーチ（立直）', reading: 'リーチ', tiles: ['6m', '8m'], match: ['リーチ', '立直'], summary: '鳴かずにテンパイした時、1000点出してアガリ宣言する基本役！', desc: '1回も鳴かずにテンパイしたとき、1000点棒を出して宣言する基本役（1飜）。他の役がなくてもこれだけでアガれ、裏ドラのチャンスも増えます！' },
  { key: 'tanyao', word: 'タンヤオ（断么九）', reading: 'タンヤオ', tiles: ['2m', '3m', '4m', '0p'], match: ['断么九', 'タンヤオ', '喰いタン', '鳴きタン'], summary: '「1・9・字牌」を全部捨てて「2〜8」だけで揃える超定番役！', desc: '1・9・字牌を1枚も使わず、「2〜8の数牌だけ」で揃える1飜役！ポン・チーして作ってもOK（喰いタン）な超便利役です。' },
  { key: 'pinfu', word: 'ピンフ（平和）', reading: 'ピンフ', tiles: ['2m', '3m', '4m', '2s', '3s'], match: ['平和', 'ピンフ'], summary: '鳴かずに全部階段＋役牌以外のアタマ＋両面待ちでアガる基本役！', desc: '門前（鳴かない）で、4ブロックすべてを階段（順子）にし、役牌以外のアタマ＋最後は両面待ちにする1飜役です。鳴くと消えます！' },
  { key: 'iipeiko', word: 'イーペーコー（一盃口）', reading: 'イーペーコー', tiles: ['2m', '3m', '4m', '2m', '3m', '4m'], match: ['一盃口', 'イーペーコー'], summary: '鳴かずに全く同じ数字の階段を2組（例：234萬が2組）揃える役！', desc: '門前（鳴かない）で、同じ色・同じ数字の階段を2組（例：234萬＋234萬）揃える1飜役です。鳴くと消えます！' },
  { key: 'chiitoitsu', word: 'チートイツ（七対子）', reading: 'チートイツ', tiles: ['2m', '2m', '5p', '5p', '6z', '6z'], match: ['七対子', 'チートイツ'], summary: '同じ牌2枚のペアを7種類集める特殊な2飜役！', desc: '同じ牌2枚のペア（対子）を7種類集める特殊な2飜役です！ポンは使えず、必ず門前で作ります。' },
  { key: 'toitoi', word: 'トイトイ（対々和）', reading: 'トイトイ', tiles: ['2m', '2m', '2m', '7z', '7z', '7z'], match: ['対々和', 'トイトイ'], summary: '階段を使わず「同じ牌3枚組」ばかり4組揃える役！ポン連打でOK！', desc: '階段を1つも使わず、「同じ牌3枚組（刻子）」ばかり4組揃える2飜役です。ポンしまくって作れます！' },
  { key: 'sanshoku', word: 'サンショク（三色同順）', reading: 'サンショクドウジュン', tiles: ['1m', '2m', '3m', '1p', '2p', '3p'], match: ['三色同順', 'サンショク'], summary: 'マンズ・ピンズ・ソーズの3種類で同じ並び（123萬・123筒・123索）！', desc: 'マンズ（萬子）・ピンズ（筒子）・ソーズ（索子）の3種類すべてで同じ数字の階段（例：123萬・123筒・123索）を揃える役です（門前2飜・鳴き1飜）。' },
  { key: 'ittsu', word: 'イッツー（一気通貫）', reading: 'イッキツウカン', tiles: ['1m', '2m', '3m', '4m', '5m', '6m'], match: ['一気通貫', 'イッツー'], summary: '同じ種類の数牌で「123・456・789」と1〜9まで全部揃える爽快役！', desc: '同じ種類の数牌で「123・456・789」と1〜9まで一気に揃える爽快な役です（門前2飜・鳴き1飜）。' },
  { key: 'honitsu', word: 'ホンイツ（混一色）', reading: 'ホンイツ', tiles: ['1m', '2m', '3m', '7z', '7z'], match: ['混一色', 'ホンイツ'], summary: '数牌を1種類だけに絞り、字牌を混ぜて揃える高得点役！', desc: '数牌を1種類だけ（例：マンズだけ）に絞り、そこに字牌を混ぜて揃える高得点役です（門前3飜・鳴いても2飜！）。' },
  { key: 'dora_ind', word: 'ドラ表示牌とドラ', reading: 'ドラヒョウジハイ', tiles: ['4m', '5m'], match: ['ドラ表示牌', 'ドラ表示'], summary: 'めくれた牌の「次の数字」がボーナスのドラ！（4筒なら5筒がドラ）', desc: '場の中央にめくれている牌（ドラ表示牌）の「次の数字・順番の牌」が実際のボーナス牌（ドラ）になります！（例：表示が四萬ならドラはウーマン（五萬）、表示が東ならドラは南）' },
  { key: 'akadora', word: 'アカドラ（赤ドラ）', reading: 'アカドラ', tiles: ['0m', '0p', '0s'], match: ['赤ドラ', 'アカドラ', '赤ウーマン', '赤ウーピン', '赤ウーソー', '赤5筒', '赤5萬', '赤5索', '赤五萬', '赤五筒', '赤五索'], summary: '持っているだけで1飜ボーナスがつく真っ赤なラッキー牌！', desc: '5の数牌に1枚ずつ入っている真っ赤なボーナス牌。持っているだけでアガった時に1飜プラスされます！（※ドラだけでは役になりません）' },
  { key: 'dora', word: 'ドラ（懸賞牌）', reading: 'ドラ', tiles: ['5m', '0p'], match: ['裏ドラ', 'ドラ'], summary: 'アガったときに点数が約2倍になるボーナス牌！（役と一緒に使う）', desc: 'アガったときに1枚につき1飜（点数が約2倍！）増えるボーナス牌。ただしドラ自体は「役」ではないので、必ずリーチや役牌などと一緒に使います。' },
  { key: 'han', word: 'ハン（飜）', reading: 'ハン', tiles: ['5z', '5z', '5z'], match: ['何飜', '1飜', '2飜', '3飜', '4飜', '5飜', '1 飜', '2 飜', '3 飜', '4 飜', '5 飜', '飜'], summary: '役やドラのレベル！1飜増えるごとに点数が倍々（1000→2000→3900→8000）！', desc: '役やドラの「グレード（レベル）」を表す単位です！1飜増えるごとに、もらえる点数がおよそ倍々（1000→2000→3900→8000）に増えていきます。' },
  { key: 'fu', word: 'フ（符 / 30符・40符）', reading: 'フ', tiles: ['2m', '3m', '4m'], match: ['符計算', '30符', '40符'], summary: '「鳴き手＝30符（1000倍々）」「門前ロン＝40符（1300倍々）」と覚えるだけ！', desc: '手牌の基礎点のことですが計算は不要！「鳴いたら30符グループ（1000点の倍々）」「門前ロンなら40符グループ（1300点の倍々）」とだけ覚えれば完璧です。' },
  { key: 'mangan', word: 'マンガン（満貫）', reading: 'マンガン', tiles: ['0m', '5m', '5m'], match: ['満貫', 'マンガン'], summary: '5飜（または4飜40符以上）で到達する大台！子8,000点・親12,000点！', desc: '5飜（または4飜40符以上／切り上げ満貫ありなら4飜30符）で到達する高得点の区切り！計算いらずで「子なら8,000点（親なら12,000点）」になります。' },
  { key: 'haneman', word: 'ハネマン（跳満）', reading: 'ハネマン', tiles: ['0p', '0s', '5m'], match: ['跳満', 'ハネマン'], summary: '6〜7飜の大物！満貫の1.5倍（子12,000点・親18,000点）！', desc: '6飜または7飜で到達する大物アガリ！子はロン12,000点（ツモ3000・6000）、親はロン18,000点（ツモ6000オール）になります。' },
  { key: 'baiman', word: 'バイマン（倍満）', reading: 'バイマン', tiles: ['1p', '2p', '3p', '4p', '5p', '6p'], match: ['倍満', 'バイマン'], summary: '8〜10飜の特大アガリ！満貫の2倍（子16,000点・親24,000点）！', desc: '8〜10飜で到達する特大アガリ！子はロン16,000点（ツモ4000・8000）、親はロン24,000点（ツモ8000オール）になります。' },
  { key: 'sanbaiman', word: 'サンバイマン（三倍満）', reading: 'サンバイマン', tiles: ['2p', '3p', '4p', '2p', '3p', '4p'], match: ['三倍満', 'サンバイマン'], summary: '11〜12飜の超レア大物！満貫の3倍（子24,000点・親36,000点）！', desc: '11〜12飜で到達する超レアな大物アガリ！子はロン24,000点（ツモ6000・12000）、親はロン36,000点（ツモ12000オール）になります。' },
  { key: 'yakuman', word: 'ヤクマン（役満）', reading: 'ヤクマン', tiles: ['5z', '5z', '6z', '6z', '7z', '7z'], match: ['役満', 'ヤクマン'], summary: '13飜以上または国士無双・大三元などの最高峰！子32,000点・親48,000点！', desc: '13飜以上（数え役満）または国士無双・四暗刻・大三元など特別な役で到達する最高ランク！子はロン32,000点（ツモ8000・16000）、親はロン48,000点（ツモ16000オール）になります。' },
  { key: 'all_call', word: '〇〇オール（親のツモ申告）', reading: 'オール', tiles: ['1z'], match: ['4000オール', '2000オール', 'オール'], summary: '親がツモった時、子3人全員から均等にもらうコール！（4000オール＝12000点）', desc: '親がツモアガリしたとき、子3人全員から同じ点数ずつもらうコールです。「4000オール！」なら4,000点×3人＝合計12,000点！' },
  { key: 'suru', word: 'スルー（見逃し・鳴かない）', reading: 'スルー', tiles: ['2m', '3m', '4m'], match: ['スルー'], summary: '相手の捨て牌に手を出さず、見送って自分のツモ番を待つこと！', desc: '相手が捨てた牌に対してポンやチーをせず、そのまま見送って自分のツモ番を待つことです。' }
];

const TermHelper = {
  byKey: {},
  patterns: [],
  regex: null,

  init() {
    if (this.regex) return;
    this.byKey = {};
    const pairs = [];
    MAHJONG_DICT.forEach(entry => {
      this.byKey[entry.key] = entry;
      entry.match.forEach(m => {
        pairs.push({ surface: m, key: entry.key, label: entry.word.split('（')[0] });
      });
    });
    pairs.sort((a, b) => b.surface.length - a.surface.length);
    this.patterns = pairs;
    const escaped = pairs.map(p => p.surface.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    this.regex = new RegExp('(' + escaped.join('|') + ')', 'g');
  },

  ensureModal() {
    if (typeof document === 'undefined') return null;
    let modal = document.getElementById('wordMeaningModal');
    if (modal) return modal;
    if (!document.body || typeof document.createElement !== 'function') return null;

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div id="wordMeaningModal" onclick="if(event.target===this)TermHelper.close()" class="fixed inset-0 bg-black/60 z-[70] hidden backdrop-blur-sm flex justify-center items-center p-4">
        <div class="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border-2 border-amber-400 animate-pop-in">
          <div class="bg-gradient-to-r from-teal-800 to-emerald-800 text-white px-4 py-3 flex items-center justify-between">
            <div class="flex items-center gap-1.5 text-xs font-bold text-amber-200">
              <span>🔍</span>
              <span>ことばの意味（ワンタップ辞典）</span>
            </div>
            <button type="button" onclick="TermHelper.close()" class="text-white/80 hover:text-white text-xs font-bold bg-white/15 px-2.5 py-1 rounded-lg">
              とじる ✕
            </button>
          </div>
          <div class="p-4 space-y-2.5">
            <div class="flex items-baseline gap-2 flex-wrap">
              <h4 id="wmWord" class="text-lg font-black text-slate-900 font-serif">用語</h4>
              <span id="wmReading" class="text-xs font-bold text-teal-800 bg-teal-100 px-2 py-0.5 rounded-md">ヨミ</span>
            </div>
            
            <div id="wmSummaryBox" class="hidden bg-amber-100/90 text-amber-950 font-bold text-xs px-3 py-2 rounded-xl border border-amber-300/80 flex items-start gap-1.5 leading-snug shadow-sm">
              <span class="flex-shrink-0 text-sm">💡</span>
              <div>
                <span class="text-[10px] text-amber-800/80 font-normal block">ざっくり言うと：</span>
                <span id="wmSummaryText" class="text-xs"></span>
              </div>
            </div>

            <div id="wmTiles" class="mj-modal-tiles flex items-center gap-1 py-1 empty:hidden"></div>
            <p id="wmDesc" class="text-xs sm:text-sm text-slate-700 leading-relaxed bg-amber-50/60 border border-amber-200/70 rounded-xl p-3"></p>
            <button type="button" onclick="TermHelper.close()" class="w-full bg-teal-700 hover:bg-teal-600 text-white font-bold py-2.5 rounded-xl text-sm shadow-sm transition active:scale-95">
              わかった！
            </button>
          </div>
        </div>
      </div>
    `;
    modal = wrap.firstElementChild;
    document.body.appendChild(modal);
    return modal;
  },

  escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  linkify(text, theme = 'dark') {
    this.init();
    if (!text) return '';
    const cls = theme === 'dark' ? 'mj-term-dark' : 'mj-term-light';
    const usedKeys = new Set();
    const parts = String(text).split(this.regex);
    return parts.map((part, idx) => {
      if (idx % 2 === 1) {
        const found = this.patterns.find(p => p.surface === part);
        if (found && !usedKeys.has(found.key)) {
          usedKeys.add(found.key);
          return `<span class="${cls}" role="button" tabindex="0" onclick="TermHelper.open('${found.key}', event)" title="タップして意味を表示">${this.escapeHtml(part)}</span>`;
        }
      }
      return this.escapeHtml(part);
    }).join('');
  },

  extractKeysFromQuestion(texts) {
    this.init();
    const combined = (texts || []).filter(Boolean).join(' ');
    const keys = [];
    const seen = new Set();
    let m;
    this.regex.lastIndex = 0;
    while ((m = this.regex.exec(combined)) !== null) {
      const found = this.patterns.find(p => p.surface === m[1]);
      if (found && !seen.has(found.key)) {
        seen.add(found.key);
        keys.push(found.key);
      }
    }
    return keys;
  },

  findBestTermForQuestion(q) {
    if (!q) return null;
    if (q.term && q.term.word) return q.term;
    const correctOpt = (q.options || []).find(o => o.correct);
    const priorityTexts = [
      correctOpt && correctOpt.text,
      q.explanation,
      q.subtext,
      q.question
    ];
    const keys = this.extractKeysFromQuestion(priorityTexts);
    if (keys.length === 0) return null;
    const e = this.byKey[keys[0]];
    return {
      word: e.word.split('（')[0],
      reading: e.reading,
      tiles: e.tiles || [],
      summary: e.summary,
      desc: e.desc
    };
  },

  renderChipsBar(containerId, texts) {
    const el = typeof document !== 'undefined' ? document.getElementById(containerId) : null;
    if (!el) return;
    const keys = this.extractKeysFromQuestion(texts).slice(0, 7);
    if (keys.length === 0) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    const chipsHtml = keys.map(k => {
      const e = this.byKey[k];
      const shortName = e.word.split('（')[0];
      return `<button type="button" onclick="TermHelper.open('${k}', event)" class="inline-flex items-center gap-1 bg-white hover:bg-amber-50 active:scale-95 text-teal-900 border border-teal-200/90 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm transition"><span>❓</span><span>${this.escapeHtml(shortName)}</span></button>`;
    }).join('');
    el.innerHTML = `
      <div class="flex items-center flex-wrap gap-1.5 bg-amber-50/90 border border-amber-200/90 rounded-xl px-3 py-2">
        <span class="text-[11px] font-bold text-amber-900 mr-0.5">📖 わからない単語をタップ：</span>
        ${chipsHtml}
      </div>
    `;
  },

  open(key, ev) {
    if (ev) {
      ev.stopPropagation();
      ev.preventDefault();
    }
    this.init();
    const entry = this.byKey[key];
    if (!entry) return;

    const modal = this.ensureModal();
    if (!modal) return;
    document.getElementById('wmWord').textContent = entry.word;
    document.getElementById('wmReading').textContent = entry.reading;
    document.getElementById('wmDesc').textContent = entry.desc;

    const sBox = document.getElementById('wmSummaryBox');
    const sText = document.getElementById('wmSummaryText');
    if (entry.summary && sBox && sText) {
      sText.textContent = entry.summary;
      sBox.classList.remove('hidden');
    } else if (sBox) {
      sBox.classList.add('hidden');
    }

    const tilesEl = document.getElementById('wmTiles');
    tilesEl.innerHTML = (entry.tiles || []).map(t => TileRenderer.render(t)).join('');

    modal.classList.remove('hidden');
  },

  close() {
    const modal = typeof document !== 'undefined' ? document.getElementById('wordMeaningModal') : null;
    if (modal) modal.classList.add('hidden');
  }
};
