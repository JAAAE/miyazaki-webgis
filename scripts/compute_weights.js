const fs = require('fs');
const path = require('path');

function parseViews(viewStr) {
  const s = String(viewStr || '').replace(/,/g, '');
  const wan = s.match(/([\d.]+)\s*萬|([\d.]+)\s*万/);
  if (wan) return Math.round(parseFloat(wan[1] || wan[2]) * 10000);
  const k = s.match(/([\d.]+)\s*[Kk]/);
  if (k) return Math.round(parseFloat(k[1]) * 1000);
  const m = s.match(/([\d.]+)\s*[Mm]/);
  if (m) return Math.round(parseFloat(m[1]) * 1000000);
  const num = s.match(/\d+/);
  return num ? parseInt(num[0], 10) : 0;
}

function isRecentPublished(str) {
  const s = String(str || '');
  return /(小時前|時間前|日前|天前|週前|週間前|個月前|か月前|ヶ月前|day|week|month|hour|2025|2026)/i.test(s);
}

function isRecentDate(dateStr, todayStr) {
  if (!dateStr || !todayStr) return false;
  const d1 = new Date(dateStr);
  const d2 = new Date(todayStr);
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return false;
  const diffDays = (d2 - d1) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= 30;
}

function parseStayMinutes(stayStr, fallback = 60) {
  const m = String(stayStr || '').match(/(\d+)/);
  return m ? parseInt(m[1], 10) : fallback;
}

function fmtClock(totalMins) {
  const h = Math.floor(totalMins / 60) % 24;
  const m = Math.round(totalMins % 60);
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function round5(n) {
  return Math.round(n / 5) * 5;
}

// Specific keyword matchers so each stop/restaurant/shop/specialty gets accurate signal differentiation
const ITEM_PATTERNS = {
  // Itinerary POIs
  'd1-1': /(宮崎空港|宮崎機場|レンタカー|租車|自駕)/i,
  'd1-2': /(宮崎神宮|平和台|はにわ|埴輪)/i,
  'd1-3': /(西都原|古墳)/i,
  'd1-4': /(美々津|美美津)/i,
  'd1-5': /(大御神社|細石|さざれ石|昇龍)/i,
  'd1-6': /(クルス|祈願之海|十字海)/i,
  'd1-7': /(馬[ヶケ]?背|umagase|日向岬)/i,
  'd1-8': /(愛宕山|延岡|直ちゃん|桝元)/i,
  'd2-1': /(高千[穗穂]峽|高千穂峡|真名井|takachiho|划船|ボート)/i,
  'd2-2': /(あまてらす|天照鐵道|小火車|高千[穗穂]神社)/i,
  'd2-3': /(天岩[戶戸]|天安河原|amano)/i,
  'd2-4': /(綾[の之]?照葉|照葉大吊橋|綾町)/i,
  'd2-5': /(橘通|ニシタチ|西橘|ミヤチク|宮崎牛|丸[萬万]|織田薪|フルーツ大野)/i,
  'd3-1': /(青島|aoshima|鬼[之の]洗衣|洗濯板)/i,
  'd3-2': /(堀切|フェニックス|phoenix|道之驛|道の駅)/i,
  'd3-3': /(サンメッセ|sun\s*messe|摩艾|莫埃|モアイ|moai|太陽花園)/i,
  'd3-4': /(鵜[戶戸]|udo|運玉)/i,
  'd3-5': /(飫肥|obi|おび天|厚蛋燒|厚焼)/i,
  'd3-6': /(都井岬|御崎馬|串間|toi)/i,
  'd4-1': /(関之尾|關之尾|甌穴|都城|snow\s*peak|霧島酒造|niqll)/i,
  'd4-2': /(高千[穗穂]牧場|高千穂牧場)/i,
  'd4-3': /(えびの|蝦野|霧島|不動池|韓國岳)/i,
  'd4-4': /(AEON|イオン|おぐら|伴手禮|お土産|購物|免稅)/i,
  'd4-5': /(宮崎空港|宮崎機場|伴手禮|お土産|日向屋)/i,

  // Food spots
  'f-1': /(直ちゃん|延岡.*南[蠻蛮]|南[蠻蛮].*延岡)/i,
  'f-2': /(桝元|辛[麵麺])/i,
  'f-3': /(ほそしま|細島|平兵衛酢|へべす|日向.*海鮮)/i,
  'f-4': /(千[穂穗]の家|流水[麵麺]|流しそうめん|高千[穗穂]牛)/i,
  'f-5': /(ミヤチク|APAS|宮崎牛|鐵板燒|鉄板焼|焼肉|燒肉)/i,
  'f-6': /(おぐら|ogura|南[蠻蛮]|チキン南蛮)/i,
  'f-7': /(丸[萬万]|地頭[雞鶏]|炭火|もも焼|地[雞鶏])/i,
  'f-8': /(織田薪|釜揚|うどん|烏龍)/i,
  'f-9': /(一平|レタス巻|萵苣)/i,
  'f-10': /(フルーツ大野|マンゴー|芒果|聖代|パフェ)/i,
  'f-11': /(おび天|飫肥天|厚焼|厚蛋燒|飫肥.*(美食|グルメ|食べ歩き|ランチ))/i,
  'f-12': /(霧島ファクトリー|霧島酒造|黒霧島|黑霧島|都城.*(燒酎|焼酎|美食|和牛))/i,

  // Shop spots
  's-1': /(KONNE|物産館|物產館|伴手禮|お土産|土産)/i,
  's-2': /(AMU|アミュ|宮崎駅|宮崎車站|きらめき市場)/i,
  's-3': /(山形屋|百貨|銘菓)/i,
  's-4': /(AEON|イオン|免稅|購物中心|商場)/i,
  's-5': /(宮崎空港|宮崎機場|日向屋|ANA\s*FESTA)/i,
  's-6': /(道の駅\s*日向|へべす|平兵衛酢|細島)/i,
  's-7': /(道の駅\s*なんごう|南郷|マンゴー|芒果)/i,
  's-8': /(NiQLL|ニクル|道の駅\s*都城|都城.*(土産|伴手禮|燒酎|焼酎))/i,
  's-9': /(クラフトの城|綾.*工藝|綾町|綾焼|木工)/i,
  's-10': /(がまだせ|鬼八|高千[穗穂].*(土産|伴手禮|物產|物産)|釜炒茶)/i,

  // Specialties
  'sp-1': /(チーズ饅頭|起司饅頭|乳酪饅頭)/i,
  'sp-2': /(へべす|平兵衛酢)/i,
  'sp-3': /(日向夏)/i,
  'sp-4': /(戸村|戶村|焼肉のたれ|燒肉醬)/i,
  'sp-5': /(青島せんべい|青島煎餅)/i,
  'sp-6': /(マンゴー|芒果|太陽のタマゴ|太陽之子|南國布丁|プリン)/i,
  'sp-7': /(黒霧島|黑霧島|赤霧島|霧島酒造|芋焼酎|芋燒酎|焼酎|燒酎)/i,
  'sp-8': /(辛[麵麺]|桝元)/i,
  'sp-9': /(炭火焼|炭火燒|地頭[雞鶏]|地[雞鶏])/i,
  'sp-10': /(釜炒茶|宮崎茶|高千[穗穂]茶|緑茶)/i,

  // Souvenirs
  'sv-1': /(ナッシー|椰蛋樹|ポケモン|寶可夢|pokemon)/i,
  'sv-2': /(青島神社|御朱印|紙縒|繪馬)/i,
  'sv-3': /(鵜[戶戸]|うさぎ|兔子|運玉|土鈴)/i,
  'sv-4': /(夜神楽|夜神樂|神樂|高千[穗穂]神社)/i,
  'sv-5': /(モアイ|摩艾|莫埃|サンメッセ)/i,
  'sv-6': /(みやざき犬|宮崎犬)/i,
  'sv-7': /(はにわ|埴輪|平和台|西都原)/i,
  'sv-8': /(蛤|碁石|クルス|祈願之海|日向岬)/i,
  'sv-9': /(綾町|綾焼|黑木|黒木|工藝|木工|草木染)/i,
  'sv-10': /(飫肥杉|飫肥.*(土産|伴手禮|工藝|木))/i,
  'sv-11': /(佐土原人形|鄉土玩具|郷土玩具)/i,
  'sv-12': /(黒ぢょか|燒酎|焼酎|都城大弓)/i
};

function scoreItem(item, videos, webGuides, todayStr) {
  const re = ITEM_PATTERNS[item.id];
  let ytHits = 0;
  let ytScore = 0;
  let recentYtHits = 0;

  for (const v of videos) {
    const hay = `${v.title || ''} ${v.channel || ''}`;
    const directMatch = re ? re.test(hay) : false;
    const tagMatch = !directMatch && item.tag && Array.isArray(v.tags) && v.tags.includes(item.tag);
    if (!directMatch && !tagMatch) continue;

    const views = parseViews(v.views);
    const vWeight = 1 + Math.log10(Math.max(10, views)) * 0.42;
    const fresh = isRecentPublished(v.published);
    const fMult = fresh ? 1.32 : 1.0;

    if (directMatch) {
      ytHits += 1;
      if (fresh) recentYtHits += 1;
      ytScore += vWeight * fMult;
    } else if (tagMatch) {
      // Soft tag-level contribution so broader regional buzz gently influences related stops
      ytScore += vWeight * fMult * 0.14;
    }
  }

  let webHits = 0;
  let webScore = 0;
  for (const g of webGuides) {
    const hay = `${g.title || ''} ${g.summary || ''} ${(g.tags || []).join(' ')}`;
    const directMatch = re ? re.test(hay) : false;
    if (directMatch) {
      webHits += 1;
      const wFresh = isRecentDate(g.addedAt || g.updatedAt, todayStr) ? 1.28 : 1.0;
      webScore += 2.6 * wFresh;
    }
  }

  const raw = ytScore + webScore;
  return { ytHits, recentYtHits, webHits, raw };
}

function normalizeScores(items, scoresMap, minBuzz = 48, maxBuzz = 98, minW = 0.86, maxW = 1.26) {
  const logVals = items.map(it => Math.log1p(Math.max(0, scoresMap.get(it.id).raw)));
  const lo = Math.min(...logVals);
  const hi = Math.max(...logVals);
  const span = Math.max(0.0001, hi - lo);

  return items.map((it, idx) => {
    const s = scoresMap.get(it.id);
    const norm = (logVals[idx] - lo) / span; // 0..1
    const buzzScore = Math.round(minBuzz + norm * (maxBuzz - minBuzz));
    const weight = Number((minW + norm * (maxW - minW)).toFixed(2));
    const tier = buzzScore >= 82 ? 'S 核心必訪' : (buzzScore >= 66 ? 'A 熱門主力' : 'B 深度精選');
    return {
      ...it,
      ytHits: s.ytHits,
      recentYtHits: s.recentYtHits,
      webHits: s.webHits,
      buzzScore,
      weight,
      tier
    };
  });
}

function computeDynamicWeights({ pois, foodSpots, shopSpots, specialties, souvenirs, videos, webGuides, osrmRoutes, lastUpdated, dataDir }) {
  // 1. Score all itinerary POIs (exclude transport anchor stops from min-max normalization so sightseeing stops use full dynamic range)
  const poiScoreMap = new Map();
  for (const p of pois) {
    poiScoreMap.set(p.id, scoreItem(p, videos, webGuides, lastUpdated));
  }

  const sightseeingPois = pois.filter(p => p.cat !== 'transport');
  const normSightseeing = normalizeScores(sightseeingPois, poiScoreMap, 50, 99, 0.85, 1.28);
  const normById = new Map(normSightseeing.map(p => [p.id, p]));

  const weightedPois = pois.map(p => {
    const baseStayMin = parseStayMinutes(p.stay, p.cat === 'stay' ? 120 : 60);
    if (normById.has(p.id)) {
      const np = normById.get(p.id);
      return { ...np, baseStayMin, stayMin: baseStayMin, stayDeltaMin: 0 };
    }
    const s = poiScoreMap.get(p.id);
    return {
      ...p,
      ytHits: s.ytHits,
      recentYtHits: s.recentYtHits,
      webHits: s.webHits,
      buzzScore: 70,
      weight: 1.0,
      tier: '樞紐起迄',
      baseStayMin,
      stayMin: baseStayMin,
      stayDeltaMin: 0
    };
  });

  // 2. Dynamically redistribute each day's sightseeing time budget based on latest buzz weight
  const DAY_START_MINS = { 1: 9 * 60 + 30, 2: 8 * 60 + 30, 3: 8 * 60 + 15, 4: 9 * 60 };
  const FIXED_STAY_IDS = new Set(['d1-1', 'd1-8', 'd2-5', 'd4-5']); // Airport pickup/dropoff & evening hotel/dinner blocks

  for (const day of [1, 2, 3, 4]) {
    const dayStops = weightedPois.filter(p => p.day === day);
    const adjustable = dayStops.filter(p => !FIXED_STAY_IDS.has(p.id));
    if (adjustable.length >= 2) {
      const totalBudget = adjustable.reduce((sum, p) => sum + p.baseStayMin, 0);
      const rawAlloc = adjustable.map(p => p.baseStayMin * p.weight);
      const rawSum = rawAlloc.reduce((a, b) => a + b, 0);

      // Proportional scaling + safe clamp + 5-min rounding
      let allocated = adjustable.map((p, i) => {
        const minS = Math.max(20, round5(p.baseStayMin * 0.78));
        const maxS = Math.min(180, round5(p.baseStayMin * 1.32));
        const target = (rawAlloc[i] / rawSum) * totalBudget;
        return Math.max(minS, Math.min(maxS, round5(target)));
      });

      // Re-balance residual difference onto highest/lowest weight stops within clamp so daily total stays exact
      let diff = totalBudget - allocated.reduce((a, b) => a + b, 0);
      let guard = 0;
      while (Math.abs(diff) >= 5 && guard++ < 20) {
        const step = diff > 0 ? 5 : -5;
        const order = adjustable
          .map((p, i) => ({ i, w: p.weight }))
          .sort((a, b) => (diff > 0 ? b.w - a.w : a.w - b.w));
        let moved = false;
        for (const { i } of order) {
          const p = adjustable[i];
          const minS = Math.max(20, round5(p.baseStayMin * 0.78));
          const maxS = Math.min(180, round5(p.baseStayMin * 1.32));
          if (allocated[i] + step >= minS && allocated[i] + step <= maxS) {
            allocated[i] += step;
            diff -= step;
            moved = true;
            break;
          }
        }
        if (!moved) break;
      }

      adjustable.forEach((p, i) => {
        p.stayMin = allocated[i];
        p.stayDeltaMin = p.stayMin - p.baseStayMin;
        p.stay = `${p.stayMin} 分鐘`;
      });
    }

    // Recompute exact sequential time windows using real OSRM driving legs
    let clock = DAY_START_MINS[day];
    dayStops.forEach((p, idx) => {
      if (idx > 0 && p.legMin > 0) {
        clock += p.legMin;
      }
      const startStr = fmtClock(clock);
      if (FIXED_STAY_IDS.has(p.id)) {
        // Preserve semantic stay labels for evening/airport anchors while aligning arrival clock
        const dur = p.id === 'd1-1' ? 45 : (p.id === 'd4-5' ? 85 : 180);
        clock += dur;
        p.time = `${startStr} - ${fmtClock(clock)}`;
      } else {
        clock += p.stayMin;
        p.time = `${startStr} - ${fmtClock(clock)}`;
      }
    });
  }

  // 3. Score and auto-rank Food, Shop, Specialties, and Souvenirs
  function scoreAndRank(list) {
    const m = new Map();
    for (const item of list) m.set(item.id, scoreItem(item, videos, webGuides, lastUpdated));
    const normed = normalizeScores(list, m, 52, 99, 0.85, 1.25);
    normed.sort((a, b) => (b.buzzScore - a.buzzScore) || (b.ytHits - a.ytHits));
    return normed.map((it, idx) => ({ ...it, buzzRank: idx + 1 }));
  }

  const rankedFood = scoreAndRank(foodSpots);
  const rankedShop = scoreAndRank(shopSpots);
  const rankedSpec = scoreAndRank(specialties);
  const rankedSouv = scoreAndRank(souvenirs);

  // 4. Compare against previous snapshot if present (to track day-over-day buzz delta)
  const snapshotPath = path.join(dataDir, 'itinerary_weights.json');
  let prevMap = new Map();
  if (fs.existsSync(snapshotPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
      if (Array.isArray(prev.pois)) {
        prev.pois.forEach(p => prevMap.set(p.id, p.buzzScore));
      }
    } catch (e) {}
  }

  weightedPois.forEach(p => {
    const prevScore = prevMap.get(p.id);
    p.scoreDelta = typeof prevScore === 'number' ? (p.buzzScore - prevScore) : 0;
  });

  const topBoosted = [...weightedPois]
    .filter(p => !FIXED_STAY_IDS.has(p.id))
    .sort((a, b) => (b.stayDeltaMin - a.stayDeltaMin) || (b.buzzScore - a.buzzScore))
    .slice(0, 4)
    .map(p => ({
      id: p.id,
      day: p.day,
      name: p.name,
      area: p.area,
      buzzScore: p.buzzScore,
      weight: p.weight,
      stayMin: p.stayMin,
      stayDeltaMin: p.stayDeltaMin,
      lat: p.lat,
      lng: p.lng
    }));

  const buzzMeta = {
    updatedAt: lastUpdated,
    ytCount: videos.length,
    webCount: webGuides.length,
    topBoosted,
    topFood: { id: rankedFood[0].id, name: rankedFood[0].name, buzzScore: rankedFood[0].buzzScore },
    topShop: { id: rankedShop[0].id, name: rankedShop[0].name, buzzScore: rankedShop[0].buzzScore },
    topSpecialty: { id: rankedSpec[0].id, name: rankedSpec[0].name, buzzScore: rankedSpec[0].buzzScore },
    topSouvenir: { id: rankedSouv[0].id, name: rankedSouv[0].name, buzzScore: rankedSouv[0].buzzScore }
  };

  // Persist snapshot for git history & transparency
  const snapshot = {
    ...buzzMeta,
    pois: weightedPois.map(p => ({
      id: p.id, day: p.day, seq: p.seq, name: p.name, area: p.area,
      ytHits: p.ytHits, recentYtHits: p.recentYtHits, webHits: p.webHits,
      buzzScore: p.buzzScore, scoreDelta: p.scoreDelta, weight: p.weight, tier: p.tier,
      baseStayMin: p.baseStayMin, stayMin: p.stayMin, stayDeltaMin: p.stayDeltaMin, time: p.time
    })),
    foodRanking: rankedFood.map(f => ({ rank: f.buzzRank, id: f.id, name: f.name, buzzScore: f.buzzScore, ytHits: f.ytHits, webHits: f.webHits })),
    shopRanking: rankedShop.map(s => ({ rank: s.buzzRank, id: s.id, name: s.name, buzzScore: s.buzzScore, ytHits: s.ytHits, webHits: s.webHits })),
    specialtyRanking: rankedSpec.map(s => ({ rank: s.buzzRank, id: s.id, name: s.name, buzzScore: s.buzzScore, ytHits: s.ytHits, webHits: s.webHits })),
    souvenirRanking: rankedSouv.map(s => ({ rank: s.buzzRank, id: s.id, name: s.name, buzzScore: s.buzzScore, ytHits: s.ytHits, webHits: s.webHits }))
  };
  fs.writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');

  return {
    pois: weightedPois,
    foodSpots: rankedFood,
    shopSpots: rankedShop,
    specialties: rankedSpec,
    souvenirs: rankedSouv,
    buzzMeta
  };
}

module.exports = { computeDynamicWeights };
