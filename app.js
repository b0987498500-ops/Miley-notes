/**
 * 麥麥筆記 互動前端應用程式
 * (精裝立體翻書模式 + 大字清晰版 + 完美遮蔽背誦系統 + 高清插圖燈箱 v1.2.0)
 */

const STAGE_META = {
  review: {
    name: "複習 · 二模筆記本",
    shortName: "二模複習筆記本",
    volume: "第 1～4 冊",
    emoji: "📗",
    icon: "fa-compass",
    indicatorHtml: "<b>📗 二模 複習筆記本（第 1～4 冊 第二次模擬考）</b>",
    prefix: "【第 1～4 冊 二模複習】",
    emptyTitle: "📗 第 1～4 冊 二模複習筆記本"
  },
  review3: {
    name: "複習 · 三模筆記本",
    shortName: "三模複習筆記本",
    volume: "第 1～5 冊",
    emoji: "📕",
    icon: "fa-fire",
    indicatorHtml: "<b>📕 三模 複習筆記本（第 1～5 冊 第三次模擬考）</b>",
    prefix: "【第 1～5 冊 三模複習】",
    emptyTitle: "📕 第 1～5 冊 三模複習筆記本"
  },
  progress: {
    name: "進度筆記本",
    shortName: "進度筆記本",
    volume: "第 5～6 冊",
    emoji: "📘",
    icon: "fa-rocket",
    indicatorHtml: "<b>📘 進度筆記本（第 5～6 冊 國三學期進度）</b>",
    prefix: "【第 5～6 冊 進度筆記】",
    emptyTitle: "📘 第 5～6 冊 進度筆記本"
  }
};

function isValidStage(stage) {
  return stage === "review" || stage === "review3" || stage === "progress";
}

function getStageMeta(stage) {
  return STAGE_META[stage] || STAGE_META.review;
}

let currentStage = "review"; // "review" (二模 1~4冊)、"review3" (三模 1~5冊) 或 "progress" (進度 5~6冊)
let currentSubject = "all";
let currentSearch = "";
let currentPage = 0; // 當前正在閱讀的頁碼 (0-indexed)
let currentViewMode = "book"; // "book" (預設精裝翻書) 或 "list" (長頁清單)
let flipDirection = "next"; // "next" 或 "prev" 驅動翻頁動效方向
let shouldAnimatePageFlip = false; // 僅在實際翻頁時觸發翻頁動效，避免同步／重繪時閃爍

// 觸控滑動翻頁紀錄
let touchStartX = 0;
let touchStartY = 0;

// 預設字體縮放：1.0 (對應 html 根字級 23px，大字清晰護眼)
let currentFontScale = 1.0;
try {
  const urlParams = new URLSearchParams(window.location.search);
  const qScale = parseFloat(urlParams.get("fontScale"));
  if (!isNaN(qScale) && qScale >= 0.8 && qScale <= 2.2) {
    currentFontScale = qScale;
  } else {
    const savedScale = parseFloat(localStorage.getItem("maimai_notes_font_scale"));
    if (!isNaN(savedScale) && savedScale >= 0.8 && savedScale <= 2.2) {
      currentFontScale = savedScale;
    }
  }

  // 讀取 URL 參數 stage=review、stage=review3 或 stage=progress
  const qStage = urlParams.get("stage");
  if (isValidStage(qStage)) {
    currentStage = qStage;
  } else {
    const savedStage = localStorage.getItem("maimai_notes_stage");
    if (isValidStage(savedStage)) {
      currentStage = savedStage;
    }
  }
} catch (e) {}


// ========================================================
// 🚪 麥麥筆記自訂手帳資料庫與【錯題傳送門】跨站同步系統
// ========================================================

function parseQuestionStemToQuiz(rawStem, rawAns, rawExp) {
  if (!rawStem) return null;
  const stemStr = String(rawStem).trim();
  const ansStr = String(rawAns || "").trim();
  const expStr = String(rawExp || "").trim();
  const optRegex = /(?:^|\n)\s*[○●]?\s*\(([A-D])\)\s*([^\n]+)/g;
  const matches = [...stemStr.matchAll(optRegex)];
  if (matches.length < 2) return null;

  const questionText = stemStr.slice(0, matches[0].index).trim();
  if (!questionText) return null;

  const ansMatch = ansStr.match(/\(?([A-D])\)?/);
  const ansLetter = ansMatch ? ansMatch[1] : "";
  const options = matches.map(m => {
    const prefix = m[1];
    const optText = m[2].trim();
    const isCorrect = (prefix === ansLetter) || (ansStr && optText && ansStr.includes(optText));
    return {
      prefix,
      text: optText,
      correct: isCorrect,
      explanation: isCorrect
        ? (expStr || "此選項符合課內歷史／學科核心觀念。")
        : `此選項非正確答案（正解為 ${ansLetter ? "(" + ansLetter + ")" : ansStr}）。`
    };
  });

  if (!options.some(o => o.correct)) return null;
  return [{ question: questionText, options }];
}

function findOriginalWrongBookQuestion(note) {
  try {
    let bestVer = -1;
    let bestRaw = null;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("miley_wrong_questions_v")) {
        const ver = parseInt(k.replace("miley_wrong_questions_v", ""), 10);
        if (!isNaN(ver) && ver > bestVer) {
          bestVer = ver;
          bestRaw = localStorage.getItem(k);
        }
      }
    }
    if (!bestRaw) return null;
    const list = JSON.parse(bestRaw);
    if (!Array.isArray(list)) return null;

    let match = null;
    if (note.sourceQuestionId) {
      match = list.find(q => q && q.id === note.sourceQuestionId);
    }
    if (!match && note.concept) {
      match = list.find(q => q && q.concept && (q.concept === note.concept || q.concept.includes(note.title) || (note.title && note.title.includes(q.concept))));
    }
    if (!match) return null;
    return parseQuestionStemToQuiz(match.stem || match.question, match.answer, match.explanation || match.solution || match.mistakeNote);
  } catch (e) {
    return null;
  }
}

function findRelatedCurriculumQuiz(note) {
  const baseList = (typeof NOTES_DATA !== "undefined" && Array.isArray(NOTES_DATA)) ? NOTES_DATA : [];
  if (baseList.length === 0) return null;

  const targetText = `${note.title || ""} ${note.unit || ""} ${note.concept || ""} ${(note.coreConcepts || []).join(" ")}`;
  // 抽取 2 字以上中文或英文關鍵詞做課內關聯比對
  const tokens = (targetText.match(/[\u4e00-\u9fa5]{2,}|[A-Za-z]{3,}/g) || [])
    .filter(t => !["社會", "歷史", "地理", "公民", "自然", "數學", "英文", "國文", "筆記", "重點", "速記", "傳送門", "錯題", "主要", "說明", "下列", "何者", "正確", "錯誤"].includes(t));

  let bestNote = null;
  let bestScore = 0;
  for (const candidate of baseList) {
    if (!candidate || !Array.isArray(candidate.quiz) || candidate.quiz.length === 0) continue;
    if (note.subject && candidate.subject !== note.subject) continue;
    const candText = `${candidate.title || ""} ${candidate.unit || ""} ${candidate.concept || ""}`;
    let score = 0;
    for (const tk of tokens) {
      if (candText.includes(tk)) score += tk.length;
    }
    if (score > bestScore) {
      bestScore = score;
      bestNote = candidate;
    }
  }
  return (bestNote && bestScore >= 2) ? [bestNote.quiz[0]] : null;
}

function stripQuizMarkup(str) {
  return String(str || "")
    .replace(/<br\s*\/?>/gi, "；")
    .replace(/<[^>]+>/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\$+/g, "")
    .replace(/\\neq/g, "≠")
    .replace(/\\times/g, "×")
    .replace(/\\div/g, "÷")
    .replace(/\\sqrt\{([^}]+)\}/g, "√$1")
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "($1)/($2)")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function hashStringForQuiz(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const QUIZ_CONTRAST_PAIRS = [
  ["毒性高", "毒性低"], ["毒性低", "毒性高"],
  ["肝臟", "腎臟"], ["腎臟", "肝臟"],
  ["氨", "尿素"], ["尿素", "氨"],
  ["左心室", "右心室"], ["右心室", "左心室"],
  ["左心房", "右心房"], ["右心房", "左心房"],
  ["動脈", "靜脈"], ["靜脈", "動脈"],
  ["充氧血", "缺氧血"], ["缺氧血", "充氧血"],
  ["吸氣", "呼氣"], ["呼氣", "吸氣"],
  ["收縮", "舒張"], ["舒張", "收縮"],
  ["上升", "下降"], ["下降", "上升"],
  ["增加", "減少"], ["減少", "增加"],
  ["擴大", "縮小"], ["縮小", "擴大"],
  ["變大", "變小"], ["變小", "變大"],
  ["變高", "變低"], ["變低", "變高"],
  ["光合作用", "呼吸作用"], ["呼吸作用", "光合作用"],
  ["葉綠體", "粒線體"], ["粒線體", "葉綠體"],
  ["木質部", "韌皮部"], ["韌皮部", "木質部"],
  ["由下往上", "由上往下"], ["由上往下", "由下往上"],
  ["主動運輸", "擴散作用"], ["擴散作用", "主動運輸"],
  ["無性生殖", "有性生殖"], ["有性生殖", "無性生殖"],
  ["減數分裂", "細胞分裂"], ["細胞分裂", "減數分裂"],
  ["顯性", "隱性"], ["隱性", "顯性"],
  ["向光性", "背地性"], ["背地性", "向光性"],
  ["酸性", "鹼性"], ["鹼性", "酸性"],
  ["氧化", "還原"], ["還原", "氧化"],
  ["正比", "反比"], ["反比", "正比"],
  ["吸熱", "放熱"], ["放熱", "吸熱"],
  ["物理變化", "化學變化"], ["化學變化", "物理變化"],
  ["排出體外", "送回心臟"],
  ["高", "低"], ["低", "高"],
  ["大", "小"], ["小", "大"],
  ["多", "少"], ["少", "多"],
  ["快", "慢"], ["慢", "快"],
  ["強", "弱"], ["弱", "強"],
  ["需要", "不需要"], ["不需要", "需要"],
  ["必須", "不必"], ["不會", "會"], ["不能", "可以"],
  ["沒有", "具有"], ["無法", "可以"],
  ["neq", "="], ["≠", "="], ["=", "≠"]
];

const EXAM_TOPIC_BANK = [
  {
    keywords: ["小腸", "絨毛", "吸收", "乳糜管", "微血管", "甘油", "脂肪酸", "胺基酸"],
    subject: "science",
    questions: [
      {
        question: "人體小腸內壁有許多絨毛，關於絨毛內「微血管」與「乳糜管」吸收養分的路徑，下列敘述何者正確？",
        options: [
          { prefix: "A", text: "葡萄糖與胺基酸由絨毛內的微血管吸收，脂肪酸與甘油則主要由乳糜管吸收", correct: true, explanation: "水溶性養分（葡萄糖、胺基酸、水、礦物質）進入微血管；脂溶性養分（脂肪酸、甘油）則進入乳糜管（淋巴系統）。" },
          { prefix: "B", text: "脂肪酸與甘油由絨毛內的微血管吸收後，直接經肝門靜脈送往肝臟", correct: false, explanation: "脂肪酸與甘油是脂溶性養分，由「乳糜管」吸收，不經微血管與肝門靜脈。" },
          { prefix: "C", text: "所有消化後的小分子養分皆先進入乳糜管，最後才匯入心臟", correct: false, explanation: "只有脂溶性養分進入乳糜管；葡萄糖與胺基酸等水溶性養分是進入微血管。" },
          { prefix: "D", text: "大腸絨毛比小腸更發達，是人體吸收葡萄糖與胺基酸的主要場所", correct: false, explanation: "大腸沒有絨毛，且主要負責吸收水分；「小腸」才是消化與吸收養分的主要場所。" }
        ]
      },
      {
        question: "若小腸絨毛受損導致表面積大幅減少，最可能直接影響人體的哪一項生理功能？",
        options: [
          { prefix: "A", text: "大幅降低小腸吸收葡萄糖、胺基酸與脂肪酸等養分的效率", correct: true, explanation: "小腸內壁的皺褶與絨毛能大幅增加吸收表面積，受損會直接降低養分吸收效率。" },
          { prefix: "B", text: "使肝臟無法分泌膽汁來乳化脂質", correct: false, explanation: "膽汁由肝臟分泌，不受小腸絨毛表面積減少的直接製造影響。" },
          { prefix: "C", text: "使胃液失去分解澱粉的能力", correct: false, explanation: "胃液主要分解蛋白質，本來就不含分解澱粉的酵素。" },
          { prefix: "D", text: "導致大腸無法排出體內多餘的尿素", correct: false, explanation: "尿素主要由腎臟過濾形成尿液排出，並非大腸負責。" }
        ]
      }
    ]
  },
  {
    keywords: ["胃液", "脂質", "蛋白質", "唾液", "膽汁", "胰液", "消化", "酵素"],
    subject: "science",
    questions: [
      {
        question: "關於人體消化液與其作用對象的配對，下列何者符合國中生物課內觀念？",
        options: [
          { prefix: "A", text: "胃液中的酵素可分解蛋白質；脂質則到小腸才開始被分解", correct: true, explanation: "澱粉在口腔由唾液開始分解，蛋白質在胃由胃液開始分解，脂質到小腸才開始被膽汁乳化並由胰液、腸液分解。" },
          { prefix: "B", text: "膽汁含有強效分解酵素，能直接將脂質分解成甘油與脂肪酸", correct: false, explanation: "膽汁「不含消化酵素」，只能將大脂質球乳化成小脂質滴。" },
          { prefix: "C", text: "唾液中的澱粉酶進入強酸的胃後，仍能持續高效地分解澱粉", correct: false, explanation: "唾液澱粉酶適合中性環境，進入強酸性的胃中會失去活性。" },
          { prefix: "D", text: "胰液只含有分解蛋白質的酵素，無法協助分解澱粉與脂質", correct: false, explanation: "胰液是全能消化液，含有分解澱粉、蛋白質與脂質的酵素。" }
        ]
      }
    ]
  },
  {
    keywords: ["含氮廢物", "氨", "尿素", "尿酸", "肝臟", "腎臟", "排泄", "尿液"],
    subject: "science",
    questions: [
      {
        question: "人體細胞代謝蛋白質會產生含氮廢物，關於體內處理與排除此廢物的敘述，下列何者正確？",
        options: [
          { prefix: "A", text: "肝臟能將毒性較高的氨轉變為毒性較低的尿素，再由腎臟過濾形成尿液排出", correct: true, explanation: "肝臟負責解毒（氨 → 尿素），腎臟負責過濾血液中的尿素形成尿液排出。" },
          { prefix: "B", text: "腎臟將氨轉變為尿素後，直接由大腸隨糞便排出體外", correct: false, explanation: "將氨轉為尿素的是「肝臟」；排遺（糞便）不屬於排除細胞代謝含氮廢物的排泄作用。" },
          { prefix: "C", text: "血液流經腎臟後，腎靜脈中的尿素濃度會比腎動脈高", correct: false, explanation: "尿素在腎臟被過濾排出，因此腎靜脈中的尿素含量會比腎動脈「低」。" },
          { prefix: "D", text: "人體排出含氮廢物的主要形式為尿酸，毒性比氨更高", correct: false, explanation: "哺乳類（人類）主要排出「尿素」（鳥類與昆蟲為尿酸），且尿素與尿酸毒性都比氨低。" }
        ]
      }
    ]
  },
  {
    keywords: ["肺泡", "氣體交換", "呼吸運動", "橫膈", "肋骨", "吸氣", "呼氣", "擴散"],
    subject: "science",
    questions: [
      {
        question: "當人體進行「吸氣」動作時，胸腔內的變化與肺泡氣體交換方式，下列何者正確？",
        options: [
          { prefix: "A", text: "橫膈收縮下降、肋骨上舉，胸腔體積變大，氣體以擴散作用進出肺泡", correct: true, explanation: "吸氣時橫膈下降、肋骨上舉，胸腔擴大導致肺內壓力小於外界氣壓；肺泡與微血管間靠擴散作用交換氣體。" },
          { prefix: "B", text: "橫膈舒張上升、肋骨下降，使胸腔壓力變大而將空氣吸入肺中", correct: false, explanation: "橫膈舒張上升、肋骨下降是「呼氣」時的變化，會使胸腔體積變小、壓力變大。" },
          { prefix: "C", text: "肺泡內的氧氣必須消耗能量，以主動運輸進入微血管", correct: false, explanation: "氧氣與二氧化碳進出肺泡是利用濃度差異進行「擴散作用」，不需消耗細胞能量。" },
          { prefix: "D", text: "肺部本身具有肌肉，能自行收縮與舒張完成吸氣與呼氣", correct: false, explanation: "肺臟沒有肌肉，呼吸運動是靠橫膈與肋骨間的肌肉（肋間肌）改變胸腔體積。" }
        ]
      }
    ]
  },
  {
    keywords: ["心臟", "左心室", "右心室", "動脈", "靜脈", "充氧血", "缺氧血", "瓣膜", "循環"],
    subject: "science",
    questions: [
      {
        question: "關於人體體循環與肺循環的血液流動方向與性質，下列敘述何者正確？",
        options: [
          { prefix: "A", text: "左心室收縮將充氧血打入主動脈，送往全身組織細胞", correct: true, explanation: "體循環起點為左心室，肌肉最厚，將充氧血經主動脈送至全身。" },
          { prefix: "B", text: "肺動脈內流動的是充氧血，負責將氧氣送回左心房", correct: false, explanation: "肺動脈將右心室的「缺氧血」送往肺部進行氣體交換；肺靜脈才流著充氧血回左心房。" },
          { prefix: "C", text: "靜脈血壓最大且管壁最厚，內有瓣膜防止血液逆流", correct: false, explanation: "血壓最大、管壁最厚的是「動脈」；靜脈管壁較薄、血壓較低，且內有瓣膜防止逆流。" },
          { prefix: "D", text: "心房與心室之間沒有瓣膜，血液可雙向自由流動", correct: false, explanation: "心房與心室之間、心室與動脈之間皆有瓣膜，確保血液單向流動不逆流。" }
        ]
      }
    ]
  },
  {
    keywords: ["木質部", "韌皮部", "維管束", "蒸散作用", "氣孔", "保衛細胞", "水分", "養分"],
    subject: "science",
    questions: [
      {
        question: "關於植物維管束內的「木質部」與「韌皮部」，下列敘述何者正確？",
        options: [
          { prefix: "A", text: "木質部負責由下往上運輸水分與礦物質，主要動力來自葉片的蒸散作用", correct: true, explanation: "木質部單向由根部往上運輸水與礦物質，蒸散作用產生的拉力是主要上升動力。" },
          { prefix: "B", text: "韌皮部只能由上往下運輸養分，無法將養分向上送到花或果實", correct: false, explanation: "韌皮部運輸光合作用產生的養分可「雙向運輸」（往上或往下送到需要處）。" },
          { prefix: "C", text: "雙子葉植物莖的維管束中，木質部排列在外側，韌皮部在內側", correct: false, explanation: "木質部在「內側」，韌皮部在「外側」，中間有形成層。" },
          { prefix: "D", text: "植物在夜晚氣孔完全打開時，蒸散作用最旺盛", correct: false, explanation: "多數植物白天光照下氣孔打開、蒸散作用最旺盛；夜晚多關閉以減少水分散失。" }
        ]
      }
    ]
  },
  {
    keywords: ["光合作用", "葉綠體", "粒線體", "葡萄糖", "氧氣", "二氧化碳"],
    subject: "science",
    questions: [
      {
        question: "關於植物細胞進行「光合作用」與「呼吸作用」的比較，下列敘述何者正確？",
        options: [
          { prefix: "A", text: "植物在白天同時進行光合作用與呼吸作用，夜晚則主要進行呼吸作用", correct: true, explanation: "所有活細胞日夜都必須進行呼吸作用產生能量；光合作用則需要光照才能進行。" },
          { prefix: "B", text: "光合作用在粒線體進行，會消耗氧氣並釋放二氧化碳", correct: false, explanation: "光合作用在「葉綠體」進行，吸收二氧化碳與水並釋放氧氣。" },
          { prefix: "C", text: "植物只進行光合作用，不需要進行呼吸作用", correct: false, explanation: "植物細胞也是活細胞，全天候都需進行呼吸作用分解養分產生能量。" },
          { prefix: "D", text: "呼吸作用只在夜晚進行，白天會完全停止", correct: false, explanation: "呼吸作用不分晝夜，24 小時持續在粒線體進行。" }
        ]
      }
    ]
  },
  {
    keywords: ["神經", "反射", "脊髓", "腦幹", "大腦", "小腦", "受器", "動器"],
    subject: "science",
    questions: [
      {
        question: "手不小心碰到熱湯鍋立刻縮回，但同時也感覺到燙痛。關於此反應的神經傳導中樞，下列敘述何者正確？",
        options: [
          { prefix: "A", text: "「立刻縮手」由脊髓控制，「感覺燙痛」則由大腦產生感覺", correct: true, explanation: "手腳的反射動作由脊髓控制以爭取時間；痛覺等意識感覺則需傳到大腦才能察覺。" },
          { prefix: "B", text: "「立刻縮手」與「感覺燙痛」皆由大腦直接控制，與脊髓無關", correct: false, explanation: "縮手反射中樞為「脊髓」，不經過大腦即可快速反應。" },
          { prefix: "C", text: "眨眼、唾液分泌等反射動作的中樞皆位於小腦", correct: false, explanation: "頭部反射（如眨眼、吞嚥、瞳孔縮放）及呼吸心跳中樞位於「腦幹」，小腦負責平衡協調。" },
          { prefix: "D", text: "神經傳導方向是從動器經運動神經傳至中樞，再傳到受器", correct: false, explanation: "正確順序為：受器 → 感覺神經 → 中樞神經 → 運動神經 → 動器。" }
        ]
      }
    ]
  },
  {
    keywords: ["內分泌", "激素", "胰島素", "升糖素", "腎上腺素", "血糖", "甲狀腺"],
    subject: "science",
    questions: [
      {
        question: "人體進食後血糖濃度升高，以及遇到緊急狀況時血糖急速上升，分別主要與哪兩種激素有關？",
        options: [
          { prefix: "A", text: "進食後由胰島素降低血糖；緊急狀況時由腎上腺素快速升高血糖", correct: true, explanation: "胰島素促進細胞吸收葡萄糖與肝糖合成以降低血糖；腎上腺素在緊張時促使肝糖分解使血糖快速升高。" },
          { prefix: "B", text: "進食後由升糖素降低血糖；緊急狀況時由胰島素升高血糖", correct: false, explanation: "剛好相反！胰島素才是降血糖，升糖素是升血糖。" },
          { prefix: "C", text: "激素是透過專屬導管直接輸送到目標器官作用", correct: false, explanation: "內分泌腺沒有導管，激素是分泌後進入「血液」循環運送到目標器官。" },
          { prefix: "D", text: "甲狀腺素分泌過多會導致血糖過低與昏迷", correct: false, explanation: "甲狀腺素主要調節細胞代謝速率，與血糖急速調控的機制不同。" }
        ]
      }
    ]
  },
  {
    keywords: ["細胞分裂", "減數分裂", "染色體", "配子", "精細胞", "卵細胞", "體細胞"],
    subject: "science",
    questions: [
      {
        question: "已知某生物體細胞內有 24 條染色體，關於其進行「細胞分裂」與「減數分裂」的比較，下列何者正確？",
        options: [
          { prefix: "A", text: "減數分裂過程中染色體複製 1 次、分裂 2 次，產生的子細胞各有 12 條染色體", correct: true, explanation: "減數分裂複製 1 次、分裂 2 次，產生 4 個子細胞，染色體數目減半（24 ÷ 2 = 12 條）。" },
          { prefix: "B", text: "細胞分裂產生 4 個子細胞，且每個子細胞染色體數目減半為 12 條", correct: false, explanation: "細胞分裂複製 1 次、分裂 1 次，產生 2 個子細胞，染色體數目維持不變（24 條）。" },
          { prefix: "C", text: "減數分裂過程中染色體複製 2 次、分裂 2 次，因此子細胞染色體數目不變", correct: false, explanation: "減數分裂染色體只複製「1 次」，卻分裂 2 次，所以染色體數目減半。" },
          { prefix: "D", text: "皮膚受傷癒合主要是靠減數分裂來補充新的表皮細胞", correct: false, explanation: "生長與修補傷口是靠「細胞分裂」，減數分裂僅用於產生配子（精子、卵）。" }
        ]
      }
    ]
  },
  {
    keywords: ["史前文化", "長濱文化", "圓山", "卑南", "十三行", "大坌坑", "舊石器", "新石器"],
    subject: "social",
    questions: [
      {
        question: "考古學家在臺灣某遺址中發現了「煉鐵作坊遺跡」與「中國漢代銅錢、瑪瑙珠」等海外貿易物品。請問此遺址最可能屬於下列哪一個史前文化？",
        options: [
          { prefix: "A", text: "臺東長濱文化（舊石器時代）", correct: false, explanation: "長濱文化為舊石器時代，以打製石器、採集漁獵與已知用火為特徵，尚未出現煉鐵與農業。" },
          { prefix: "B", text: "新北八里十三行文化（金屬器時代）", correct: true, explanation: "十三行文化屬於金屬器時代，已具備煉鐵技術，並發現大量海外貿易品（如中國銅錢、玻璃器等）。" },
          { prefix: "C", text: "臺北圓山文化（新石器時代）", correct: false, explanation: "圓山文化屬於新石器時代，著名特徵為貝塚與磨製石器、陶器，尚無煉鐵技術。" },
          { prefix: "D", text: "臺東卑南文化（新石器時代）", correct: false, explanation: "卑南文化屬於新石器時代，以大量石板棺與玉器陪葬聞名，非金屬器煉鐵文化。" }
        ]
      }
    ]
  },
  {
    keywords: ["荷蘭", "西班牙", "王田", "熱蘭遮城", "新港文書", "聖薩爾瓦多", "紅毛城", "大航海"],
    subject: "social",
    questions: [
      {
        question: "17 世紀大航海時代，荷蘭與西班牙曾先後佔領臺灣南北兩地。關於兩者在臺統治與建設的比較，下列敘述何者正確？",
        options: [
          { prefix: "A", text: "荷蘭人佔領北臺灣建立聖薩爾瓦多城，並招募漢人耕作王田", correct: false, explanation: "佔領北臺灣（雞籠、淡水）建聖薩爾瓦多城與聖多明哥城的是「西班牙」，荷蘭人在南臺灣。" },
          { prefix: "B", text: "荷蘭人以大員為據點推行「王田制度」，並利用羅馬拼音教導原住民書寫「新港文書」", correct: true, explanation: "荷蘭東印度公司佔領南臺灣，招募漢人耕作王田，並以新港文（羅馬拼音）傳教與簽訂契約。" },
          { prefix: "C", text: "西班牙在 1642 年擊敗荷蘭，統一控制臺灣南北兩地的貿易", correct: false, explanation: "剛好相反！是「荷蘭」在 1642 年北上擊敗西班牙，將西班牙人逐出臺灣。" },
          { prefix: "D", text: "荷蘭人只在臺灣傳播天主教，完全未從事蔗糖與鹿皮貿易", correct: false, explanation: "荷蘭人主要信仰基督新教，且在臺灣大量出口蔗糖與鹿皮，貿易利益極大。" }
        ]
      }
    ]
  },
  {
    keywords: ["鄭成功", "鄭氏", "陳永華", "屯田", "施琅", "清領前期", "渡臺禁令", "劃界封山"],
    subject: "social",
    questions: [
      {
        question: "清領前期（1683～1860 年）清廷對臺灣採取「消極治臺」政策，頒布渡臺禁令與劃界封山。當時促使清廷決定「留臺不棄」的關鍵人物與事件為何？",
        options: [
          { prefix: "A", text: "陳永華上書建議設立「全臺首學」與屯田制度", correct: false, explanation: "陳永華是鄭氏時期（鄭經）的重要輔政大臣，非清廷官員。" },
          { prefix: "B", text: "施琅在澎湖擊敗鄭克塽後，上《臺灣棄留疏》強調臺灣戰略地位重要", correct: true, explanation: "1683 年施琅攻臺後上《臺灣棄留疏》，康熙皇帝採納其議，於 1684 年將臺灣納入清朝版圖設臺灣府。" },
          { prefix: "C", text: "沈葆楨因牡丹社事件來臺，建議清廷廢除渡臺禁令並設臺北府", correct: false, explanation: "沈葆楨來臺已是「清領後期」（1874 年牡丹社事件後），非清領前期。" },
          { prefix: "D", text: "劉銘傳在中法戰爭後奏請臺灣建省並興建基隆至新竹鐵路", correct: false, explanation: "劉銘傳同樣屬於「清領後期」積極建設時期。" }
        ]
      }
    ]
  },
  {
    keywords: ["開港通商", "安平", "打狗", "茶葉", "樟腦", "沈葆楨", "劉銘傳", "牡丹社"],
    subject: "social",
    questions: [
      {
        question: "1860 年臺灣開港通商後，經濟與政治重心逐漸由南部轉移至北部。造成此一「經濟重心北移」現象的最主要原因為何？",
        options: [
          { prefix: "A", text: "北部山區丘陵盛產當時外銷大宗的「茶葉」與「樟腦」", correct: true, explanation: "開港後三大出口商品為茶葉、樟腦、蔗糖，其中茶葉與樟腦主要產於北部丘陵，帶動大稻埕與淡水崛起。" },
          { prefix: "B", text: "南部安平與打狗並未列為通商口岸，外商無法進入南部貿易", correct: false, explanation: "南部安平、打狗與北部淡水、雞籠皆為當時開放的四大通商口岸。" },
          { prefix: "C", text: "清廷因八堡圳淤積嚴重，下令禁止南部種植稻米與蔗糖", correct: false, explanation: "蔗糖依然是南部重要的出口商品，北移主因是北部茶葉、樟腦出口價值大增。" },
          { prefix: "D", text: "劉銘傳興建的高雄至屏東鐵路帶動北部港口繁榮", correct: false, explanation: "劉銘傳興建的是「基隆至新竹」鐵路，且是在 1880 年代之後。" }
        ]
      }
    ]
  },
  {
    keywords: ["不平等條約", "南京條約", "馬關條約", "辛丑條約", "門戶洞開", "割讓臺灣"],
    subject: "social",
    questions: [
      {
        question: "晚清中國因對外戰爭接連失敗而簽訂多項不平等條約。下列關於各條約與其影響的配對，何者正確？",
        options: [
          { prefix: "A", text: "《南京條約》：日本強迫清廷割讓臺灣與澎湖", correct: false, explanation: "割讓臺灣與澎湖是甲午戰爭後的《馬關條約》；《南京條約》是鴉片戰爭後割讓香港島。" },
          { prefix: "B", text: "《馬關條約》：允許外國人在通商口岸設立工廠，並割讓臺灣、澎湖給日本", correct: true, explanation: "1895 年甲午戰敗簽訂《馬關條約》，影響最深遠的是割臺澎與允許外商在華設廠。" },
          { prefix: "C", text: "《辛丑條約》：因英法聯軍攻入北京而簽訂，開放淡水與安平通商", correct: false, explanation: "開放淡水與安平是英法聯軍後的《天津條約／北京條約》；《辛丑條約》是八國聯軍後簽訂。" },
          { prefix: "D", text: "《北京條約》：各國獲得「門戶開放」與北京駐兵權", correct: false, explanation: "允許外國軍隊駐守北京至山海關沿線的是八國聯軍後的《辛丑條約》。" }
        ]
      }
    ]
  },
  {
    keywords: ["南島語族", "復活節島", "馬達加斯加", "紐西蘭"],
    subject: "social",
    questions: [
      {
        question: "語言學與考古研究發現，東起復活節島、西至馬達加斯加、南至紐西蘭的原住民族，在基本詞彙與航海文化上與臺灣原住民族高度相似。此現象最能支持下列哪一項歷史推論？",
        options: [
          { prefix: "A", text: "臺灣是南島語族分布的最北端，且可能是南島語族向太平洋擴散的重要起點之一", correct: true, explanation: "語言多樣性最高處常為起源地，臺灣擁有最多南島語分支，是南島語族分布最北界與重要擴散中心。" },
          { prefix: "B", text: "南島語族是明清時期才由中國東南沿海渡海來臺的漢人移民分支", correct: false, explanation: "南島語族早已在史前時代居住於臺灣並向海洋擴散，與明清漢人移民屬不同語系。" },
          { prefix: "C", text: "臺灣原住民族在 17 世紀荷蘭統治後才學會使用獨木舟進行遠洋交流", correct: false, explanation: "南島語族在數千年前史前時代即具備高度發達的航海與造船能力。" },
          { prefix: "D", text: "南島語族的分布範圍主要集中在歐亞大陸內陸草原，屬於游牧民族", correct: false, explanation: "南島語族分布於太平洋與印度洋諸島嶼，為海洋民族而非內陸游牧民族。" }
        ]
      }
    ]
  },
  {
    keywords: ["三大民變", "朱一貴", "林爽文", "戴潮春", "分類械鬥", "義民廟"],
    subject: "social",
    questions: [
      {
        question: "清領前期臺灣社會流傳「三年一小反，五年一大亂」。若比較當時頻繁發生的「民變」與「分類械鬥」，下列敘述何者正確？",
        options: [
          { prefix: "A", text: "林爽文事件後清廷為嘉獎當地民眾協助平亂，將「諸羅」改名為「嘉義」", correct: true, explanation: "乾隆年間林爽文民變時諸羅城守城有功，清廷賜名「嘉義」以資嘉勉。" },
          { prefix: "B", text: "分類械鬥主要是漢人聯合原住民共同反抗清朝官府苛政的武裝起義", correct: false, explanation: "反抗清朝官府的是「民變」；「分類械鬥」則是民間不同祖籍（閩粵、漳泉）或族群間因土地水源利益產生的衝突。" },
          { prefix: "C", text: "朱一貴、林爽文、戴潮春三次民變中，以朱一貴事件歷時最久、波及範圍最廣", correct: false, explanation: "歷時最久的是「戴潮春事件」（1862～1865年）；規模最大的是林爽文事件。" },
          { prefix: "D", text: "各地建立的「義民廟」主要是為了紀念鄭成功驅逐荷蘭人的戰役", correct: false, explanation: "義民廟主要是為了祭祀在平定民變或分類械鬥中保衛鄉土而犧牲的義民。" }
        ]
      }
    ]
  },
  {
    keywords: ["無方針", "內地延長", "皇民化", "政治統治三階段"],
    subject: "social",
    questions: [
      {
        question: "日治時期臺灣總督府的統治政策曾歷經多次轉變。下列哪一項措施的推行，最主要是因應 1937 年中日戰爭爆發後，日本急需動員臺灣人力與物力投入戰場的背景？",
        options: [
          { prefix: "A", text: "推行改日本姓氏、說國語（日語）家庭與徵召臺籍志願兵的「皇民化運動」", correct: true, explanation: "1937 年中日戰爭爆發後進入皇民化時期，透過精神動員與同化政策讓臺灣人效忠天皇並投入戰事。" },
          { prefix: "B", text: "頒布《六三法》賦予總督集行政、立法、司法與軍事於一身的專制大權", correct: false, explanation: "《六三法》屬於日治初期（1896 年起）「無方針主義／特別統治時期」的制度。" },
          { prefix: "C", text: "推動「日臺共學」與任用首位文官總督田健治郎，主張臺人與日人一視同仁", correct: false, explanation: "此為 1919 年起「內地延長主義」時期的政策，背景是第一次世界大戰後民族自決思潮興起。" },
          { prefix: "D", text: "實施保甲制度與壯丁團，協助警察維持地方治安與戶口調查", correct: false, explanation: "保甲制度早於日治初期後藤新平時期即已建立。" }
        ]
      }
    ]
  },
  {
    keywords: ["工業日本", "農業臺灣", "工業臺灣", "農業南洋", "霧社事件"],
    subject: "social",
    questions: [
      {
        question: "1930 年代後期，日本為配合南進政策而調整臺灣經濟方針，從「工業日本、農業臺灣」轉為「工業臺灣、農業南洋」。下列哪一項建設最能反映此時期臺灣工業化的轉變？",
        options: [
          { prefix: "A", text: "興建日月潭水力發電廠，提供電力發展製鋁、化學與軍需工業", correct: true, explanation: "1934 年日月潭水力發電廠完工後，提供充沛電力使臺灣得以發展重化學與軍需工業，實現「工業臺灣」。" },
          { prefix: "B", text: "興建嘉南大圳並推廣蓬萊米，使臺灣成為日本最重要的米糖供應地", correct: false, explanation: "嘉南大圳與蓬萊米屬於 1920 年代「工業日本、農業臺灣」時期的農業建設。" },
          { prefix: "C", text: "設立高雄與楠梓加工出口區，吸引外資發展成衣與電子裝配業", correct: false, explanation: "加工出口區是「戰後」1960 年代中華民國政府出口導向時期的經濟政策。" },
          { prefix: "D", text: "進行土地與林野調查，建立專賣制度以增加總督府初期財政收入", correct: false, explanation: "土地調查與專賣制度屬於日治初期的基礎財政整備，並非 1930 年代南進工業化時期。" }
        ]
      }
    ]
  },
  {
    keywords: ["民主化", "美麗島", "解除戒嚴", "總統直選", "動員戡亂"],
    subject: "social",
    questions: [
      {
        question: "戰後臺灣歷經威權統治逐步走向民主化。若依歷史發展的因果與時間先後順序排列下列事件，何者完全正確？① 宣布解除戒嚴 ② 發生美麗島事件 ③ 首次總統直接民選 ④ 終止動員戡亂時期",
        options: [
          { prefix: "A", text: "② → ① → ④ → ③", correct: true, explanation: "1979 年美麗島事件 → 1987 年解除戒嚴 → 1991 年終止動員戡亂時期（推動國會全面改選）→ 1996 年首次總統直選。" },
          { prefix: "B", text: "① → ② → ③ → ④", correct: false, explanation: "美麗島事件（1979）發生在戒嚴時期，早於解除戒嚴（1987）。" },
          { prefix: "C", text: "② → ④ → ① → ③", correct: false, explanation: "1987 年先解除戒嚴，之後才在 1991 年終止動員戡亂時期。" },
          { prefix: "D", text: "④ → ① → ② → ③", correct: false, explanation: "動員戡亂時期是在解嚴之後的 1991 年才宣告終止。" }
        ]
      }
    ]
  },
  {
    keywords: ["經濟發展四階段", "進口替代", "出口導向", "十大建設", "竹科"],
    subject: "social",
    questions: [
      {
        question: "1960 年代臺灣經濟政策由「進口替代」轉向「出口導向」，並於高雄設立全球首創的加工出口區。當時臺灣能成功吸引外資並帶動經濟起飛的關鍵條件為何？",
        options: [
          { prefix: "A", text: "擁有豐沛且教育素質良好的低廉勞動力，加上免稅優惠與穩定基礎設施", correct: true, explanation: "1960 年代臺灣正值人口紅利且普及國民教育，低廉高素質勞力配合加工出口區免稅優惠，成為輕工業出口重心。" },
          { prefix: "B", text: "國內早已建立完整的石油化學與鋼鐵重工業體系，原料完全自給自足", correct: false, explanation: "石化與鋼鐵重工業是 1970 年代「十大建設」才大力推動的成果。" },
          { prefix: "C", text: "新竹科學園區已成為全球半導體晶圓代工龍頭，帶動出口創匯", correct: false, explanation: "新竹科學園區成立於 1980 年代，屬於高科技產業升級階段。" },
          { prefix: "D", text: "透過高關稅嚴格限制所有原料進口，僅靠內需市場消化產品", correct: false, explanation: "高關稅保護內需是 1950 年代「進口替代」的特徵，1960 年代則是「出口導向」。" }
        ]
      }
    ]
  },
  {
    keywords: ["商周", "秦漢", "封建", "郡縣", "三公九卿", "察舉", "獨尊儒術"],
    subject: "social",
    questions: [
      {
        question: "中國古代政治制度從「貴族世襲」轉變為「中央集權的官僚體制」是一大歷史轉折。下列哪一項制度變革最能代表此一轉折？",
        options: [
          { prefix: "A", text: "從西周「封建宗法制度」轉變為秦代廢封建、行「郡縣制度」與三公九卿制", correct: true, explanation: "西周透過血緣分封建立世襲貴族政治；秦朝全面推行郡縣制，官員由皇帝任免不得世襲，確立中央集權官僚體制。" },
          { prefix: "B", text: "從秦代「察舉制度」轉變為漢武帝「九品官人法」", correct: false, explanation: "察舉制度是「漢武帝」時期推行；九品官人法則是「曹魏（魏晉南北朝）」時期建立。" },
          { prefix: "C", text: "從商代「井田制度」轉變為西周「分科考試科舉制」", correct: false, explanation: "科舉制度創立於「隋代」，並非西周。" },
          { prefix: "D", text: "從漢代「獨尊儒術」轉變為西周「焚書坑儒」", correct: false, explanation: "焚書坑儒為秦始皇時期，時代早於漢武帝的罷黜百家、獨尊儒術。" }
        ]
      }
    ]
  },
  {
    keywords: ["魏晉", "隋唐", "宋元", "九品", "科舉", "三省六部", "重文輕武"],
    subject: "social",
    questions: [
      {
        question: "某朝代因鑑於前代武人專權、藩鎮割據的教訓，確立「重文輕武」國策，並進一步完善科舉中的「糊名、謄錄」制度，使寒門子弟得以大量入仕。請問此朝代為下列何者？",
        options: [
          { prefix: "A", text: "宋代", correct: true, explanation: "宋太祖為防武將奪權推行重文輕武（強幹弱枝），並由皇帝親自主持殿試及採糊名、謄錄防止舞弊，平民入仕比例大增。" },
          { prefix: "B", text: "隋代", correct: false, explanation: "隋代雖創立科舉制度，但並未採行重文輕武與糊名謄錄。" },
          { prefix: "C", text: "唐代", correct: false, explanation: "唐代完善三省六部制與科舉，但後期仍出現藩鎮割據，尚無重文輕武國策。" },
          { prefix: "D", text: "元代", correct: false, explanation: "元代採行種族分化政策（四等人制），且曾長期停辦科舉，與重文輕武不符。" }
        ]
      }
    ]
  },
  {
    keywords: ["東亞文化圈", "遣唐使", "大化革新", "唐代"],
    subject: "social",
    questions: [
      {
        question: "7 世紀日本曾派遣大量「遣唐使」來華學習，並推動著名的「大化革新」。下列哪一組歷史特徵最能完整呈現當時唐代文化對東亞各國的影響？",
        options: [
          { prefix: "A", text: "以漢字、儒家思想、律令制度與漢化佛教為核心，形成「東亞文化圈」", correct: true, explanation: "日本、新羅等國吸收唐朝的漢字、儒學、律令政治制度與佛教，共同構成東亞文化圈。" },
          { prefix: "B", text: "日本在大化革新後全面放棄天皇制度，改採行美國三權分立的總統制", correct: false, explanation: "大化革新是模仿唐代建立中央集權的律令天皇制，並非美式總統制。" },
          { prefix: "C", text: "唐代透過大化革新將火藥與羅盤傳入日本，直接促成日本戰國時代結束", correct: false, explanation: "火藥、羅盤與活字印刷術盛行於「宋代」並由阿拉伯人西傳，與 7 世紀大化革新無關。" },
          { prefix: "D", text: "朝鮮半島的新羅與高麗因拒絕接受漢字，始終未納入東亞文化圈", correct: false, explanation: "新羅同樣派遣留學生至唐學習漢字、律令與佛教，是東亞文化圈重要成員。" }
        ]
      }
    ]
  },
  {
    keywords: ["明清", "君權強化", "廢丞相", "軍機處", "一條鞭法", "攤丁入畝", "十三行"],
    subject: "social",
    questions: [
      {
        question: "明清時期中國君主專制達到極盛，同時民間商品經濟與海外白銀流入也相當蓬勃。下列關於明清政治與經濟措施的配對，何者正確？",
        options: [
          { prefix: "A", text: "明太祖廢除丞相制度以防相權威脅皇權；清雍正設立軍機處使君權達到頂峰", correct: true, explanation: "朱元璋（明太祖）廢中書省與丞相，權歸六部；清雍正設軍機處跪受筆錄，徹底架空內閣與議政王大臣會議。" },
          { prefix: "B", text: "清代張居正推動「一條鞭法」，將所有賦稅折算為銅錢繳納", correct: false, explanation: "一條鞭法為「明代」張居正推行，且是折算為「白銀」繳納；清代則是「攤丁入畝」。" },
          { prefix: "C", text: "清乾隆時期開放全國沿海所有港口自由對外貿易，廢除公行制度", correct: false, explanation: "清乾隆實行海禁「一口通商」，僅限廣州由政府特許的「公行（十三行）」進行貿易。" },
          { prefix: "D", text: "明成祖設立「文字獄」與「軍機處」來嚴密控制知識分子思想", correct: false, explanation: "軍機處為清雍正設立，文字獄雖明初有跡象，但最嚴酷盛行於清代康雍乾三朝。" }
        ]
      }
    ]
  },
  {
    keywords: ["三道防線", "白血球", "抗體", "專一性", "非專一性", "發炎反應"],
    subject: "science",
    questions: [
      {
        question: "人體面對病原體入侵時有三道防線。關於「發炎反應」與「施打疫苗產生抗體」的防禦機制比較，下列敘述何者正確？",
        options: [
          { prefix: "A", text: "發炎反應屬於第二道非專一性防線；施打疫苗誘發抗體則屬於第三道專一性免疫", correct: true, explanation: "發炎反應與白血球吞噬無針對特定病原體，屬第二道非專一性防線；抗體只對抗特定病原體，屬第三道專一性防線。" },
          { prefix: "B", text: "皮膚與胃酸能殺死多數細菌，屬於第三道專一性免疫防線", correct: false, explanation: "皮膚、黏膜與胃酸屬於「第一道」物理與化學阻隔（非專一性）。" },
          { prefix: "C", text: "施打疫苗後體內會立刻產生大量紅血球來吞噬特定病毒", correct: false, explanation: "紅血球負責運輸氧氣，不具免疫功能；產生抗體與吞噬病原體的是「白血球」。" },
          { prefix: "D", text: "同一種抗體可同時消滅新冠病毒、流感病毒與破傷風桿菌", correct: false, explanation: "抗體具有高度「專一性」，一種抗體只能對應辨識一種特定抗原（病原體）。" }
        ]
      }
    ]
  },
  {
    keywords: ["傾性", "膨壓", "觸發運動", "睡眠運動", "含羞草", "酢漿草", "向光性"],
    subject: "science",
    questions: [
      {
        question: "將含羞草與豆芽菜同時放在陽台：輕觸含羞草葉片會立刻閉合，而豆芽菜則會逐漸朝向陽光方向彎曲。下列關於這兩種植物感應現象的比較，何者正確？",
        options: [
          { prefix: "A", text: "含羞草葉片閉合是因葉柄基部細胞膨壓改變所致，反應較快且可恢復；豆芽菜向光彎曲則與生長素分布不均有關", correct: true, explanation: "觸發運動（膨壓變化）與生長無關、速度快且可恢復；向性（向光性）則與生長素導致兩側細胞生長速率不同有關。" },
          { prefix: "B", text: "兩者皆是因為受刺激側的生長素濃度較高，促使細胞快速伸長所致", correct: false, explanation: "含羞草的觸發運動是「膨壓改變」，與生長素無關。" },
          { prefix: "C", text: "含羞草閉合屬於「向性」，一旦彎曲後便永久無法恢復原狀", correct: false, explanation: "含羞草閉合屬於「傾性（觸發運動）」，過一段時間水分回流後即可恢復展開。" },
          { prefix: "D", text: "氣孔在白天打開、夜晚關閉的原理，與植物莖的背地性完全相同", correct: false, explanation: "氣孔開閉也是由保衛細胞的「膨壓改變」所引起，並非生長素造成的向性。" }
        ]
      }
    ]
  },
  {
    keywords: ["腦部三大分區", "大腦", "小腦", "腦幹", "平衡", "意識"],
    subject: "science",
    questions: [
      {
        question: "某位車禍傷患送醫後，雖能維持正常的心跳與自主呼吸，但卻無法說出話語，且走路時身體會左右搖晃無法保持平衡。請問該傷患最可能受損的腦部區域分別為何？",
        options: [
          { prefix: "A", text: "大腦與小腦受損，但腦幹功能正常", correct: true, explanation: "大腦主管意識、語言與感覺；小腦負責協調肌肉與維持平衡；腦幹控制呼吸與心跳等生命中樞。" },
          { prefix: "B", text: "腦幹與小腦受損，但大腦功能正常", correct: false, explanation: "若腦幹受損會直接危及呼吸與心跳；無法說話則是大腦語言區受影響。" },
          { prefix: "C", text: "脊髓與腦幹受損，導致全身反射完全消失", correct: false, explanation: "題幹明確指出心跳呼吸（腦幹）正常，主要異常在語言（大腦）與平衡（小腦）。" },
          { prefix: "D", text: "僅小腦受損，因為語言與平衡皆由小腦統一控制", correct: false, explanation: "語言屬於意識活動，由「大腦」控制，並非小腦。" }
        ]
      }
    ]
  },
  {
    keywords: ["化簡一次式", "通分", "消分母", "解方程式"],
    subject: "math",
    questions: [
      {
        question: "比較「化簡 (x+1)/2 - (x-1)/3」與「解方程式 (x+1)/2 - (x-1)/3 = 1」兩題的計算步驟，下列哪一位同學的做法完全正確？",
        options: [
          { prefix: "A", text: "小美：化簡時只能通分母為 6 得 (x+5)/6；解方程式時可兩邊同乘 6 得 x + 5 = 6，解出 x = 1", correct: true, explanation: "沒有等號的代數式只能通分不能消分母；有等號的方程式可等量同乘 6 消去分母，且常數項 1 也要乘 6！" },
          { prefix: "B", text: "阿明：化簡時直接將整式同乘 6 消去分母，得到 3(x+1) - 2(x-1) = x + 5", correct: false, explanation: "沒有等號的一次式「不可」同乘 6 消分母，那會把原式放大 6 倍！" },
          { prefix: "C", text: "小華：解方程式時左邊同乘 6，右邊常數 1 維持不變，得 3(x+1) - 2(x-1) = 1", correct: false, explanation: "等量乘法公理必須「等號兩邊每一項」都同乘 6，右邊應為 1 × 6 = 6！" },
          { prefix: "D", text: "大雄：去括號時 -(x-1) 展開等於 -x - 1，因此分子應為 3x + 3 - 2x - 2", correct: false, explanation: "負負得正！-2(x - 1) = -2x + 2，常忘記變號是經典扣分陷阱。" }
        ]
      }
    ]
  },
  {
    keywords: ["呼吸作用", "粒線體", "二氧化碳", "腦幹"],
    subject: "science",
    questions: [
      {
        question: "人體進行劇烈運動後呼吸會變急促，且細胞內的粒線體會加速進行呼吸作用。下列關於呼吸作用與呼吸調節的敘述，何者正確？",
        options: [
          { prefix: "A", text: "血液中二氧化碳濃度升高會刺激腦幹，促使呼吸運動加快以排出二氧化碳", correct: true, explanation: "刺激腦幹呼吸中樞加快呼吸的主要訊號是血液中「二氧化碳」濃度升高，而非氧氣減少。" },
          { prefix: "B", text: "呼吸作用僅在肺泡細胞的粒線體內進行，肌肉細胞不進行呼吸作用", correct: false, explanation: "所有活細胞（含肌肉細胞與植物細胞）的粒線體都會進行呼吸作用以產生能量。" },
          { prefix: "C", text: "粒線體進行呼吸作用時會吸收二氧化碳與水，並合成葡萄糖儲存能量", correct: false, explanation: "吸收二氧化碳與水合成葡萄糖的是「葉綠體的光合作用」，粒線體則是分解葡萄糖釋放能量。" },
          { prefix: "D", text: "人體呼出的氣體中完全不含氧氣，只剩下二氧化碳與水蒸氣", correct: false, explanation: "呼出氣體中仍含有約 16% 的氧氣與約 78% 的氮氣，只是二氧化碳比例比吸入時高。" }
        ]
      }
    ]
  },
  {
    keywords: ["冠詞", "a/an", "母音", "樂器", "球類", "uniform", "hour"],
    subject: "english",
    questions: [
      {
        question: "Kevin is ______ honest boy, and he is wearing ______ uniform to play ______ basketball after school.",
        options: [
          { prefix: "A", text: "an; a; X (不填)", correct: true, explanation: "honest 字首 h 不發音、發母音故用 an；uniform 字首發子音 /j/ 故用 a；球類運動前不加 the。" },
          { prefix: "B", text: "a; an; X (不填)", correct: false, explanation: "a/an 要看「發音」而非字母拼寫：honest 發母音 /ɑ/ 用 an，uniform 發子音 /j/ 用 a。" },
          { prefix: "C", text: "an; an; the", correct: false, explanation: "uniform 字首為子音 /j/，應搭配 a；球類運動（basketball）前面不可加 the，樂器才要加 the。" },
          { prefix: "D", text: "an; a; the", correct: false, explanation: "「樂器加 the、球類不加 the」：play basketball 前面不可加 the。" }
        ]
      }
    ]
  },
  {
    keywords: ["時間介系詞", "at / on / in", "every", "next", "last"],
    subject: "english",
    questions: [
      {
        question: "My family goes hiking ______ every Sunday morning, and we will visit Japan ______ next July.",
        options: [
          { prefix: "A", text: "X (不填); X (不填)", correct: true, explanation: "時間名詞前若有 every、next、last、this、today 等詞修飾時，前面一律「不加」時間介系詞。" },
          { prefix: "B", text: "on; in", correct: false, explanation: "雖然 Sunday morning 原則上用 on、July 用 in，但前面分別有 every 與 next 修飾，必須省略介系詞。" },
          { prefix: "C", text: "on; X (不填)", correct: false, explanation: "every Sunday morning 前有 every，一樣不能加 on。" },
          { prefix: "D", text: "at; in", correct: false, explanation: "every 與 next 前面皆不可加任何時間介系詞（at / on / in）。" }
        ]
      }
    ]
  },
  {
    keywords: ["頻率副詞", "be 後", "助後", "一般前", "簡答句"],
    subject: "english",
    questions: [
      {
        question: "A: Is Tim often late for school?  B: Yes, ______.",
        options: [
          { prefix: "A", text: "he often is", correct: true, explanation: "頻率副詞在一般句型放「be 動詞後面」，但在「肯定簡答句」中必須提前放在 be 動詞／助動詞之前（Yes, he often is.）。" },
          { prefix: "B", text: "he is often", correct: false, explanation: "在肯定簡答句中，主詞與 be 動詞不可拆開或縮寫，頻率副詞必須放到 is 前面。" },
          { prefix: "C", text: "often he is", correct: false, explanation: "頻率副詞在簡答句要放在「主詞與 be 動詞之間」（he often is），不能放到主詞前面。" },
          { prefix: "D", text: "he does often", correct: false, explanation: "問句是用 be 動詞（Is Tim...）提問，簡答時必須用 be 動詞（is）回答，不可用助動詞 does。" }
        ]
      }
    ]
  }
];

function buildContrastDistractors(correctText, note, count = 3) {
  const distractors = [];
  const seen = new Set([correctText]);

  for (const [from, to] of QUIZ_CONTRAST_PAIRS) {
    if (distractors.length >= count) break;
    if (correctText.includes(from)) {
      const mutated = correctText.split(from).join(to);
      if (mutated !== correctText && !seen.has(mutated)) {
        seen.add(mutated);
        distractors.push(mutated);
      }
    }
  }
  return distractors.slice(0, count);
}

function finalizeFourOptions(correctText, distractorTexts, explanationText, seedStr) {
  const items = [
    { text: correctText, correct: true, explanation: explanationText },
    ...distractorTexts.slice(0, 3).map(t => ({
      text: t,
      correct: false,
      explanation: `此敘述與本頁筆記不符。正確觀念應為：${correctText}`
    }))
  ];
  const seed = hashStringForQuiz(seedStr);
  const rotated = items.map((_, i) => items[(i + (seed % items.length)) % items.length]);
  const prefixes = ["A", "B", "C", "D"];
  return rotated.map((opt, idx) => ({
    prefix: prefixes[idx],
    text: opt.text,
    correct: opt.correct,
    explanation: opt.explanation
  }));
}

function findTopicBankQuiz(note, usedQuestions) {
  if (!note) return null;
  const text = stripQuizMarkup(
    `${note.title || ""} ${note.unit || ""} ${note.concept || ""} ${(note.coreConcepts || []).join(" ")}`
  );
  let bestTopic = null;
  let bestScore = 0;

  for (const topic of EXAM_TOPIC_BANK) {
    if (topic.subject && note.subject && topic.subject !== note.subject) continue;
    let score = 0;
    for (const kw of topic.keywords) {
      if (text.includes(kw)) score += kw.length;
    }
    if (score > bestScore) {
      const unusedQ = topic.questions.find(q => !usedQuestions || !usedQuestions.has(stripQuizMarkup(q.question)));
      if (unusedQ) {
        bestScore = score;
        bestTopic = unusedQ;
      }
    }
  }
  return (bestTopic && bestScore >= 2) ? [bestTopic] : null;
}

function generateNoteSpecificQuiz(note, usedQuestions = null) {
  if (!note) return [];

  // 0. 優先從會考/段考精選主題題庫匹配真正符合考試水準且不重複的題目
  const bankQuiz = findTopicBankQuiz(note, usedQuestions);
  if (bankQuiz && bankQuiz.length > 0) {
    if (usedQuestions) usedQuestions.add(stripQuizMarkup(bankQuiz[0].question));
    return bankQuiz;
  }

  const title = stripQuizMarkup(note.title || "本頁重點");
  const seedStr = `${note.id || ""}|${title}`;

  // 1. 若筆記含有比較表格 (2 列以上)，優先從表格提煉對應測驗題
  if (note.table && Array.isArray(note.table.rows) && note.table.rows.length >= 2) {
    const cleanRows = note.table.rows
      .map(r => (Array.isArray(r) ? r.map(c => stripQuizMarkup(c)) : []))
      .filter(r => r.length >= 2 && r[0] && r[1]);

    if (cleanRows.length >= 2) {
      const targetIdx = hashStringForQuiz(seedStr) % cleanRows.length;
      const targetRow = cleanRows[targetIdx];
      const valIdx = targetRow.length >= 3 && targetRow[2] ? 2 : 1;
      const correctText = targetRow[valIdx].replace(/^★\s*/, "");
      const otherVals = cleanRows
        .filter((_, idx) => idx !== targetIdx)
        .map(r => (r[valIdx] || r[1] || "").replace(/^★\s*/, ""))
        .filter(v => v && v !== correctText);

      const distractors = [...new Set(otherVals)].slice(0, 3);
      if (distractors.length < 3) {
        const extra = buildContrastDistractors(correctText, note, 3 - distractors.length);
        for (const e of extra) {
          if (distractors.length < 3 && !distractors.includes(e) && e !== correctText) {
            distractors.push(e);
          }
        }
      }
      const headerLabel = note.table.headers?.[valIdx]
        ? stripQuizMarkup(note.table.headers[valIdx]).replace(/\(點擊翻牌\)/g, "").trim()
        : "重點敘述";
      return [{
        question: `根據本頁「${title}」，關於【${targetRow[0]}】的${headerLabel}，下列何者正確？`,
        options: finalizeFourOptions(
          correctText,
          distractors,
          `答對了！在「${title}」中，【${targetRow[0]}】對應的重點即為：${correctText}。`,
          seedStr
        )
      }];
    }
  }

  // 2. 若筆記含有核心觀念 (coreConcepts)，依「項目：內容」或關鍵句生成專屬題目
  const rawConcepts = Array.isArray(note.coreConcepts)
    ? note.coreConcepts.map(c => stripQuizMarkup(c)).filter(Boolean)
    : [];

  if (rawConcepts.length > 0) {
    const kvItems = rawConcepts
      .map(c => {
        const m = c.match(/^([^：:]{2,22})[：:]\s*(.+)$/);
        return m ? { key: m[1].trim(), val: m[2].trim() } : null;
      })
      .filter(Boolean);

    if (kvItems.length >= 2) {
      const targetIdx = hashStringForQuiz(seedStr) % kvItems.length;
      const target = kvItems[targetIdx];
      const otherVals = kvItems
        .filter((_, idx) => idx !== targetIdx)
        .map(item => item.val)
        .filter(v => v && v !== target.val);

      const distractors = [...new Set(otherVals)].slice(0, 3);
      if (distractors.length < 3) {
        const extra = buildContrastDistractors(target.val, note, 3 - distractors.length);
        for (const e of extra) {
          if (distractors.length < 3 && !distractors.includes(e) && e !== target.val) {
            distractors.push(e);
          }
        }
      }
      return [{
        question: `關於本頁「${title}」中的【${target.key}】，下列敘述何者正確？`,
        options: finalizeFourOptions(
          target.val,
          distractors,
          `答對了！依本頁筆記，【${target.key}】的重點為：${target.val}。`,
          seedStr
        )
      }];
    }

    const correctText = rawConcepts[0].length > 90 ? rawConcepts[0].slice(0, 88) + "…" : rawConcepts[0];
    const distractors = buildContrastDistractors(correctText, note, 3);
    if (distractors.length < 3) return [];
    return [{
      question: `根據本頁「${title}」的筆記內容，下列敘述何者正確？`,
      options: finalizeFourOptions(
        correctText,
        distractors,
        `答對了！本頁「${title}」的核心重點即為：${correctText}。`,
        seedStr
      )
    }];
  }

  // 3. 僅有 concept / title 時，依 concept 生成專屬題目
  const conceptText = stripQuizMarkup(note.concept || title);
  if (!conceptText) return [];
  const distractors = buildContrastDistractors(conceptText, note, 3);
  if (distractors.length < 3) return [];
  return [{
    question: `關於本頁「${title}」的核心觀念，下列何者正確？`,
    options: finalizeFourOptions(
      conceptText,
      distractors,
      `答對了！本頁核心觀念為：${conceptText}。`,
      seedStr
    )
  }];
}

function isCopiedCurriculumQuiz(note) {
  if (!note || !Array.isArray(note.quiz) || note.quiz.length === 0) return false;
  const qText = stripQuizMarkup(note.quiz[0]?.question || "");
  if (!qText) return false;
  const baseList = (typeof NOTES_DATA !== "undefined" && Array.isArray(NOTES_DATA)) ? NOTES_DATA : [];
  return baseList.some(b => Array.isArray(b.quiz) && b.quiz.some(bq => stripQuizMarkup(bq.question) === qText));
}

function isWeakAutoQuiz(note) {
  if (!note || !Array.isArray(note.quiz) || note.quiz.length === 0) return true;
  const q = note.quiz[0];
  const qt = stripQuizMarkup(q?.question || "");
  if (!qt || qt.includes("的筆記重點複習，下列何者敘述正確")) return true;
  const optTexts = (q?.options || []).map(o => String(o?.text || "")).join(" ");
  if (
    optTexts.includes("的作用方向正好相反") ||
    optTexts.includes("不需要任何能量或媒介即可逆轉") ||
    optTexts.includes("此機制僅發生於非生物環境") ||
    optTexts.includes("使原本的變化完全停止且不再進行") ||
    optTexts.includes("皇民化運動階段") ||
    optTexts.includes("全年乾燥少雨") ||
    optTexts.includes("行政院直轄之地方自治機關") ||
    optTexts.includes("工業革命之前，尚未涉及殖民擴張") ||
    optTexts.includes("僅能於無氧環境中進行") ||
    optTexts.includes("消化道前端（口腔）即已全部完成") ||
    optTexts.includes("相關廢物或產物濃度會明顯上升") ||
    optTexts.includes("不經酵素催化") ||
    optTexts.includes("結果恆為負數") ||
    optTexts.includes("互為倒數，且符號必定改變") ||
    optTexts.includes("不可直接約分")
  ) {
    return true;
  }
  return false;
}

function buildFallbackQuizForCustomNote(note, forceRegenerate = false, usedQuestions = null) {
  if (!note) return [];
  if (!forceRegenerate && !isWeakAutoQuiz(note) && !isCopiedCurriculumQuiz(note)) {
    return note.quiz;
  }

  // 1. 若為錯題本傳送來的筆記，優先從同源錯題本 localStorage 找回原本那道錯題
  if (!isReview3PortalNote(note)) {
    const origQuiz = findOriginalWrongBookQuestion(note);
    if (origQuiz) return origQuiz;
  }

  // 2. 優先匹配會考級主題題庫，或根據本頁筆記內容生成無送分選項的測驗題
  const specificQuiz = generateNoteSpecificQuiz(note, usedQuestions);
  if (specificQuiz && specificQuiz.length > 0) return specificQuiz;

  // 3. 最後防線：若筆記幾乎無文字才匹配課內題庫
  const relatedQuiz = findRelatedCurriculumQuiz(note);
  if (relatedQuiz) return relatedQuiz;

  return [];
}

function getPortalNoteTimestamp(note) {
  if (!note) return 0;
  if (typeof note.id === "string" && note.id.startsWith("portal-")) {
    const ts = parseInt(note.id.replace("portal-", ""), 10);
    if (!isNaN(ts)) return ts;
  }
  return 0;
}

/**
 * 取得使用者自訂傳送門筆記 (存於 localStorage)，依加入時間由早到晚排序（FIFO），若缺少隨堂題目則自動補齊
 */
function isReview3PortalNote(note) {
  if (!note || !note.isPortalNote) return false;
  if (note.portalSource === "review3") return true;
  if (note.portalSource === "wrong_book") return false;
  const gv = String(note.gradeVersion || "");
  if (gv.startsWith("三模複習")) return true;
  if (note.stage === "review3" && !note.sourceQuestionId) return true;
  return false;
}

function renderPortalSourceBadge(note) {
  if (!note || !note.isPortalNote) return "";
  const isReview3 = isReview3PortalNote(note);
  const badgeClass = isReview3 ? "portal-badge-tag portal-badge-review3" : "portal-badge-tag";
  const iconClass = isReview3 ? "fa-fire" : "fa-door-open";
  const label = isReview3 ? "三模複習傳送門" : "錯題傳送門";
  return `
    <span class="${badgeClass}"><i class="fa-solid ${iconClass}"></i> ${label} · ${note.createdTime || ''}</span>
    <button type="button" class="portal-delete-btn" onclick="deletePortalNote('${note.id}')" title="刪除此則自訂筆記"><i class="fa-solid fa-trash-can"></i> 刪除</button>
  `;
}

const MERGE_STOP_TOKENS = new Set([
  "筆記", "重點", "整理", "比較", "觀念", "作用", "機制", "介紹", "說明", "特色", "類型", "定義",
  "步驟", "方法", "原則", "結構", "功能", "變化", "影響", "原因", "結果", "過程", "關係", "差異",
  "自然", "生物", "理化", "地科", "數學", "國文", "社會", "歷史", "地理", "公民", "英文",
  "複習", "三模", "二模", "進度", "第1冊", "第2冊", "第3冊", "第4冊", "第5冊", "第6冊",
  "錯題", "速記", "傳送門", "精華", "單元", "章節"
]);

function normalizeUnitForMerge(unit) {
  const u = stripQuizMarkup(unit || "").replace(/[（(][^）)]*[）)]/g, "").trim();
  if (!u || ["錯題精華速記", "重點速記", "三模複習"].includes(u)) return "";
  if (/第\s*\d+\s*[～~-]\s*\d+\s*單元/.test(u)) return "";
  return u;
}

function extractDomainTokens(text) {
  const raw = stripQuizMarkup(text || "").match(/[\u4e00-\u9fa5]{2,}|[A-Za-z]{3,}/g) || [];
  return [...new Set(raw.filter(t => !MERGE_STOP_TOKENS.has(t)))];
}

function areNotesSameChapterOrSimilar(a, b) {
  if (!a || !b) return false;
  if ((a.stage || "review") !== (b.stage || "review")) return false;
  if (a.subject !== b.subject) return false;

  const uA = normalizeUnitForMerge(a.unit);
  const uB = normalizeUnitForMerge(b.unit);
  if (uA.length >= 3 && uB.length >= 3 && (uA === uB || uA.includes(uB) || uB.includes(uA))) {
    return true;
  }

  const tA = stripQuizMarkup(a.title || "");
  const tB = stripQuizMarkup(b.title || "");
  if (tA && tB && (tA === tB || tA.includes(tB) || tB.includes(tA))) {
    return true;
  }

  const tokA = extractDomainTokens(`${tA} ${a.concept || ""}`);
  const tokB = new Set(extractDomainTokens(`${tB} ${b.concept || ""}`));
  let shared = 0;
  for (const tk of tokA) {
    if (tokB.has(tk)) shared++;
  }
  return shared >= 2;
}

function mergeTwoCustomNotes(base, incoming) {
  const mergedConcepts = [];
  const seenConcepts = new Set();
  for (const c of [...(base.coreConcepts || []), ...(incoming.coreConcepts || [])]) {
    const norm = stripQuizMarkup(c);
    if (!norm || seenConcepts.has(norm)) continue;
    seenConcepts.add(norm);
    mergedConcepts.push(c);
  }

  let mergedTable = base.table || null;
  if (!mergedTable && incoming.table) {
    mergedTable = incoming.table;
  } else if (
    mergedTable &&
    incoming.table &&
    Array.isArray(mergedTable.rows) &&
    Array.isArray(incoming.table.rows) &&
    mergedTable.headers?.length === incoming.table.headers?.length
  ) {
    const existingRows = new Set(mergedTable.rows.map(r => JSON.stringify(r)));
    const extraRows = incoming.table.rows.filter(r => !existingRows.has(JSON.stringify(r)));
    if (extraRows.length > 0) {
      mergedTable = { ...mergedTable, rows: [...mergedTable.rows, ...extraRows] };
    }
  }

  let mergedTitle = base.title || incoming.title;
  const tBase = stripQuizMarkup(base.title || "");
  const tInc = stripQuizMarkup(incoming.title || "");
  if (tInc && tBase && !tBase.includes(tInc) && !tInc.includes(tBase) && (tBase.length + tInc.length) <= 36) {
    mergedTitle = `${base.title}・${incoming.title}`;
  }

  const mergedConcept = [base.concept, incoming.concept]
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join("；");

  const mergedImages = [];
  const seenImgs = new Set();
  const collectImgs = (n) => {
    const arr = Array.isArray(n.images) && n.images.length > 0
      ? n.images
      : (n.image ? [{ src: n.image, caption: n.imageCaption || n.title || "" }] : []);
    for (const im of arr) {
      if (im && im.src && !seenImgs.has(im.src)) {
        seenImgs.add(im.src);
        mergedImages.push({ src: im.src, caption: im.caption || n.title || "" });
      }
    }
  };
  collectImgs(base);
  collectImgs(incoming);

  return {
    ...base,
    title: mergedTitle,
    concept: mergedConcept,
    coreConcepts: mergedConcepts,
    table: mergedTable,
    image: mergedImages[0]?.src || "",
    imageCaption: mergedImages[0]?.caption || "",
    images: mergedImages,
    createdTime: incoming.createdTime || base.createdTime
  };
}

function migrateReview3PortalNotes(list) {
  let migrated = false;

  // 0. 自動合併同章節／相似主題的自訂筆記，避免重複分頁過多
  const mergedList = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const matchIdx = mergedList.findIndex(existing => areNotesSameChapterOrSimilar(existing, item));
    if (matchIdx !== -1) {
      mergedList[matchIdx] = mergeTwoCustomNotes(mergedList[matchIdx], item);
      migrated = true;
    } else {
      mergedList.push(item);
    }
  }

  // 統計自訂筆記中重複出現的題目題幹（避免多頁筆記共用同一道複製題）
  const qCounts = new Map();
  const usedQuestions = new Set();
  for (const n of mergedList) {
    if (!n || typeof n !== "object" || !Array.isArray(n.quiz) || n.quiz.length === 0) continue;
    const qt = stripQuizMarkup(n.quiz[0]?.question || "");
    if (qt) qCounts.set(qt, (qCounts.get(qt) || 0) + 1);
  }

  const next = mergedList.map(n => {
    if (!n || typeof n !== "object") return n;
    let updated = n;

    if (n.isPortalNote) {
      const gv = String(n.gradeVersion || "");
      const fromReview3 = n.portalSource === "review3" || gv.startsWith("三模複習") || (n.stage === "review3" && !n.sourceQuestionId);
      if (fromReview3) {
        const needsStageFix = n.stage !== "review3";
        const needsSourceFix = n.portalSource !== "review3";
        const needsGvFix = gv === "錯題傳送門 · 重點速記" || !gv;
        if (needsStageFix || needsSourceFix || needsGvFix) {
          migrated = true;
          updated = {
            ...updated,
            stage: "review3",
            volume: "第 1～5 冊",
            stageName: "複習 · 三模筆記本",
            portalSource: "review3",
            gradeVersion: needsGvFix ? "三模複習 · 重點速記" : n.gradeVersion
          };
        }
      }
    }

    const qt = Array.isArray(updated.quiz) && updated.quiz.length > 0
      ? stripQuizMarkup(updated.quiz[0]?.question || "")
      : "";
    const isDupeQuiz = qt && (qCounts.get(qt) || 0) > 1;
    const needsQuizFix = isWeakAutoQuiz(updated) || isCopiedCurriculumQuiz(updated) || isDupeQuiz;

    if (needsQuizFix) {
      const freshQuiz = buildFallbackQuizForCustomNote(updated, true, usedQuestions);
      if (freshQuiz && freshQuiz.length > 0) {
        migrated = true;
        updated = { ...updated, quiz: freshQuiz };
      }
    } else if (qt) {
      usedQuestions.add(qt);
    }

    return updated;
  });
  return { list: next, migrated };
}

function getCustomNotes() {
  try {
    const raw = localStorage.getItem("maimai_custom_notes");
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    const { list: migratedList, migrated } = migrateReview3PortalNotes(list);
    if (migrated) {
      localStorage.setItem("maimai_custom_notes", JSON.stringify(migratedList));
      if (window.NotesCloudSync) {
        window.NotesCloudSync.markLocalModified();
        window.NotesCloudSync.schedulePush();
      }
    }
    const sorted = [...migratedList].sort((a, b) => getPortalNoteTimestamp(a) - getPortalNoteTimestamp(b));
    return sorted.map(n => {
      if (!n || typeof n !== "object") return n;
      const upgradedQuiz = buildFallbackQuizForCustomNote(n);
      if (upgradedQuiz && upgradedQuiz.length > 0) {
        return { ...n, quiz: upgradedQuiz };
      }
      return n;
    });
  } catch (e) {
    console.error("解析自訂筆記失敗:", e);
    return [];
  }
}

// ========================================================
// ⭐ 考前重點頁面標記系統 (Page Bookmarking)
// ========================================================
const MARKED_PAGES_KEY = "maimai_marked_pages_v1";
const PAGE_MEMOS_KEY = "maimai_page_memos_v1";
const READING_PROGRESS_KEY = "maimai_reading_progress_v1";
const AUTO_PROGRESS_KEY = "maimai_auto_progress_enabled_v1";
const LAST_VIEW_STATE_KEY = "maimai_last_view_state_v1";
const SENT_QUIZZES_KEY = "maimai_sent_quizzes_v1";
const PENDING_MISTAKES_KEY = "miley_notes_pending_mistakes_v1";
const WRONG_BOOK_URL = "https://b0987498500-ops.github.io/Miley-wrong-book/";

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getMarkedPages() {
  try {
    const raw = localStorage.getItem(MARKED_PAGES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function isPageMarked(noteId) {
  if (!noteId) return false;
  return getMarkedPages().includes(noteId);
}

function getPageMemos() {
  try {
    const raw = localStorage.getItem(PAGE_MEMOS_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch (e) {
    return {};
  }
}

function getPageMemo(noteId) {
  if (!noteId) return "";
  const memos = getPageMemos();
  return typeof memos[noteId] === "string" ? memos[noteId].trim() : "";
}

function savePageMarkAndMemo(noteId, marked, memoText) {
  if (!noteId) return;
  const list = getMarkedPages();
  const idx = list.indexOf(noteId);
  if (marked && idx === -1) list.push(noteId);
  if (!marked && idx !== -1) list.splice(idx, 1);
  try {
    localStorage.setItem(MARKED_PAGES_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn("儲存標記失敗:", e);
  }

  const memos = getPageMemos();
  const cleanMemo = (memoText || "").trim();
  if (marked && cleanMemo) {
    memos[noteId] = cleanMemo;
  } else if (!marked || !cleanMemo) {
    delete memos[noteId];
  }
  try {
    localStorage.setItem(PAGE_MEMOS_KEY, JSON.stringify(memos));
  } catch (e) {
    console.warn("儲存頁面註記失敗:", e);
  }
  if (window.NotesCloudSync) {
    window.NotesCloudSync.markLocalModified();
    window.NotesCloudSync.schedulePush();
  }
}

window.closePageMarkModal = function() {
  const modal = document.getElementById("page-mark-modal");
  if (modal) modal.remove();
};

window.openPageMarkModal = function(noteId) {
  if (!noteId) return;
  window.closePageMarkModal();
  const note = getAllNotesData().find(n => n.id === noteId);
  const marked = isPageMarked(noteId);
  const currentMemo = getPageMemo(noteId);
  const noteTitle = note ? note.title : "這一頁筆記";

  const modalHtml = `
    <div id="page-mark-modal" class="modal-backdrop-custom active page-mark-modal-backdrop" onclick="if(event.target===this) closePageMarkModal()">
      <div class="modal-dialog-custom page-mark-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="page-mark-modal-title" onclick="event.stopPropagation()">
        <div class="page-mark-modal-header">
          <h3 id="page-mark-modal-title"><i class="fa-solid fa-star"></i> 標記這頁＆寫個小註記</h3>
          <button type="button" class="page-mark-close-btn" onclick="closePageMarkModal()" aria-label="關閉"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="page-mark-modal-subtitle">${escapeHtml(noteTitle)}</div>
        <label class="page-mark-input-label" for="page-mark-memo-input">📝 這一頁大概在講什麼？（選填，最多 24 字，會顯示在最上面選頁數的地方）</label>
        <input id="page-mark-memo-input" type="text" maxlength="24" class="page-mark-memo-input"
          value="${escapeHtml(currentMemo)}"
          placeholder="例如：五三慘案、日俄戰爭立憲、使役動詞..." />
        <div class="page-mark-modal-actions">
          ${marked ? `
            <button type="button" class="page-mark-btn-remove" onclick="confirmRemovePageMark('${noteId}')">
              <i class="fa-solid fa-trash-can"></i> 取消標記
            </button>
          ` : ''}
          <button type="button" class="page-mark-btn-cancel" onclick="closePageMarkModal()">關閉</button>
          <button type="button" class="page-mark-btn-save" onclick="confirmSavePageMark('${noteId}')">
            <i class="fa-solid fa-check"></i> 儲存標記
          </button>
        </div>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML("beforeend", modalHtml);
  const input = document.getElementById("page-mark-memo-input");
  if (input) {
    input.focus();
    input.select();
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        window.confirmSavePageMark(noteId);
      } else if (e.key === "Escape") {
        e.preventDefault();
        window.closePageMarkModal();
      }
    });
  }
};

window.confirmSavePageMark = function(noteId) {
  const input = document.getElementById("page-mark-memo-input");
  const memoText = input ? input.value : "";
  savePageMarkAndMemo(noteId, true, memoText);
  window.closePageMarkModal();
  renderNotes();
};

window.confirmRemovePageMark = function(noteId) {
  savePageMarkAndMemo(noteId, false, "");
  window.closePageMarkModal();
  renderNotes();
};

window.togglePageMark = function(noteId) {
  window.openPageMarkModal(noteId);
};

// ========================================================
// 📍 閱讀進度標籤系統 (Reading Progress Bookmark)
// ========================================================
function getReadingProgressMap() {
  try {
    const raw = localStorage.getItem(READING_PROGRESS_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch (e) {
    return {};
  }
}

function getProgressScopeKey(stage, subject) {
  return `${stage || "review"}:${subject || "all"}`;
}

function getCurrentProgressEntry(stage, subject) {
  const map = getReadingProgressMap();
  return map[getProgressScopeKey(stage || currentStage, subject || currentSubject)] || null;
}

function getSavedProgressPageIndex(stage, subject, filteredList) {
  const entry = getCurrentProgressEntry(stage, subject);
  if (!entry || !entry.noteId || !Array.isArray(filteredList) || filteredList.length === 0) {
    return 0;
  }
  const idx = filteredList.findIndex(n => n.id === entry.noteId);
  return idx !== -1 ? idx : 0;
}

window.toggleProgressBookmark = function(noteId) {
  if (!noteId) return;
  const map = getReadingProgressMap();
  const key = getProgressScopeKey(currentStage, currentSubject);
  const existing = map[key];

  if (existing && existing.noteId === noteId) {
    delete map[key];
  } else {
    const filtered = getFilteredNotes();
    const pageIdx = filtered.findIndex(n => n.id === noteId);
    const note = filtered[pageIdx] || getAllNotesData().find(n => n.id === noteId);
    map[key] = {
      noteId,
      pageIdx: pageIdx !== -1 ? pageIdx : currentPage,
      title: note ? note.title : ""
    };
  }
  try {
    localStorage.setItem(READING_PROGRESS_KEY, JSON.stringify(map));
  } catch (e) {
    console.warn("儲存閱讀進度失敗:", e);
  }
  if (window.NotesCloudSync) {
    window.NotesCloudSync.markLocalModified();
    window.NotesCloudSync.schedulePush();
  }
  renderNotes();
};

function isAutoProgressEnabled() {
  try {
    return localStorage.getItem(AUTO_PROGRESS_KEY) === "true";
  } catch (e) {
    return false;
  }
}

function saveLastViewState(stage, subject) {
  try {
    localStorage.setItem(LAST_VIEW_STATE_KEY, JSON.stringify({
      stage: stage || "review",
      subject: subject || "all"
    }));
  } catch (e) {}
}

function getLastViewState() {
  try {
    const raw = localStorage.getItem(LAST_VIEW_STATE_KEY);
    const obj = raw ? JSON.parse(raw) : null;
    if (obj && typeof obj === "object") return obj;
  } catch (e) {}
  return null;
}

function setReadingProgressForCurrentView(note, pageIdx) {
  if (!note || !note.id) return;
  const map = getReadingProgressMap();
  const key = getProgressScopeKey(currentStage, currentSubject);
  const existing = map[key];
  if (existing && existing.noteId === note.id && existing.pageIdx === pageIdx) return;

  map[key] = {
    noteId: note.id,
    pageIdx: typeof pageIdx === "number" ? pageIdx : currentPage,
    title: note.title || ""
  };
  try {
    localStorage.setItem(READING_PROGRESS_KEY, JSON.stringify(map));
  } catch (e) {
    console.warn("儲存自動閱讀進度失敗:", e);
  }
  if (window.NotesCloudSync) {
    window.NotesCloudSync.markLocalModified();
    window.NotesCloudSync.schedulePush();
  }
}

window.toggleAutoProgress = function() {
  const nextVal = !isAutoProgressEnabled();
  try {
    localStorage.setItem(AUTO_PROGRESS_KEY, nextVal ? "true" : "false");
  } catch (e) {}

  if (nextVal) {
    const filtered = getFilteredNotes();
    const curNote = filtered[currentPage];
    if (curNote) {
      setReadingProgressForCurrentView(curNote, currentPage);
    }
    showToast("🔄 已開啟自動進度！看到哪一頁就自動記到哪一頁");
  } else {
    showToast("⏸️ 已關閉自動進度（仍可手動點「進度標籤」）");
  }

  if (window.NotesCloudSync) {
    window.NotesCloudSync.markLocalModified();
    window.NotesCloudSync.schedulePush();
  }
  renderNotes();
};

window.jumpToSavedProgress = function() {
  const filtered = getFilteredNotes();
  const idx = getSavedProgressPageIndex(currentStage, currentSubject, filtered);
  goToPage(idx);
};

// ========================================================
// 🎯 錯題傳送至「麥麥錯題網站」系統
// ========================================================
function getSentQuizzes() {
  try {
    const raw = localStorage.getItem(SENT_QUIZZES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function isQuizSentToWrongBook(noteId, qIdx) {
  return getSentQuizzes().includes(`${noteId}__q${qIdx}`);
}

function mapSubjectToWrongBook(subject) {
  const map = {
    math: "數學",
    science: "自然/理化",
    chinese: "國文",
    social: "社會",
    english: "英文"
  };
  return map[subject] || "社會";
}

function buildWrongBookPayload(note, q, qIdx) {
  const optionsText = (q.options || [])
    .map(opt => `○ (${opt.prefix}) ${opt.text}`)
    .join("\n");
  const correctOpt = (q.options || []).find(opt => opt.correct);
  const solutionText = (q.options || [])
    .filter(opt => opt.explanation)
    .map(opt => `(${opt.prefix}) ${opt.explanation}`)
    .join("\n");

  return {
    sourceNoteQuizId: `${note.id}__q${qIdx}`,
    subject: mapSubjectToWrongBook(note.subject),
    examPeriod: note.volume || "筆記測驗",
    errorReason: "觀念不懂",
    concept: note.unit || note.title || "重點測驗",
    stem: `${q.question}${optionsText ? "\n\n" + optionsText : ""}`,
    answer: correctOpt ? correctOpt.prefix : "",
    solution: solutionText || (correctOpt ? correctOpt.explanation : ""),
    mistakeNote: `📘 來自【麥麥筆記】${note.title}`
  };
}

function getWrongBookImportUrl(payload) {
  try {
    const json = JSON.stringify(payload);
    return `${WRONG_BOOK_URL}?importNoteQuiz=${encodeURIComponent(json)}`;
  } catch (e) {
    return WRONG_BOOK_URL;
  }
}

window.sendQuizToWrongBook = function(noteId, qIdx) {
  const allNotes = getAllNotesData();
  const note = allNotes.find(n => n.id === noteId);
  if (!note || !note.quiz || !note.quiz[qIdx]) return;
  const q = note.quiz[qIdx];

  const payload = buildWrongBookPayload(note, q, qIdx);
  const quizKey = payload.sourceNoteQuizId;

  // 1. 寫入同源 pending 佇列，讓錯題網站一打開就自動收錄
  try {
    const rawPending = localStorage.getItem(PENDING_MISTAKES_KEY);
    const pendingList = rawPending ? JSON.parse(rawPending) : [];
    const safeList = Array.isArray(pendingList) ? pendingList : [];
    if (!safeList.some(item => item && item.sourceNoteQuizId === quizKey)) {
      safeList.push(payload);
      localStorage.setItem(PENDING_MISTAKES_KEY, JSON.stringify(safeList));
    }
  } catch (e) {
    console.warn("寫入待傳送錯題失敗:", e);
  }

  // 2. 記錄已傳送狀態
  try {
    const sent = getSentQuizzes();
    if (!sent.includes(quizKey)) {
      sent.push(quizKey);
      localStorage.setItem(SENT_QUIZZES_KEY, JSON.stringify(sent));
    }
  } catch (e) {}
  if (window.NotesCloudSync) {
    window.NotesCloudSync.markLocalModified();
    window.NotesCloudSync.schedulePush();
  }

  // 3. 更新按鈕狀態並提供直接前往錯題網站複習的連結
  const importUrl = getWrongBookImportUrl(payload);
  const actionsEl = document.getElementById(`wrong-actions-${noteId}-${qIdx}`);
  if (actionsEl) {
    actionsEl.innerHTML = `
      <button type="button" class="retry-quiz-btn" onclick="retryQuiz('${noteId}', ${qIdx})">
        <i class="fa-solid fa-rotate-left"></i> 重新作答
      </button>
      <span class="send-to-wrongbook-btn is-sent">
        <i class="fa-solid fa-circle-check"></i> 已加到麥麥錯題網站
      </span>
      <a href="${importUrl}" target="_blank" rel="noopener noreferrer" class="go-wrongbook-link">
        <i class="fa-solid fa-rocket"></i> 前往錯題網站複習 <i class="fa-solid fa-arrow-up-right-from-square"></i>
      </a>
    `;
  }
  const bottomActionsEl = document.getElementById(`quiz-bottom-actions-${noteId}-${qIdx}`);
  if (bottomActionsEl) {
    bottomActionsEl.innerHTML = `
      <span class="send-to-wrongbook-btn is-sent">
        <i class="fa-solid fa-circle-check"></i> 已加到麥麥錯題網站
      </span>
      <a href="${importUrl}" target="_blank" rel="noopener noreferrer" class="go-wrongbook-link">
        <i class="fa-solid fa-rocket"></i> 前往錯題網站複習 <i class="fa-solid fa-arrow-up-right-from-square"></i>
      </a>
    `;
  }
};

const DELETED_NOTES_STORAGE_KEY = "maimai_deleted_note_ids";

/**
 * 讀取已刪除筆記 ID 陣列
 */
function getDeletedNoteIds() {
  try {
    const raw = localStorage.getItem(DELETED_NOTES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error("讀取已刪除筆記清單失敗:", e);
    return [];
  }
}

/**
 * 儲存已刪除筆記 ID 陣列
 */
function saveDeletedNoteIds(ids) {
  try {
    localStorage.setItem(DELETED_NOTES_STORAGE_KEY, JSON.stringify(ids));
  } catch (e) {
    console.error("儲存已刪除筆記清單失敗:", e);
  }
}

/**
 * 取得未經刪除過濾之全站所有筆記清單
 */
function getRawAllNotesData() {
  const baseList = (typeof NOTES_DATA !== "undefined" && Array.isArray(NOTES_DATA)) ? NOTES_DATA : [];
  const enrichedBase = baseList.map(n => {
    if (!n || typeof n !== "object") return n;
    if (Array.isArray(n.quiz) && n.quiz.length > 0) return n;
    if (!n._autoQuiz) {
      n._autoQuiz = generateNoteSpecificQuiz(n);
    }
    return n._autoQuiz.length > 0 ? { ...n, quiz: n._autoQuiz } : n;
  });
  const customList = getCustomNotes();
  return [...enrichedBase, ...customList];
}

window.restoreAllDeletedNotes = function() {
  const deleted = getDeletedNoteIds();
  if (!deleted || deleted.length === 0) return;
  saveDeletedNoteIds([]);
  if (window.NotesCloudSync) {
    window.NotesCloudSync.markLocalModified();
    window.NotesCloudSync.schedulePush();
  }
  renderNotes();
  updateTabCounts();
  showToast(`♻️ 已還原 ${deleted.length} 筆筆記！`);
};

/**
 * 取得全站整合筆記清單 (自動過濾已放入回收桶之筆記)
 */
function getAllNotesData() {
  const rawList = getRawAllNotesData();
  const deletedIds = getDeletedNoteIds();
  if (!deletedIds || deletedIds.length === 0) return rawList;
  return rawList.filter(n => !deletedIds.includes(n.id));
}

/**
 * 播放輕柔撕紙/刪除音效 (Web Audio API)
 */
function playDeleteSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const bufferSize = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.035));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(800, ctx.currentTime);
    filter.Q.setValueAtTime(1.2, ctx.currentTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  } catch (e) {
    // 忽略音效異常
  }
}

let pendingDeleteNoteId = null;

/**
 * 開啟刪除本頁筆記確認彈窗
 */
window.openDeleteConfirmModal = function(noteId) {
  const allNotes = getRawAllNotesData();
  const note = allNotes.find(n => n.id === noteId);
  if (!note) return;

  pendingDeleteNoteId = noteId;
  const previewEl = document.getElementById("delete-note-preview-title");
  if (previewEl) {
    const meta = getStageMeta(note.stage);
    const stageName = `${meta.emoji} ${meta.shortName}`;
    previewEl.innerHTML = `
      <div class="delete-preview-badge-row">
        <span class="delete-preview-pill pill-stage">${stageName} · ${note.volume || ''}</span>
        <span class="delete-preview-pill pill-subj">${note.subjectName || ''}</span>
        <span class="delete-preview-pill pill-unit">${note.unit || ''}</span>
      </div>
      <div class="delete-preview-title-text">${note.title}</div>
    `;
  }

  const modal = document.getElementById("delete-confirm-modal");
  if (modal) {
    modal.classList.add("active");
  }
};

window.deleteCurrentPageNote = function(noteId) {
  openDeleteConfirmModal(noteId);
};

/**
 * 關閉刪除本頁筆記確認彈窗
 */
window.closeDeleteModal = function(e) {
  if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains("modal-close-icon") && !e.target.classList.contains("btn-modal-cancel")) {
    return;
  }
  const modal = document.getElementById("delete-confirm-modal");
  if (modal) {
    modal.classList.remove("active");
  }
  pendingDeleteNoteId = null;
};

/**
 * 執行確認刪除本頁筆記
 */
window.executeDeleteCurrentNote = function() {
  if (!pendingDeleteNoteId) return;
  const noteId = pendingDeleteNoteId;
  
  // 取得已刪除清單並將其加入
  const deletedIds = getDeletedNoteIds();
  if (!deletedIds.includes(noteId)) {
    deletedIds.push(noteId);
    saveDeletedNoteIds(deletedIds);
  }

  // 播放撕紙音效
  playDeleteSound();

  // 關閉確認視窗
  const modal = document.getElementById("delete-confirm-modal");
  if (modal) modal.classList.remove("active");
  pendingDeleteNoteId = null;

  // 自動調整當前頁碼防呆
  const filtered = getFilteredNotes();
  if (currentPage >= filtered.length) {
    currentPage = Math.max(0, filtered.length - 1);
  }

  // 刷新畫面與統計
  renderNotes();
  updateTabCounts();

  if (window.NotesCloudSync) {
    window.NotesCloudSync.markLocalModified();
    window.NotesCloudSync.schedulePush();
  }

  // 提示本頁筆記已成功刪除
  showToast("🍃 本頁筆記已成功刪除");
};

/**
 * 學科對應 Icon 輔助函式
 */
function getSubjectIcon(subj) {
  const map = {
    science: "fa-flask",
    math: "fa-calculator",
    chinese: "fa-book-bookmark",
    social: "fa-landmark",
    english: "fa-language"
  };
  return map[subj] || "fa-bookmark";
}

/**
 * 刪除自訂傳送門筆記 (相容原功能)
 */
window.deletePortalNote = function(id) {
  openDeleteConfirmModal(id);
};

/**
 * 輕量化全站浮動 Toast 提示 (純淨訊息提示)
 */
function showToast(msg) {
  let toast = document.getElementById("portal-floating-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "portal-floating-toast";
    toast.className = "portal-floating-toast";
    document.body.appendChild(toast);
  }

  toast.innerHTML = `<span class="toast-msg-text">${msg}</span>`;
  toast.classList.remove("has-undo");
  toast.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}

/**
 * 接收傳送門筆記歡迎彈窗與動效
 */
function showPortalWelcomeToast(note) {
  const fromReview3 = isReview3PortalNote(note);
  const toast = document.createElement("div");
  toast.className = "portal-welcome-toast";
  toast.innerHTML = `
    <div class="toast-portal-icon">${fromReview3 ? '📕✨' : '🚪✨'}</div>
    <div class="toast-portal-body">
      <div class="toast-portal-title">${fromReview3 ? '已成功接收來自三模複習的新筆記！' : '已成功接收來自錯題本的新筆記！'}</div>
      <div class="toast-portal-desc"><b>【${note.stageName} · ${note.subjectName}】</b> ${note.title}</div>
    </div>
    <button class="toast-portal-close" onclick="this.parentElement.remove()" title="關閉">&times;</button>
  `;
  document.body.appendChild(toast);
  setTimeout(() => toast.classList.add("show"), 60);

  if (typeof confetti === "function") {
    confetti({ particleCount: 80, spread: 70, origin: { y: 0.2 } });
  }

  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 400);
  }, 5500);
}

/**
 * 核心：解析 URL 參數並收錄來自麥麥錯題網站的【筆記傳送門】資料
 */
function handleIncomingPortalNote() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const action = urlParams.get("action");
    if (action !== "add_note") return false;

    const stageParam = urlParams.get("stage") || "review";
    const subjParam = urlParams.get("subject") || "science";
    const titleParam = urlParams.get("title");
    const contentParam = urlParams.get("content");
    const conceptParam = urlParams.get("concept") || "";
    const unitParam = urlParams.get("unit") || "錯題精華速記";
    const qidParam = urlParams.get("qid") || "";
    const quizParam = urlParams.get("quiz") || "";
    const sourceParam = (urlParams.get("source") || urlParams.get("from") || "").trim();
    const gradeVersionParam = (urlParams.get("gradeVersion") || "").trim();

    const isFromReview3 =
      sourceParam === "review3" ||
      sourceParam.includes("三模") ||
      gradeVersionParam.startsWith("三模複習") ||
      (stageParam === "review3" && !qidParam && sourceParam !== "wrong_book");
    const portalSource = isFromReview3 ? "review3" : "wrong_book";

    let parsedQuiz = null;
    if (quizParam) {
      try {
        const qArr = JSON.parse(quizParam);
        if (Array.isArray(qArr) && qArr.length > 0) parsedQuiz = qArr;
      } catch (e) {}
    }

    if (!titleParam && !contentParam) return false;

    const finalTitle = titleParam || (conceptParam ? conceptParam : "錯題重點速記");
    const stageMeta = getStageMeta(stageParam);
    const stageName = stageMeta.name;
    const volume = stageMeta.volume;
    const subjectName = SUBJECT_NAMES[subjParam] || "自然";
    const subjectIcon = getSubjectIcon(subjParam);

    const coreConcepts = contentParam
      ? contentParam.split("\n").map(s => s.trim()).filter(Boolean)
      : [finalTitle];

    const newNote = {
      id: "portal-" + Date.now(),
      stage: stageParam,
      volume: volume,
      stageName: stageName,
      subject: subjParam,
      subjectName: subjectName,
      subjectIcon: subjectIcon,
      gradeVersion: gradeVersionParam || (isFromReview3 ? "三模複習 · 重點速記" : "錯題傳送門 · 重點速記"),
      unit: unitParam,
      title: finalTitle,
      concept: conceptParam || finalTitle,
      coreConcepts: coreConcepts,
      isPortalNote: true,
      portalSource: portalSource,
      createdTime: new Date().toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }),
      sourceQuestionId: qidParam
    };
    newNote.quiz = parsedQuiz || buildFallbackQuizForCustomNote(newNote);

    let customList = getCustomNotes();
    const isDupe = customList.some(n => n.title === newNote.title && JSON.stringify(n.coreConcepts) === JSON.stringify(newNote.coreConcepts));
    let targetNote = newNote;
    if (!isDupe) {
      const similarIdx = customList.findIndex(n => areNotesSameChapterOrSimilar(n, newNote));
      if (similarIdx !== -1) {
        targetNote = mergeTwoCustomNotes(customList[similarIdx], newNote);
        targetNote.quiz = buildFallbackQuizForCustomNote(targetNote, true);
        customList[similarIdx] = targetNote;
      } else {
        customList.push(newNote);
      }
      localStorage.setItem("maimai_custom_notes", JSON.stringify(customList));
      if (window.NotesCloudSync) {
        window.NotesCloudSync.markLocalModified();
        window.NotesCloudSync.schedulePush();
      }
    }

    // 自動切換至對應手帳與科目，並置於該筆記所在頁
    currentStage = stageParam;
    currentSubject = subjParam;
    const filteredList = getFilteredNotes();
    const targetIdx = filteredList.findIndex(n => n.id === targetNote.id);
    currentPage = targetIdx !== -1 ? targetIdx : Math.max(0, filteredList.length - 1);

    // 清除 URL 參數防重整重複加入
    try {
      const cleanUrl = window.location.pathname + (window.location.hash || "");
      window.history.replaceState({}, document.title, cleanUrl);
    } catch(e) {}

    setTimeout(() => {
      showPortalWelcomeToast(newNote);
    }, 350);

    return true;
  } catch (err) {
    console.error("處理傳送門筆記時發生異常:", err);
    return false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  // 🚪 優先檢查並處理來自錯題網站的【筆記傳送門】資料
  handleIncomingPortalNote();

  // 支援 URL Hash 深度連結 (例如 #stage=review3 或 #stage=progress 或 #p=2 或 #social-1)
  if (window.location.hash) {
    const hash = window.location.hash.replace("#", "");
    if (hash.includes("stage=review3")) currentStage = "review3";
    else if (hash.includes("stage=progress")) currentStage = "progress";
    else if (hash.includes("stage=review")) currentStage = "review";
    if (hash.startsWith("p=") || hash.startsWith("page=")) {
      const pNum = parseInt(hash.split("=")[1], 10);
      if (!isNaN(pNum) && pNum > 0) {
        currentPage = pNum - 1;
      }
    } else if (hash.startsWith("subj=")) {
      const s = hash.split("=")[1];
      if (["math", "science", "chinese", "social", "english", "all"].includes(s)) currentSubject = s;
    } else if (["math", "science", "chinese", "social", "english"].includes(hash)) {
      currentSubject = hash;
    } else {
      const allNotes = getAllNotesData();
      const targetNote = allNotes.find(n => n.id === hash);
      if (targetNote) {
        if (targetNote.stage) {
          currentStage = targetNote.stage;
        }
        if (targetNote.subject) {
          currentSubject = targetNote.subject;
        }
        const stageNotes = getFilteredNotes();
        const stageIdx = stageNotes.findIndex(n => n.id === hash);
        if (stageIdx !== -1) {
          currentPage = stageIdx;
        }
      }
    }
  }

  initTheme();
  initFontScale();
  if (!window.location.hash && !new URLSearchParams(window.location.search).get("action")) {
    const lastView = getLastViewState();
    if (lastView) {
      if (isValidStage(lastView.stage)) currentStage = lastView.stage;
      if (["all", "math", "science", "chinese", "social", "english"].includes(lastView.subject)) {
        currentSubject = lastView.subject;
        document.querySelectorAll(".subject-tab-btn").forEach(btn => {
          btn.classList.toggle("active", btn.dataset.subject === currentSubject);
        });
      }
    }
  }
  initStageSwitcher();
  initEventListeners();
  initPWA();
  if (!window.location.hash) {
    currentPage = getSavedProgressPageIndex(currentStage, currentSubject, getFilteredNotes());
  }
  renderNotes();
  if (window.NotesCloudSync) {
    window.NotesCloudSync.init();
  }

  // 支援 URL 參數與 Hash 滾動跳轉 (例如 ?scroll=800 或 ?scroll=bottom 或 ?test_visible=1)
  const urlParams = new URLSearchParams(window.location.search);
  const scrollParam = urlParams.get("scroll");
  if (scrollParam) {
    setTimeout(() => {
      const scrollPos = scrollParam === "bottom" ? (document.documentElement.scrollHeight || 5000) : (parseInt(scrollParam, 10) || 0);
      window.scrollTo(0, scrollPos);
      checkBackToTopVisibility();
    }, 200);
  }
  if (urlParams.get("test_visible") === "1") {
    document.getElementById("btn-back-to-top")?.classList.add("is-visible");
  }

  if (window.location.hash && window.location.hash.includes("scroll=")) {
    const rawVal = window.location.hash.split("scroll=")[1];
    setTimeout(() => {
      const scrollPos = rawVal === "bottom" ? (document.documentElement.scrollHeight || 5000) : (parseInt(rawVal, 10) || 0);
      window.scrollTo(0, scrollPos);
      checkBackToTopVisibility();
    }, 250);
  }
});

// Theme Management
function initTheme() {
  let savedTheme = "light";
  try {
    savedTheme = localStorage.getItem("maimai_notes_theme") || "light";
  } catch (e) {}
  setTheme(savedTheme);

  document.querySelectorAll(".theme-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const theme = btn.dataset.theme;
      setTheme(theme);
    });
  });
}

function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem("maimai_notes_theme", theme);
  } catch (e) {}
  document.querySelectorAll(".theme-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.theme === theme);
  });
}

// Font Scale Management: 超有感字體放大器！
function initFontScale() {
  setFontScale(currentFontScale);

  document.getElementById("btn-font-dec")?.addEventListener("click", () => {
    if (currentFontScale > 0.8) {
      setFontScale(Math.round((currentFontScale - 0.2) * 10) / 10);
    }
  });

  document.getElementById("font-scale-label")?.addEventListener("click", () => {
    setFontScale(1.0); // 點擊百分比重設為 100%
  });

  document.getElementById("btn-font-inc")?.addEventListener("click", () => {
    if (currentFontScale < 2.0) {
      setFontScale(Math.round((currentFontScale + 0.2) * 10) / 10);
    }
  });
}

function setFontScale(scale) {
  currentFontScale = scale;
  document.documentElement.style.setProperty("--font-scale", scale.toString());
  // 保持 html 根字級固定為 16px，僅放大筆記內文字、題目與表格，確保整體排版比例與外框不會變形！
  try {
    localStorage.setItem("maimai_notes_font_scale", scale.toString());
  } catch (e) {}

  const label = document.getElementById("font-scale-label");
  if (label) {
    const pct = Math.round(scale * 100);
    label.textContent = `${pct}%`;
    label.title = `點擊重設為 100% (目前: ${pct}%)`;
  }
}

// 📚 學習手帳階段切換管理 (複習二模 1~4 冊、複習三模 1~5 冊 vs. 進度 5~6 冊)
function initStageSwitcher() {
  document.getElementById("nb-card-review")?.addEventListener("click", () => {
    setStage("review");
  });
  document.getElementById("nb-card-review3")?.addEventListener("click", () => {
    setStage("review3");
  });
  document.getElementById("nb-card-progress")?.addEventListener("click", () => {
    setStage("progress");
  });
  updateStageUI();
}

function setStage(stage) {
  if (!isValidStage(stage)) return;
  currentStage = stage;
  try {
    localStorage.setItem("maimai_notes_stage", stage);
  } catch (e) {}

  updateStageUI();
  updateTabCounts();

  // 若當前所選科目在該手帳中沒有內容，自動切換至 "all"
  const dataList = getAllNotesData();
  const stageNotes = dataList.filter(n => n.stage === currentStage);
  if (currentSubject !== "all") {
    const hasSubjectInStage = stageNotes.some(n => n.subject === currentSubject);
    if (!hasSubjectInStage) {
      currentSubject = "all";
      document.querySelectorAll(".subject-tab-btn").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.subject === "all");
      });
    }
  }

  currentPage = getSavedProgressPageIndex(currentStage, currentSubject, getFilteredNotes());
  saveLastViewState(currentStage, currentSubject);
  renderNotes();
}

function updateStageUI() {
  document.querySelectorAll(".notebook-card").forEach(card => {
    const isAct = card.dataset.stage === currentStage;
    card.classList.toggle("active", isAct);
    card.setAttribute("aria-pressed", isAct ? "true" : "false");
  });

  const indicator = document.getElementById("current-stage-indicator");
  if (indicator) {
    indicator.innerHTML = `目前筆記本：${getStageMeta(currentStage).indicatorHtml}`;
  }
}

// Event Listeners
function initEventListeners() {
  // 搜尋欄
  const searchInput = document.getElementById("search-input");
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      currentSearch = e.target.value.trim().toLowerCase();
      currentPage = 0; // 搜尋時重設至第 1 頁
      renderNotes();
    });
  }

  // 科目標籤切換
  document.querySelectorAll(".subject-tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".subject-tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentSubject = btn.dataset.subject;
      currentPage = getSavedProgressPageIndex(currentStage, currentSubject, getFilteredNotes()); // 切換科目時接續上次進度頁（無進度則從第 1 頁開始）
      saveLastViewState(currentStage, currentSubject);
      renderNotes();
    });
  });

  // 閱讀版面切換：翻書模式 vs 清單模式
  document.getElementById("btn-mode-book")?.addEventListener("click", () => {
    setViewMode("book");
  });
  document.getElementById("btn-mode-list")?.addEventListener("click", () => {
    setViewMode("list");
  });

  // 鍵盤左右鍵與 PageUp/PageDown 翻頁
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    
    // Lightbox 開啟時按 ESC 關閉
    if (document.getElementById("image-lightbox")?.classList.contains("active")) {
      if (e.key === "Escape") closeLightbox();
      return;
    }

    if (currentViewMode !== "book") return;

    if (e.key === "ArrowRight" || e.key === "PageDown") {
      nextPage();
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      prevPage();
    }
  });

  // 手機與平板觸控左右滑動翻頁 (防呆機制：排除表格、標籤列與時間軸膠囊滑動)
  let touchTarget = null;
  window.addEventListener("touchstart", (e) => {
    if (e.changedTouches && e.changedTouches[0]) {
      touchStartX = e.changedTouches[0].screenX;
      touchStartY = e.changedTouches[0].screenY;
      touchTarget = e.target;
    }
  }, { passive: true });

  window.addEventListener("touchend", (e) => {
    if (currentViewMode !== "book") return;
    if (document.getElementById("image-lightbox")?.classList.contains("active")) return;
    if (touchTarget && touchTarget.closest('.table-responsive, .tabs-scroll-container, .timeline-nav-pills, .book-tabs-bar, .quiz-panel, .modal-backdrop-custom, .modal-dialog-custom, button, a, input, select, textarea')) return;
    if (e.changedTouches && e.changedTouches[0]) {
      const diffX = e.changedTouches[0].screenX - touchStartX;
      const diffY = e.changedTouches[0].screenY - touchStartY;
      // 水平位移大於 60px 且垂直偏離小於 60px 時判定為翻頁手勢
      if (Math.abs(diffX) > 60 && Math.abs(diffY) < 60) {
        if (diffX < 0) {
          nextPage(); // 往左滑：看下一頁
        } else {
          prevPage(); // 往右滑：看上一頁
        }
      }
    }
  }, { passive: true });

  // 🚀 回到頂端懸浮精靈按鈕事件監聽與滑動偵測
  const backToTopBtn = document.getElementById("btn-back-to-top");
  if (backToTopBtn) {
    backToTopBtn.addEventListener("click", () => {
      scrollToTop();
    });
  }

  let isScrollTicking = false;
  window.addEventListener("scroll", () => {
    if (!isScrollTicking) {
      window.requestAnimationFrame(() => {
        checkBackToTopVisibility();
        isScrollTicking = false;
      });
      isScrollTicking = true;
    }
  }, { passive: true });

  // 初始載入時檢查一次顯示狀態
  checkBackToTopVisibility();
}

function checkBackToTopVisibility() {
  const btn = document.getElementById("btn-back-to-top");
  if (!btn) return;
  const scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
  if (scrollY > 220) {
    btn.classList.add("is-visible");
  } else {
    btn.classList.remove("is-visible");
  }
}

function setViewMode(mode) {
  currentViewMode = mode;
  document.getElementById("btn-mode-book")?.classList.toggle("active", mode === "book");
  document.getElementById("btn-mode-list")?.classList.toggle("active", mode === "list");
  renderNotes();
}

// Web Audio API 柔和紙張翻頁沙沙音效
function playPageTurnSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const duration = 0.12;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.4));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(650, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  } catch (e) {}
}

let isFlipping = false;

function flipToPage(newIndex, direction) {
  if (isFlipping) return;
  const filtered = getFilteredNotes();
  if (newIndex < 0 || newIndex >= filtered.length || newIndex === currentPage) return;

  isFlipping = true;
  playPageTurnSound();

  const spread = document.querySelector(".open-book-spread");
  if (spread) {
    spread.classList.add(direction === "next" ? "turning-page-next" : "turning-page-prev");
  }

  // 翻折至半空約 220ms 時切換內容並觸發落地平鋪
  setTimeout(() => {
    flipDirection = direction;
    shouldAnimatePageFlip = true;
    currentPage = newIndex;
    if (isAutoProgressEnabled()) {
      const filtered = getFilteredNotes();
      if (filtered[newIndex]) {
        setReadingProgressForCurrentView(filtered[newIndex], newIndex);
      }
    }
    saveLastViewState(currentStage, currentSubject);
    renderNotes();
    scrollToBookTop();

    setTimeout(() => {
      isFlipping = false;
      document.querySelector(".open-book-spread")?.classList.remove("turning-page-next", "turning-page-prev");
    }, 400);
  }, 220);
}

// 翻頁控制核心函式
window.nextPage = function() {
  const filtered = getFilteredNotes();
  if (currentPage < filtered.length - 1) {
    flipToPage(currentPage + 1, "next");
  }
};

window.prevPage = function() {
  if (currentPage > 0) {
    flipToPage(currentPage - 1, "prev");
  }
};

window.goToPage = function(pageIndex) {
  const filtered = getFilteredNotes();
  if (pageIndex >= 0 && pageIndex < filtered.length && pageIndex !== currentPage) {
    const dir = pageIndex > currentPage ? "next" : "prev";
    flipToPage(pageIndex, dir);
  }
};

function scrollToBookTop() {
  const container = document.getElementById("notes-container");
  if (container) {
    const topPos = container.getBoundingClientRect().top + window.pageYOffset - 90;
    window.scrollTo({ top: Math.max(0, topPos), behavior: "smooth" });
  }
}

// 🚀 一鍵平滑回到網頁最頂端 (不管在哪裡都能秒回頂端)
window.scrollToTop = function() {
  const btn = document.getElementById("btn-back-to-top");
  if (btn) {
    btn.classList.add("launching");
    setTimeout(() => {
      btn.classList.remove("launching");
    }, 700);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
};

// Format bold text
function formatRichText(str) {
  if (!str) return "";
  return str.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
}

// 優化表頭排版：若包含括號副標（例如「被子植物 (開花植物)」），分拆為主標與小標籤，整齊不擠字
function formatTableHeader(h) {
  if (!h) return "";
  const m = h.match(/^([^\(（]+)[\(（](.+?)[\)）]$/);
  if (m) {
    return `<div class="th-content-stack"><span class="th-main-title">${m[1].trim()}</span><span class="th-sub-badge">${m[2].trim()}</span></div>`;
  }
  return `<span class="th-main-title">${h}</span>`;
}

// 格式化單元格：精美符號徽章與直向緊湊排版，杜絕文字水平暴撐
function formatTableCell(str) {
  if (!str) return "";

  // 1. 單純的 ○ 或 × / ✓ / ✕
  if (str === "○" || str === "✓") {
    return '<span class="sym-check">✓</span>';
  }
  if (str === "×" || str === "✕") {
    return '<span class="sym-cross">✕</span>';
  }

  // 2. 組合型連三符號，如 "× / × / ×" 或 "○ / ○ / ○ (唯一開花結實)"
  if (str.startsWith("× / × / ×")) {
    const note = str.replace("× / × / ×", "").replace(/[()（）]/g, "").trim();
    return `
      <div class="cell-stack">
        <div class="cell-combo-trio">
          <span class="sym-cross sym-mini">✕</span><span class="sym-sep">/</span>
          <span class="sym-cross sym-mini">✕</span><span class="sym-sep">/</span>
          <span class="sym-cross sym-mini">✕</span>
        </div>
        ${note ? `<span class="cell-note-pill note-red">${note}</span>` : ""}
      </div>
    `;
  }
  if (str.startsWith("○ / ○ / ○") || str.startsWith("✓ / ✓ / ✓")) {
    const note = str.replace(/^[○✓] \/ [○✓] \/ [○✓]/, "").replace(/[()（）]/g, "").trim();
    return `
      <div class="cell-stack">
        <div class="cell-combo-trio">
          <span class="sym-check sym-mini">✓</span><span class="sym-sep">/</span>
          <span class="sym-check sym-mini">✓</span><span class="sym-sep">/</span>
          <span class="sym-check sym-mini">✓</span>
        </div>
        ${note ? `<span class="cell-note-pill note-green">${note}</span>` : ""}
      </div>
    `;
  }

  // 3. 帶有補充註解的符號，例如 "× (無真根莖葉)", "○ (首度演化出)", "○ (免水受精)"
  const checkMatch = str.match(/^[○✓]\s*[\(（](.+?)[\)）]$/);
  if (checkMatch) {
    return `
      <div class="cell-stack">
        <span class="sym-check">✓</span>
        <span class="cell-note-pill note-green">${checkMatch[1]}</span>
      </div>
    `;
  }
  const crossMatch = str.match(/^[×✕]\s*[\(（](.+?)[\)）]$/);
  if (crossMatch) {
    return `
      <div class="cell-stack">
        <span class="sym-cross">✕</span>
        <span class="cell-note-pill note-red">${crossMatch[1]}</span>
      </div>
    `;
  }

  // 4. 關鍵字標籤，如 "孢子" / "種子"
  if (str === "孢子") {
    return '<span class="cell-keyword-tag tag-spore">孢子</span>';
  }
  if (str === "種子") {
    return '<span class="cell-keyword-tag tag-seed">種子</span>';
  }

  // 5. 一般文字：若包含括號補充說明，分層垂直排版
  const textWithNoteMatch = str.match(/^([^\(（]+)[\(（](.+?)[\)）]$/);
  if (textWithNoteMatch) {
    const mainText = textWithNoteMatch[1].trim();
    const subText = textWithNoteMatch[2].trim();
    return `
      <div class="cell-text-stack">
        <span class="cell-text-main">${formatRichText(mainText)}</span>
        <span class="cell-note-sub">(${subText})</span>
      </div>
    `;
  }

  return `<span class="cell-text-plain">${formatRichText(str)}</span>`;
}

// ========================================================
// ⏳ 產生縱貫時序全景時間線 HTML (Timeline Component)
// ========================================================
function renderTimelineHtml(timelineData, noteId) {
  if (!timelineData || !Array.isArray(timelineData) || timelineData.length === 0) return "";

  // 1. 分期快速定位膠囊
  const navPillsHtml = `
    <div class="timeline-nav-pills" role="tablist" aria-label="歷史時期快速導覽">
      <button type="button" class="timeline-nav-pill active" onclick="filterTimelineEra('${noteId}', 'all')">
        <i class="fa-solid fa-layer-group"></i> 全部時序全景
      </button>
      ${timelineData.map(era => `
        <button type="button" class="timeline-nav-pill" onclick="filterTimelineEra('${noteId}', '${era.eraId}')" style="--era-color: ${era.color};">
          <i class="fa-solid ${era.icon}"></i> ${era.eraName.replace(/第[一二三四五]階段：/, '')}
        </button>
      `).join('')}
    </div>
  `;

  // 2. 時期區塊與事件節點
  const erasHtml = timelineData.map((era, eraIdx) => `
    <div class="timeline-era-block" id="era-${noteId}-${era.eraId}" data-era-id="${era.eraId}">
      <!-- 時代大里程碑標頭 -->
      <div class="timeline-era-header" style="--era-theme: ${era.color};">
        <div class="timeline-era-icon-box">
          <i class="fa-solid ${era.icon}"></i>
        </div>
        <div class="timeline-era-meta">
          <div class="timeline-era-badge-row">
            <span class="timeline-era-badge">${era.badge || `階段 ${eraIdx + 1}`}</span>
            <span class="timeline-era-period"><i class="fa-regular fa-clock"></i> ${era.period}</span>
          </div>
          <h3 class="timeline-era-title">${era.eraName}</h3>
        </div>
      </div>

      <!-- 該時代事件垂直時間軌道 -->
      <div class="timeline-events-track">
        ${era.events.map((ev, evIdx) => `
          <div class="timeline-event-item" id="event-${noteId}-${era.eraId}-${evIdx}">
            <div class="timeline-node-stem" aria-hidden="true">
              <div class="timeline-node-dot" style="border-color: ${era.color}; color: ${era.color};">
                <i class="fa-solid ${ev.icon || 'fa-landmark'}"></i>
              </div>
            </div>

            <div class="timeline-event-card">
              <div class="timeline-event-top">
                <span class="timeline-time-badge">
                  <i class="fa-solid fa-calendar-days"></i> ${ev.time}
                </span>
                ${ev.tag ? `<span class="timeline-tag-pill">${ev.tag}</span>` : ''}
              </div>

              <h4 class="timeline-event-heading">${ev.title}</h4>

              ${ev.summary ? `<p class="timeline-event-summary">${formatRichText(ev.summary)}</p>` : ''}

              ${ev.highlights && ev.highlights.length > 0 ? `
                <div class="timeline-highlights-box">
                  <div class="timeline-hl-label">
                    <i class="fa-solid fa-star" style="color: #f59e0b;"></i> 會考核心考點精華
                  </div>
                  <ul class="timeline-hl-list">
                    ${ev.highlights.map(h => `<li>${formatRichText(h)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}

              ${ev.tip ? `
                <div class="timeline-mnemonic-sticky">
                  <div class="sticky-pin">📌</div>
                  <span class="sticky-text">${formatRichText(ev.tip)}</span>
                </div>
              ` : ''}
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');

  return `
    <div class="section-block timeline-section-wrapper" id="timeline-${noteId}">
      <div class="table-toolbar" style="margin-bottom: 14px;">
        <div class="table-toolbar-left">
          <span class="section-label" style="margin-bottom: 0;">
            <i class="fa-solid fa-hourglass-half" style="color: #0284c7;"></i> 縱貫時序全景時間線 (Historical Timeline)
          </span>
        </div>
        <div class="table-toolbar-actions">
          <span class="timeline-stage-chip"><i class="fa-solid fa-award"></i> 國三上第一次段考核心時序架構</span>
        </div>
      </div>

      ${navPillsHtml}

      <div class="timeline-tree-container">
        ${erasHtml}
      </div>
    </div>
  `;
}

window.filterTimelineEra = function(noteId, eraId) {
  const container = document.getElementById(`timeline-${noteId}`);
  if (!container) return;

  container.querySelectorAll(".timeline-nav-pill").forEach(pill => {
    const isAll = eraId === "all" && pill.textContent.includes("全部");
    const isThis = pill.getAttribute("onclick")?.includes(`'${eraId}'`);
    pill.classList.toggle("active", isAll || isThis);
  });

  const eraBlocks = container.querySelectorAll(".timeline-era-block");
  if (eraId === "all") {
    eraBlocks.forEach(b => {
      b.style.display = "";
      b.classList.remove("era-focused");
    });
  } else {
    eraBlocks.forEach(b => {
      if (b.dataset.eraId === eraId) {
        b.style.display = "";
        b.classList.add("era-focused");
        b.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else {
        b.style.display = "none";
        b.classList.remove("era-focused");
      }
    });
  }
};

// 科目預設顯示名稱與圖示對照（避免部分筆記缺漏 subjectName 時顯示 undefined）
const SUBJECT_META_MAP = {
  science: { name: "自然", icon: "fa-flask" },
  math: { name: "數學", icon: "fa-calculator" },
  chinese: { name: "國文", icon: "fa-book-open" },
  social: { name: "社會", icon: "fa-landmark" },
  english: { name: "英文", icon: "fa-language" }
};

function getSubjectDisplayName(note) {
  return note.subjectName || (SUBJECT_META_MAP[note.subject] && SUBJECT_META_MAP[note.subject].name) || "學科";
}

function getSubjectDisplayIcon(note) {
  return note.subjectIcon || (SUBJECT_META_MAP[note.subject] && SUBJECT_META_MAP[note.subject].icon) || "fa-tag";
}

// 解析舊格式 note.content（含 Markdown 標題、條列與表格）並轉為標準互動表格與重點清單
function renderMarkdownContentFallback(note) {
  if (!note || !note.content) return "";
  const lines = note.content.split(/\r?\n/);
  let html = "";
  let listItems = [];
  let tableIdx = 0;
  let i = 0;

  const flushList = () => {
    if (listItems.length > 0) {
      html += `<ul class="concepts-list">${listItems.map(item => `<li>${formatRichText(item)}</li>`).join("")}</ul>`;
      listItems = [];
    }
  };

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      flushList();
      i++;
      continue;
    }

    // 偵測 Markdown 表格
    if (line.startsWith("|") && i + 1 < lines.length && /^\|[\s:|-]+\|?$/.test(lines[i + 1].trim())) {
      flushList();
      const splitRow = (r) => r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
      const headers = splitRow(line);
      i += 2; // 跳過表頭與分隔線
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      html += renderComparisonTableHtml({ headers, rows }, `${note.id}-md-${tableIdx++}`);
      continue;
    }

    // 標題（### / ##）
    const headingMatch = line.match(/^#{2,4}\s+(.*)$/);
    if (headingMatch) {
      flushList();
      html += `<div class="section-label" style="margin-top: 14px;"><i class="fa-solid fa-bookmark"></i> <span>${formatRichText(headingMatch[1])}</span></div>`;
      i++;
      continue;
    }

    // 條列或段落
    const bulletMatch = line.match(/^(?:[-*•]|\d+\.)\s+(.*)$/);
    listItems.push(bulletMatch ? bulletMatch[1] : line);
    i++;
  }

  flushList();
  return html ? `<div class="section-block">${html}</div>` : "";
}

// 產生完整比較大表 HTML（百分之百寬度鎖定，零橫向捲軸）
function renderComparisonTableHtml(tableData, noteId) {
  if (!tableData || !tableData.rows || tableData.rows.length === 0) return "";
  const tableId = `table-${noteId}`;
  const colCount = tableData.headers ? tableData.headers.length : 0;
  
  return `
    <div class="section-block">
      <div class="table-toolbar">
        <div class="table-toolbar-left">
          <span class="section-label" style="margin-bottom: 0;">
            <i class="fa-solid fa-table"></i> 關鍵速查比較大表
          </span>
        </div>
        <div class="table-toolbar-actions">
          <button class="mask-mode-btn" id="btn-mask-${tableId}" onclick="toggleMaskMode('${tableId}')">
            <i class="fa-solid fa-graduation-cap"></i> 進入翻牌背誦模式
          </button>
        </div>
      </div>

      <div class="table-responsive">
        <table class="note-table col-count-${colCount}" id="${tableId}">
          <thead>
            <tr>
              ${tableData.headers.map((h, i) => `
                <th class="col-${i}">${formatTableHeader(h)}</th>
              `).join("")}
            </tr>
          </thead>
          <tbody>
            ${tableData.rows.map(row => `
              <tr>
                ${row.map((c, colIndex) => {
                  if (colIndex === 0) {
                    return `
                      <td class="cell-row-header col-0">
                        <div class="row-header-content">${formatRichText(c)}</div>
                      </td>
                    `;
                  } else {
                    return `
                      <td class="mask-cell col-${colIndex}" onclick="toggleCell(this)">
                        <div class="cell-wrapper">
                          <span class="cell-mask-card" title="點擊翻牌揭曉">
                            <i class="fa-solid fa-lock"></i>
                            <span class="mask-text">揭曉</span>
                          </span>
                          <div class="cell-real-answer">${formatTableCell(c)}</div>
                        </div>
                      </td>
                    `;
                  }
                }).join("")}
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

const SUBJECT_NAMES = {
  all: "全部",
  math: "數學",
  science: "自然",
  chinese: "國文",
  social: "社會",
  english: "英文"
};

function getFilteredNotes() {
  const dataList = getAllNotesData();
  return dataList.filter(item => {
    // 嚴格分流：先依當前選中手帳階段篩選 (複習 vs. 進度)
    if (item.stage && item.stage !== currentStage) return false;

    if (currentSubject !== "all" && item.subject !== currentSubject) return false;

    if (currentSearch) {
      const matchText = [
        item.title,
        item.unit,
        item.concept,
        item.subjectName,
        item.gradeVersion,
        item.volume || "",
        item.stageName || "",
        item.mnemonic || "",
        ...(item.coreConcepts || [])
      ].join(" ").toLowerCase();
      if (!matchText.includes(currentSearch)) return false;
    }

    return true;
  });
}

// Render Notes 主進入點
function renderNotes() {
  const container = document.getElementById("notes-container");
  const statsLabel = document.getElementById("stats-label");
  if (!container) return;

  const dataList = getAllNotesData();
  const filtered = getFilteredNotes();

  // 更新統計文字（若有已刪除筆記，附上還原救援按鈕）
  if (statsLabel) {
    const subjName = SUBJECT_NAMES[currentSubject] || currentSubject;
    const stagePrefix = getStageMeta(currentStage).prefix;
    const deletedCnt = getDeletedNoteIds().length;
    const restoreBtnHtml = deletedCnt > 0
      ? ` <button type="button" class="restore-deleted-chip" onclick="restoreAllDeletedNotes()" title="還原先前誤刪的筆記">♻️ 還原已刪除筆記 (${deletedCnt})</button>`
      : "";
    if (currentViewMode === "book" && filtered.length > 0) {
      statsLabel.innerHTML = `<i class="fa-solid fa-book-open"></i> ${stagePrefix} 正在閱讀【${subjName}】第 <b>${currentPage + 1}</b> 頁 / 共 <b>${filtered.length}</b> 頁${restoreBtnHtml}`;
    } else {
      statsLabel.innerHTML = `<i class="fa-solid fa-bookmark"></i> ${stagePrefix} 目前顯示 <b>${filtered.length}</b> 則重點筆記 ${currentSubject !== "all" ? `（學科：${subjName}）` : ""}${restoreBtnHtml}`;
    }
  }

  updateTabCounts();
  document.querySelectorAll(".subject-tab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.subject === currentSubject);
  });

  // 空狀態判斷
  if (filtered.length === 0) {
    const subjName = SUBJECT_NAMES[currentSubject] || "該學科";
    const stageTitle = getStageMeta(currentStage).emptyTitle;
    container.innerHTML = `
      <div class="empty-subject-card">
        <div class="empty-mascot-wrapper">
          <img src="images/illustrations/empty_state_cat.png" alt="等待記錄的可愛貓咪" class="empty-mascot-img">
          <img src="images/illustrations/sticker_pencil.png" alt="魔法鉛筆" class="empty-pencil-badge">
        </div>
        <div class="empty-stage-pill">${stageTitle}</div>
        <h3 class="empty-subject-title">此手帳目前尚無【${subjName}】重點筆記</h3>
        <p class="empty-subject-desc">
          當您看書或讀講義看到重點時，只要隨手截圖傳到對話中，AI 就會立即為您提煉精華重點、翻牌比較大表與隨堂互動測驗！
        </p>
        <div class="empty-action-hint">
          <img src="images/illustrations/sticker_star.png" alt="笑臉星星" class="mini-inline-sticker">
          <span>複習 1～5 冊自動收錄至「三模複習筆記本」· 5～6 冊新課堂進度收錄至「進度筆記本」</span>
        </div>
      </div>
    `;
    return;
  }

  // 校正當前頁碼防呆
  if (currentPage >= filtered.length) {
    currentPage = Math.max(0, filtered.length - 1);
  }

  if (currentViewMode === "book") {
    // 📖 精裝立體翻書模式
    container.innerHTML = createOpenBookHtml(filtered, currentPage);
  } else {
    // 📜 清單連續瀏覽模式 (同樣具備精美空白兩側手帳學習插圖)
    container.innerHTML = `
      <div class="notes-stage-layout list-stage-layout">
        ${createFlankDecorHtml()}
        <div class="notes-list">
          ${filtered.map(note => createNoteCardHtml(note)).join("")}
          <div class="list-bottom-back-top-wrap">
            <button type="button" class="book-bottom-back-top" onclick="scrollToTop()" title="平滑回到頂端">
              <i class="fa-solid fa-arrow-up"></i>
              <span>回到頂端</span>
              <span class="btn-top-sparkle">🚀</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // 綁定測驗監聽器
  attachQuizListeners(container, dataList);

  // 讓橫向書頂標籤條自動置中滾動至目前活頁（僅捲動標籤條本身，避免影響整個網頁視窗），並支援滑鼠滾輪橫向滑動
  setTimeout(() => {
    const tabsBar = container.querySelector(".book-tabs-bar");
    const activeTab = container.querySelector(".book-tab-item.active");
    if (tabsBar && activeTab) {
      const targetLeft = activeTab.offsetLeft - (tabsBar.clientWidth / 2) + (activeTab.offsetWidth / 2);
      if (typeof tabsBar.scrollTo === "function") {
        tabsBar.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
      } else {
        tabsBar.scrollLeft = Math.max(0, targetLeft);
      }
    }
    if (tabsBar && !tabsBar.__wheelBound) {
      tabsBar.__wheelBound = true;
      tabsBar.addEventListener("wheel", (e) => {
        if (tabsBar.scrollWidth > tabsBar.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          tabsBar.scrollLeft += e.deltaY;
        }
      }, { passive: false });
    }
  }, 60);

  // KaTeX 數學公式優雅渲染
  if (window.renderMathInElement) {
    renderMathInElement(container, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false }
      ],
      throwOnError: false
    });
  }
}

// ========================================================
// 🌿 產生筆記空白兩側手帳學習與植物裝飾插圖 HTML (Flank Decor)
// ========================================================
// 🌿 產生筆記空白兩側手帳學習與可愛卡通藤蔓裝飾 HTML (Flank Decor)
// 支援向下超長無縫流動延展，多階層豐富插圖與藤蔓伴隨全文至最底部，保證兩側零空白、零碰撞！
// ========================================================
function createFlankDecorHtml() {
  // UI/UX 深度優化：徹底移除兩側 160 張重複卡片干擾，回歸專注、純淨手帳空間
  return "";
}

// ========================================================
function renderNoteIllustrationsHtml(note) {
  const imgList = (Array.isArray(note.images) && note.images.length > 0)
    ? note.images
    : (note.image ? [{ src: note.image, caption: note.imageCaption || note.title || "" }] : []);
  if (imgList.length === 0) return "";
  return imgList.map((im, idx) => {
    const cap = im.caption || note.imageCaption || note.title || "";
    const safeCaption = cap.replace(/'/g, "\\'");
    const label = imgList.length > 1 ? `核心觀念插圖精華 (${idx + 1}/${imgList.length})` : "核心觀念插圖精華";
    return `
      <div class="book-illustration-block">
        <div class="illustration-header">
          <span class="illustration-tag">
            <i class="fa-solid fa-image"></i> ${label}
          </span>
          <button class="btn-zoom-img" onclick="openLightbox('${im.src}', '${safeCaption}')" title="點擊放大全螢幕查看">
            <i class="fa-solid fa-magnifying-glass-plus"></i> 點擊放大查看
          </button>
        </div>
        <div class="illustration-frame" onclick="openLightbox('${im.src}', '${safeCaption}')" title="點擊放大高清全螢幕對照">
          <img src="${im.src}" alt="${escapeHtml(note.title || '')}" class="illustration-img" loading="lazy">
          <div class="illustration-hover-overlay">
            <i class="fa-solid fa-expand"></i> 點擊放大高清全螢幕對照
          </div>
        </div>
        ${cap ? `<div class="illustration-caption"><i class="fa-solid fa-circle-info"></i> ${cap}</div>` : ''}
      </div>
    `;
  }).join("");
}

// 📖 產生精裝立體翻書模式 HTML (含頁碼、快捷標籤與插圖)
// ========================================================
function createOpenBookHtml(filtered, pageIdx) {
  const currentNote = filtered[pageIdx];
  const totalPages = filtered.length;
  const prevNote = pageIdx > 0 ? filtered[pageIdx - 1] : null;
  const nextNote = pageIdx < totalPages - 1 ? filtered[pageIdx + 1] : null;

  const animClass = shouldAnimatePageFlip
    ? (flipDirection === "next" ? "page-flip-next-enter" : "page-flip-prev-enter")
    : "";
  shouldAnimatePageFlip = false;

  // 1. 書頂快捷頁數標籤條 (Book Tabs Ribbon) - 支援顯示「⭐ 標記註記」與「📍 進度標籤」
  const currentMarked = isPageMarked(currentNote.id);
  const currentMemo = getPageMemo(currentNote.id);
  const progressEntry = getCurrentProgressEntry(currentStage, currentSubject);
  const progressNoteId = progressEntry ? progressEntry.noteId : null;
  const isCurrentProgress = progressNoteId === currentNote.id;
  const savedProgressIdx = progressNoteId ? filtered.findIndex(n => n.id === progressNoteId) : -1;

  const progressBannerHtml = (savedProgressIdx !== -1 || filtered.some(n => isPageMarked(n.id))) ? `
    <div class="reading-progress-banner">
      ${savedProgressIdx !== -1 ? `
        <div class="progress-banner-left">
          <span class="progress-banner-badge"><i class="fa-solid fa-location-dot"></i> 目前讀到第 ${savedProgressIdx + 1} 頁</span>
          <span class="progress-banner-title" title="${escapeHtml(filtered[savedProgressIdx].title)}">${escapeHtml(filtered[savedProgressIdx].title)}</span>
          ${savedProgressIdx !== pageIdx ? `
            <button type="button" class="progress-jump-btn" onclick="goToPage(${savedProgressIdx})">
              <i class="fa-solid fa-bolt"></i> 回到上次進度（第 ${savedProgressIdx + 1} 頁）
            </button>
          ` : `<span class="progress-here-chip">✨ 正在此頁</span>`}
        </div>
      ` : ''}
      ${filtered.some(n => isPageMarked(n.id)) ? `
        <div class="marked-quick-strip">
          <span class="marked-strip-label">⭐ 重點頁：</span>
          ${filtered.map((note, idx) => {
            if (!isPageMarked(note.id)) return '';
            const memo = getPageMemo(note.id);
            return `
              <button type="button" class="marked-quick-chip ${idx === pageIdx ? 'active' : ''}" onclick="goToPage(${idx})" title="${escapeHtml(note.title)}">
                第 ${idx + 1} 頁${memo ? ` · ${escapeHtml(memo)}` : ''}
              </button>
            `;
          }).join('')}
        </div>
      ` : ''}
    </div>
  ` : '';

  const tabsBarHtml = `
    ${progressBannerHtml}
    <div class="book-tabs-bar" role="tablist" aria-label="章節頁數快捷導覽">
      ${filtered.map((note, idx) => {
        const marked = isPageMarked(note.id);
        const memo = getPageMemo(note.id);
        const isProg = progressNoteId === note.id;
        return `
        <button class="book-tab-item ${idx === pageIdx ? 'active' : ''} ${marked ? 'is-marked' : ''} ${isProg ? 'is-progress' : ''}" 
          data-note-id="${note.id}"
          onclick="goToPage(${idx})" 
          title="${escapeHtml(note.title)}${memo ? `｜📝 註記：${escapeHtml(memo)}` : ''}${isProg ? '｜📍 目前讀到這' : ''}">
          ${memo ? `<span class="tab-memo-pill">${escapeHtml(memo)}</span>` : ''}
          <span class="tab-page-num">
            <i class="fa-solid fa-bookmark"></i> 第 ${idx + 1} 頁
            ${marked ? '<span class="tab-mark-star" title="已標記考前重點">⭐</span>' : ''}
            ${isProg ? '<span class="tab-progress-pin" title="目前閱讀進度">📍</span>' : ''}
          </span>
        </button>
      `;
      }).join('')}
    </div>
  `;

  // 2. 教學插圖區塊 (Illustration Card - 支援合併後多張圖片依序排列於文字下方)
  const illustrationHtml = renderNoteIllustrationsHtml(currentNote);

  // 3. 關鍵速查比較大表 (含單鍵翻牌背誦，100% 筆記本寬度自適應)
  const tableHtml = renderComparisonTableHtml(currentNote.table, currentNote.id);

  // 4. 隨堂自我檢測 (Quiz Panel)
  let quizHtml = "";
  if (currentNote.quiz && currentNote.quiz.length > 0) {
    quizHtml = currentNote.quiz.map((q, qIndex) => {
      const alreadySent = isQuizSentToWrongBook(currentNote.id, qIndex);
      const importUrl = alreadySent ? getWrongBookImportUrl(buildWrongBookPayload(currentNote, q, qIndex)) : "";
      return `
      <div class="quiz-panel" id="quiz-${currentNote.id}-${qIndex}">
        <div class="quiz-header">
          <span class="quiz-header-title"><img src="images/illustrations/sticker_flask.png" class="section-label-sticker" alt="隨堂測驗"> 隨堂觀念自我檢測</span>
          <span class="quiz-badge">點選即測即評</span>
        </div>
        <p class="quiz-question-text">${q.question}</p>
        <div class="quiz-options-list">
          ${q.options.map((opt, optIndex) => `
            <button class="quiz-opt-btn" 
              data-note-id="${currentNote.id}"
              data-q-idx="${qIndex}"
              data-opt-idx="${optIndex}"
              data-correct="${opt.correct}">
              <span class="quiz-opt-prefix">${opt.prefix}</span>
              <span class="quiz-opt-text">${opt.text}</span>
            </button>
          `).join("")}
        </div>
        <div class="quiz-feedback-box" id="feedback-${currentNote.id}-${qIndex}"></div>
        <div class="quiz-wrong-actions quiz-bottom-actions" id="quiz-bottom-actions-${currentNote.id}-${qIndex}">
          ${alreadySent ? `
            <span class="send-to-wrongbook-btn is-sent">
              <i class="fa-solid fa-circle-check"></i> 已加到麥麥錯題網站
            </span>
            <a href="${importUrl}" target="_blank" rel="noopener noreferrer" class="go-wrongbook-link">
              <i class="fa-solid fa-rocket"></i> 前往錯題網站複習 <i class="fa-solid fa-arrow-up-right-from-square"></i>
            </a>
          ` : `
            <button type="button" class="send-to-wrongbook-btn" onclick="sendQuizToWrongBook('${currentNote.id}', ${qIndex})">
              <i class="fa-solid fa-paper-plane"></i> 🎯 加到麥麥錯題網站
            </button>
          `}
        </div>
      </div>
    `;
    }).join("");
  }

  // 5. 底部主翻頁控制列 (依據使用者圖二指示：全面升級為 3D 卡通立體木板招牌與手繪飾圖)
  const bottomNavHtml = `
    <div class="book-bottom-nav">
      <div class="flip-btn-group">
        <!-- 上一頁大木牌按鈕 (卡通手繪風格) -->
        <button class="book-flip-btn btn-prev-action" onclick="prevPage()" ${pageIdx === 0 ? 'disabled' : ''} title="翻到上一頁">
          <span class="wood-sprout-accent">🌱</span>
          <span class="btn-main-label"><i class="fa-solid fa-chevron-left"></i> 上一頁</span>
          <span class="btn-sub-label">${prevNote ? `第 ${pageIdx} 頁：${prevNote.title}` : '已是第一頁'}</span>
        </button>

        <!-- 中間頁數卡通木質告示牌與進度圓點 -->
        <div class="page-indicator-wood-sign">
          <div class="page-indicator-text">
            <i class="fa-solid fa-bookmark"></i> 第 ${pageIdx + 1} 頁 / 共 ${totalPages} 頁
          </div>
          <div class="page-dots-list" title="頁碼跳頁">
            ${filtered.map((_, idx) => `
              <button class="page-dot-btn ${idx === pageIdx ? 'active' : ''}" 
                onclick="goToPage(${idx})" 
                title="跳至第 ${idx + 1} 頁"></button>
            `).join('')}
          </div>
        </div>

        <!-- 下一頁大木牌按鈕 (藍色魔法探險木牌) -->
        <button class="book-flip-btn btn-next-action" onclick="nextPage()" ${pageIdx === totalPages - 1 ? 'disabled' : ''} title="翻到下一頁">
          <span class="wood-sprout-accent">🌸</span>
          <span class="btn-main-label">下一頁 <i class="fa-solid fa-chevron-right"></i></span>
          <span class="btn-sub-label">${nextNote ? `第 ${pageIdx + 2} 頁：${nextNote.title}` : '<img src="images/illustrations/sticker_star.png" class="btn-mini-star" alt="星星"> 🎉 本單元全部完成'}</span>
        </button>
      </div>

      <div class="flip-shortcut-hint">
        <div class="shortcut-tip-content">
          <img src="images/illustrations/sticker_pencil.png" class="hint-cute-sticker" alt="鉛筆">
          <span>鍵盤快速鍵：可使用左右方向鍵 <b>← / →</b> 翻頁 · 手機平板支援左右滑動</span>
        </div>
        <button type="button" class="book-bottom-back-top" onclick="scrollToTop()" title="滑動回到最頂端">
          <i class="fa-solid fa-arrow-up"></i>
          <span>回到頂端</span>
          <span class="btn-top-sparkle">🚀</span>
        </button>
      </div>
    </div>
  `;

  // 組合手帳質感立體翻開書本 (外露彩色便籤標記貼 + 左側露出的青色外殼與橫線活頁紙)
  return `
    <div class="open-book-container">
      ${tabsBarHtml}

      <div class="notes-stage-layout">
        ${createFlankDecorHtml()}

        <div class="open-book-wrapper">
        <!-- 頂部手帳便籤突出標記貼 (參考圖頂部的彩色便利貼標籤) -->
        <div class="notebook-top-tabs" aria-hidden="true">
          <div class="notebook-tab-flag flag-amber" title="核心重點標記"></div>
          <div class="notebook-tab-flag flag-rose" title="精選考點標記"></div>
          <div class="notebook-tab-flag flag-teal" title="圖解速查標記"></div>
        </div>

        <!-- 左側層疊筆記紙外露底層 (參考圖左側突出的青色封皮護板與橫線活頁紙) -->
        <div class="notebook-left-sheets" aria-hidden="true">
          <!-- 底層青色封皮護板 -->
          <div class="sheet-layer sheet-backing-cover"></div>
          <!-- 橫線活頁筆記紙露出一角 -->
          <div class="sheet-layer sheet-lined-paper">
            <div class="lined-paper-ruled"></div>
          </div>
          <!-- 堆疊紙張側緣多層厚度 -->
          <div class="sheet-layer sheet-stacked-leaves"></div>
        </div>

        <!-- 右側堆疊紙張厚度 -->
        <div class="notebook-right-sheets" aria-hidden="true">
          <div class="sheet-layer sheet-stacked-leaves-right"></div>
        </div>

        <!-- 主筆記紙本體 (乾淨平整白紙，絕無中央凹下折痕) -->
        <div class="open-book-spread">
          <!-- 可愛和紙膠帶角落飾貼 -->
          <div class="washi-tape-sticker washi-top-left" aria-hidden="true"></div>
          <div class="washi-tape-sticker washi-top-right" aria-hidden="true"></div>

          <!-- 可愛手帳書本插圖貼紙標籤 -->
          <img src="images/illustrations/sticker_book.png" alt="筆記貼紙" class="notebook-sticker-badge" aria-hidden="true">

          <!-- 復古金色書角裝飾 -->
          <div class="book-corner top-left"></div>
          <div class="book-corner top-right"></div>
          <div class="book-corner bottom-left"></div>
          <div class="book-corner bottom-right"></div>

          <!-- 絲質書籤飄帶 -->
          <div class="book-ribbon" style="background: linear-gradient(180deg, var(--subj-${currentNote.subject}) 0%, var(--primary-hover) 100%);"></div>

          <!-- 兩側層疊立體書頁頁緣飾邊 (Book Deck Edges) -->
          <div class="book-deck-pages left-deck"></div>
          <div class="book-deck-pages right-deck"></div>
          <div class="book-side-flourish left-flourish"><i class="fa-solid fa-leaf"></i></div>
          <div class="book-side-flourish right-flourish"><i class="fa-solid fa-leaf"></i></div>

          <!-- 懸浮左側翻頁翅膀 -->
          <button class="book-side-nav prev-side" onclick="prevPage()" ${pageIdx === 0 ? 'disabled' : ''} title="上一頁">
            <i class="fa-solid fa-chevron-left"></i>
          </button>

          <!-- 懸浮右側翻頁翅膀 -->
          <button class="book-side-nav next-side" onclick="nextPage()" ${pageIdx === totalPages - 1 ? 'disabled' : ''} title="下一頁">
            <i class="fa-solid fa-chevron-right"></i>
          </button>

        <!-- 書本內頁內容 -->
        <article class="book-page-body ${animClass}" id="${currentNote.id}">
          <!-- Running Header (頁首資訊含頂部快捷翻頁控制列 - 卡通手繪風格小木牌與花枝分隔線) -->
          <div class="book-running-head">
            <div class="book-running-left">
              <span class="stage-badge badge-${currentNote.stage || 'review'}">
                <i class="fa-solid ${getStageMeta(currentNote.stage).icon}"></i> ${currentNote.stageName || getStageMeta(currentNote.stage).name} · ${currentNote.volume || ''}
              </span>
              <span class="subject-badge badge-${currentNote.subject}">
                <i class="fa-solid ${getSubjectDisplayIcon(currentNote)}"></i> ${getSubjectDisplayName(currentNote)}
              </span>
              <span class="unit-tag"><i class="fa-solid fa-seedling"></i> ${currentNote.unit || ''}</span>
              <span class="concept-tag"><i class="fa-solid fa-feather-pointed"></i> ${currentNote.gradeVersion || currentNote.grade || ''}</span>
              ${renderPortalSourceBadge(currentNote)}
            </div>

            <!-- 頂部即時翻頁控制區塊 (免滾動至底部即可翻頁) -->
            <div class="book-top-flip-bar">
              <button type="button" class="book-top-btn mark-page-btn ${currentMarked ? 'is-marked' : ''}" 
                data-note-id="${currentNote.id}"
                aria-pressed="${currentMarked ? 'true' : 'false'}"
                onclick="openPageMarkModal('${currentNote.id}')" 
                title="${currentMarked ? '點擊編輯註記或取消標記' : '標記這頁並寫下簡短註記'}">
                <i class="${currentMarked ? 'fa-solid' : 'fa-regular'} fa-star"></i> ${currentMarked ? (currentMemo ? `已標記：${escapeHtml(currentMemo)}` : '已標記重點') : '標記這頁'}
              </button>
              <button type="button" class="book-top-btn progress-bookmark-btn ${isCurrentProgress ? 'is-progress' : ''}" 
                data-note-id="${currentNote.id}"
                aria-pressed="${isCurrentProgress ? 'true' : 'false'}"
                onclick="toggleProgressBookmark('${currentNote.id}')" 
                title="${isCurrentProgress ? '點擊取消進度標籤' : '設為目前讀到這頁，下次直接從這頁開始'}">
                <i class="fa-solid fa-location-dot"></i> ${isCurrentProgress ? '讀到這頁' : '進度標籤'}
              </button>
              <button type="button" class="book-top-btn auto-progress-btn ${isAutoProgressEnabled() ? 'is-auto-on' : ''}" 
                aria-pressed="${isAutoProgressEnabled() ? 'true' : 'false'}"
                onclick="toggleAutoProgress()" 
                title="開啟後翻到哪一頁就自動記為進度，關掉網站重開也會回到這頁">
                <i class="fa-solid fa-rotate"></i> 自動進度：${isAutoProgressEnabled() ? '開' : '關'}
              </button>
              <button class="book-top-btn" onclick="prevPage()" ${pageIdx === 0 ? 'disabled' : ''} title="上一頁">
                <i class="fa-solid fa-chevron-left"></i> 上一頁
              </button>
              <div class="book-page-stamp">
                <i class="fa-solid fa-bookmark"></i> 第 ${pageIdx + 1} 頁 / 共 ${totalPages} 頁
              </div>
              <button class="book-top-btn next-top-btn" onclick="nextPage()" ${pageIdx === totalPages - 1 ? 'disabled' : ''} title="下一頁">
                下一頁 <i class="fa-solid fa-chevron-right"></i>
              </button>
            </div>
          </div>

          <!-- 筆記大標題 -->
          <h2 class="note-title">${currentNote.title}</h2>
          ${currentMemo ? `
            <button type="button" class="page-memo-banner" onclick="openPageMarkModal('${currentNote.id}')" title="點擊編輯這頁註記">
              <span class="memo-banner-icon">📝</span>
              <span class="memo-banner-text">本頁註記：<b>${escapeHtml(currentMemo)}</b></span>
              <span class="memo-banner-edit"><i class="fa-solid fa-pen"></i> 編輯</span>
            </button>
          ` : ''}

          <!-- 精選教學插圖區塊 -->
          ${illustrationHtml}

          <!-- 核心觀念精粹 (若有) -->
          ${currentNote.coreConcepts && currentNote.coreConcepts.length > 0 ? `
          <div class="section-block">
            <div class="section-label">
              <img src="images/illustrations/sticker_pencil.png" class="section-label-sticker" alt="魔法鉛筆">
              <span>核心觀念精粹</span>
            </div>
            <ul class="concepts-list">
              ${currentNote.coreConcepts.map(c => `<li>${formatRichText(c)}</li>`).join("")}
            </ul>
          </div>
          ` : ''}

          <!-- 縱貫時序全景時間線 (若有) -->
          ${currentNote.timeline ? renderTimelineHtml(currentNote.timeline, currentNote.id) : ''}

          <!-- 關鍵速查比較大表 -->
          ${tableHtml}

          <!-- 相容 Markdown content 欄位渲染 -->
          ${!tableHtml && (!currentNote.coreConcepts || currentNote.coreConcepts.length === 0) ? renderMarkdownContentFallback(currentNote) : ''}

          <!-- 黃金記憶口訣 -->
          ${currentNote.mnemonic ? `
            <div class="mnemonic-box">
              <div class="box-title">
                <img src="images/illustrations/sticker_star.png" class="section-label-sticker" alt="星星">
                <span>黃金記憶口訣與秒殺密碼</span>
              </div>
              <div>${currentNote.mnemonic}</div>
            </div>
          ` : ''}

          <!-- 隨堂即時自我檢測 -->
          ${quizHtml}

          <!-- 本頁筆記操作列：卡通手繪木牌刪除本頁筆記 (依使用者指示徹底告別膠囊與預設線條，融入可愛插圖) -->
          <div class="note-page-action-footer">
            <div class="footer-action-flank flank-left">
              <img src="images/illustrations/sticker_pencil.png" alt="魔法鉛筆" class="footer-sticker-icon sticker-pencil-dance">
              <span class="footer-cute-prompt">🌱 觀念記熟了？</span>
            </div>
            <button type="button" class="btn-delete-page-note" onclick="openDeleteConfirmModal('${currentNote.id}')" title="刪除本頁筆記">
              <span class="btn-wood-sprout-accent">🌸</span>
              <span class="btn-wood-icon-wrap"><i class="fa-solid fa-trash-can"></i></span>
              <span class="btn-wood-label">刪除本頁筆記</span>
              <span class="btn-wood-sparkle">✨</span>
            </button>
            <div class="footer-action-flank flank-right">
              <span class="footer-cute-prompt">可隨時安心移除 📖</span>
              <img src="images/illustrations/sticker_star.png" alt="星星獎章" class="footer-sticker-icon sticker-star-dance">
            </div>
          </div>

          <!-- Running Footer (頁尾資訊) -->
          <div class="book-running-footer">
            <div class="book-footer-branding">
              <img src="images/illustrations/sticker_book.png" alt="書本貼紙" class="footer-mini-sticker">
              <span>麥麥筆記 · 學科重點精華庫</span>
              <img src="images/illustrations/sticker_star.png" alt="星星貼紙" class="footer-mini-sticker">
            </div>
            <div class="book-footer-pagenum">
              - 第 ${pageIdx + 1} 頁 -
            </div>
          </div>
        </article>
      </div>
    </div>
  </div>

  <!-- 底部翻頁主控制中心 -->
  ${bottomNavHtml}
</div>
`;
}

// 備用：清單連續瀏覽模式 Note Card HTML
function createNoteCardHtml(note) {
  const illustrationHtml = renderNoteIllustrationsHtml(note);

  // 關鍵速查比較大表 (含單鍵翻牌背誦，100% 筆記本寬度自適應)
  const tableHtml = renderComparisonTableHtml(note.table, note.id);

  let quizHtml = "";
  if (note.quiz && note.quiz.length > 0) {
    quizHtml = note.quiz.map((q, qIndex) => {
      const alreadySent = isQuizSentToWrongBook(note.id, qIndex);
      const importUrl = alreadySent ? getWrongBookImportUrl(buildWrongBookPayload(note, q, qIndex)) : "";
      return `
      <div class="quiz-panel" id="quiz-${note.id}-${qIndex}">
        <div class="quiz-header">
          <span class="quiz-header-title"><i class="fa-solid fa-circle-question"></i> 隨堂觀念自我檢測</span>
          <span class="quiz-badge">點選即測即評</span>
        </div>
        <p class="quiz-question-text">${q.question}</p>
        <div class="quiz-options-list">
          ${q.options.map((opt, optIndex) => `
            <button class="quiz-opt-btn" 
              data-note-id="${note.id}"
              data-q-idx="${qIndex}"
              data-opt-idx="${optIndex}"
              data-correct="${opt.correct}">
              <span class="quiz-opt-prefix">${opt.prefix}</span>
              <span class="quiz-opt-text">${opt.text}</span>
            </button>
          `).join("")}
        </div>
        <div class="quiz-feedback-box" id="feedback-${note.id}-${qIndex}"></div>
        <div class="quiz-wrong-actions quiz-bottom-actions" id="quiz-bottom-actions-${note.id}-${qIndex}">
          ${alreadySent ? `
            <span class="send-to-wrongbook-btn is-sent">
              <i class="fa-solid fa-circle-check"></i> 已加到麥麥錯題網站
            </span>
            <a href="${importUrl}" target="_blank" rel="noopener noreferrer" class="go-wrongbook-link">
              <i class="fa-solid fa-rocket"></i> 前往錯題網站複習 <i class="fa-solid fa-arrow-up-right-from-square"></i>
            </a>
          ` : `
            <button type="button" class="send-to-wrongbook-btn" onclick="sendQuizToWrongBook('${note.id}', ${qIndex})">
              <i class="fa-solid fa-paper-plane"></i> 🎯 加到麥麥錯題網站
            </button>
          `}
        </div>
      </div>
    `;
    }).join("");
  }

  return `
    <article class="note-card" id="${note.id}">
      <div class="card-top-header">
        <div class="tags-group">
          <button type="button" class="book-top-btn mark-page-btn ${isPageMarked(note.id) ? 'is-marked' : ''}" 
            data-note-id="${note.id}"
            aria-pressed="${isPageMarked(note.id) ? 'true' : 'false'}"
            onclick="openPageMarkModal('${note.id}')" 
            title="${isPageMarked(note.id) ? '點擊編輯註記或取消標記' : '標記這頁並寫下簡短註記'}">
            <i class="${isPageMarked(note.id) ? 'fa-solid' : 'fa-regular'} fa-star"></i> ${isPageMarked(note.id) ? (getPageMemo(note.id) ? `已標記：${escapeHtml(getPageMemo(note.id))}` : '已標記重點') : '標記這頁'}
          </button>
          <button type="button" class="book-top-btn progress-bookmark-btn ${getCurrentProgressEntry(currentStage, currentSubject)?.noteId === note.id ? 'is-progress' : ''}" 
            data-note-id="${note.id}"
            aria-pressed="${getCurrentProgressEntry(currentStage, currentSubject)?.noteId === note.id ? 'true' : 'false'}"
            onclick="toggleProgressBookmark('${note.id}')" 
            title="${getCurrentProgressEntry(currentStage, currentSubject)?.noteId === note.id ? '點擊取消進度標籤' : '設為目前讀到這頁'}">
            <i class="fa-solid fa-location-dot"></i> ${getCurrentProgressEntry(currentStage, currentSubject)?.noteId === note.id ? '讀到這頁' : '進度標籤'}
          </button>
          <span class="stage-badge badge-${note.stage || 'review'}">
            <i class="fa-solid ${getStageMeta(note.stage).icon}"></i> ${note.stageName || getStageMeta(note.stage).name} · ${note.volume || ''}
          </span>
          <span class="subject-badge badge-${note.subject}">
            <i class="fa-solid ${getSubjectDisplayIcon(note)}"></i> ${getSubjectDisplayName(note)}
          </span>
          <span class="unit-tag">${note.unit || ''}</span>
          <span class="concept-tag">${note.gradeVersion || note.grade || ''}</span>
          ${renderPortalSourceBadge(note)}
        </div>
      </div>

      <h2 class="note-title">${note.title}</h2>

      ${illustrationHtml}

      ${note.coreConcepts && note.coreConcepts.length > 0 ? `
      <div class="section-block">
        <div class="section-label"><i class="fa-solid fa-lightbulb"></i> 核心觀念精粹</div>
        <ul class="concepts-list">
          ${note.coreConcepts.map(c => `<li>${formatRichText(c)}</li>`).join("")}
        </ul>
      </div>
      ` : ''}

      <!-- 縱貫時序全景時間線 (若有) -->
      ${note.timeline ? renderTimelineHtml(note.timeline, note.id) : ''}

      ${tableHtml}

      ${!tableHtml && (!note.coreConcepts || note.coreConcepts.length === 0) ? renderMarkdownContentFallback(note) : ''}

      ${note.mnemonic ? `
        <div class="mnemonic-box">
          <div class="box-title"><i class="fa-solid fa-star"></i> 黃金記憶口訣與秒殺密碼</div>
          <div>${note.mnemonic}</div>
        </div>
      ` : ''}

      ${quizHtml}

      <!-- 本頁筆記操作列：卡通手繪木牌刪除本頁筆記 (依使用者指示徹底告別膠囊與預設線條，融入可愛插圖) -->
      <div class="note-page-action-footer">
        <div class="footer-action-flank flank-left">
          <img src="images/illustrations/sticker_pencil.png" alt="魔法鉛筆" class="footer-sticker-icon sticker-pencil-dance">
          <span class="footer-cute-prompt">🌱 觀念記熟了？</span>
        </div>
        <button type="button" class="btn-delete-page-note" onclick="openDeleteConfirmModal('${note.id}')" title="刪除本頁筆記">
          <span class="btn-wood-sprout-accent">🌸</span>
          <span class="btn-wood-icon-wrap"><i class="fa-solid fa-trash-can"></i></span>
          <span class="btn-wood-label">刪除本頁筆記</span>
          <span class="btn-wood-sparkle">✨</span>
        </button>
        <div class="footer-action-flank flank-right">
          <span class="footer-cute-prompt">可隨時安心移除 📖</span>
          <img src="images/illustrations/sticker_star.png" alt="星星獎章" class="footer-sticker-icon sticker-star-dance">
        </div>
      </div>
    </article>
  `;
}

function renderAllOptionsExplanationHtml(q, selectedOptIdx) {
  if (!q || !Array.isArray(q.options)) return "";
  return `
    <ul class="quiz-all-explanations">
      ${q.options.map((opt, idx) => {
        const isPicked = idx === selectedOptIdx;
        if (opt.correct) {
          return `<li class="quiz-exp-item is-correct-exp"><span class="exp-badge-ok">✅ (${opt.prefix}) 正解</span> ${opt.explanation || ''}</li>`;
        }
        return `<li class="quiz-exp-item is-wrong-exp ${isPicked ? 'is-user-picked' : ''}"><span class="exp-badge-no">❌ (${opt.prefix})${isPicked ? ' 你的選擇' : ''}</span> ${opt.explanation || ''}</li>`;
      }).join("")}
    </ul>
  `;
}

// 測驗答題監聽
function attachQuizListeners(container, dataList) {
  container.querySelectorAll(".quiz-opt-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const noteId = btn.dataset.noteId;
      const qIdx = parseInt(btn.dataset.qIdx);
      const optIdx = parseInt(btn.dataset.optIdx);
      const isCorrect = btn.dataset.correct === "true";

      const note = dataList.find(n => n.id === noteId);
      if (!note || !note.quiz || !note.quiz[qIdx]) return;
      const q = note.quiz[qIdx];
      const selectedOpt = q.options[optIdx];

      const quizPanel = document.getElementById(`quiz-${noteId}-${qIdx}`);
      const feedbackBox = document.getElementById(`feedback-${noteId}-${qIdx}`);
      if (!quizPanel || !feedbackBox) return;

      const allBtns = quizPanel.querySelectorAll(".quiz-opt-btn");

      if (isCorrect) {
        allBtns.forEach(b => {
          b.disabled = true;
          if (b.dataset.correct === "true") b.classList.add("is-correct");
          else b.classList.remove("is-wrong");
        });
        feedbackBox.className = "quiz-feedback-box show-correct";
        feedbackBox.style.display = "";
        feedbackBox.innerHTML = `
          <div style="font-weight: 800; font-size: 1.25rem; margin-bottom: 8px; display: flex; align-items: center; gap: 10px;">
            <img src="images/illustrations/sticker_star.png" alt="星星獎章" class="quiz-correct-star">
            <span>🎉 答對了！太厲害了！</span>
          </div>
          ${renderAllOptionsExplanationHtml(q, optIdx)}
        `;
      } else {
        btn.classList.add("is-wrong");
        feedbackBox.className = "quiz-feedback-box show-wrong";
        feedbackBox.style.display = "";
        const alreadySent = isQuizSentToWrongBook(noteId, qIdx);
        const importUrl = alreadySent ? getWrongBookImportUrl(buildWrongBookPayload(note, q, qIdx)) : "";
        feedbackBox.innerHTML = `
          <div style="font-weight: 800; font-size: 1.25rem; margin-bottom: 8px;"><i class="fa-solid fa-circle-xmark"></i> ❌ 答案不太對喔！看看各選項解析：</div>
          ${renderAllOptionsExplanationHtml(q, optIdx)}
          <div class="quiz-wrong-actions" id="wrong-actions-${noteId}-${qIdx}">
            <button type="button" class="retry-quiz-btn" onclick="retryQuiz('${noteId}', ${qIdx})"><i class="fa-solid fa-rotate-left"></i> 重新作答</button>
            ${alreadySent ? `
              <span class="send-to-wrongbook-btn is-sent">
                <i class="fa-solid fa-circle-check"></i> 已傳送到錯題本
              </span>
              <a href="${importUrl}" target="_blank" rel="noopener noreferrer" class="go-wrongbook-link">
                <i class="fa-solid fa-rocket"></i> 前往錯題網站複習 <i class="fa-solid fa-arrow-up-right-from-square"></i>
              </a>
            ` : `
              <button type="button" class="send-to-wrongbook-btn" onclick="sendQuizToWrongBook('${noteId}', ${qIdx})">
                <i class="fa-solid fa-paper-plane"></i> 🎯 傳送到錯題本複習
              </button>
            `}
          </div>
        `;
      }
    });
  });
}

window.retryQuiz = function(noteId, qIdx) {
  const quizPanel = document.getElementById(`quiz-${noteId}-${qIdx}`);
  const feedbackBox = document.getElementById(`feedback-${noteId}-${qIdx}`);
  if (!quizPanel || !feedbackBox) return;

  quizPanel.querySelectorAll(".quiz-opt-btn").forEach(b => {
    b.disabled = false;
    b.classList.remove("is-correct", "is-wrong");
  });
  feedbackBox.className = "quiz-feedback-box";
  feedbackBox.style.display = "";
  feedbackBox.innerHTML = "";
};

// 🃏 翻牌遮蔽背誦功能 (單一切換按鈕，100% 零漏字)
window.toggleMaskMode = function(tableId) {
  const table = document.getElementById(tableId);
  const btn = document.getElementById(`btn-mask-${tableId}`);
  if (!table) return;

  const isMasked = table.classList.toggle("is-masked");
  if (btn) {
    if (isMasked) {
      btn.classList.add("is-active");
      btn.innerHTML = `<i class="fa-solid fa-eye"></i> 退出背誦模式（顯示全部答案）`;
      table.querySelectorAll("tbody td.mask-cell").forEach(cell => {
        cell.classList.remove("is-revealed");
      });
    } else {
      btn.classList.remove("is-active");
      btn.innerHTML = `<i class="fa-solid fa-graduation-cap"></i> 進入翻牌背誦模式`;
      table.querySelectorAll("tbody td.mask-cell").forEach(cell => {
        cell.classList.remove("is-revealed");
      });
    }
  }
};

window.toggleCell = function(cell) {
  const table = cell.closest(".note-table");
  if (!table || !table.classList.contains("is-masked")) return;
  cell.classList.toggle("is-revealed");
};

// 🔍 高清插圖燈箱控制
window.openLightbox = function(imgSrc, caption) {
  const box = document.getElementById("image-lightbox");
  const img = document.getElementById("lightbox-img");
  const cap = document.getElementById("lightbox-caption");
  if (!box || !img) return;
  img.src = imgSrc;
  if (cap) cap.textContent = caption || "";
  box.classList.add("active");
  document.body.style.overflow = "hidden";
};

window.closeLightbox = function(e) {
  const box = document.getElementById("image-lightbox");
  if (!box) return;
  box.classList.remove("active");
  document.body.style.overflow = "";
};

function updateTabCounts() {
  const dataList = getAllNotesData();
  const currentStageNotes = (currentStage === "all") 
    ? dataList 
    : dataList.filter(n => (n.stage || "review") === currentStage);

  document.querySelectorAll(".subject-tab-btn").forEach(btn => {
    const subj = btn.dataset.subject;
    const badge = btn.querySelector(".badge-count");
    if (badge) {
      if (subj === "all") {
        badge.textContent = currentStageNotes.length;
      } else {
        const count = currentStageNotes.filter(n => n.subject === subj).length;
        badge.textContent = count;
      }
    }
  });

  // 更新筆記本書架上的重點總數計數徽章
  const reviewTotal = dataList.filter(n => (n.stage || "review") === "review").length;
  const review3Total = dataList.filter(n => n.stage === "review3").length;
  const progressTotal = dataList.filter(n => n.stage === "progress").length;
  const reviewCountEl = document.getElementById("badge-review-total");
  const review3CountEl = document.getElementById("badge-review3-total");
  const progressCountEl = document.getElementById("badge-progress-total");
  if (reviewCountEl) reviewCountEl.textContent = `${reviewTotal} 則重點`;
  if (review3CountEl) review3CountEl.textContent = `${review3Total} 則重點`;
  if (progressCountEl) progressCountEl.textContent = `${progressTotal} 則重點`;
}

// ========================================================
// 📲 PWA (Progressive Web App) 全功能安裝與多端適配系統
// ========================================================

window.deferredPrompt = null;

// 捕獲 Android Chrome / Edge 原生安裝事件
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  window.deferredPrompt = e;
  updatePWAInstallVisibility();
});

// 監聽成功安裝事件
window.addEventListener("appinstalled", () => {
  localStorage.setItem("miley_notes_pwa_installed", "true");
  document.documentElement.classList.add("is-pwa-standalone");
  window.deferredPrompt = null;
  updatePWAInstallVisibility();
});

// 初始化 PWA 狀態
function initPWA() {
  updatePWAInstallVisibility();

  // 若使用者已手動關閉過底端提示，在該 session 中不再彈出
  if (sessionStorage.getItem("miley_notes_pwa_dismissed") === "true") {
    const banner = document.getElementById("pwa-bottom-bar");
    if (banner) banner.style.display = "none";
  }
}

// 更新安裝按鈕與提示列能見度（僅在真正 Standalone 獨立 App 視窗模式時自動隱藏）
function updatePWAInstallVisibility() {
  const isStandalone = (window.matchMedia && (
                          window.matchMedia('(display-mode: standalone)').matches ||
                          window.matchMedia('(display-mode: fullscreen)').matches ||
                          window.matchMedia('(display-mode: minimal-ui)').matches
                        )) ||
                        window.navigator.standalone === true ||
                        window.location.search.indexOf('source=pwa') !== -1;

  if (isStandalone) {
    document.documentElement.classList.add("is-pwa-standalone");
    const topBtn = document.getElementById("btn-top-install");
    if (topBtn) topBtn.style.display = "none";
    const banner = document.getElementById("pwa-bottom-bar");
    if (banner) banner.style.display = "none";
  }
}

// 核心安裝觸發器
window.triggerPWAInstall = function() {
  const ua = (navigator.userAgent || "").toLowerCase();
  const isIOS = /ipad|iphone|ipod/.test(ua) && !window.MSStream;

  // 1. Android / Chrome / Edge 原生一鍵安裝
  if (window.deferredPrompt) {
    window.deferredPrompt.prompt();
    window.deferredPrompt.userChoice.then((choice) => {
      if (choice && choice.outcome === "accepted") {
        localStorage.setItem("miley_notes_pwa_installed", "true");
        document.documentElement.classList.add("is-pwa-standalone");
        updatePWAInstallVisibility();
      }
      window.deferredPrompt = null;
    });
    return;
  }

  // 2. iOS Safari (iPhone / iPad 加入主畫面圖文導引)
  if (isIOS) {
    const iosModal = document.getElementById("iosInstallModal");
    if (iosModal) {
      iosModal.classList.remove("hidden");
      iosModal.classList.add("active");
    } else {
      alert("📲 請點擊 Safari 底部「分享」按鈕 📤 ➜ 滑動選擇「加入主畫面 ➕」即可！");
    }
    return;
  }

  // 3. 通用瀏覽器備援引導彈窗
  const guideModal = document.getElementById("androidInstallGuideModal");
  if (guideModal) {
    guideModal.classList.remove("hidden");
    guideModal.classList.add("active");
  } else {
    alert("📲 請點擊瀏覽器右上角選單 ⋮ ➜ 選擇「安裝應用程式」或「加到主畫面」即可安裝！");
  }
};

// 關閉底端 PWA 安裝提示列
window.dismissPWABanner = function() {
  sessionStorage.setItem("miley_notes_pwa_dismissed", "true");
  const banner = document.getElementById("pwa-bottom-bar");
  if (banner) {
    banner.classList.add("pwa-banner-dismissed");
    setTimeout(() => {
      banner.style.display = "none";
    }, 300);
  }
};

// 點擊彈窗遮罩關閉彈窗
window.closeModalOnBackdrop = function(e, modalId) {
  if (e && e.target && e.target.id === modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove("active");
      modal.classList.add("hidden");
    }
  }
};

// ========================================================
// ☁️ 跨裝置即時雲端同步模組 (Supabase: 筆記/標記/註記/進度)
// ========================================================
window.NotesCloudSync = {
  SUPABASE_URL: "https://gkablmvucuvokkebmaeq.supabase.co",
  SUPABASE_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdrYWJsbXZ1Y3V2b2trZWJtYWVxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk5ODQzNzcsImV4cCI6MjEwNTU2MDM3N30.t9cqObH7T4m7s-N4yoApsPnlMxnAJe6V_12K6mXvMnw",
  SYNC_DOC_ID: "miley_notes_primary_sync",
  LOCAL_MODIFIED_KEY: "maimai_notes_local_modified_ts",
  isSyncing: false,
  pushTimer: null,
  initialized: false,

  markLocalModified: function() {
    try {
      localStorage.setItem(this.LOCAL_MODIFIED_KEY, String(Date.now()));
    } catch (e) {}
  },

  getLocalModifiedTs: function() {
    try {
      return parseInt(localStorage.getItem(this.LOCAL_MODIFIED_KEY) || "0", 10) || 0;
    } catch (e) {
      return 0;
    }
  },

  updateSyncBadge: function(text, isBusy) {
    const btn = document.getElementById("btn-cloud-sync");
    const label = document.getElementById("cloud-sync-label");
    if (label && text) label.textContent = text;
    if (btn) btn.classList.toggle("is-syncing", !!isBusy);
  },

  buildPayload: function() {
    let customNotes = [];
    try {
      const raw = localStorage.getItem("maimai_custom_notes");
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) customNotes = parsed;
    } catch (e) {}

    return {
      timestamp: this.getLocalModifiedTs() || Date.now(),
      customNotes,
      markedPages: getMarkedPages(),
      pageMemos: getPageMemos(),
      readingProgress: getReadingProgressMap(),
      autoProgressEnabled: isAutoProgressEnabled(),
      deletedIds: getDeletedNoteIds(),
      sentQuizzes: getSentQuizzes()
    };
  },

  schedulePush: function() {
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushToCloud(false);
    }, 450);
  },

  pushToCloud: async function(showNotify) {
    if (this.isSyncing) return;
    this.isSyncing = true;
    this.updateSyncBadge("同步中...", true);
    try {
      const payload = this.buildPayload();
      const res = await fetch(`${this.SUPABASE_URL}/rest/v1/user_sync_progress`, {
        method: "POST",
        headers: {
          "apikey": this.SUPABASE_KEY,
          "Authorization": `Bearer ${this.SUPABASE_KEY}`,
          "Content-Type": "application/json",
          "Prefer": "resolution=merge-duplicates"
        },
        body: JSON.stringify({
          id: this.SYNC_DOC_ID,
          device_name: /mobile|iphone|ipad|android/i.test(navigator.userAgent) ? "Mobile" : "Desktop",
          last_updated: new Date().toISOString(),
          progress_data: payload
        })
      });
      if (res.ok || res.status === 201 || res.status === 204) {
        this.updateSyncBadge("已同步", false);
        if (showNotify) showToast("☁️ 已成功同步至雲端（手機／電腦即時互通）");
      } else {
        this.updateSyncBadge("同步重試", false);
      }
    } catch (e) {
      console.warn("Notes cloud push failed:", e);
      this.updateSyncBadge("離線暫存", false);
    } finally {
      this.isSyncing = false;
    }
  },

  pullFromCloud: async function(showNotify) {
    if (this.isSyncing) return;
    this.isSyncing = true;
    this.updateSyncBadge("同步中...", true);
    try {
      const res = await fetch(`${this.SUPABASE_URL}/rest/v1/user_sync_progress?id=eq.${this.SYNC_DOC_ID}&select=progress_data,last_updated`, {
        method: "GET",
        headers: {
          "apikey": this.SUPABASE_KEY,
          "Authorization": `Bearer ${this.SUPABASE_KEY}`
        }
      });
      if (!res.ok) {
        this.updateSyncBadge("已連線", false);
        return;
      }
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length === 0 || !rows[0].progress_data) {
        // 雲端尚無資料，若本機有資料則直接推送建立初始雲端備份
        this.isSyncing = false;
        const localPayload = this.buildPayload();
        if (localPayload.customNotes.length > 0 || localPayload.markedPages.length > 0 || Object.keys(localPayload.readingProgress).length > 0) {
          await this.pushToCloud(false);
        } else {
          this.updateSyncBadge("已同步", false);
        }
        return;
      }

      const cloud = rows[0].progress_data;
      const cloudTs = Number(cloud.timestamp || 0);
      const localTs = this.getLocalModifiedTs();
      let changed = false;

      // 1. 合併 deletedIds（取聯集）
      const localDeleted = getDeletedNoteIds();
      const cloudDeleted = Array.isArray(cloud.deletedIds) ? cloud.deletedIds : [];
      const mergedDeleted = Array.from(new Set([...localDeleted, ...cloudDeleted]));
      if (mergedDeleted.length !== localDeleted.length) {
        saveDeletedNoteIds(mergedDeleted);
        changed = true;
      }

      // 2. 合併 sentQuizzes（取聯集）
      const localSent = getSentQuizzes();
      const cloudSent = Array.isArray(cloud.sentQuizzes) ? cloud.sentQuizzes : [];
      const mergedSent = Array.from(new Set([...localSent, ...cloudSent]));
      if (mergedSent.length !== localSent.length) {
        localStorage.setItem(SENT_QUIZZES_KEY, JSON.stringify(mergedSent));
      }

      // 3. 合併 customNotes（依 id 或 title 去重，並排除已刪除）
      let localCustom = [];
      try {
        const rawC = localStorage.getItem("maimai_custom_notes");
        localCustom = rawC ? JSON.parse(rawC) : [];
        if (!Array.isArray(localCustom)) localCustom = [];
      } catch (e) { localCustom = []; }
      const cloudCustom = Array.isArray(cloud.customNotes) ? cloud.customNotes : [];

      const customMap = new Map();
      const trustCloud = (cloudTs > localTs && cloudCustom.length > 0);
      const sourceOrder = trustCloud ? cloudCustom : [...cloudCustom, ...localCustom];
      sourceOrder.forEach(n => {
        if (!n || !n.id || mergedDeleted.includes(n.id)) return;
        if (!customMap.has(n.id)) customMap.set(n.id, n);
      });
      if (trustCloud) {
        // 若本機有在雲端時間戳之後才剛新增的筆記，仍予以保留
        localCustom.forEach(n => {
          if (!n || !n.id || mergedDeleted.includes(n.id) || customMap.has(n.id)) return;
          if (getPortalNoteTimestamp(n) > cloudTs) customMap.set(n.id, n);
        });
      }
      const { list: mergedCustom, migrated: cloudMigrated } = migrateReview3PortalNotes(
        Array.from(customMap.values()).sort((a, b) => getPortalNoteTimestamp(a) - getPortalNoteTimestamp(b))
      );
      const customFingerprint = (arr) => arr.map(x => `${x.id}|${x.stage}|${x.title}|${(x.coreConcepts||[]).length}|${x.quiz?.[0]?.question||""}`).join(";;");
      if (cloudMigrated || customFingerprint(mergedCustom) !== customFingerprint(localCustom)) {
        localStorage.setItem("maimai_custom_notes", JSON.stringify(mergedCustom));
        changed = true;
      }

      // 4. 標記這頁、註記與閱讀進度：若雲端較新或本機為空，套用雲端狀態；若本機較新，保留本機並推上雲端
      const localMarked = getMarkedPages();
      const cloudMarked = Array.isArray(cloud.markedPages) ? cloud.markedPages : [];
      const localMemos = getPageMemos();
      const cloudMemos = (cloud.pageMemos && typeof cloud.pageMemos === "object") ? cloud.pageMemos : {};
      const localProg = getReadingProgressMap();
      const cloudProg = (cloud.readingProgress && typeof cloud.readingProgress === "object") ? cloud.readingProgress : {};

      const shouldApplyCloudState = (cloudTs > localTs) || (localTs === 0 && (cloudMarked.length > 0 || Object.keys(cloudMemos).length > 0 || Object.keys(cloudProg).length > 0));
      if (shouldApplyCloudState) {
        if (JSON.stringify(cloudMarked) !== JSON.stringify(localMarked)) {
          localStorage.setItem(MARKED_PAGES_KEY, JSON.stringify(cloudMarked));
          changed = true;
        }
        if (JSON.stringify(cloudMemos) !== JSON.stringify(localMemos)) {
          localStorage.setItem(PAGE_MEMOS_KEY, JSON.stringify(cloudMemos));
          changed = true;
        }
        if (JSON.stringify(cloudProg) !== JSON.stringify(localProg)) {
          localStorage.setItem(READING_PROGRESS_KEY, JSON.stringify(cloudProg));
          changed = true;
        }
        if (typeof cloud.autoProgressEnabled === "boolean") {
          const curAuto = isAutoProgressEnabled();
          if (cloud.autoProgressEnabled !== curAuto) {
            localStorage.setItem(AUTO_PROGRESS_KEY, cloud.autoProgressEnabled ? "true" : "false");
            changed = true;
          }
        }
        if (cloudTs > localTs) {
          localStorage.setItem(this.LOCAL_MODIFIED_KEY, String(cloudTs));
        }
      }

      // 若有新傳送門筆記或更動，刷新畫面但維持使用者目前正在閱讀的頁數，不擅自跳轉
      if (changed) {
        const beforeList = getFilteredNotes();
        const activeNoteId = beforeList[currentPage]?.id;
        renderNotes();
        updateTabCounts();
        if (activeNoteId) {
          const afterList = getFilteredNotes();
          const newIdx = afterList.findIndex(n => n.id === activeNoteId);
          if (newIdx !== -1 && newIdx !== currentPage) {
            currentPage = newIdx;
            renderNotes();
          }
        }
      }

      // 若本機有比雲端更晚的修改，或是合併／遷移出新的傳送門筆記，順手推上雲端
      if (cloudMigrated || localTs > cloudTs || mergedCustom.length > cloudCustom.length) {
        this.isSyncing = false;
        await this.pushToCloud(false);
      } else {
        this.updateSyncBadge("已同步", false);
      }

      if (showNotify) {
        showToast("☁️ 雲端同步完成！筆記與標記已更新");
      }
    } catch (e) {
      console.warn("Notes cloud pull failed:", e);
      this.updateSyncBadge("已連線", false);
    } finally {
      this.isSyncing = false;
    }
  },

  forceSync: async function() {
    await this.pullFromCloud(true);
  },

  init: function() {
    if (this.initialized) return;
    this.initialized = true;
    setTimeout(() => this.pullFromCloud(false), 300);
    setInterval(() => {
      if (document.visibilityState === "visible" && !this.isSyncing) {
        this.pullFromCloud(false);
      }
    }, 30000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && !this.isSyncing) {
        this.pullFromCloud(false);
      }
    });
    window.addEventListener("focus", () => {
      if (!this.isSyncing) this.pullFromCloud(false);
    });
    window.addEventListener("storage", (e) => {
      if (e.key === "maimai_custom_notes" || e.key === this.LOCAL_MODIFIED_KEY) {
        renderNotes();
        updateTabCounts();
        this.schedulePush();
      }
    });
  }
};
