(function () {
  "use strict";

  var GEMINI_API_KEY = "AQ.Ab8RN6L6ucFSIdCeckFzJ_rX1P4o_PPjqw6qjD4uE69PpddJ1Q";
  var GEMINI_MODEL = "gemini-3.5-flash-lite";
  var GEMINI_URL =
    "https://generativelanguage.googleapis.com/v1beta/models/" + GEMINI_MODEL;

  var DAY = 86400000;
  var TAGS = [
    "Учёба",
    "Расписание",
    "Нагрузка",
    "Общение",
    "Одиночество",
    "Общежитие",
    "Деньги",
    "Режим сна",
    "Скучаю по дому",
    "Преподаватели",
  ];
  var MOODS = [null, "Тяжело", "Так себе", "Нормально", "Хорошо", "Отлично"];
  var DIMS = [
    ["academic", "Учебная сфера"],
    ["social", "Общение и группа"],
    ["emotional", "Самочувствие"],
    ["organizational", "Быт и организация"],
  ];
  var LEVELS = { high: "Высокий", mid: "Средний", low: "Низкий" };
  var TABS = {
    student: [
      ["home", "Главная", "home"],
      ["checkin", "Чек-ин", "smile"],
      ["assess", "ИИ-анализ", "spark"],
      ["path", "Мой прогресс", "flag"],
      ["plan", "План недели", "calendar"],
      ["chat", "Помощник", "chat"],
    ],
  };

  var CHECKIN_PROMPT =
    "Ты внимательный помощник по адаптации студента первого курса. Ответь ТОЛЬКО валидным JSON без markdown:\n" +
    '{"reflection":"1–2 тёплых предложения на «вы»","step":"один конкретный шаг на сегодня в повелительном наклонении до 20 слов","question":"один открытый вопрос на «вы» или пустая строка","attention":0}\n' +
    "attention: 0 — всё в порядке, 1 — стоит присмотреться, 2 — нужна поддержка. Пиши по-русски.";

  var ASSESS_PROMPT =
    "Оцени адаптацию студента первого курса по тексту по шкале 0–100 в четырёх сферах: academic (учёба), social (общение), emotional (самочувствие), organizational (быт). Это не диагноз.\n" +
    "Ответь ТОЛЬКО валидным JSON без markdown:\n" +
    '{"scores":{"academic":0,"social":0,"emotional":0,"organizational":0},"unknown":[],"summary":"2 предложения на «вы»","strengths":["до 3 фраз на «вы»"],"risks":["до 3 фраз на «вы»"],"recommendations":["3–4 конкретных действия на «вы»"],"confidence":"low|medium|high","crisis":false}\n' +
    "Если сфера не затронута в тексте, поставь в её оценке null и добавь ключ в unknown. Пиши по-русски.";

  var CHAT_PROMPT =
    "Ты «Помощник адаптации», доброжелательный ассистент для студента первого курса. Помогаешь с учёбой, расписанием, группой, общежитием, деньгами, режимом и тоской по дому. " +
    "Отвечай по-русски, тепло и по делу, до 120 слов, на «вы». Дай 1–3 конкретных шага в повелительном наклонении. Не используй сложный markdown, списки пиши через дефис.";

  function $(s) {
    return document.querySelector(s);
  }
  function h(tag, attrs) {
    var el = document.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    if (attrs)
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === "class") el.className = v;
        else if (k === "value") el.value = v;
        else if (k === "checked") el.checked = !!v;
        else if (k.indexOf("on") === 0) el.addEventListener(k.slice(2), v);
        else if (v === true) el.setAttribute(k, "");
        else el.setAttribute(k, v);
      });
    (function add(list) {
      list.forEach(function (kid) {
        if (kid == null || kid === false) return;
        if (Array.isArray(kid)) return add(kid);
        el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
      });
    })(kids);
    return el;
  }
  function sv(tag, attrs) {
    var el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs || {}).forEach(function (k) {
      el.setAttribute(k, attrs[k]);
    });
    Array.prototype.slice.call(arguments, 2).forEach(function (k) {
      if (k == null) return;
      el.append(k.nodeType ? k : document.createTextNode(String(k)));
    });
    return el;
  }
  function str(x, n) {
    return typeof x === "string" ? x.trim().slice(0, n) : "";
  }
  function clampInt(x, a, b) {
    var n = Math.round(Number(x));
    if (!isFinite(n)) return a;
    return Math.max(a, Math.min(b, n));
  }
  function cl(x, n) {
    return Array.isArray(x)
      ? x
          .map(function (v) {
            return str(v, 200);
          })
          .filter(Boolean)
          .slice(0, n)
      : [];
  }
  function fmtDate(t) {
    return new Date(t).toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "short",
    });
  }

  function rich(el, text) {
    el.textContent = "";
    var ul = null;
    String(text)
      .replace(/\*\*/g, "")
      .split(/\r?\n/)
      .forEach(function (raw) {
        var line = raw.trim();
        if (!line) {
          ul = null;
          return;
        }
        var hd = /^#+\s*/.test(line);
        line = line.replace(/^#+\s*/, "");
        var m = line.match(/^[-•–*]\s+(.*)$/);
        if (m) {
          if (!ul) {
            ul = h("ul");
            el.append(ul);
          }
          ul.append(h("li", null, m[1]));
          return;
        }
        ul = null;
        el.append(
          h(
            "p",
            { class: hd || /^[^.!?]{3,60}:$/.test(line) ? "rh" : null },
            line,
          ),
        );
      });
  }

  var STORAGE_KEY = "adapt-demo-v1";
  function blank() {
    return {
      profile: { name: "Студент" },
      checkins: [],
      assessments: [],
      chat: [],
      stats: { chats: 0 },
      path: {},
    };
  }
  function loadData() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return blank();
      var p = JSON.parse(raw);
      return Object.assign(blank(), p, {
        profile: Object.assign({ name: "Студент" }, p.profile || {}),
        stats: Object.assign({ chats: 0 }, p.stats || {}),
        path: p.path || {},
      });
    } catch (e) {
      return blank();
    }
  }
  function saveData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(S.data));
    } catch (e) {}
  }

  var S = {
    role: "student",
    tab: "home",
    data: loadData(),
    ci: {
      mood: 0,
      tags: new Set(),
      note: "",
      busy: false,
      result: null,
      err: "",
    },
    as: { text: "", busy: false, result: null, err: "", ctl: null },
    chatBusy: false,
    chatCtl: null,
  };

  function ensureKey() {
    if (!GEMINI_API_KEY || GEMINI_API_KEY.indexOf("ВСТАВЬ_СЮДА") === 0) {
      throw new Error(
        "Впиши свой API-ключ Gemini в переменную GEMINI_API_KEY в файле app.js.",
      );
    }
  }

  async function geminiGenerate(systemInstruction, contents, jsonMode, signal) {
    ensureKey();
    var body = {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: contents,
      generationConfig: {
        temperature: 0.6,
        responseMimeType: jsonMode ? "application/json" : "text/plain",
      },
    };
    var res = await fetch(
      GEMINI_URL + ":generateContent?key=" + encodeURIComponent(GEMINI_API_KEY),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: signal,
      },
    );
    var data = null;
    try {
      data = await res.json();
    } catch (e) {}
    if (!res.ok) {
      var msg =
        (data && data.error && data.error.message) ||
        "Ошибка Gemini (" + res.status + ")";
      throw new Error(msg);
    }
    var parts = (((data || {}).candidates || [])[0] || {}).content || {};
    var txt = (parts.parts || [])
      .map(function (p) {
        return p.text || "";
      })
      .join("")
      .trim();
    if (!txt) throw new Error("ИИ вернул пустой ответ.");
    return txt;
  }

  function parseJsonLoose(raw) {
    var clean = String(raw)
      .replace(/^```(?:json)?\s*|\s*```$/gi, "")
      .trim();
    var a = clean.indexOf("{"),
      b = clean.lastIndexOf("}");
    if (a < 0 || b <= a) throw new Error("Не удалось разобрать ответ ИИ.");
    return JSON.parse(clean.slice(a, b + 1));
  }

  function normAssessment(rawObj) {
    var sc = (rawObj && rawObj.scores) || {};
    var unk = Array.isArray(rawObj && rawObj.unknown) ? rawObj.unknown : [];
    var scores = {},
      known = [];
    DIMS.forEach(function (d) {
      var k = d[0];
      var v = sc[k];
      if (v == null || unk.indexOf(k) >= 0) scores[k] = null;
      else {
        var n = clampInt(v, 0, 100);
        scores[k] = n;
        known.push(n);
      }
    });
    if (!known.length) throw new Error("Не удалось выделить оценки по сферам.");
    var mean = Math.round(
      known.reduce(function (x, y) {
        return x + y;
      }, 0) / known.length,
    );
    var level = mean >= 68 ? "high" : mean >= 45 ? "mid" : "low";
    var conf = rawObj.confidence;
    return {
      ts: Date.now(),
      scores: scores,
      level: level,
      mean: mean,
      summary: str(rawObj.summary, 320),
      strengths: cl(rawObj.strengths, 3),
      risks: cl(rawObj.risks, 3),
      recs: cl(rawObj.recommendations, 4),
      confidence:
        conf === "low" || conf === "medium" || conf === "high"
          ? conf
          : "medium",
      crisis: !!rawObj.crisis,
    };
  }

  function meter(label, v) {
    var cls = v == null ? "" : v < 45 ? "lo" : v < 68 ? "mid" : "";
    return h(
      "div",
      { class: "meter-row" },
      h(
        "div",
        { class: "lab" },
        h("span", null, label),
        h("b", null, v == null ? "не упомянуто" : String(v)),
      ),
      h(
        "div",
        { class: "meter" + (v == null ? " na" : "") },
        v == null ? null : h("i", { class: cls, style: "width:" + v + "%" }),
      ),
    );
  }
  function levelPill(level, forStudent) {
    var cls = level === "high" ? "ok" : level === "mid" ? "warn" : "risk";
    return h(
      "span",
      { class: "pill " + cls },
      forStudent
        ? "Ваш уровень адаптации: " + LEVELS[level].toLowerCase()
        : LEVELS[level] + " уровень адаптации",
    );
  }
  function attPillS(a) {
    var t = [
      "У вас всё в порядке",
      "Позаботьтесь о себе",
      "Вам нужна поддержка",
    ];
    return h(
      "span",
      { class: "pill " + (a === 0 ? "ok" : a === 1 ? "warn" : "risk") },
      t[a],
    );
  }
  function supportNote() {
    return h(
      "div",
      { class: "note risk", role: "note" },
      "Похоже, вам сейчас тяжело. Вы не обязаны справляться в одиночку: поговорите с психологом вуза, куратором или близким человеком. Если есть непосредственная угроза жизни, звоните 112.",
    );
  }

  var ICONS = {
    home: ["M3 11.5 12 4l9 7.5", "M5.5 10v9.5h13V10", "M10 19.5v-5h4v5"],
    smile: [
      "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
      "M8 14.3c1 1.6 2.4 2.5 4 2.5s3-.9 4-2.5",
      "M9 9.6h.01",
      "M15 9.6h.01",
    ],
    chat: ["M4 5h16v11H9l-4 4v-4H4z", "M8.5 9.5h7", "M8.5 12.5h4"],
    flag: ["M5 21V4", "M5 5h12l-2.5 4L17 13H5"],
    calendar: ["M4 6h16v14H4z", "M16 3v4", "M8 3v4", "M4 10h16"],
    spark: ["M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"],
  };
  function icon(name) {
    var svg = sv("svg", {
      viewBox: "0 0 24 24",
      class: "ico",
      "aria-hidden": "true",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.8",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    });
    (ICONS[name] || []).forEach(function (d) {
      svg.append(sv("path", { d: d }));
    });
    return svg;
  }
  function face(m) {
    var svg = sv("svg", {
      viewBox: "0 0 48 48",
      class: "mood-face-svg",
      "aria-hidden": "true",
    });
    svg.append(
      sv("circle", {
        cx: 24,
        cy: 24,
        r: 18,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 2.2,
      }),
    );
    svg.append(
      sv("circle", { cx: 18, cy: 19, r: 1.7, fill: "currentColor" }),
      sv("circle", { cx: 30, cy: 19, r: 1.7, fill: "currentColor" }),
    );
    var paths = {
      1: "M16 33 Q24 24 32 33",
      2: "M17 31 Q24 26 31 31",
      3: "M17 30 L31 30",
      4: "M17 28 Q24 35 31 28",
      5: "M15 27 Q24 39 33 27",
    };
    svg.append(
      sv("path", {
        d: paths[m] || paths[3],
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 2.2,
        "stroke-linecap": "round",
      }),
    );
    return h("span", { class: "mood-face", "aria-hidden": "true" }, svg);
  }
  function greet() {
    var hr = new Date().getHours();
    return hr < 5
      ? "Доброй ночи"
      : hr < 12
        ? "Доброе утро"
        : hr < 18
          ? "Добрый день"
          : "Добрый вечер";
  }
  function askHelper(text) {
    go("chat");
    setTimeout(function () {
      var ta = $("#chat-in");
      if (ta) {
        ta.value = text;
        sendChat(ta);
      }
    }, 30);
  }

  var XP_LEVELS = [
    [0, "Новичок"],
    [60, "Исследователь"],
    [150, "Осваиваюсь"],
    [300, "Уверенный студент"],
    [500, "Наставник"],
  ];
  var CHECK = [
    [
      "Учёба",
      [
        ["c1", "Сохраните расписание занятий в телефоне"],
        ["c2", "Найдите аудитории и корпуса, где проходят пары"],
        ["c3", "Разберитесь, как работает личный кабинет вуза"],
      ],
    ],
    [
      "Общение",
      [
        ["c4", "Познакомьтесь с куратором группы"],
        ["c5", "Познакомьтесь хотя бы с тремя одногруппниками"],
        ["c6", "Выберите клуб, секцию или студенческую активность"],
      ],
    ],
    [
      "Быт",
      [
        ["c7", "Составьте план сна и учёбы на неделю"],
        [
          "c8",
          "Узнайте, к кому обращаться по вопросам общежития, стипендии и справок",
        ],
      ],
    ],
    [
      "Самочувствие",
      [
        ["c9", "Найдите, где работает психолог или центр поддержки студентов"],
        ["c10", "Договоритесь с близкими о регулярных звонках"],
      ],
    ],
  ];
  var CHECK_TOTAL = 10;
  var BADGES = [
    ["first", "Первый шаг", "Сделайте первую отметку настроения"],
    ["streak3", "3 дня подряд", "Отмечайте настроение три дня подряд"],
    ["streak7", "Неделя заботы о себе", "Семь дней подряд"],
    ["ten", "Десять отметок", "Сделайте 10 отметок настроения"],
    ["story", "Рассказ о себе", "Пройдите оценку по тексту"],
    ["chat", "Начало диалога", "Задайте вопрос помощнику"],
    ["path3", "Исследователь", "Выполните 3 пункта чек-листа"],
    ["pathall", "Весь путь", "Выполните весь чек-лист"],
  ];
  var TIPS = [
    "Составьте расписание на неделю и поставьте напоминания о парах и дедлайнах.",
    "Познакомьтесь сегодня с одним новым человеком из группы: достаточно спросить, как у него дела с заданием.",
    "Делите большое задание на части по 25–40 минут с короткими перерывами.",
    "Если что-то непонятно, задайте вопрос преподавателю после пары. Это нормально и помогает запомниться.",
    "Ложитесь спать примерно в одно время: режим сна сильно влияет на настроение и учёбу.",
    "Прогулка 15–20 минут между занятиями помогает перезагрузиться.",
    "Запишите три вещи, которые получились сегодня. Это снижает тревогу.",
    "Позвоните близким: скучать по дому в первые месяцы нормально.",
  ];

  function streakInfo() {
    var days = {};
    S.data.checkins.forEach(function (c) {
      var d = new Date(c.ts);
      d.setHours(0, 0, 0, 0);
      days[d.getTime()] = 1;
    });
    var keys = Object.keys(days)
      .map(Number)
      .sort(function (a, b) {
        return a - b;
      });
    var best = 0,
      run = 0,
      prev = null;
    keys.forEach(function (k) {
      run = prev != null && k - prev === DAY ? run + 1 : 1;
      if (run > best) best = run;
      prev = k;
    });
    return { best: best };
  }
  function doneCount() {
    var n = 0;
    Object.keys(S.data.path || {}).forEach(function (k) {
      if (S.data.path[k]) n++;
    });
    return n;
  }
  function xpOf() {
    var d = S.data;
    return (
      d.checkins.length * 10 +
      d.assessments.length * 30 +
      ((d.stats && d.stats.chats) || 0) * 5 +
      doneCount() * 15
    );
  }
  function levelOf(xp) {
    var i = 0;
    XP_LEVELS.forEach(function (l, k) {
      if (xp >= l[0]) i = k;
    });
    return XP_LEVELS[i];
  }
  function earnedIds() {
    var d = S.data,
      st = streakInfo(),
      n = doneCount(),
      out = [];
    if (d.checkins.length >= 1) out.push("first");
    if (st.best >= 3) out.push("streak3");
    if (st.best >= 7) out.push("streak7");
    if (d.checkins.length >= 10) out.push("ten");
    if (d.assessments.length >= 1) out.push("story");
    if (d.stats && d.stats.chats >= 1) out.push("chat");
    if (n >= 3) out.push("path3");
    if (n >= CHECK_TOTAL) out.push("pathall");
    return out;
  }
  var toastTimer = null;
  function showToast(t) {
    var el = $("#toast");
    if (!el) return;
    el.textContent = t;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.hidden = true;
    }, 4500);
  }
  function snap() {
    return { b: earnedIds(), lv: levelOf(xpOf())[1] };
  }
  function announce(before) {
    var now = earnedIds(),
      msgs = [];
    now.forEach(function (id) {
      if (before.b.indexOf(id) < 0) {
        var b = BADGES.filter(function (x) {
          return x[0] === id;
        })[0];
        if (b) msgs.push("Новое достижение: " + b[1]);
      }
    });
    var lv = levelOf(xpOf())[1];
    if (lv !== before.lv) msgs.push("Новый уровень: " + lv);
    if (msgs.length) showToast(msgs.join(" · "));
  }

  function starIcon(on) {
    return sv(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: "28",
        height: "28",
        "aria-hidden": "true",
      },
      sv("polygon", {
        points:
          "12,2.5 14.9,8.9 21.8,9.6 16.6,14.2 18.1,21 12,17.5 5.9,21 7.4,14.2 2.2,9.6 9.1,8.9",
        fill: on ? "#ffc933" : "none",
        stroke: on ? "#e0a800" : "currentColor",
        "stroke-width": "1.6",
        "stroke-linejoin": "round",
      }),
    );
  }
  function badgeEl(b, got) {
    return h(
      "div",
      { class: "badge" + (got ? " got" : " locked") },
      h("span", { class: "b-ico", "aria-hidden": "true" }, starIcon(got)),
      h("b", null, b[1]),
      h("small", null, got ? "Получено" : b[2]),
    );
  }

  function adaptationMap() {
    var latest =
      S.data.assessments.slice().sort(function (a, b) {
        return b.ts - a.ts;
      })[0] || null;
    var values =
      latest && latest.scores
        ? DIMS.map(function (d) {
            return latest.scores[d[0]];
          })
        : [];
    var known = values.filter(function (v) {
      return v != null;
    });
    var mean = known.length
      ? Math.round(
          known.reduce(function (a, b) {
            return a + b;
          }, 0) / known.length,
        )
      : null;
    var names = {
      academic: ["Учёба", "Пары, задания и понимание учебного процесса"],
      social: ["Общение", "Знакомства и чувство принадлежности к группе"],
      emotional: [
        "Самочувствие",
        "Настроение, энергия и эмоциональное состояние",
      ],
      organizational: ["Организация", "Режим, быт и планирование дел"],
    };
    var card = h(
      "section",
      { class: "card adapt-map-card" },
      h(
        "div",
        { class: "row between" },
        h(
          "div",
          null,
          h("div", { class: "eyebrow" }, "ВАША КАРТА"),
          h("h2", null, "Карта адаптации"),
        ),
        h(
          "span",
          { class: "map-chip" },
          latest
            ? "Обновлено " + fmtDate(latest.ts).replace(/\.$/, "")
            : "Пока без оценки",
        ),
      ),
      h(
        "p",
        { class: "muted small" },
        "Четыре сферы студенческой жизни. Оценки помогают заметить, где всё получается, а где может понадобиться поддержка.",
      ),
    );
    var layout = h("div", { class: "adapt-map-layout" });
    var orbit = h("div", {
      class: "adapt-orbit",
      "aria-label": "Четыре сферы адаптации",
    });
    orbit.append(
      h(
        "div",
        { class: "orbit-center" },
        h("span", { class: "orbit-star" }, "✦"),
        h("b", null, mean == null ? "—" : mean + "%"),
        h("small", null, mean == null ? "нет оценки" : "общий уровень"),
      ),
    );
    DIMS.forEach(function (d, i) {
      var val = latest && latest.scores ? latest.scores[d[0]] : null;
      var info = names[d[0]];
      orbit.append(
        h(
          "div",
          { class: "orbit-node node-" + i, title: info[1] },
          h("div", { class: "orbit-icon" }, ["▤", "◎", "♡", "◷"][i]),
          h("b", null, info[0]),
          h("span", null, val == null ? "Нет данных" : val + " из 100"),
        ),
      );
    });
    layout.append(orbit);
    var details = h("div", { class: "adapt-dimensions" });
    DIMS.forEach(function (d, i) {
      var val = latest && latest.scores ? latest.scores[d[0]] : null;
      var info = names[d[0]],
        tone =
          val == null
            ? "unknown"
            : val < 45
              ? "low"
              : val < 68
                ? "mid"
                : "high";
      details.append(
        h(
          "div",
          { class: "adapt-dim " + tone },
          h(
            "div",
            { class: "adapt-dim-top" },
            h("span", { class: "adapt-dim-symbol" }, ["▤", "◎", "♡", "◷"][i]),
            h(
              "div",
              { class: "adapt-dim-copy" },
              h("b", null, info[0]),
              h("small", null, info[1]),
            ),
            h("strong", null, val == null ? "—" : val + "%"),
          ),
          h(
            "div",
            { class: "adapt-track" },
            h("i", { style: "width:" + (val == null ? 0 : val) + "%" }),
          ),
        ),
      );
    });
    layout.append(details);
    card.append(layout);
    if (!latest) {
      card.append(
        h(
          "div",
          { class: "map-empty" },
          h("span", null, "✦"),
          h(
            "div",
            null,
            h("b", null, "Карта ждёт вашу первую оценку"),
            h(
              "p",
              { class: "small muted" },
              "Расскажите о своей жизни в вузе — и здесь появится ваша личная карта адаптации.",
            ),
          ),
          h(
            "button",
            {
              class: "btn primary",
              type: "button",
              onclick: function () {
                go("assess");
              },
            },
            "Пройти оценку",
          ),
        ),
      );
    } else {
      var lowest = DIMS.filter(function (d) {
        return latest.scores[d[0]] != null;
      }).sort(function (a, b) {
        return latest.scores[a[0]] - latest.scores[b[0]];
      })[0];
      card.append(
        h(
          "div",
          { class: "map-insight" },
          h("span", null, "✦"),
          h(
            "p",
            null,
            lowest
              ? "Сейчас больше всего внимания может потребовать сфера «" +
                  names[lowest[0]][0].toLowerCase() +
                  "». Это не диагноз, а ориентир для небольших шагов."
              : "Добавьте данные по сферам, чтобы увидеть персональную подсказку.",
          ),
        ),
        h(
          "div",
          { class: "row" },
          h(
            "button",
            {
              class: "btn primary",
              type: "button",
              onclick: function () {
                go("assess");
              },
            },
            "Обновить карту",
          ),
          h(
            "button",
            {
              class: "btn ghost",
              type: "button",
              onclick: function () {
                askHelper(
                  "Помоги мне разобраться с моей картой адаптации и выбрать небольшой следующий шаг.",
                );
              },
            },
            "Обсудить с помощником",
          ),
        ),
      );
    }
    return card;
  }

  function viewHome() {
    var p = S.data.profile,
      root = h("div", { class: "stack home-view" });
    root.append(
      h(
        "section",
        { class: "study-banner home-banner" },
        h("div", { class: "study-banner-shade" }),
        h(
          "div",
          { class: "study-banner-content" },
          h(
            "span",
            { class: "study-kicker" },
            "ПОДДЕРЖКА · АДАПТАЦИЯ · РАЗВИТИЕ",
          ),
          h("h2", null, "Платформа адаптации первокурсников"),
          h(
            "p",
            null,
            "Пространство поддержки, которое помогает увереннее пройти первый год в университете, разобраться в новых задачах и найти помощь вовремя.",
          ),
          h(
            "div",
            { class: "study-banner-actions" },
            h(
              "button",
              {
                class: "study-glass-btn",
                type: "button",
                onclick: function () {
                  go("checkin");
                },
              },
              "Отметить настроение",
            ),
            h(
              "button",
              {
                class: "study-glass-btn",
                type: "button",
                onclick: function () {
                  go("assess");
                },
              },
              "Оценить адаптацию",
            ),
          ),
        ),
      ),
    );
    root.append(
      h(
        "section",
        { class: "hero home-nameplate" },
        h(
          "div",
          { class: "hero-body" },
          h(
            "h2",
            { class: "hero-title" },
            greet() + (p.name ? ", " + p.name : "") + "!",
          ),
        ),
      ),
    );
    var tip =
      TIPS[Math.floor(new Date().setHours(0, 0, 0, 0) / DAY) % TIPS.length];
    root.append(
      h(
        "section",
        { class: "card home-tip" },
        h("h2", null, "Совет дня"),
        h("p", { class: "tip-text" }, tip),
        h(
          "button",
          {
            class: "btn ghost",
            type: "button",
            onclick: function () {
              askHelper("Расскажите подробнее: " + tip);
            },
          },
          "Обсудить с ИИ-помощником",
        ),
      ),
    );
    root.append(adaptationMap());
    return root;
  }

  function viewPath() {
    var d = S.data,
      root = h("div", { class: "stack" }),
      done = doneCount(),
      pct = Math.round((done * 100) / CHECK_TOTAL);
    var got = earnedIds(),
      xp = xpOf(),
      lv = levelOf(xp);
    root.append(
      h(
        "section",
        { class: "card" },
        h("div", { class: "eyebrow" }, "Первые недели в вузе"),
        h("h2", null, "Мой путь первокурсника"),
        h(
          "p",
          { class: "muted" },
          "Отмечайте шаги, которые уже сделали. За каждый пункт чек-листа начисляется 15 очков.",
        ),
        h(
          "div",
          {
            class: "meter",
            role: "img",
            "aria-label": "Выполнено " + pct + "%",
          },
          h("i", { style: "width:" + pct + "%" }),
        ),
        h(
          "p",
          { class: "small" },
          "Выполнено " +
            done +
            " из " +
            CHECK_TOTAL +
            " · " +
            lv[1] +
            " · " +
            xp +
            " очков",
        ),
      ),
    );
    root.append(
      h(
        "section",
        { class: "card" },
        h("h2", null, "Достижения"),
        h(
          "div",
          { class: "badges" },
          BADGES.map(function (b) {
            return badgeEl(b, got.indexOf(b[0]) >= 0);
          }),
        ),
      ),
    );
    var cols = h("div", { class: "cols" });
    CHECK.forEach(function (cat) {
      var card = h("section", { class: "card" }, h("h2", null, cat[0]));
      cat[1].forEach(function (it) {
        var on = !!d.path[it[0]];
        var cb = h("input", {
          type: "checkbox",
          id: "ck-" + it[0],
          checked: on,
        });
        cb.addEventListener("change", function () {
          var before = snap();
          d.path[it[0]] = cb.checked;
          saveData();
          S.focusId = "ck-" + it[0];
          announce(before);
          render();
        });
        card.append(
          h(
            "label",
            { for: "ck-" + it[0], class: "ck" + (on ? " done" : "") },
            cb,
            h("span", null, it[1]),
          ),
        );
      });
      cols.append(card);
    });
    root.append(cols);
    return root;
  }

  function viewPlan() {
    var root = h("div", { class: "stack" });
    var latest = S.data.assessments.slice().sort(function (a, b) {
      return b.ts - a.ts;
    })[0];
    var tasks =
      latest && latest.recs && latest.recs.length
        ? latest.recs.slice(0, 3)
        : [
            "Составьте простой план учёбы на ближайшие семь дней",
            "Найдите время для короткого разговора с одногруппником",
            "Выделите время на отдых и привычный режим сна",
          ];
    var labels = [
      "Первый небольшой шаг",
      "Поддержать себя",
      "Закрепить результат",
    ];
    root.append(
      h(
        "section",
        { class: "plan-hero" },
        h("div", { class: "eyebrow" }, "Ваш следующий шаг"),
        h("h2", null, "План адаптации на неделю"),
        h(
          "p",
          null,
          latest
            ? "План составлен на основе последней оценки адаптации."
            : "Пройдите оценку адаптации, чтобы получить более точные рекомендации. Пока доступны общие шаги для первокурсника.",
        ),
        h(
          "div",
          { class: "plan-meta" },
          h("span", null, "✦ Персональные рекомендации"),
          h("span", null, "7 дней"),
        ),
      ),
    );
    if (latest) {
      root.append(
        h(
          "section",
          { class: "card" },
          h(
            "div",
            { class: "row between" },
            h("h3", null, "Ваш профиль адаптации"),
            levelPill(latest.level, true),
          ),
          h(
            "div",
            { class: "meters2" },
            DIMS.map(function (d) {
              return meter(d[1], latest.scores[d[0]]);
            }),
          ),
          h(
            "p",
            { class: "small muted" },
            "Это ориентировочная оценка по вашему тексту, а не диагноз.",
          ),
        ),
      );
    }
    var list = h("div", { class: "plan-list" });
    tasks.forEach(function (task, i) {
      list.append(
        h(
          "article",
          { class: "plan-task" },
          h("div", { class: "plan-num" }, "0" + (i + 1)),
          h(
            "div",
            { class: "plan-task-body" },
            h("span", { class: "eyebrow" }, labels[i] || "Рекомендация"),
            h("h3", null, task),
            h(
              "p",
              { class: "small muted" },
              "Небольшой шаг, который можно выполнить в удобное время.",
            ),
          ),
        ),
      );
    });
    root.append(list);
    root.append(
      h(
        "section",
        { class: "card plan-footer" },
        h("h3", null, "Нужна помощь с одним из шагов?"),
        h("p", { class: "muted" }, "Обсудите ситуацию с помощником."),
        h(
          "div",
          { class: "row" },
          h(
            "button",
            {
              class: "btn primary",
              type: "button",
              onclick: function () {
                askHelper("Помоги мне выполнить мой план адаптации на неделю.");
              },
            },
            "Обсудить с помощником",
          ),
          h(
            "button",
            {
              class: "btn",
              type: "button",
              onclick: function () {
                go("checkin");
              },
            },
            "Отметить настроение",
          ),
        ),
      ),
    );
    return root;
  }

  function stepHead(n, title, hint) {
    return h(
      "div",
      { class: "step-h" },
      h("span", { class: "step-n", "aria-hidden": "true" }, String(n)),
      h(
        "div",
        null,
        h("h3", null, title),
        hint ? h("p", { class: "small muted" }, hint) : null,
      ),
    );
  }
  function viewCheckin() {
    var c = S.ci,
      root = h("div", { class: "stack" });
    if (c.err)
      root.append(h("div", { class: "note err", role: "alert" }, c.err));
    if (c.result) {
      var r = c.result;
      var res = h(
        "section",
        { class: "card res" },
        h(
          "div",
          { class: "row between" },
          h("h2", null, "Спасибо, отметка сохранена"),
          h(
            "div",
            { class: "row" },
            r.xp
              ? h("span", { class: "pill ok" }, "+" + r.xp + " очков")
              : null,
            attPillS(r.attention || 0),
          ),
        ),
        r.reflection
          ? h(
              "div",
              { class: "res-block" },
              h("div", { class: "res-label" }, "Что слышит помощник"),
              h("p", null, r.reflection),
            )
          : null,
        r.step
          ? h(
              "div",
              { class: "res-step" },
              h("div", { class: "res-label" }, "Шаг на сегодня"),
              h("p", null, r.step),
            )
          : null,
        r.attention === 2 ? supportNote() : null,
        r.question
          ? h(
              "div",
              { class: "res-block" },
              h("div", { class: "res-label" }, "Подумайте"),
              h("p", null, r.question),
              h(
                "div",
                { class: "row" },
                h(
                  "button",
                  {
                    class: "btn",
                    type: "button",
                    onclick: function () {
                      S.data.chat.push({
                        role: "assistant",
                        content: r.question,
                      });
                      saveData();
                      go("chat");
                    },
                  },
                  "Ответить в чате",
                ),
              ),
            )
          : null,
        h(
          "div",
          { class: "row res-actions" },
          h(
            "button",
            {
              class: "btn primary",
              type: "button",
              onclick: function () {
                c.result = null;
                render();
              },
            },
            "Сделать новую отметку",
          ),
          h(
            "button",
            {
              class: "btn ghost",
              type: "button",
              onclick: function () {
                go("home");
              },
            },
            "На главную",
          ),
        ),
      );
      root.append(res);
      return root;
    }
    var card = h(
      "section",
      { class: "card" },
      h("div", { class: "eyebrow" }, "Чек-ин настроения"),
      h("h2", null, "Как вы сегодня?"),
    );
    var s1 = h("div", { class: "step" }, stepHead(1, "Выберите настроение"));
    var moods = h("div", {
      class: "moods",
      role: "group",
      "aria-label": "Настроение",
    });
    for (var m = 1; m <= 5; m++)
      (function (m) {
        moods.append(
          h(
            "button",
            {
              class: "mood m" + m,
              type: "button",
              "aria-pressed": String(c.mood === m),
              onclick: function () {
                c.mood = m;
                render();
              },
            },
            face(m),
            MOODS[m],
          ),
        );
      })(m);
    s1.append(moods);
    var s2 = h(
      "div",
      { class: "step" },
      stepHead(
        2,
        "Что сейчас занимает мысли?",
        "Необязательно. Можно выбрать до четырёх тем.",
      ),
    );
    var chips = h("div", { class: "chips" });
    TAGS.forEach(function (t) {
      chips.append(
        h(
          "button",
          {
            class: "chip",
            type: "button",
            "aria-pressed": String(c.tags.has(t)),
            onclick: function () {
              if (c.tags.has(t)) c.tags.delete(t);
              else c.tags.add(t);
              render();
            },
          },
          t,
        ),
      );
    });
    s2.append(chips);
    var ta = h("textarea", {
      id: "ci-note",
      maxlength: "600",
      placeholder: "Пара слов о дне",
      style: "min-height:72px",
    });
    ta.value = c.note;
    ta.addEventListener("input", function () {
      c.note = ta.value;
    });
    var s3 = h(
      "div",
      { class: "step" },
      stepHead(3, "Хотите добавить пару слов?", "Необязательно."),
      ta,
    );
    card.append(
      s1,
      s2,
      s3,
      h(
        "div",
        { class: "row" },
        h(
          "button",
          {
            class: "btn primary big",
            type: "button",
            disabled: !c.mood || c.busy,
            onclick: submitCheckin,
          },
          c.busy ? "ИИ думает…" : "Сохранить отметку",
        ),
        !c.mood
          ? h("span", { class: "small muted" }, "Сначала выберите настроение.")
          : null,
      ),
    );
    root.append(card);
    return root;
  }
  async function submitCheckin() {
    var c = S.ci;
    if (!c.mood || c.busy) return;
    var snap0 = snap();
    c.busy = true;
    c.err = "";
    c.result = null;
    render();
    var moodVal = c.mood,
      tagsArr = Array.from(c.tags).slice(0, 4),
      noteVal = c.note.slice(0, 600);
    try {
      var prompt =
        "Настроение: " +
        moodVal +
        " из 5 (" +
        MOODS[moodVal] +
        "). Темы: " +
        (tagsArr.join(", ") || "не выбраны") +
        ". Комментарий: " +
        (noteVal || "нет");
      var raw = await geminiGenerate(
        CHECKIN_PROMPT,
        [{ role: "user", parts: [{ text: prompt }] }],
        true,
        null,
      );
      var j = parseJsonLoose(raw);
      var att = clampInt(j.attention, 0, 2);
      if (moodVal <= 1 && att < 1) att = 1;
      S.data.checkins.push({
        ts: Date.now(),
        mood: moodVal,
        tags: tagsArr,
        attention: att,
        note: str(j.curator_note || noteVal, 160),
      });
      S.data.checkins = S.data.checkins.slice(-120);
      saveData();
      c.result = {
        xp: 10,
        reflection: str(j.reflection, 400),
        step: str(j.step, 200),
        question: str(j.question, 200),
        attention: att,
      };
      c.mood = 0;
      c.tags = new Set();
      c.note = "";
      announce(snap0);
    } catch (e) {
      c.err = e && e.message ? e.message : "Ошибка запроса к ИИ.";
    }
    c.busy = false;
    render();
  }

  function assessCard(res, title) {
    var conf =
      { low: "низкая", medium: "средняя", high: "высокая" }[res.confidence] ||
      "средняя";
    function list(items) {
      return h(
        "ul",
        { class: "list" },
        items.map(function (x) {
          return h("li", null, x);
        }),
      );
    }
    var wrap = h("div", { class: "stack" });
    wrap.append(
      h(
        "section",
        { class: "card res" },
        h(
          "div",
          { class: "row between" },
          h("h2", null, title || "Результат"),
          levelPill(res.level, true),
        ),
        res.summary ? h("p", { class: "res-lead" }, res.summary) : null,
        h(
          "p",
          { class: "small muted" },
          "Уверенность оценки: " + conf + ". Оценка ориентировочная.",
        ),
      ),
    );
    if (res.crisis) wrap.append(supportNote());
    wrap.append(
      h(
        "section",
        { class: "card" },
        h("h3", null, "Четыре сферы адаптации"),
        h(
          "div",
          { class: "meters2" },
          DIMS.map(function (d) {
            return meter(d[1], res.scores[d[0]]);
          }),
        ),
      ),
    );
    var cols = [];
    if (res.strengths && res.strengths.length)
      cols.push(
        h(
          "section",
          { class: "card res-good" },
          h("div", { class: "res-label" }, "Что у вас получается"),
          list(res.strengths),
        ),
      );
    if (res.risks && res.risks.length)
      cols.push(
        h(
          "section",
          { class: "card res-warn" },
          h("div", { class: "res-label" }, "Что даётся труднее"),
          list(res.risks),
        ),
      );
    if (cols.length) wrap.append(h("div", { class: "cols" }, cols));
    if (res.recs && res.recs.length)
      wrap.append(
        h(
          "section",
          { class: "card res-todo" },
          h("div", { class: "res-label" }, "Что вам сделать"),
          h(
            "ol",
            { class: "steps" },
            res.recs.map(function (x) {
              return h("li", null, x);
            }),
          ),
        ),
      );
    return wrap;
  }
  function viewAssess() {
    var a = S.as,
      root = h("div", { class: "stack" });
    root.append(
      h(
        "section",
        { class: "ai-welcome" },
        h("div", { class: "ai-welcome-icon" }, "✧"),
        h(
          "div",
          null,
          h("h2", null, "Чем ИИ может помочь?"),
          h(
            "p",
            null,
            "Выберите удобный способ получить поддержку в период адаптации.",
          ),
        ),
      ),
    );
    root.append(
      h(
        "div",
        { class: "ai-choice-grid" },
        h(
          "section",
          { class: "ai-choice" },
          h("div", { class: "ai-choice-icon" }, "✦"),
          h("h3", null, "Оценить адаптацию"),
          h(
            "p",
            null,
            "Расскажите своими словами, как проходят учёба, общение и повседневная жизнь. ИИ поможет выделить сильные стороны и зоны, которым стоит уделить внимание.",
          ),
          h(
            "button",
            {
              class: "btn primary",
              type: "button",
              onclick: function () {
                var el = document.getElementById("as-text");
                if (el) el.focus();
              },
            },
            "Перейти к оценке ↓",
          ),
        ),
        h(
          "section",
          { class: "ai-choice alt" },
          h("div", { class: "ai-choice-icon" }, "☏"),
          h("h3", null, "Поговорить с помощником"),
          h(
            "p",
            null,
            "Задайте вопрос о сложностях первого курса, отношениях в группе, учебной нагрузке или бытовых ситуациях.",
          ),
          h(
            "button",
            {
              class: "btn",
              type: "button",
              onclick: function () {
                go("chat");
              },
            },
            "Начать разговор →",
          ),
        ),
      ),
    );
    if (a.err)
      root.append(h("div", { class: "note err", role: "alert" }, a.err));
    if (a.result) {
      root.append(assessCard(a.result, "Результат оценки"));
      root.append(adaptationMap());
      root.append(
        h(
          "div",
          { class: "row" },
          h(
            "button",
            {
              class: "btn primary",
              type: "button",
              onclick: function () {
                a.result = null;
                a.text = "";
                render();
              },
            },
            "Оценить новый текст",
          ),
          h(
            "button",
            {
              class: "btn ghost",
              type: "button",
              onclick: function () {
                go("chat");
              },
            },
            "Обсудить с помощником",
          ),
        ),
      );
    } else {
      var ta = h("textarea", {
        id: "as-text",
        maxlength: "5000",
        placeholder:
          "Например: как проходит учёба, с кем вы общаетесь, как устроен быт и что вас беспокоит или радует.",
        style: "min-height:190px",
      });
      ta.value = a.text;
      var counter = h("span", { class: "small muted" }, "");
      function upd() {
        var n = a.text.trim().length;
        counter.textContent =
          n < 80
            ? "Нужно ещё хотя бы " + (80 - n) + " знаков"
            : n + " знаков, этого достаточно";
      }
      upd();
      ta.addEventListener("input", function () {
        a.text = ta.value;
        upd();
      });
      root.append(
        h(
          "section",
          { class: "card" },
          h("h2", null, "ИИ-помощник по адаптации"),
          h(
            "p",
            { class: "muted" },
            "Опишите, как проходит ваша студенческая жизнь. ИИ выделит сильные стороны и подскажет, на что обратить внимание.",
          ),
          h(
            "div",
            { class: "step" },
            stepHead(
              1,
              "О чём можно написать",
              "ИИ оценит четыре сферы. Не обязательно писать обо всём.",
            ),
            h(
              "div",
              { class: "chips" },
              ["Учёба", "Общение", "Быт", "Самочувствие"].map(function (t) {
                return h("span", { class: "hint-chip" }, t);
              }),
            ),
          ),
          h(
            "div",
            { class: "step" },
            stepHead(
              2,
              "Напишите своими словами",
              "Оценка сохраняется в вашем браузере.",
            ),
            ta,
            counter,
          ),
          h(
            "div",
            { class: "row" },
            h(
              "button",
              {
                class: "btn primary big",
                type: "button",
                disabled: a.busy,
                onclick: submitAssess,
              },
              a.busy ? "Анализирую…" : "Оценить адаптацию",
            ),
            a.busy
              ? h(
                  "button",
                  {
                    class: "btn",
                    type: "button",
                    onclick: function () {
                      if (a.ctl) a.ctl.abort();
                    },
                  },
                  "Остановить",
                )
              : null,
          ),
        ),
      );
    }
    var hist = S.data.assessments;
    if (hist.length > 1 || (hist.length === 1 && !a.result)) {
      root.append(
        h(
          "details",
          { class: "card hist" },
          h("summary", null, "Предыдущие оценки (" + hist.length + ")"),
          h(
            "ul",
            { class: "list" },
            hist
              .slice()
              .reverse()
              .slice(0, 6)
              .map(function (x) {
                return h(
                  "li",
                  null,
                  fmtDate(x.ts) +
                    " · " +
                    LEVELS[x.level] +
                    " уровень, " +
                    x.mean +
                    " из 100",
                );
              }),
          ),
        ),
      );
    }
    return root;
  }
  async function submitAssess() {
    var a = S.as;
    if (a.busy) return;
    var snap0 = snap();
    var text = a.text.trim();
    if (text.length < 80) {
      a.err =
        "Напишите хотя бы пару предложений (от 80 знаков), чтобы оценка была осмысленной.";
      render();
      return;
    }
    a.busy = true;
    a.err = "";
    a.result = null;
    a.ctl = new AbortController();
    render();
    try {
      var raw = await geminiGenerate(
        ASSESS_PROMPT,
        [{ role: "user", parts: [{ text: text.slice(0, 5000) }] }],
        true,
        a.ctl.signal,
      );
      var res = normAssessment(parseJsonLoose(raw));
      a.result = res;
      S.data.assessments.push(res);
      S.data.assessments = S.data.assessments.slice(-20);
      saveData();
      announce(snap0);
    } catch (e) {
      if (!e || e.name !== "AbortError")
        a.err = e && e.message ? e.message : "Ошибка анализа.";
    }
    a.busy = false;
    a.ctl = null;
    render();
  }

  function bubble(role, text) {
    var b = h("div", { class: "bubble " + role });
    if (role === "assistant") rich(b, text);
    else b.textContent = text;
    return b;
  }
  function viewChat() {
    var root = h("div", { class: "stack" });
    var log = h("div", {
      class: "chat-log",
      id: "chat-log",
      "aria-live": "polite",
    });
    var msgs = S.data.chat;
    if (!msgs.length)
      log.append(
        bubble(
          "assistant",
          "Здравствуйте! Я помогу разобраться с учёбой, расписанием, знакомством с группой и бытом. С чего начнём?",
        ),
      );
    msgs.forEach(function (m) {
      log.append(bubble(m.role, m.content));
    });
    var ta = h("textarea", {
      id: "chat-in",
      rows: "1",
      maxlength: "1500",
      placeholder: "Напишите вопрос…",
      "aria-label": "Сообщение помощнику",
    });
    ta.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendChat(ta);
      }
    });
    var send = h(
      "button",
      {
        class: "btn primary",
        type: "button",
        id: "chat-send",
        onclick: function () {
          sendChat(ta);
        },
      },
      "Отправить",
    );
    var stop = h(
      "button",
      {
        class: "btn",
        type: "button",
        id: "chat-stop",
        hidden: !S.chatBusy,
        onclick: function () {
          if (S.chatCtl) S.chatCtl.abort();
        },
      },
      "Стоп",
    );
    send.disabled = S.chatBusy;
    var starters = [
      "Как не запутаться в расписании?",
      "Тяжело знакомиться с группой",
      "Не успеваю с заданиями",
      "Скучаю по дому",
    ];
    root.append(
      h(
        "section",
        { class: "card chat" },
        h(
          "div",
          { style: "padding:16px 16px 12px" },
          h("div", { class: "eyebrow" }, "Личная поддержка"),
          h("h2", null, "Помощник адаптации"),
        ),
        log,
        h("div", { class: "chat-in" }, ta, stop, send),
      ),
    );
    if (!msgs.length)
      root.append(
        h(
          "div",
          { class: "chips" },
          starters.map(function (s) {
            return h(
              "button",
              {
                class: "chip",
                type: "button",
                onclick: function () {
                  ta.value = s;
                  sendChat(ta);
                },
              },
              s,
            );
          }),
        ),
      );
    if (msgs.length)
      root.append(
        h(
          "div",
          { class: "row" },
          h(
            "button",
            {
              class: "btn ghost small",
              type: "button",
              onclick: function () {
                S.data.chat = [];
                saveData();
                render();
              },
            },
            "Очистить переписку",
          ),
        ),
      );
    return root;
  }
  async function sendChat(ta) {
    var text = ta.value.trim();
    if (!text || S.chatBusy) return;
    var log = $("#chat-log");
    if (!S.data.chat.length) log.textContent = "";
    var snap0 = snap();
    S.data.chat.push({ role: "user", content: text });
    S.data.chat = S.data.chat.slice(-30);
    S.data.stats.chats = (S.data.stats.chats || 0) + 1;
    saveData();
    announce(snap0);
    ta.value = "";
    log.append(bubble("user", text));
    var bub = bubble("assistant", "Думаю…");
    log.append(bub);
    log.scrollTop = log.scrollHeight;
    S.chatBusy = true;
    $("#chat-send").disabled = true;
    $("#chat-stop").hidden = false;
    var ctl = new AbortController();
    S.chatCtl = ctl;
    try {
      var contents = S.data.chat.slice(-10).map(function (m) {
        return {
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        };
      });
      var reply = await geminiGenerate(
        CHAT_PROMPT,
        contents,
        false,
        ctl.signal,
      );
      rich(bub, reply);
      S.data.chat.push({ role: "assistant", content: reply });
      S.data.chat = S.data.chat.slice(-30);
      saveData();
    } catch (e) {
      bub.textContent =
        e && e.name === "AbortError"
          ? "Остановлено."
          : e && e.message
            ? e.message
            : "Ошибка ответа.";
    }
    S.chatBusy = false;
    S.chatCtl = null;
    var sb = $("#chat-send"),
      st = $("#chat-stop");
    if (sb) sb.disabled = false;
    if (st) st.hidden = true;
    log.scrollTop = log.scrollHeight;
  }

  function paintNav() {
    $("#roles").hidden = true;
    var tabs = $("#tabs");
    tabs.textContent = "";
    TABS.student.forEach(function (t) {
      tabs.append(
        h(
          "button",
          {
            class: "tab",
            type: "button",
            role: "tab",
            title: t[1],
            "aria-label": t[1],
            "aria-selected": String(S.tab === t[0]),
            onclick: function () {
              go(t[0]);
            },
          },
          icon(t[2]),
          h("span", null, t[1]),
        ),
      );
    });
  }
  function go(t) {
    S.tab = t;
    paintNav();
    render();
    window.scrollTo(0, 0);
  }
  function render() {
    var v = $("#view");
    v.textContent = "";
    v.className = "v-" + S.tab;
    var fn =
      {
        home: viewHome,
        checkin: viewCheckin,
        assess: viewAssess,
        chat: viewChat,
        path: viewPath,
        plan: viewPlan,
      }[S.tab] || viewHome;
    v.append(fn());
    if (S.focusId) {
      var fe = document.getElementById(S.focusId);
      if (fe) fe.focus();
      S.focusId = null;
    }
    var log = $("#chat-log");
    if (log) log.scrollTop = log.scrollHeight;
  }

  paintNav();
  render();
})();
