(function () {
  "use strict";

  var STROKE_LABELS = {
    freestyle: "Freestyle",
    backstroke: "Backstroke",
    breaststroke: "Breaststroke",
    butterfly: "Butterfly",
    medley: "IM",
    other: "Other",
    common: "All strokes"
  };
  var STROKE_COLORS = {
    freestyle: "#64c8e6",
    backstroke: "#5378EE",
    breaststroke: "#9CE7E3",
    butterfly: "#B18BF9",
    medley: "#ED979C",
    other: "#d3b43e",
    common: "#829aaa"
  };
  var FOCUS_LABELS = {
    posture: "Time",
    kick: "Kick",
    endurance: "Endurance"
  };
  var SWIM_STROKES = ["freestyle", "backstroke", "breaststroke", "butterfly", "other"];
  var MEASURE_STROKES = ["freestyle", "backstroke", "breaststroke", "butterfly", "medley"];
  var TYPE_LABELS = { strength: "Strength", mobility: "Mobility", cardio: "Cardio" };
  var EXTRA_PATHS = ["/routine", "/routine-edit", "/perform", "/land-log", "/swim-log", "/measure"];
  var WEEK_KEY = "beyond-the-lane.view-week";
  var RECORDS_KEY = "beyond-the-lane.records-month";
  var RETURN_PATHS = ["/start", "/swim", "/land", "/records"];
  var lastFocusedPath = "";

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    var value = attrs || {};
    Object.keys(value).forEach(function (key) {
      if (value[key] == null || value[key] === false) return;
      if (key === "className") node.className = value[key];
      else if (key === "text") node.textContent = value[key];
      else node.setAttribute(key, String(value[key]));
    });
    (children || []).forEach(function (child) {
      if (child == null || child === false) return;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    });
    return node;
  }

  function parseHash() {
    var raw = (location.hash || "").replace(/^#/, "");
    var queryIndex = raw.indexOf("?");
    var path = (queryIndex >= 0 ? raw.slice(0, queryIndex) : raw) || "/";
    if (path.charAt(0) !== "/") path = "/" + path;
    return {
      path: path,
      params: new URLSearchParams(queryIndex >= 0 ? raw.slice(queryIndex + 1) : "")
    };
  }

  function hashFor(path, params) {
    var search = new URLSearchParams();
    Object.keys(params || {}).forEach(function (key) {
      if (params[key] != null && params[key] !== "") search.set(key, params[key]);
    });
    var query = search.toString();
    return "#" + path + (query ? "?" + query : "");
  }

  function navigate(hash, replace) {
    if (hash.charAt(0) !== "#") hash = "#" + hash;
    if (replace) {
      history.replaceState(null, "", hash);
      render();
      return;
    }
    if (location.hash === hash) {
      render();
      return;
    }
    location.hash = hash;
  }

  function localRead(key, valid) {
    try {
      var value = localStorage.getItem(key);
      if (valid(value)) return value;
    } catch (error) {
      return "";
    }
    return "";
  }

  function localWrite(key, value) {
    try { localStorage.setItem(key, value); } catch (error) { return; }
  }

  function latestSwimWeek(state) {
    var latest = "";
    if (state && Array.isArray(state.swimLogs)) {
      state.swimLogs.forEach(function (log) {
        if (log && BTLDates.isDate(log.date) && log.date > latest) latest = log.date;
      });
    }
    return BTLDates.mondayOf(latest || BTLDates.todayISO());
  }

  function readWeek() {
    var stored = localRead(WEEK_KEY, BTLDates.isDate);
    if (stored) return BTLDates.mondayOf(stored);
    var state = BTLStorage.load();
    return state.unreadable ? BTLDates.mondayOf(BTLDates.todayISO()) : latestSwimWeek(state);
  }

  function readRecordsMonth() {
    return localRead(RECORDS_KEY, BTLDates.isMonth) || BTLDates.currentMonth();
  }

  function swimHash(week, day) {
    return hashFor("/swim", { week: BTLDates.mondayOf(week), day: day || "" });
  }

  function landHash(month) {
    return hashFor("/land", { month: month });
  }

  function recordsHash(month, extra) {
    var params = { month: month };
    Object.keys(extra || {}).forEach(function (key) { params[key] = extra[key]; });
    return hashFor("/records", params);
  }

  function goalHash(params) {
    return hashFor("/goal", params);
  }

  function commit(mutator) {
    var state = BTLStorage.load();
    if (state.unreadable) return "Saved data could not be read, so it was left unchanged.";
    mutator(state);
    try {
      BTLStorage.save(state);
      return "";
    } catch (error) {
      return "Could not save in this browser. Storage may be full.";
    }
  }

  function removeLog(kind, id, href) {
    var noun = kind === "swim" ? "this swim log" : "this dryland log";
    if (!window.confirm("Delete " + noun + "? This cannot be undone.")) return;
    var message = commit(function (next) {
      var listName = kind === "swim" ? "swimLogs" : "landLogs";
      next[listName] = (next[listName] || []).filter(function (log) { return log && log.id !== id; });
      if (kind === "land") {
        (next.swimLogs || []).forEach(function (log) {
          if (log && log.sourceLandLogId === id) log.sourceLandLogId = null;
        });
      }
    });
    if (message) {
      window.alert(message);
      return;
    }
    if (href) navigate(href);
    else render();
  }

  function deleteLogButton(kind, id, href) {
    var button = el("button", { type: "button", className: "secondary small danger-text", text: "Delete" });
    button.addEventListener("click", function () { removeLog(kind, id, href); });
    return button;
  }

  function strokeLabel(value) {
    return Object.prototype.hasOwnProperty.call(STROKE_LABELS, value) ? STROKE_LABELS[value] : value;
  }

  function focusLabel(value) {
    return Object.prototype.hasOwnProperty.call(FOCUS_LABELS, value) ? FOCUS_LABELS[value] : value;
  }

  function monthPhrase(month) {
    var currentYear = String(new Date().getFullYear());
    var short = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    if (month.slice(0, 4) === currentYear) return short[Number(month.slice(5)) - 1];
    return BTLDates.formatMonth(month);
  }

  function selectBox(id, pairs, selected) {
    var select = el("select", { id: id });
    pairs.forEach(function (pair) {
      select.append(el("option", { value: pair[0], text: pair[1] }));
    });
    var values = pairs.map(function (pair) { return pair[0]; });
    select.value = values.indexOf(selected) === -1 ? values[0] : selected;
    return select;
  }

  function safeHttpUrl(value) {
    if (typeof value !== "string") return "";
    try {
      var url = new URL(value.trim());
      if (url.protocol === "http:" || url.protocol === "https:") return url.href;
    } catch (error) {
      return "";
    }
    return "";
  }

  function planText(state, month, key) {
    var goal = BTLStorage.getRepresentative(state, month);
    if (goal && typeof goal[key] === "string" && goal[key].trim()) return goal[key].trim();
    var saved = null;
    state.plans.forEach(function (plan) {
      if (plan && plan.applyMonth === month) saved = plan;
    });
    if (!saved) return "";
    var field = key === "swimPlan" ? (saved.swimPlan || saved.swim) : (saved.landPlan || saved.land);
    return typeof field === "string" ? field.trim() : "";
  }

  function goalSummary(goal, month) {
    var nodes = [el("p", {
      className: "meta",
      text: month === BTLDates.currentMonth() ? "This month's goal" : "Goal for another month"
    })];
    if (!goal) {
      nodes.push(el("p", { text: "No goal is set for this month." }));
      return nodes;
    }
    if (!BTLStorage.isTimedGoal(goal)) {
      nodes.push(el("p", { className: "goal-line", text: monthPhrase(month) + " goal" }));
      nodes.push(el("p", { className: "goal-text", text: typeof goal.text === "string" ? goal.text : "" }));
      nodes.push(el("ul", { className: "tags" }, [
        el("li", { className: "tag", text: strokeLabel(goal.stroke) }),
        el("li", { className: "tag", text: focusLabel(goal.focus) })
      ]));
      nodes.push(el("p", {
        className: "hint",
        text: "There is no distance or target time yet, so this goal is not compared on the chart. Add both in the goal editor."
      }));
      return nodes;
    }
    var target = BTLDates.formatClockLabel(goal.targetMs);
    nodes.push(el("p", {
      className: "goal-line",
      text: monthPhrase(month) + " goal · " + strokeLabel(goal.stroke) + " " + goal.distanceMeters + "m"
    }));
    nodes.push(el("p", { text: "Target " + target }));
    nodes.push(el("p", { text: "Focus: " + focusLabel(goal.focus) }));
    if (typeof goal.observation === "string" && goal.observation.trim()) {
      nodes.push(el("p", { text: "Watch: " + goal.observation.trim() }));
    }
    if (typeof goal.text === "string" && goal.text.trim()) {
      nodes.push(el("p", { className: "meta", text: "Note: " + goal.text.trim() }));
    }
    return nodes;
  }

  function renderShell(path, nodes) {
    document.body.dataset.page = path;
    var header = el("header", { className: "site-header" }, [
      el("div", { className: "wrap header-bar" }, [
        el("a", { className: "brand", href: "#/start", text: "Beyond the Lane" }),
        el("nav", { className: "nav", "aria-label": "Primary" }, [
          el("ul", {}, [
            ["/swim", "Swim", swimHash(readWeek())],
            ["/land", "Dryland", landHash(BTLStorage.readViewMonth())],
            ["/records", "Records", recordsHash(readRecordsMonth())]
          ].map(function (item) {
            var link = el("a", { href: item[2], text: item[1] });
            var current = path;
            if (path === "/routine" || path === "/routine-edit" || path === "/perform" || path === "/land-log") current = "/land";
            if (path === "/swim-log") current = "/swim";
            if (path === "/measure") current = "/records";
            if (item[0] === current) link.setAttribute("aria-current", "page");
            return el("li", {}, [link]);
          }))
        ])
      ])
    ]);
    var main = el("main", { id: "main", className: "wrap", tabindex: "-1" }, nodes);
    var backup=el("button",{type:"button",className:"secondary",text:"Back up my logs (JSON)"});
    backup.addEventListener("click",function(){try{var raw=localStorage.getItem(BTLStorage.DATA_KEY)||JSON.stringify(BTLStorage.load());var blob=new Blob([raw],{type:"application/json"});var url=URL.createObjectURL(blob);var a=el("a",{href:url,download:"beyond-the-lane-backup-"+BTLDates.todayISO()+".json"});a.click();setTimeout(function(){URL.revokeObjectURL(url);},1000);}catch(e){backup.textContent="Backup failed. Check browser storage access.";}});
    main.append(el("footer",{className:"site-footer"},[el("span",{text:"BEYOND THE LANE · Saved in this browser."}),backup]));
    document.getElementById("app").replaceChildren(header, main);
    if (path !== lastFocusedPath) {
      lastFocusedPath = path;
      var heading = main.querySelector("h1");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus();
      }
    }
  }

  function dominantMonth(days) {
    var counts = {};
    days.forEach(function (date) {
      var month = BTLDates.monthOf(date);
      counts[month] = (counts[month] || 0) + 1;
    });
    var best = BTLDates.monthOf(days[0]);
    Object.keys(counts).forEach(function (month) {
      if (counts[month] > counts[best] || (counts[month] === counts[best] && month > best)) best = month;
    });
    return best;
  }

  function logMeters(log) {
    if (Array.isArray(log.distances) && log.distances.length) {
      return log.distances.reduce(function (sum, row) {
        var meters = Number(row && row.meters);
        return sum + (meters > 0 ? meters : 0);
      }, 0);
    }
    var total = Number(log.totalMeters);
    return total > 0 ? total : 0;
  }

  function logsOn(state, date) {
    return state.swimLogs.filter(function (log) { return log && log.date === date; });
  }

  function renderSwim(state, week, selectedDay) {
    document.title = "Swim · Beyond the Lane";
    var today = BTLDates.todayISO();
    var days = [0, 1, 2, 3, 4, 5, 6].map(function (offset) { return BTLDates.addDays(week, offset); });
    var goalMonth = selectedDay && days.indexOf(selectedDay) !== -1
      ? BTLDates.monthOf(selectedDay)
      : dominantMonth(days);
    var goal = BTLStorage.getRepresentative(state, goalMonth);
    var dated = days.filter(function (date) { return logsOn(state, date).length; });
    var activeDay = selectedDay && days.indexOf(selectedDay) !== -1
      ? selectedDay
      : (dated.length ? dated[dated.length - 1] : "");
    var goalPanel = el("section", { className: "panel", "aria-labelledby": "swim-goal-title" }, [
      el("h2", { id: "swim-goal-title", text: "Month goal" })
    ].concat(goalSummary(goal, goalMonth)));
    var swimPlan = planText(state, goalMonth, "swimPlan");
    goalPanel.append(el("h3", { text: "Swim plan" }), el("p", {
      text: swimPlan || "No swim plan for this month yet."
    }));
    goalPanel.append(el("div", { className: "actions" }, [
      el("a", {
        className: "button",
        href: goal ? goalHash({
          mode: "edit",
          goalId: goal.id,
          return: "/swim",
          week: week
        }) : goalHash({
          mode: "create",
          month: goalMonth,
          return: "/swim",
          week: week
        })
      }, [goal ? "Edit goal" : "Set a goal"])
    ]));

    var rows = el("div", { className: "day-list" });
    var recorded = days.filter(function (date) { return logsOn(state, date).length; });
    if (!recorded.length) {
      rows.append(el("p", { text: "No swim logs this week." }));
    }
    recorded.forEach(function (date) {
      var logs = logsOn(state, date);
      var byStroke = {};
      var total = 0;
      logs.forEach(function (log) {
        total += logMeters(log);
        if (Array.isArray(log.distances)) {
          log.distances.forEach(function (row) {
            var meters = Number(row && row.meters);
            if (!(meters > 0) || !row.stroke) return;
            byStroke[row.stroke] = (byStroke[row.stroke] || 0) + meters;
          });
        }
      });
      var track = el("span", { className: "lane-track" });
      if (total > 0) {
        var fill = el("span", { className: "lane-fill" });
        fill.style.width = (Math.min(total / 1500, 1) * 100) + "%";
        var strokes = SWIM_STROKES.filter(function (stroke) { return byStroke[stroke]; });
        Object.keys(byStroke).forEach(function (stroke) {
          if (strokes.indexOf(stroke) === -1) strokes.push(stroke);
        });
        strokes.forEach(function (stroke) {
          var segment = el("span", { className: "lane-seg" });
          segment.style.width = (byStroke[stroke] / total * 100) + "%";
          segment.style.background = STROKE_COLORS[stroke] || "#829aaa";
          fill.append(segment);
        });
        track.append(fill);
      }
      var row = el("button", {
        type: "button",
        className: "day-row" + (date === today ? " is-today" : ""),
        "aria-pressed": date === activeDay ? "true" : "false",
        "aria-label": BTLDates.formatMonthDay(date) + " " + BTLDates.weekdayName(date) + ", " + Math.round(total) + "meters"
      });
      row.append(
        el("span", { className: "lane-label" }, [
          el("strong", { text: BTLDates.weekdayName(date) }),
          " " + BTLDates.formatMonthDay(date)
        ]),
        track,
        el("span", { className: "lane-total", text: total > 0 ? Math.round(total) + "m" : "0m" })
      );
      row.addEventListener("click", function () {
        navigate(swimHash(week, date));
      });
      rows.append(row);
    });

    var weekBar = el("div", { className: "week-bar" }, [
      el("button", { type: "button", className: "secondary", id: "prev-week", "aria-label":"Previous week", text: "‹" }),
      el("p", { className: "week-range", text: BTLDates.formatMonthDay(days[0]) + " – " + BTLDates.formatMonthDay(days[6]) }),
      el("button", { type: "button", className: "secondary", id: "next-week", "aria-label":"Next week", text: "›" })
    ]);

    renderShell("/swim", [
      pageTitle("", "SWIM JOURNAL", ""),
      compactGoal(state, goalMonth, "/swim"),
      swimPlan ? el("details", {className:"mini-plan"}, [el("summary",{text:parseInt(goalMonth.slice(5),10)+" goal · swim plan"}), el("p",{className:"memo-text",text:swimPlan})]) : null,
      el("section", { className: "panel swim-lanes", "aria-labelledby": "lane-title" }, [
        el("div",{className:"section-heading"},[el("h2", { id: "lane-title", text: "Daily lanes" }),el("a", {
          className: "button",
          href: hashFor("/swim-log", {
            date: selectedDay && selectedDay <= BTLDates.todayISO() ? selectedDay : BTLDates.todayISO(),
            week: week
          })
        }, ["Add swim log"])]),
        weekBar,
        el("ul", { className: "legend" }, SWIM_STROKES.map(function (stroke) {
          var item = el("li", {}, [el("span", { className: "swatch" }), strokeLabel(stroke)]);
          item.querySelector(".swatch").style.background = STROKE_COLORS[stroke];
          return item;
        })),
        el("p", {
          className: "hint",
          text: "Bar length is scaled to 1,500m. Longer swims stay full width and show the stroke mix."
        }),
        rows
      ]),
      renderDayDetail(state, activeDay)
    ]);
    document.getElementById("prev-week").addEventListener("click", function () {
      navigate(swimHash(BTLDates.addDays(week, -7)));
    });
    document.getElementById("next-week").addEventListener("click", function () {
      navigate(swimHash(BTLDates.addDays(week, 7)));
    });
  }

  function formatPace(minutes, meters) {
    if (!(minutes > 0) || !(meters > 0)) return "";
    var seconds = Math.round(minutes * 60 / (meters / 100));
    var paceMinutes = Math.floor(seconds / 60);
    var paceSeconds = seconds % 60;
    return paceMinutes + "'" + (paceSeconds < 10 ? "0" : "") + paceSeconds + "\"/100m";
  }

  function routineMemo(routine) {
    if (!routine || !Array.isArray(routine.blocks) || !routine.blocks.length) return "";
    var lines = ["ROUTINE"];
    routine.blocks.forEach(function (block, index) {
      lines.push((index + 1) + ". " + (block.title || ""));
      (block.items || []).forEach(function (line) {
        if (line) lines.push(line);
      });
      var meta = [];
      if (block.meters) meta.push(block.meters + "m");
      if (block.minutes) meta.push(block.minutes + " min");
      if (meta.length) lines.push(meta.join(", "));
      if (block.note) lines.push(block.note);
    });
    return lines.join("\n");
  }

  function swimMemoText(log) {
    if (!log) return "";
    if (typeof log.memo === "string" && log.memo.trim()) return log.memo;
    return routineMemo(log.routine);
  }

  function routineStroke(routine) {
    if (!routine) return "";
    if (typeof routine.stroke === "string") return routine.stroke;
    if (routine.tags && typeof routine.tags.stroke === "string") return routine.tags.stroke;
    return "";
  }

  function routineFocus(routine) {
    if (!routine) return "";
    if (typeof routine.focus === "string") return routine.focus;
    if (routine.tags && typeof routine.tags.focus === "string") return routine.tags.focus;
    return "";
  }

  function normalizeMeasure(measure) {
    if (!measure || !BTLDates.isDate(measure.date)) return null;
    var distance = Number(measure.distanceMeters);
    var timeMs = Number(measure.timeMs);
    if (MEASURE_STROKES.indexOf(measure.stroke) === -1) return null;
    if (!(distance > 0) || !(timeMs > 0)) return null;
    return {
      id: measure.id,
      date: measure.date,
      month: BTLDates.monthOf(measure.date),
      stroke: measure.stroke,
      distance: distance,
      timeMs: timeMs,
      key: measure.stroke + "|" + distance
    };
  }

  function eventLabel(key) {
    var parts = key.split("|");
    return strokeLabel(parts[0]) + " " + parts[1] + "m";
  }

  function currentGoalMs(state, eventKey) {
    var goal = BTLStorage.getRepresentative(state, BTLDates.currentMonth());
    if (!BTLStorage.isTimedGoal(goal)) return null;
    var parts = String(eventKey || "").split("|");
    if (goal.stroke !== parts[0] || Number(goal.distanceMeters) !== Number(parts[1])) return null;
    return goal.targetMs;
  }

  function monthSpan(start, end) {
    var months = [];
    var cursor = start;
    while (cursor <= end && months.length < 240) {
      months.push(cursor);
      cursor = BTLDates.addMonths(cursor, 1);
    }
    return months;
  }

  function chartWindow(range, allowShift, points) {
    var count = range === "12" ? 12 : 6;
    if (range === "all") {
      if (!points.length) return monthSpan(BTLDates.addMonths(BTLDates.currentMonth(), -5), BTLDates.currentMonth());
      var earliest = points.map(function (point) { return point.month; }).sort()[0];
      var latestAll = points.map(function (point) { return point.month; }).sort().slice(-1)[0];
      return monthSpan(earliest, latestAll > BTLDates.currentMonth() ? latestAll : BTLDates.currentMonth());
    }
    var end = BTLDates.currentMonth();
    if (allowShift && points.length) {
      var latest = points.map(function (point) { return point.month; }).sort().slice(-1)[0];
      var probe = [];
      for (var probeIndex = count - 1; probeIndex >= 0; probeIndex -= 1) probe.push(BTLDates.addMonths(end, -probeIndex));
      if (probe.indexOf(latest) === -1) end = latest;
    }
    var months = [];
    for (var index = count - 1; index >= 0; index -= 1) months.push(BTLDates.addMonths(end, -index));
    return months;
  }

  function renderChart(months, byMonth, goalMs, selectedMonth, choose) {
    var ns = "http://www.w3.org/2000/svg";
    var width = 640;
    var height = 250;
    var pad = { left: 48, right: 16, top: 22, bottom: 36 };
    var present = months.filter(function (month) { return byMonth[month]; });
    if (!present.length) {
      return el("div", { className: "chart-panel" }, [
        el("p", { text: "No measured points in this range. Months without a time are left blank." })
      ]);
    }
    var times = present.map(function (month) { return byMonth[month].timeMs; });
    if (goalMs) times.push(goalMs);
    var min = Math.min.apply(null, times);
    var max = Math.max.apply(null, times);
    if (min === max) {
      min -= 1000;
      max += 1000;
    }
    var plotWidth = width - pad.left - pad.right;
    var plotHeight = height - pad.top - pad.bottom;
    function xAt(index) {
      if (months.length === 1) return pad.left + plotWidth / 2;
      return pad.left + (index / (months.length - 1)) * plotWidth;
    }
    function yAt(time) {
      return pad.top + (1 - (time - min) / (max - min)) * plotHeight;
    }
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-hidden", "true");
    function drawLine(points, color, dashed) {
      if (points.length < 2) return;
      var line = document.createElementNS(ns, "polyline");
      line.setAttribute("points", points.join(" "));
      line.setAttribute("fill", "none");
      line.setAttribute("stroke", color);
      line.setAttribute("stroke-width", "2");
      if (dashed) line.setAttribute("stroke-dasharray", "5 4");
      svg.appendChild(line);
    }
    var run = [];
    months.forEach(function (month, index) {
      var point = byMonth[month];
      if (!point) {
        drawLine(run, "#64c8e6", false);
        run = [];
        return;
      }
      run.push(xAt(index) + "," + yAt(point.timeMs));
    });
    drawLine(run, "#64c8e6", false);
    if (goalMs) {
      var y = yAt(goalMs);
      var goalLine = document.createElementNS(ns, "line");
      goalLine.setAttribute("x1", String(pad.left));
      goalLine.setAttribute("x2", String(width - pad.right));
      goalLine.setAttribute("y1", String(y));
      goalLine.setAttribute("y2", String(y));
      goalLine.setAttribute("stroke", "#ed7651");
      goalLine.setAttribute("stroke-width", "2");
      goalLine.setAttribute("stroke-dasharray", "5 4");
      svg.appendChild(goalLine);
    }
    months.forEach(function (month, index) {
      var label = document.createElementNS(ns, "text");
      label.setAttribute("x", String(xAt(index)));
      label.setAttribute("y", String(height - 12));
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("fill", "#53676d");
      label.setAttribute("font-size", "12");
      label.textContent = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][Number(month.slice(5)) - 1];
      svg.appendChild(label);
    });
    var plot = el("div", { className: "chart-plot" }, [svg]);
    months.forEach(function (month, index) {
      var point = byMonth[month];
      if (!point) return;
      var button = el("button", {
        type: "button",
        className: "chart-point",
        "aria-pressed": month === selectedMonth ? "true" : "false",
        "aria-label": monthPhrase(month) + " best " + BTLDates.formatClockLabel(point.timeMs) + ", " + BTLDates.formatDate(point.date)
      });
      button.style.left = (xAt(index) / width * 100) + "%";
      button.style.top = (yAt(point.timeMs) / height * 100) + "%";
      button.addEventListener("click", function () { choose(month); });
      plot.append(button);
    });
    var key = [el("span", {}, [el("i"), "Best that month"])];
    if (goalMs) key.push(el("span", {}, [el("i", { className: "goal-key" }), "Current goal"]));
    return el("div", { className: "chart-panel" }, [
      plot,
      el("p", { className: "chart-key" }, key)
    ]);
  }

  function renderSwimRecap(logs) {
    if (!logs.length) return [el("p", { text: "No swim sessions saved this month." })];
    var strokeMeters = {};
    var minutes = 0;
    var meters = 0;
    var calories = 0;
    var heartSum = 0;
    var heartCount = 0;
    var daySet = {};
    logs.forEach(function (log) {
      daySet[log.date] = true;
      meters += logMeters(log);
      if (log.minutes > 0) minutes += log.minutes;
      if (log.calories > 0) calories += log.calories;
      if (log.heartRate > 0) {
        heartSum += log.heartRate;
        heartCount += 1;
      }
      (log.distances || []).forEach(function (row) {
        var amount = Number(row && row.meters);
        if (!(amount > 0) || !row.stroke) return;
        strokeMeters[row.stroke] = (strokeMeters[row.stroke] || 0) + amount;
      });
    });
    var hour = Math.floor(minutes / 60);
    var minute = minutes % 60;
    var timeText = hour > 0 ? hour + "h " + minute + "min" : minutes + "min";
    var distanceText = meters >= 1000 ? (meters / 1000).toFixed(1) + "km" : Math.round(meters) + "m";
    var strokeTotal = Object.keys(strokeMeters).reduce(function (sum, key) { return sum + strokeMeters[key]; }, 0);
    var bar = el("div", { className: "stroke-bar" });
    SWIM_STROKES.forEach(function (stroke) {
      if (!strokeMeters[stroke] || !strokeTotal) return;
      var piece = el("span");
      piece.style.width = (strokeMeters[stroke] / strokeTotal * 100) + "%";
      piece.style.background = STROKE_COLORS[stroke];
      bar.append(piece);
    });
    var mainStroke = "";
    var mainStrokeMeters = 0;
    Object.keys(strokeMeters).forEach(function (stroke) {
      if (strokeMeters[stroke] > mainStrokeMeters) {
        mainStrokeMeters = strokeMeters[stroke];
        mainStroke = stroke;
      }
    });
    var nodes = [
      el("div", { className: "stat-grid" }, [
        el("p", {}, [el("span", { text: "Total swim time" }), el("strong", { text: timeText })]),
        el("p", {}, [el("span", { text: "Swim days" }), el("strong", { text: Object.keys(daySet).length + " days" })]),
        el("p", {}, [el("span", { text: "Total distance" }), el("strong", { text: distanceText })]),
        el("p", {}, [el("span", { text: "Average pace" }), el("strong", { text: formatPace(minutes, meters) || "—" })]),
        heartCount ? el("p", {}, [el("span", { text: "Average heart rate" }), el("strong", { text: String(Math.round(heartSum / heartCount)) })]) : null,
        calories ? el("p", {}, [el("span", { text: "Calories" }), el("strong", { text: calories.toLocaleString("ko-KR") + "kcal" })]) : null
      ]),
      mainStroke ? el("h3", { text: "Most-swum stroke · " + strokeLabel(mainStroke) }) : null,
      strokeTotal ? bar : null
    ];
    return nodes;
  }

  function returnHash(params) {
    var path = params.get("return");
    if (path === "/home") path = "/start";
    if (path === "/review") path = "/records";
    if (path === "/swim") return swimHash(params.get("week") || readWeek(), params.get("day") || "");
    if (path === "/land") {
      var landMonth = params.get("returnMonth") || params.get("month");
      return landHash(BTLDates.isMonth(landMonth) ? landMonth : BTLStorage.readViewMonth());
    }
    if (path === "/records") {
      var recordMonth = params.get("returnMonth") || params.get("month");
      return recordsHash(BTLDates.isMonth(recordMonth) ? recordMonth : readRecordsMonth(), {
        event: params.get("event") || "",
        range: params.get("range") || ""
      });
    }
    return "#/start";
  }

  function afterSaveHash(input, params) {
    var back = params.get("return");
    if (back === "/records" || back === "/review") {
      return recordsHash(params.get("returnMonth") || input.month, {
        event: params.get("event") || "",
        range: params.get("range") || ""
      });
    }
    if (back === "/land") return landHash(input.month);
    return swimHash(input.month + "-15");
  }

  function renderGoalForm(state) {
    var params = parseHash().params;
    var mode = params.get("mode") === "edit" ? "edit" : "create";
    var existing = mode === "edit" ? BTLStorage.getGoal(state, params.get("goalId")) : null;
    if (mode === "edit" && (!existing || !BTLStorage.getRepresentative(state, existing.month) || BTLStorage.getRepresentative(state, existing.month).id !== existing.id)) {
      document.title = "Goal · Beyond the Lane";
      renderShell("/goal", [
        el("div", { className: "page-head" }, [el("h1", { text: "Goal not found" })]),
        el("p", { text: "There is no goal to edit." }),
        el("div", { className: "actions" }, [el("a", { className: "button", href: returnHash(params) }, ["Back"])])
      ]);
      return;
    }
    var timed = existing ? BTLStorage.isTimedGoal(existing) : false;
    var initialMonth = existing ? existing.month : (BTLDates.isMonth(params.get("month")) ? params.get("month") : BTLDates.currentMonth());
    var title = mode === "edit" ? "Edit goal" : (params.get("context") === "start" ? "Set your first goal" : "Set a goal");
    document.title = title + " · Beyond the Lane";
    var showSentence = !!existing && (!timed || (typeof existing.text === "string" && existing.text.trim() !== ""));
    var monthInput = el("input", { id: "goal-month", type: "month", value: initialMonth });
    var strokePairs = MEASURE_STROKES.map(function (stroke) { return [stroke, strokeLabel(stroke)]; });
    if (existing && existing.stroke === "common") strokePairs.push(["common", "All strokes"]);
    var strokeSelect = selectBox("goal-stroke", strokePairs, existing && existing.stroke ? existing.stroke : "freestyle");
    var distanceInput = el("input", {
      id: "goal-distance",
      type: "number",
      min: "1",
      step: "1",
      inputmode: "numeric",
      value: timed ? String(existing.distanceMeters) : ""
    });
    var targetInput = el("input", {
      id: "goal-target",
      type: "text",
      inputmode: "decimal",
      placeholder: "e.g. 40.00 or 1:05.20",
      value: timed ? BTLDates.formatClock(existing.targetMs) : ""
    });
    var focusSelect = selectBox("goal-focus", BTLStorage.FOCUSES.map(function (focus) {
      return [focus, focusLabel(focus)];
    }), existing && existing.focus ? existing.focus : "posture");
    var observationInput = el("textarea", {
      id: "goal-observation",
      maxlength: "300",
      text: existing && typeof existing.observation === "string" ? existing.observation : ""
    });
    var swimPlanInput = el("textarea", {
      id: "goal-swim-plan",
      maxlength: "500",
      text: existing && typeof existing.swimPlan === "string" ? existing.swimPlan : ""
    });
    var landPlanInput = el("textarea", {
      id: "goal-land-plan",
      maxlength: "500",
      text: existing && typeof existing.landPlan === "string" ? existing.landPlan : ""
    });
    var sentenceInput = el("input", {
      id: "goal-text",
      type: "text",
      maxlength: "200",
      value: existing && typeof existing.text === "string" ? existing.text : ""
    });
    var errors = {
      month: el("p", { id: "goal-month-error", className: "error", role: "alert" }),
      text: el("p", { id: "goal-text-error", className: "error", role: "alert" }),
      stroke: el("p", { id: "goal-stroke-error", className: "error", role: "alert" }),
      distance: el("p", { id: "goal-distance-error", className: "error", role: "alert" }),
      target: el("p", { id: "goal-target-error", className: "error", role: "alert" }),
      focus: el("p", { id: "goal-focus-error", className: "error", role: "alert" }),
      form: el("p", { id: "goal-form-error", className: "error", role: "alert" })
    };
    var notice = el("p", { id: "goal-notice", className: "hint" });
    var actions = el("div", { className: "actions" });
    var fields = [
      el("h1", { text: title }),
      el("p", {
        className: "hint",
        text: "The target time is compared with the same stroke and distance. Editing keeps this goal. Replacing keeps the old goal and its links."
      })
    ];
    if (mode === "edit") {
      fields.push(el("p", {}, ["Month ", el("time", { datetime: initialMonth, text: BTLDates.formatMonth(initialMonth) })]));
    } else {
      fields.push(el("label", { for: "goal-month", text: "Month" }), monthInput, errors.month);
    }
    if (showSentence) {
      fields.push(
        el("label", { for: "goal-text", text: "Saved goal note" }),
        sentenceInput,
        errors.text,
        el("p", { className: "hint", text: "This note is already saved. Distance and target time are not guessed from it." })
      );
    }
    fields.push(
      el("fieldset", {}, [
        el("legend", { text: "Event" }),
        el("label", { for: "goal-stroke", text: "Stroke" }),
        strokeSelect,
        errors.stroke,
        el("label", { for: "goal-distance", text: "Distance (m)" }),
        distanceInput,
        errors.distance
      ]),
      el("label", { for: "goal-target", text: "Target time" }),
      targetInput,
      errors.target,
      el("p", { className: "hint", text: "Enter a time above zero, such as 40.00 or 1:05.20." }),
      el("label", { for: "goal-focus", text: "Focus" }),
      focusSelect,
      errors.focus,
      el("label", { for: "goal-observation", text: "What to watch (optional)" }),
      observationInput,
      el("label", { for: "goal-swim-plan", text: "Swim plan (optional)" }),
      swimPlanInput,
      el("label", { for: "goal-land-plan", text: "Dryland plan (optional)" }),
      landPlanInput,
      notice,
      errors.form,
      actions
    );
    var form = el("form", { id: "goal-form", className: "form-panel", novalidate: "novalidate" }, fields);

    function readDistance() {
      var raw = distanceInput.value.trim();
      if (!/^\d+$/.test(raw)) return null;
      var distance = Number(raw);
      return distance > 0 && distance <= 20000 ? distance : null;
    }

    function readInput(action) {
      return {
        month: mode === "edit" ? existing.month : monthInput.value,
        stroke: strokeSelect.value,
        focus: focusSelect.value,
        text: showSentence ? sentenceInput.value.trim() : (existing && typeof existing.text === "string" ? existing.text : ""),
        includeText: showSentence || action !== "text",
        observation: observationInput.value.trim(),
        swimPlan: swimPlanInput.value.trim(),
        landPlan: landPlanInput.value.trim(),
        distanceMeters: readDistance(),
        targetMs: BTLDates.parseDurationMs(targetInput.value),
        writeTimed: action !== "text"
      };
    }
    function refreshActions() {
      var month = mode === "edit" ? existing.month : monthInput.value;
      var representative = BTLDates.isMonth(month) ? BTLStorage.getRepresentative(state, month) : null;
      notice.textContent = "";
      actions.replaceChildren();
      if (mode === "edit" && !timed) {
        actions.append(
          el("button", { type: "submit", name: "action", value: "text", text: "Save the note only" }),
          el("button", { type: "submit", name: "action", value: "convert", className: "secondary", text: "Save as a timed goal" }),
          el("button", { type: "submit", name: "action", value: "replace", className: "secondary", text: "Replace with a new goal" }),
          el("a", { className: "button secondary", href: returnHash(params) }, ["Cancel"])
        );
        notice.textContent = "Saving as a timed goal keeps this goal's links and adds the distance and target time.";
        return;
      }
      if (mode === "edit") {
        actions.append(
          el("button", { type: "submit", name: "action", value: "update", text: "Save changes" }),
          el("button", { type: "submit", name: "action", value: "replace", className: "secondary", text: "Replace with a new goal" }),
          el("a", { className: "button secondary", href: returnHash(params) }, ["Cancel"])
        );
        return;
      }
      if (representative) {
        notice.textContent = "This month already has a goal. Replacing it keeps the old goal and its links, and changes only the month's current goal.";
        actions.append(el("button", { type: "submit", name: "action", value: "replace", text: "Replace with a new goal" }));
      } else {
        actions.append(el("button", { type: "submit", name: "action", value: "create", text: "Save" }));
      }
      actions.append(el("a", { className: "button secondary", href: returnHash(params) }, ["Cancel"]));
    }

    function showErrors(found) {
      Object.keys(errors).forEach(function (key) {
        errors[key].textContent = found[key] || "";
      });
      [
        ["month", monthInput],
        ["text", sentenceInput],
        ["stroke", strokeSelect],
        ["distance", distanceInput],
        ["target", targetInput],
        ["focus", focusSelect]
      ].forEach(function (pair) {
        if (!pair[1]) return;
        pair[1].setAttribute("aria-invalid", found[pair[0]] ? "true" : "false");
        if (found[pair[0]]) pair[1].setAttribute("aria-describedby", "goal-" + pair[0] + "-error");
      });
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var action = event.submitter && event.submitter.value ? event.submitter.value : "create";
      var input = readInput(action);
      var found = {};
      if (!BTLDates.isMonth(input.month)) found.month = "Choose a month.";
      if (!BTLStorage.isStroke(input.stroke)) found.stroke = "Choose a stroke.";
      if (!BTLStorage.isFocus(input.focus)) found.focus = "Choose a focus.";
      if (action === "text" && showSentence && !input.text) found.text = "Keep the saved note if you only want to store the sentence.";
      if (input.writeTimed) {
        if (!input.distanceMeters) found.distance = "Enter a distance of at least 1m.";
        if (input.targetMs == null) found.target = "Enter a target time greater than zero.";
      }
      showErrors(found);
      if (Object.keys(found).length) {
        var order = ["month", "text", "stroke", "distance", "target", "focus"];
        var first = order.filter(function (key) { return found[key]; })[0];
        var focusTarget = {
          month: monthInput,
          text: sentenceInput,
          stroke: strokeSelect,
          distance: distanceInput,
          target: targetInput,
          focus: focusSelect
        }[first];
        if (focusTarget) focusTarget.focus();
        return;
      }
      if (!input.includeText) delete input.text;
      var message = commit(function (next) {
        if (action === "text" || action === "convert" || action === "update") {
          BTLStorage.updateGoal(next, existing.id, input);
        } else if (action === "replace") {
          BTLStorage.replaceRepresentative(next, input.month, input);
        } else {
          BTLStorage.createGoal(next, input);
        }
      });
      if (message) {
        errors.form.textContent = message;
        return;
      }
      navigate(afterSaveHash(input, params));
    });

    if (mode === "create") monthInput.addEventListener("change", refreshActions);
    refreshActions();
    renderShell("/goal", [el("section", { className: "panel" }, [form])]);
  }

  function findAnyRoutine(state, id) {
    if (!id) return null;
    for (var i = 0; i < state.routines.length; i += 1) {
      if (state.routines[i] && state.routines[i].id === id) return state.routines[i];
    }
    return BTLCatalog.find(id);
  }

  function blankExercise() {
    return { name: "", type: "strength", prescription: "", purpose: "", caution: "" };
  }

  function copyExercises(list) {
    return (list || []).map(function (row) {
      return {
        name: row && row.name ? row.name : "",
        type: row && TYPE_LABELS[row.type] ? row.type : "strength",
        prescription: row && row.prescription ? row.prescription : "",
        purpose: row && row.purpose ? row.purpose : "",
        caution: row && row.caution ? row.caution : ""
      };
    });
  }

  function goalChoices(state, month, currentId) {
    var pairs = [["", "Not linked"]];
    var representative = BTLStorage.getRepresentative(state, month);
    if (representative) pairs.push([representative.id, representative.text || monthPhrase(month) + " goal"]);
    if (currentId && (!representative || representative.id !== currentId)) {
      var extra = BTLStorage.getGoal(state, currentId);
      if (extra) pairs.push([extra.id, extra.text || "Linked goal"]);
    }
    return pairs;
  }

  function renderRoutineDetail(state, id) {
    var routine = findAnyRoutine(state, id);
    document.title = "Routine · Beyond the Lane";
    if (!routine) {
      renderShell("/routine", [
        el("h1", { text: "Routine not found" }),
        el("p", {}, [el("a", { href: landHash(BTLStorage.readViewMonth()) }, ["Back to dryland"])])
      ]);
      return;
    }
    var notes = el("div", { className: "more-note" });
    routine.exercises.forEach(function (exercise, index) {
      notes.append(
        el("div", { className: "exercise" }, [
          el("p", { className: "goal-line", text: (index + 1) + ". " + exercise.name }),
          el("p", { text: (TYPE_LABELS[exercise.type] || exercise.type) + " · " + exercise.prescription }),
          el("p", { text: "Purpose: " + (exercise.purpose || "") }),
          el("p", { text: "Caution: " + (exercise.caution || "") })
        ])
      );
    });
    var toggle = el("button", { type: "button", className: "secondary", text: "Show purpose and cautions" });
    toggle.addEventListener("click", function () {
      var open = notes.classList.toggle("is-open");
      toggle.textContent = open ? "Hide purpose and cautions" : "Show purpose and cautions";
    });
    var mine = state.routines.some(function (item) { return item && item.id === routine.id; });
    renderShell("/routine", [
      el("div", { className: "page-head" }, [el("h1", { text: routine.name })]),
      routine.example ? el("p", { className: "hint", text: "This is a template. It does not mean a lift improves a stroke." }) : null,
      el("section", { className: "panel" }, [
        el("ul", { className: "tags" }, [
          el("li", { className: "tag", text: strokeLabel(routine.stroke) }),
          el("li", { className: "tag", text: focusLabel(routine.focus) }),
          el("li", { className: "tag", text: routine.minutes + " min" })
        ]),
        el("h2", { text: "Purpose" }),
        el("p", { text: routine.purpose || "" }),
        el("h2", { text: "Watch on the next swim" }),
        el("p", { text: routine.observation || "" }),
        el("h2", { text: "Exercises" }),
        el("ol", { className: "plain-list" }, routine.exercises.map(function (exercise, index) {
          return el("li", { text: (index + 1) + ". " + exercise.name + " · " + (TYPE_LABELS[exercise.type] || "") + " · " + exercise.prescription });
        })),
        toggle,
        notes,
        el("div", { className: "actions" }, [
          el("button", { type: "button", id: "pick-today", text: "Use for today" }),
          el("a", {
            className: "button secondary",
            href: hashFor("/routine-edit", mine ? { id: routine.id } : { source: routine.id })
          }, [mine ? "Edit my routine" : "Save a copy to my routines"]),
          el("a", { className: "button secondary", href: landHash(BTLStorage.readViewMonth()) }, ["Back to dryland"])
        ])
      ])
    ]);
    document.getElementById("pick-today").textContent = "Log this workout";
    document.getElementById("pick-today").addEventListener("click", function () {
      navigate(hashFor("/perform", {routine:routine.id}));
    });
  }

  function renderRoutineEditor(state, params) {
    var source = params.get("source") ? findAnyRoutine(state, params.get("source")) : null;
    var existing = params.get("id") ? state.routines.filter(function (item) { return item && item.id === params.get("id"); })[0] : null;
    var base = existing || source;
    document.title = existing ? "Edit routine · Beyond the Lane" : "New routine · Beyond the Lane";
    if (params.get("id") && !existing) {
      renderShell("/routine-edit", [el("h1", { text: "Could not find that routine" })]);
      return;
    }
    var exercises = copyExercises(base && base.exercises && base.exercises.length ? base.exercises : [blankExercise()]);
    var nameInput = el("input", { id: "routine-name", type: "text", maxlength: "80", value: base ? base.name : "" });
    var strokeSelect = selectBox("routine-stroke", BTLStorage.STROKES.map(function (stroke) {
      return [stroke, strokeLabel(stroke)];
    }), base ? base.stroke : "freestyle");
    var focusSelect = selectBox("routine-focus", BTLStorage.FOCUSES.map(function (focus) {
      return [focus, focusLabel(focus)];
    }), base ? base.focus : "posture");
    var minuteInput = el("input", { id: "routine-minutes", type: "number", min: "1", step: "1", value: base && base.minutes ? String(base.minutes) : "" });
    var purposeInput = el("textarea", { id: "routine-purpose", maxlength: "400", text: base && base.purpose ? base.purpose : "" });
    var questionInput = el("textarea", { id: "routine-question", maxlength: "400", text: base && base.observation ? base.observation : "" });
    var list = el("div", { id: "exercise-list" });
    var formError = el("p", { id: "routine-error", className: "error", role: "alert" });

    function draw() {
      list.replaceChildren.apply(list, exercises.map(function (exercise, index) {
        var name = el("input", { type: "text", "data-field": "name", value: exercise.name, "aria-label": "Exercise name" });
        var type = selectBox("exercise-type-" + index, [
          ["strength", "Strength"],
          ["mobility", "Mobility"],
          ["cardio", "Cardio"]
        ], exercise.type);
        var prescription = el("input", { type: "text", "data-field": "prescription", value: exercise.prescription, "aria-label": "Sets, reps, or time" });
        var purpose = el("input", { type: "text", "data-field": "purpose", value: exercise.purpose, "aria-label": "Purpose" });
        var caution = el("input", { type: "text", "data-field": "caution", value: exercise.caution, "aria-label": "Caution" });
        var box = el("div", { className: "exercise-editor" }, [
          el("p", { className: "meta", text: "Exercise " + (index + 1) }),
          el("label", { text: "Name" }), name,
          el("label", { text: "Type" }), type,
          el("label", { text: "Sets, reps, or time" }), prescription,
          el("label", { text: "Purpose" }), purpose,
          el("label", { text: "Caution" }), caution,
          el("div", { className: "actions" }, [
            el("button", { type: "button", className: "secondary", "data-move": "-1", text: "Up" }),
            el("button", { type: "button", className: "secondary", "data-move": "1", text: "Down" }),
            el("button", { type: "button", className: "secondary", "data-remove": "1", text: "Delete" })
          ])
        ]);
        box.dataset.index = String(index);
        return box;
      }));
    }

    function readExercises() {
      return Array.prototype.map.call(list.children, function (box) {
        return {
          name: box.querySelector("[data-field=name]").value.trim(),
          type: box.querySelector("select").value,
          prescription: box.querySelector("[data-field=prescription]").value.trim(),
          purpose: box.querySelector("[data-field=purpose]").value.trim(),
          caution: box.querySelector("[data-field=caution]").value.trim()
        };
      });
    }

    list.addEventListener("click", function (event) {
      var button = event.target.closest("button");
      if (!button) return;
      exercises = readExercises();
      var index = Number(button.parentNode.parentNode.dataset.index);
      if (button.getAttribute("data-remove")) {
        exercises.splice(index, 1);
        if (!exercises.length) exercises.push(blankExercise());
      } else if (button.getAttribute("data-move")) {
        var next = index + Number(button.getAttribute("data-move"));
        if (next < 0 || next >= exercises.length) return;
        var swapped = exercises[index];
        exercises[index] = exercises[next];
        exercises[next] = swapped;
      } else return;
      draw();
    });

    var form = el("form", { className: "form-panel", novalidate: "novalidate" }, [
      el("h1", { text: existing ? "Edit my routine" : (source ? "Save to my routines" : "Create my own routine") }),
      source ? el("p", { className: "hint", text: "Saving does not change the template, and it does not mark today's workout done." }) : null,
      el("label", { for: "routine-name", text: "Routine name" }), nameInput,
      el("label", { for: "routine-stroke", text: "Stroke" }), strokeSelect,
      el("label", { for: "routine-focus", text: "Focus" }), focusSelect,
      el("label", { for: "routine-minutes", text: "Expected minutes" }), minuteInput,
      el("label", { for: "routine-purpose", text: "Purpose" }), purposeInput,
      el("label", { for: "routine-question", text: "Watch on the next swim" }), questionInput,
      el("h2", { text: "Exercises" }),
      list,
      el("button", { type: "button", className: "secondary", id: "add-exercise", text: "Add exercise" }),
      formError,
      el("div", { className: "actions" }, [
        el("button", { type: "submit", text: "Save routine" }),
        el("a", { className: "button secondary", href: landHash(BTLStorage.readViewMonth()) }, ["Cancel"])
      ])
    ]);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      exercises = readExercises().filter(function (row) { return row.name; });
      var minutes = /^\d+$/.test(minuteInput.value.trim()) ? Number(minuteInput.value.trim()) : 0;
      if (!nameInput.value.trim() || !purposeInput.value.trim() || !questionInput.value.trim() || !(minutes > 0) || !exercises.length) {
        formError.textContent = "Enter a name, minutes, purpose, what to watch, and at least one named exercise.";
        return;
      }
      var savedId = existing ? existing.id : BTLStorage.createId();
      var routine = {
        id: savedId,
        example: false,
        equipment: base && base.equipment || "",
        muscles: base && base.muscles || "",
        catalogSourceId: existing && existing.catalogSourceId || null,
        name: nameInput.value.trim(),
        stroke: strokeSelect.value,
        focus: focusSelect.value,
        minutes: minutes,
        purpose: purposeInput.value.trim(),
        observation: questionInput.value.trim(),
        exercises: exercises
      };
      var message = commit(function (next) {
        var index = -1;
        next.routines.forEach(function (item, itemIndex) {
          if (item && item.id === savedId) index = itemIndex;
        });
        if (index >= 0) next.routines[index] = routine;
        else next.routines.push(routine);
      });
      formError.textContent = message;
      if (!message) navigate(hashFor("/routine", { id: savedId }));
    });
    draw();
    renderShell("/routine-edit", [el("section", { className: "panel" }, [form])]);
    document.getElementById("add-exercise").addEventListener("click", function () {
      exercises = readExercises();
      exercises.push(blankExercise());
      draw();
    });
  }

  function renderLandLog(state, id) {
    var log = null;
    state.landLogs.forEach(function (item) { if (item && item.id === id) log = item; });
    document.title = "Dryland log · Beyond the Lane";
    if (!log) {
      renderShell("/land-log", [el("h1", { text: "Workout log not found" })]);
      return;
    }
    var goal = BTLStorage.getGoal(state, log.goalId);
    renderShell("/land-log", [
      el("h1", { text: log.routineName || "Dryland workout" }),
      el("section", { className: "panel" }, [
        el("p", {}, [el("time", { datetime: log.date, text: BTLDates.formatDate(log.date) })]),
        el("p", { text: "Linked goal: " + (goal ? (goal.text || monthPhrase(goal.month) + " goal") : "Not linked") }),
        log.observationQuestion ? el("p", { text: "Question at the time: " + log.observationQuestion }) : null,
        el("h2", { text: "What you did" }),
        el("ul", { className: "plain-list" }, (log.actuals || []).map(function (row) {
          return el("li", {}, [
            el("p", { text: row.name + (row.done ? " · done" : " · skipped") }),
            el("p", { className: "meta", text: "Plan " + (row.planned || "") + (row.actual ? " · actual " + row.actual : "") })
          ]);
        }))
      ])
    ]);
  }

  function renderSwimForm(state, params) {
    var existing = null;
    state.swimLogs.forEach(function (item) { if (item && item.id === params.get("id")) existing = item; });
    document.title = "Swim log · Beyond the Lane";
    var initialDate = existing ? existing.date : (BTLDates.isDate(params.get("date")) && params.get("date") <= BTLDates.todayISO() ? params.get("date") : BTLDates.todayISO());
    var dateInput = el("input", { id: "swim-date", type: "date", value: initialDate });
    var minuteInput = el("input", { id: "swim-minutes", type: "number", min: "1", step: "1", value: existing && existing.minutes ? String(existing.minutes) : "" });
    var heartInput = el("input", { id: "swim-heart", type: "number", min: "1", step: "1", value: existing && existing.heartRate ? String(existing.heartRate) : "" });
    var calorieInput = el("input", { id: "swim-calories", type: "number", min: "1", step: "1", value: existing && existing.calories ? String(existing.calories) : "" });
    var memoInput = el("textarea", { id: "swim-memo", className: "memo-input", maxlength: "2000", text: swimMemoText(existing) });
    var initialGoalPairs = goalChoices(state, BTLDates.monthOf(initialDate), existing && existing.goalId);
    var initialGoal = existing && existing.goalId
      ? existing.goalId
      : (initialGoalPairs[1] ? initialGoalPairs[1][0] : "");
    var goalSelect = selectBox("swim-goal", initialGoalPairs, initialGoal);
    var distanceRows = el("div");
    var distances = existing && Array.isArray(existing.distances) && existing.distances.length ? existing.distances : [{ stroke: "freestyle", meters: "" }];
    var total = el("p");
    var formError = el("p", { className: "error", role: "alert" });

    function positiveInt(input) {
      var raw = input.value.trim();
      if (!raw) return null;
      if (!/^\d+$/.test(raw) || !(Number(raw) > 0)) return false;
      return Number(raw);
    }

    function drawDistances() {
      distanceRows.replaceChildren.apply(distanceRows, distances.map(function (row, index) {
        var stroke = selectBox("distance-stroke-" + index, SWIM_STROKES.map(function (item) {
          return [item, strokeLabel(item)];
        }), row.stroke || "freestyle");
        var meters = el("input", { type: "number", min: "1", step: "1", "data-meters": "1", value: row.meters ? String(row.meters) : "", "aria-label": "Distance (m)" });
        stroke.addEventListener("change", readDistances);
        meters.addEventListener("input", readDistances);
        return el("div", { className: "filter-row" }, [
          el("div", { className: "grow" }, [el("label", { text: "Stroke" }), stroke]),
          el("div", { className: "grow" }, [el("label", { text: "Distance (m)" }), meters]),
          el("button", { type: "button", className: "secondary", "data-remove": String(index), text: "Delete" })
        ]);
      }));
      readDistances();
    }

    function readDistances() {
      distances = Array.prototype.map.call(distanceRows.children, function (row) {
        return {
          stroke: row.querySelector("select").value,
          meters: row.querySelector("[data-meters]").value
        };
      });
      var sum = distances.reduce(function (acc, row) {
        return acc + (/^\d+$/.test(String(row.meters)) ? Number(row.meters) : 0);
      }, 0);
      var minutes = positiveInt(minuteInput);
      var pace = minutes ? formatPace(minutes, sum) : "";
      total.textContent = "Total " + sum + "m" + (pace ? ", Average pace " + pace : "");
    }

    distanceRows.addEventListener("click", function (event) {
      var button = event.target.closest("button");
      if (!button || !button.getAttribute("data-remove")) return;
      readDistances();
      distances.splice(Number(button.getAttribute("data-remove")), 1);
      if (!distances.length) distances.push({ stroke: "freestyle", meters: "" });
      drawDistances();
    });

    function refreshGoals() {
      if (!BTLDates.isDate(dateInput.value)) return;
      var month = BTLDates.monthOf(dateInput.value);
      var currentGoal = goalSelect.value;
      var pairs = goalChoices(state, month, currentGoal);
      var replacement = selectBox("swim-goal", pairs, pairs.some(function (pair) { return pair[0] === currentGoal; }) ? currentGoal : (pairs[1] ? pairs[1][0] : ""));
      goalSelect.replaceWith(replacement);
      goalSelect = replacement;
    }

    dateInput.addEventListener("change", refreshGoals);
    minuteInput.addEventListener("input", readDistances);
    var routineText = el("textarea", {id:"swim-routine-text",maxlength:"3000",placeholder:"Warm-up | 200 easy freestyle | 200\nMain | 4 × 100 freestyle | 400\nCool-down | 200 backstroke | 200",text:existing && existing.routine && existing.routine.blocks ? existing.routine.blocks.map(function(b){return [b.title||"Set",(b.items||[]).join(" / "),b.meters||""].join(" | ");}).join("\n") : ""});
    var connection = selectBox("swim-land-link", [["", "Not linked"]].concat(state.landLogs.filter(function(log){return log && log.date <= dateInput.value;}).sort(function(a,b){return b.date.localeCompare(a.date);}).map(function(log){return [log.id, BTLDates.formatMonthDay(log.date)+" · "+log.routineName];})), existing && existing.sourceLandLogId || "");
    var question = el("p", {className:"connection-note", text:existing && existing.observationQuestion || "Choose a dryland log to show what to watch on the next swim."});
    var observation = el("textarea", {id:"swim-observation",maxlength:"1000",text:existing && existing.observationNote || "",placeholder:"What felt different in the water after that workout?"});
    connection.addEventListener("change",function(){var log=state.landLogs.find(function(l){return l.id===connection.value;});question.textContent=log?log.observationQuestion||"Notice what feels different in the water.":"No workout linked.";});
    var form = el("form", { className: "form-panel", novalidate: "novalidate" }, [
      el("h1", { text: existing ? "Edit swim log" : "Add swim log" }),
      el("label", { for: "swim-date", text: "Date" }), dateInput,
      el("h2", { text: "Distance by stroke" }),
      distanceRows,
      el("button", { type: "button", className: "secondary", id: "add-distance", text: "Add a stroke" }),
      total,
      el("label", { for: "swim-minutes", text: "Minutes" }), minuteInput,
      el("label", { for: "swim-heart", text: "Average heart rate" }), heartInput,
      el("label", { for: "swim-calories", text: "Calories" }), calorieInput,
      el("label", {for:"swim-routine-text",text:"Swim set (optional)"}), routineText,
      el("p", {className:"hint",text:"One line per block: section | work | meters. Totals use the stroke distances above."}),
      el("label", { for: "swim-memo", text: "Notes" }), memoInput,
      el("label", { for: "swim-goal", text: "Linked goal" }), goalSelect,
      el("label", {for:"swim-land-link",text:"Linked dryland"}), connection, question,
      el("label", {for:"swim-observation",text:"What you noticed"}), observation,
      formError,
      el("div", { className: "actions" }, [
        el("button", { type: "submit", text: "Save" }),
        existing ? deleteLogButton("swim", existing.id, swimHash(existing.date, existing.date)) : null,
        el("a", { className: "button secondary", href: params.get("week") ? swimHash(params.get("week"), initialDate) : swimHash(initialDate, initialDate) }, ["Cancel"])
      ])
    ]);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      readDistances();
      var clean = distances.filter(function (row) { return /^\d+$/.test(String(row.meters)) && Number(row.meters) > 0; })
        .map(function (row) { return { stroke: row.stroke, meters: Number(row.meters) }; });
      if (!BTLDates.isDate(dateInput.value) || !clean.length) {
        formError.textContent = "Enter a date and at least 1m.";
        return;
      }
      var minutes = minuteInput.value.trim() ? Number(minuteInput.value.trim()) : null;
      if (minuteInput.value.trim() && !(minutes > 0)) {
        formError.textContent = "Enter at least 1 minute.";
        return;
      }
      var heartRate = positiveInt(heartInput);
      var calories = positiveInt(calorieInput);
      if (heartRate === false || calories === false) {
        formError.textContent = "Average heart rateHeart rate and calories need to be whole numbers of at least 1.";
        return;
      }
      var linked = state.landLogs.find(function(l){return l.id===connection.value;});
      if (linked && linked.date > dateInput.value) {formError.textContent="Link a dryland log from this day or earlier.";return;}
      if (dateInput.value > BTLDates.todayISO()) {formError.textContent="Future logs cannot be saved.";return;}
      var record = {
        id: existing ? existing.id : BTLStorage.createId(),
        date: dateInput.value,
        title: existing && existing.title ? existing.title : "Total " + clean.reduce(function (sum, row) { return sum + row.meters; }, 0) + "m",
        distances: clean,
        minutes: minutes,
        heartRate: heartRate,
        calories: calories,
        poolName: existing && existing.poolName ? existing.poolName : "",
        timeOfDay: existing && existing.timeOfDay ? existing.timeOfDay : "",
        routine: routineText.value.trim() ? {blocks:routineText.value.trim().split(/\n/).filter(Boolean).map(function(line,index){var cells=line.split("|").map(function(x){return x.trim();});var old=existing && existing.routine && existing.routine.blocks && existing.routine.blocks[index] || {};return Object.assign({},old,{title:cells[0]||"Set",items:[cells[1]||""],meters:Number(cells[2])>0?Number(cells[2]):null});})} : null,
        memo: memoInput.value.trim(),
        goalId: goalSelect.value || null,
        sourceLandLogId: connection.value || null,
        observationQuestion: connection.value ? question.textContent : "",
        observationNote: observation.value.trim()
      };
      var message = commit(function (next) {
        var index = -1;
        next.swimLogs.forEach(function (item, itemIndex) { if (item && item.id === record.id) index = itemIndex; });
        if (index >= 0) next.swimLogs[index] = record;
        else next.swimLogs.push(record);
      });
      formError.textContent = message;
      if (!message) navigate(swimHash(record.date, record.date));
    });
    drawDistances();
    renderShell("/swim-log", [el("section", { className: "panel" }, [form])]);
    document.getElementById("add-distance").addEventListener("click", function () {
      readDistances();
      distances.push({ stroke: "freestyle", meters: "" });
      drawDistances();
    });
    refreshGoals();
  }


  function renderMeasureForm(state, params) {
    var existing = null;
    state.swimMeasures.forEach(function (item) { if (item && item.id === params.get("id")) existing = item; });
    document.title = "Time trial · Beyond the Lane";
    var dateInput = el("input", { id: "measure-date", type: "date", value: existing ? existing.date : BTLDates.todayISO() });
    var strokeSelect = selectBox("measure-stroke", MEASURE_STROKES.map(function (stroke) {
      return [stroke, strokeLabel(stroke)];
    }), existing ? existing.stroke : "freestyle");
    var distanceInput = el("input", { id: "measure-distance", type: "number", min: "1", step: "1", value: existing ? String(existing.distanceMeters) : "50" });
    var timeInput = el("input", { id: "measure-time", type: "text", inputmode: "decimal", value: existing ? BTLDates.formatClock(existing.timeMs) : "", placeholder: "e.g. 42.30" });
    var memoInput = el("textarea", { id: "measure-memo", maxlength: "300", text: existing && existing.memo ? existing.memo : "" });
    var formError = el("p", { className: "error", role: "alert" });
    var form = el("form", { className: "form-panel", novalidate: "novalidate" }, [
      el("h1", { text: existing ? "Edit time trial" : "Add time trial" }),
      el("p", { className: "hint", text: "This time is not added to swim-session distance." }),
      el("label", { for: "measure-date", text: "Date" }), dateInput,
      el("label", { for: "measure-stroke", text: "Stroke" }), strokeSelect,
      el("label", { for: "measure-distance", text: "Distance (m)" }), distanceInput,
      el("label", { for: "measure-time", text: "Time" }), timeInput,
      el("label", { for: "measure-memo", text: "Note" }), memoInput,
      formError,
      el("div", { className: "actions" }, [
        el("button", { type: "submit", text: "Save" }),
        el("a", { className: "button secondary", href: recordsHash(readRecordsMonth()) }, ["Cancel"])
      ])
    ]);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var distance = /^\d+$/.test(distanceInput.value.trim()) ? Number(distanceInput.value.trim()) : 0;
      var timeMs = BTLDates.parseDurationMs(timeInput.value);
      if (!BTLDates.isDate(dateInput.value) || !(distance > 0) || timeMs == null) {
        formError.textContent = "Enter a date, at least 1m, and a time above zero.";
        return;
      }
      var record = {
        id: existing ? existing.id : BTLStorage.createId(),
        date: dateInput.value,
        stroke: strokeSelect.value,
        distanceMeters: distance,
        timeMs: timeMs,
        memo: memoInput.value.trim(),
        title: strokeLabel(strokeSelect.value) + " " + distance + "m"
      };
      var message = commit(function (next) {
        var index = -1;
        next.swimMeasures.forEach(function (item, itemIndex) { if (item && item.id === record.id) index = itemIndex; });
        if (index >= 0) next.swimMeasures[index] = record;
        else next.swimMeasures.push(record);
      });
      formError.textContent = message;
      if (!message) {
        navigate(recordsHash(BTLDates.monthOf(record.date), {
          event: record.stroke + "|" + record.distanceMeters
        }));
      }
    });
    renderShell("/measure", [el("section", { className: "panel" }, [form])]);
  }

  function renderMeasureDetail(state, id) {
    var measure = null;
    state.swimMeasures.forEach(function (item) { if (item && item.id === id) measure = item; });
    document.title = "Time trial · Beyond the Lane";
    if (!measure || !normalizeMeasure(measure)) {
      renderShell("/measure", [el("h1", { text: "Time trial not found" })]);
      return;
    }
    var current = normalizeMeasure(measure);
    var previous = null;
    state.swimMeasures.forEach(function (item) {
      var normalized = normalizeMeasure(item);
      if (!normalized || normalized.key !== current.key || normalized.date >= current.date) return;
      if (!previous || normalized.date > previous.date) previous = normalized;
    });
    var comparison = previous
      ? "Previous " + BTLDates.formatDate(previous.date) + " " + BTLDates.formatClockLabel(previous.timeMs) +
        " · this " + BTLDates.formatClockLabel(current.timeMs)
      : "First time for this stroke and distance.";
    renderShell("/measure", [
      el("h1", { text: eventLabel(current.key) }),
      el("section", { className: "panel" }, [
        el("p", {}, [el("time", { datetime: current.date, text: BTLDates.formatDate(current.date) })]),
        el("p", { text: BTLDates.formatClockLabel(current.timeMs) }),
        el("p", { text: comparison }),
        measure.memo ? el("p", { text: measure.memo }) : null,
        el("div", { className: "actions" }, [
          el("a", { className: "button secondary", href: hashFor("/measure", { id: measure.id, edit: "1" }) }, ["Edit"]),
          el("a", { className: "button secondary", href: recordsHash(current.month, { event: current.key }) }, ["Back to records"])
        ])
      ])
    ]);
  }

  function defaultRecordsMonth(state) {
    var latest = "";
    state.swimMeasures.forEach(function (measure) {
      var normalized = normalizeMeasure(measure);
      if (normalized && normalized.month > latest) latest = normalized.month;
    });
    return latest || BTLDates.currentMonth();
  }

  function ensureRoute(route, state) {
    if (route.path === "/" || route.path === "/start") return false;
    if (route.path === "/home") {
      navigate("#/start", true);
      return true;
    }
    if (route.path === "/review") {
      var reviewMonth = BTLDates.isMonth(route.params.get("month")) ? route.params.get("month") : readRecordsMonth();
      navigate(recordsHash(reviewMonth), true);
      return true;
    }
    if (route.path === "/goal") return false;
    if (EXTRA_PATHS.indexOf(route.path) !== -1) return false;
    if (route.path === "/swim") {
      var requestedWeek = route.params.get("week");
      var week = BTLDates.isDate(requestedWeek) ? BTLDates.mondayOf(requestedWeek) : readWeek();
      if (requestedWeek !== week || route.params.get("day") && !BTLDates.isDate(route.params.get("day"))) {
        navigate(swimHash(week, BTLDates.isDate(route.params.get("day")) ? route.params.get("day") : ""), true);
        return true;
      }
      localWrite(WEEK_KEY, week);
      return false;
    }
    if (route.path === "/land") {
      var landMonth = route.params.get("month");
      if (!BTLDates.isMonth(landMonth)) {
        navigate(landHash(BTLStorage.readViewMonth()), true);
        return true;
      }
      BTLStorage.writeViewMonth(landMonth);
      if (!route.params.has("stroke") || !route.params.has("focus")) {
        var landGoal = state && !state.unreadable ? BTLStorage.getRepresentative(state, landMonth) : null;
        var stroke = route.params.has("stroke")
          ? route.params.get("stroke")
          : (landGoal && BTLStorage.isStroke(landGoal.stroke) ? landGoal.stroke : "all");
        var focus = route.params.has("focus")
          ? route.params.get("focus")
          : (landGoal && BTLStorage.isFocus(landGoal.focus) ? landGoal.focus : "all");
        navigate(hashFor("/land", {
          month: landMonth,
          stroke: stroke,
          focus: focus,
          section: route.params.get("section") || ""
        }), true);
        return true;
      }
      return false;
    }
    if (route.path === "/records") {
      var recordMonth = route.params.get("month");
      if (!BTLDates.isMonth(recordMonth)) {
        var fallback = state && !state.unreadable ? defaultRecordsMonth(state) : readRecordsMonth();
        navigate(recordsHash(fallback), true);
        return true;
      }
      localWrite(RECORDS_KEY, recordMonth);
      return false;
    }
    navigate("#/start", true);
    return true;
  }

  function render() {
    var route = parseHash();
    var state = BTLStorage.load();
    if (state && !state.unreadable && ensureJournal(state)) state = BTLStorage.load();

    if (ensureRoute(route, state)) return;
    route = parseHash();
    if (route.path === "/" || route.path === "/start") renderStart(state);
    else if (state.unreadable) {
      renderShell(route.path, [
        el("h1", { text: "Saved data could not be read" }),
        el("p", { text: "This browser's saved data could not be read, so it was left unchanged." })
      ]);
    } else if (route.path === "/swim") renderSwim(state, route.params.get("week"), route.params.get("day") || "");
    else if (route.path === "/land") {
      renderLand(state, route.params.get("month"), route.params.get("stroke") || "all", route.params.get("focus") || "all");
    } else if (route.path === "/records") {
      var range = route.params.get("range");
      renderRecords(state, route.params.get("month"), route.params.get("event") || "", range === "12" || range === "all" || range === "6" ? range : "");
    } else if (route.path === "/goal") renderGoalForm(state);
    else if (route.path === "/routine") renderRoutineDetail(state, route.params.get("id"));
    else if (route.path === "/routine-edit") renderRoutineEditor(state, route.params);
    else if (route.path === "/perform") renderPerform(state, route.params.get("routine"));
    else if (route.path === "/land-log") renderLandLog(state, route.params.get("id"));
    else if (route.path === "/swim-log") renderSwimForm(state, route.params);
    else if (route.path === "/measure") {
      if (route.params.get("id") && route.params.get("edit") !== "1") renderMeasureDetail(state, route.params.get("id"));
      else renderMeasureForm(state, route.params);
    }
  }

  // 2026 redesign: the original storage contract and edit routes remain intact.
  function metric(label, value) {
    return el('div', {className:'metric'}, [el('span',{text:label}), el('strong',{text:value})]);
  }
  function pageTitle(kicker, title, description, action) {
    return el('div',{className:'page-head editorial-head'},[
      el('div',{},[kicker?el('p',{className:'eyebrow',text:kicker}):null,el('h1',{text:title}),description?el('p',{className:'meta',text:description}):null]),action
    ]);
  }
  function compactGoal(state, month, back) {
    var goal = BTLStorage.getRepresentative(state, month);
    var label = goal ? strokeLabel(goal.stroke)+' · '+focusLabel(goal.focus)+(BTLStorage.isTimedGoal(goal)?' / '+goal.distanceMeters+'m · '+BTLDates.formatClockLabel(goal.targetMs):'') : 'Not set yet';
    return el('aside',{className:'goal-strip'},[
      el('span',{className:'eyebrow',text:monthPhrase(month)+' goal'}),el('span',{text:label}),
      el('a',{href:goalHash({mode:goal?'edit':'create',goalId:goal?goal.id:'',month:month,return:back,returnMonth:month}),text:goal?'Edit':'Set a goal ↗'})
    ]);
  }
  function emptyMessage(title, text, href, action) {
    return el('div',{className:'empty-state'},[el('span',{className:'empty-mark','aria-hidden':'true',text:'≈'}),el('h3',{text:title}),el('p',{className:'meta',text:text}),href?el('a',{className:'button secondary',href:href,text:action}):null]);
  }
  function animateWater(canvas) {
    const ctx = canvas.getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = { x: 0, y: 0, strength: 0 };
    let target = null;
    let previous = 0;
    let time = 0;
    const page = canvas.parentElement;
    page.onpointermove = event => {
      const bounds = canvas.getBoundingClientRect();
      target = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      if (!pointer.strength) Object.assign(pointer, target);
    };
    page.onpointerleave = page.onpointercancel = () => { target = null; };

    // Staggered rows form a diagonal halftone screen. Cache the ink sizes.
    const dots = document.createElement('canvas');
    dots.width = 32 * 24;
    dots.height = 24;
    const ink = dots.getContext('2d');
    for (let i = 1; i < 32; i++) {
      ink.fillStyle = 'rgba(69, 181, 218,' + (0.34 + i / 88) + ')';
      ink.beginPath();
      ink.arc(i * 24 + 12, 12, i * 0.32, 0, Math.PI * 2);
      ink.fill();
    }

    function draw(now) {
      if (!canvas.isConnected) return;
      requestAnimationFrame(draw);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const ratio = Math.min(devicePixelRatio, 2);
      const w = Math.round(width * ratio);
      const h = Math.round(height * ratio);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      } else if (now - previous < 32 || (reduced.matches && previous)) return;
      const dt = Math.min(0.08, (now - previous) / 1000);
      previous = now;
      time += dt * 0.38;
      const ease = 1 - Math.exp(-dt * 7);
      pointer.strength += ((target ? 1 : 0) - pointer.strength) * ease;
      if (target) {
        pointer.x += (target.x - pointer.x) * ease;
        pointer.y += (target.y - pointer.y) * ease;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const scale = Math.max(155, Math.sqrt(width * height) / 3.8);
      const step = Math.max(4, Math.round(scale / 54));
      const reach = scale * 0.85;
      const { sin, cos, floor, sqrt } = Math;
      for (let row = 0; row * step <= height + step; row++) {
        const y = row * step;
        for (let x = (row % 2) * step; x <= width + step; x += step * 2) {
          const dx = (x - pointer.x) / reach;
          const dy = (y - pointer.y) / reach;
          const distance = sqrt(dx * dx + dy * dy);
          const wake = pointer.strength * Math.exp(-distance * distance * 2) *
            (0.42 + 0.2 * sin(distance * 13 - time * 6));
          const a = (x + y * 0.56) / scale * 0.64 + dx * wake;
          const b = (y - x * 0.56) / scale * 1.65 + dy * wake * 2;
          const u = a + 0.19 * sin(b * 2 + time) + 0.08 * cos(a * 5 - time);
          const v = b + 0.29 * sin(a * 3 - time) + 0.09 * sin(b * 4 + a * 6 + time);
          // The gap between the two closest drifting sites traces the reflected light.
          let first = Infinity;
          let second = Infinity;
          for (let j = floor(v) - 1; j <= floor(v) + 1; j++) {
            for (let i = floor(u) - 1; i <= floor(u) + 1; i++) {
              const sx = u - i - 0.5 - 0.35 * sin(i * 23 + j * 71 + time);
              const sy = v - j - 0.5 - 0.35 * cos(j * 37 - i * 17 - time * 0.8);
              const d = sx * sx + sy * sy;
              if (d < first) {
                second = first;
                first = d;
              } else if (d < second) second = d;
            }
          }
          const gap = sqrt(second) - sqrt(first);
          const spread = 0.30 + 0.09 * sin(a * 4 + b + time);
          const light = 0.18 + 0.82 * (1 - Math.exp(-((gap / spread) ** 1.5)));
          const tone = 0.66 + 0.19 * cos(v * 4 + u + time) + 0.15 * sin(u * 6 - v * 2);
          const size = Math.round(31 * tone * light);
          if (size) ctx.drawImage(dots, size * 24, 0, 24, 24, x - step, y - step, step * 2, step * 2);
        }
      }
    }
    requestAnimationFrame(draw);
  }

  function renderStart(state) {
    document.title='Beyond the Lane';
    document.body.dataset.page = '/start';
    const surface = el('canvas', {className:'pool-light','aria-hidden':'true'});
    const main = el('main', {id:'main',className:'start-page'}, [
      surface,
      el('div',{className:'hero-copy'},[
        el('h1',{},['Work outside the water,',el('br'),'change in the water.']),
        el('p',{className:'hero-description',text:'Connect today\'s swim and dryland work, and turn a small note into next month\'s plan.'}),
        el('a',{className:'button hero-cta',href:swimHash(BTLDates.todayISO()),text:'Enter my lane'}),
        state.unreadable?el('p',{className:'error',role:'alert',text:'Saved data could not be read, so it was left unchanged.'}):null
      ])
    ]);
    document.getElementById('app').replaceChildren(main);
    lastFocusedPath = '/start';
    animateWater(surface);
  }
  function renderDayDetail(state,date) {
    var section=el('section',{className:'panel swim-detail'});
    if(!date || !logsOn(state,date).length){section.append(emptyMessage('This lane is empty','Log a swim and the distance and set will show up here.',hashFor('/swim-log',{date:date||BTLDates.todayISO()}),'Add swim log'));return section;}
    section.append(el('p',{className:'eyebrow',text:'SESSION DETAIL'}),el('h2',{className:'detail-title',text:BTLDates.formatDate(date)+' · '+BTLDates.weekdayName(date)}));
    logsOn(state,date).forEach(function(log){
      var article=el('article',{className:'session-entry'},[
        el('div',{className:'session-head'},[el('h3',{text:log.title||'Swim session'}),el('div',{className:'session-actions'},[el('a',{className:'button secondary small',href:hashFor('/swim-log',{id:log.id,week:BTLDates.mondayOf(date)}),text:'Edit'}),deleteLogButton('swim',log.id)])]),
        el('div',{className:'metrics'},[metric('Distance',logMeters(log).toLocaleString('ko-KR')+' m'),metric('Time',log.minutes?log.minutes+' min':'—'),metric('Average heart rate',log.heartRate?log.heartRate+' bpm':'—'),metric('Average pace',formatPace(log.minutes,logMeters(log))||'—')])
      ]);
      if(log.routine && Array.isArray(log.routine.blocks) && log.routine.blocks.length){
        var table=el('table',{className:'workout-table swim-table'},[el('caption',{text:'Swim routine'}),el('thead',{},[el('tr',{},[el('th',{scope:'col',text:'Section'}),el('th',{scope:'col',text:'Work'}),el('th',{scope:'col',text:'Distance'})])]),el('tbody',{},log.routine.blocks.map(function(block){return el('tr',{},[el('th',{scope:'row',text:block.title||'Set'}),el('td',{text:(block.items||[]).join(' / ')}),el('td',{text:block.meters?block.meters+' m':'—'})]);}))]);
        article.append(el('div',{className:'table-scroll'},[table]));
      } else {
        article.append(el('div',{className:'stroke-chips'},(log.distances||[]).map(function(row){return el('span',{className:'tag',text:strokeLabel(row.stroke)+' '+row.meters+'m'});}))); 
      }
      if(log.memo) article.append(el('div',{className:'note-block'},[el('strong',{text:'Swim notes'}),el('p',{className:'memo-text',text:log.memo})]));
      if(log.observationQuestion||log.observationNote)article.append(el('div',{className:'connection-note'},[el('span',{className:'eyebrow',text:'TRAIN → SWIM'}),el('p',{text:log.observationQuestion||'What you noticed'}),el('p',{className:'memo-text',text:log.observationNote||'No note yet.'})]));
      section.append(article);
    });return section;
  }
  function monthPlan(state,month){return state.plans.filter(function(p){return p&&p.applyMonth===month;}).slice(-1)[0]||null;}
  function assignedRoutines(state,month){var p=monthPlan(state,month);return p&&Array.isArray(p.routineIds)?p.routineIds.map(function(id){return findAnyRoutine(state,id);}).filter(Boolean):[];}
  function recommendations(state,stroke,focus){
    return BTLCatalog.list().map(function(template){return state.routines.find(function(r){return r.catalogSourceId===template.id;})||template;}).concat(state.routines.filter(function(r){return !r.catalogSourceId;})).filter(function(r){return (r.stroke===stroke||r.stroke==='common')&&(r.focus===focus||r.focus==='all');}).sort(function(a,b){return (b.stroke===stroke?1:0)-(a.stroke===stroke?1:0);});
  }
  function setMonthlyRoutines(next,month,goalId,chosen,writtenMonth){
    var plan=monthPlan(next,month);
    if(!plan){plan={id:BTLStorage.createId(),writtenMonth:writtenMonth||BTLDates.currentMonth(),applyMonth:month};next.plans.push(plan);}
    plan.goalId=goalId||null;
    plan.routineIds=chosen.map(function(r){
      if(!r.example)return r.id;
      var saved=next.routines.filter(function(item){return item.catalogSourceId===r.id;})[0];
      if(!saved){saved=JSON.parse(JSON.stringify(r));saved.catalogSourceId=r.id;saved.id=BTLStorage.createId();saved.example=false;next.routines.push(saved);}
      return saved.id;
    });
    plan.updatedAt=new Date().toISOString();
  }
  function routineCard(r,state,month,selectable,onChange,checked){
    var card=el('article',{className:'training-card'+(checked?' is-selected':'')},[
      el('div',{className:'routine-topline'},[el('span',{className:'eyebrow',text:(r.equipment||'CUSTOM ROUTINE').toUpperCase()}),el('span',{className:'tag',text:r.minutes+' min'})]),
      el('h3',{text:r.name}),el('p',{className:'meta',text:r.purpose||''}),
      el('p',{className:'exercise-preview',text:(r.exercises||[]).map(function(e){return e.name;}).join(' · ')})
    ]);
    var foot=el('div',{className:'actions card-actions'},[el('a',{href:hashFor('/routine',{id:r.id}),text:'See the workout'})]);
    if(selectable){var check=el('input',{type:'checkbox',checked:checked});check.addEventListener('change',function(){card.classList.toggle('is-selected',check.checked);onChange(r,check.checked);});foot.append(el('label',{className:'check-line'},[check,'Add to this month']));}
    else foot.append(el('a',{className:'button small',href:hashFor('/perform',{routine:r.id}),text:'Log workout'}));
    card.append(foot);return card;
  }
  function monthlyRoutinePicker(state,month){
    var goal=BTLStorage.getRepresentative(state,month),selected=assignedRoutines(state,month),chosen={};
    selected.forEach(function(r){chosen[r.catalogSourceId||r.id]=r;});
    var candidates=goal?recommendations(state,goal.stroke,goal.focus):BTLCatalog.list();
    selected.forEach(function(r){if(!candidates.some(function(x){return (x.catalogSourceId||x.id)===(r.catalogSourceId||r.id);}))candidates.push(r);});
    var status=el('p',{className:'save-status',role:'status'}),grid=el('div',{className:'routine-grid'});
    candidates.forEach(function(r){grid.append(routineCard(r,state,month,true,function(item,yes){if(yes)chosen[item.catalogSourceId||item.id]=item;else delete chosen[item.catalogSourceId||item.id];},!!chosen[r.catalogSourceId||r.id]));});
    var save=el('button',{type:'button',text:monthPhrase(month)+' routines'});
    save.addEventListener('click',function(){var items=Object.keys(chosen).map(function(id){return chosen[id];});if(!items.length){status.textContent='Choose at least one routine.';return;}
      var message=commit(function(next){setMonthlyRoutines(next,month,goal?goal.id:null,items);});if(message){status.textContent=message;return;}render();
    });
    return el('section',{className:'panel routine-picker',id:'routine-library'},[el('p',{className:'eyebrow',text:'BUILD YOUR TRAINING'}),el('h2',{text:goal?strokeLabel(goal.stroke)+' · '+focusLabel(goal.focus)+' routines':'Routines for this month'}),el('p',{className:'meta',text:'Templates filtered by stroke and focus. Edit them for your equipment and experience.'}),grid,el('div',{className:'save-bar'},[save,status]),el('p',{className:'hint',text:'The listed sets are a starting point. Begin where you could do 2–3 more reps, and stop if it hurts. No exercise guarantees a faster time.'})]);
  }
  function landType(log){var rows=(log.actuals||log.exercises||[]).filter(function(x){return x.done!==false;});return rows.some(function(x){return x.type==='strength';})?'strength':rows.some(function(x){return x.type==='cardio';})?'cardio':'mobility';}
  function renderLand(state,month){
    document.title='Dryland · Beyond the Lane';
    var params=parseHash().params,today=BTLDates.todayISO();
    var week=BTLDates.isDate(params.get('week'))?BTLDates.mondayOf(params.get('week')):BTLDates.mondayOf(month===BTLDates.currentMonth()?today:month+'-01');
    var days=[0,1,2,3,4,5,6].map(function(i){return BTLDates.addDays(week,i);});
    var kind=params.get('type')||'all';
    var visible=state.landLogs.filter(function(log){return log&&days.indexOf(log.date)>=0&&(kind==='all'||landType(log)===kind);});
    var day=days.indexOf(params.get('day'))>=0?params.get('day'):visible.length?visible.map(function(l){return l.date;}).sort().slice(-1)[0]:(days.indexOf(today)>=0?today:days[0]);
    function route(w,d,t){return hashFor('/land',{month:BTLDates.monthOf(d||BTLDates.addDays(w,3)),week:w,day:d||'',type:t||kind,stroke:'all',focus:'all'});}
    var prev=el('button',{className:'secondary icon-button',type:'button','aria-label':'Previous week',text:'‹'}),next=el('button',{className:'secondary icon-button',type:'button','aria-label':'Next week',text:'›'});
    prev.addEventListener('click',function(){navigate(route(BTLDates.addDays(week,-7)));});next.addEventListener('click',function(){navigate(route(BTLDates.addDays(week,7)));});
    var calendar=el('div',{className:'week-calendar'},days.map(function(date){var logs=state.landLogs.filter(function(l){return l&&l.date===date;});var b=el('button',{className:'calendar-day',type:'button','aria-pressed':String(date===day),'aria-label':BTLDates.formatDate(date)+' logged '+logs.length+''},[el('span',{text:BTLDates.weekdayName(date)}),el('strong',{text:date.slice(8)}),el('span',{className:'day-dot'+(logs.length?' has-log':''),'aria-hidden':'true'})]);b.addEventListener('click',function(){navigate(route(week,date));});return b;}));
    var filters=el('div',{className:'segmented','aria-label':'Workout type'},[['all','All'],['strength','Strength'],['cardio','Cardio'],['mobility','Mobility']].map(function(p){var b=el('button',{type:'button',className:'filter-chip','aria-pressed':String(kind===p[0]),text:p[1]});b.addEventListener('click',function(){navigate(route(week,day,p[0]));});return b;}));
    var detail=el('section',{className:'panel workout-detail',id:'land-logs'},[el('p',{className:'eyebrow',text:'WORKOUT DETAIL'})]);
    var dayLogs=visible.filter(function(l){return l.date===day;});
    if(!dayLogs.length)detail.append(emptyMessage('Nothing logged for this day','Log a workout from this month\'s routines. Filters hide other types.'));
    dayLogs.forEach(function(log){
      var rows=log.actuals||[],ex=log.exercises||[];
      var table=el('table',{className:'workout-table'},[el('thead',{},[el('tr',{},['Exercise','Sets · reps / time','Load','Done'].map(function(v){return el('th',{scope:'col',text:v});}))]),el('tbody',{},(rows.length?rows:ex).map(function(r){return el('tr',{},[el('th',{scope:'row',text:r.name}),el('td',{text:r.actual||r.planned||r.prescription||'—'}),el('td',{text:r.weight?String(r.weight)+' kg':'—'}),el('td',{text:r.done===true?'Done':r.done===false?'Skipped':'Not logged'})]);}))]);
      detail.append(el('article',{className:'session-entry'},[
        el('div',{className:'session-head'},[el('h3',{text:log.routineName||'Dryland'}),el('div',{className:'session-actions'},[el('a',{className:'button secondary small',href:hashFor('/perform',{routine:log.routineId,log:log.id}),text:'Edit'}),deleteLogButton('land',log.id)])]),
        el('div',{className:'metrics'},[metric('Time',log.minutes?log.minutes+' min':'Not logged'),metric('Focus',log.muscles||'See each exercise'),metric('Effort',log.effort||'Not logged')]),el('div',{className:'table-scroll'},[table]),
        el('div',{className:'connection-note'},[el('span',{className:'eyebrow',text:'NEXT SWIM'}),el('p',{text:log.observationQuestion||'Note what changes on the next swim.'})]),log.memo?el('p',{className:'memo-text',text:log.memo}):null
      ]));
    });
    var routines=assignedRoutines(state,month);
    var selectedSection=el('section',{className:'panel',id:'today-routine'},[el('div',{className:'section-heading'},[el('div',{},[el('h2',{text:monthPhrase(month)+' routines'})]),el('a',{href:hashFor('/routine-edit',{'new':'1'}),text:'Create a routine'})]),routines.length?el('div',{className:'routine-grid'},routines.map(function(r){return routineCard(r,state,month,false);})):el('p',{className:'meta',text:'Choose routines for the goal on the Records tab, or create your own.'})]);
    var picker=monthlyRoutinePicker(state,month);
    var add=el('button',{type:'button',text:'+ Log workout'});add.addEventListener('click',function(){selectedSection.scrollIntoView({behavior:'smooth'});});
    var monthInput=el('input',{type:'month',value:month,'aria-label':'Routine month'});monthInput.addEventListener('change',function(){if(BTLDates.isMonth(this.value))navigate(landHash(this.value));});
    renderShell('/land',[pageTitle('','DRYLAND JOURNAL','',add),compactGoal(state,month,'/land'),el('section',{className:'panel calendar-panel'},[el('div',{className:'week-bar'},[prev,el('strong',{text:BTLDates.formatMonthDay(days[0])+' — '+BTLDates.formatMonthDay(days[6])}),next,el('div',{className:'compact-month'},[monthInput])]),calendar,filters]),detail,selectedSection]);
  }
  function reportTile(label,value,note){return el('div',{className:'report-tile'},[el('span',{text:label}),el('strong',{text:value}),note?el('small',{text:note}):null]);}
  function monthlyReport(logs,month,land){
    var sum=function(key){return logs.reduce(function(n,l){return n+(Number(l[key])||0);},0);};
    var known=function(key){return logs.filter(function(l){return Number(l[key])>0;});};
    var mins=sum('minutes'),dist=logs.reduce(function(n,l){return n+logMeters(l);},0),by={};
    logs.forEach(function(l){if(land){var k=l.routineName||'Untitled routine';by[k]=(by[k]||0)+1;}else(l.distances||[]).forEach(function(r){by[r.stroke]=(by[r.stroke]||0)+(Number(r.meters)||0);});});
    var keys=Object.keys(by).sort(function(a,b){return by[b]-by[a];}),top=keys.length?keys.filter(function(k){return by[k]===by[keys[0]];}).map(function(k){return land?k:strokeLabel(k);}).join(' · '):'—';
    var section=el('section',{className:'monthly-report '+(land?'land-report':'swim-report'),id:land?'land-report':'swim-report'},[
      el('div',{className:'report-banner'},[el('h2',{text:monthPhrase(month)+' '+(land?'dryland':'swim')+' report'}),el('span',{text:'BEYOND THE LANE'})])
    ]);
    var grid=el('div',{className:'report-grid'});
    grid.append(reportTile('Total '+(land?'dryland':'swim')+' time',known('minutes').length?Math.floor(mins/60)+'h '+Math.round(mins%60)+' min':'—',known('minutes').length+' of '+logs.length+' with a time'),reportTile('Sessions',logs.length+''),reportTile(land?'Most used routine':'Most swum stroke',top,land?'By sessions':'By distance'));
    if(!land){
      var hr=known('heartRate'),hrTimed=hr.filter(function(l){return Number(l.minutes)>0;}),avg=hr.length?(hrTimed.length===hr.length?hr.reduce(function(n,l){return n+Number(l.heartRate)*Number(l.minutes);},0)/hr.reduce(function(n,l){return n+Number(l.minutes);},0):hr.reduce(function(n,l){return n+Number(l.heartRate);},0)/hr.length):null;
      var paceLogs=logs.filter(function(l){return Number(l.minutes)>0&&logMeters(l)>0;}),paceM=paceLogs.reduce(function(n,l){return n+logMeters(l);},0),paceT=paceLogs.reduce(function(n,l){return n+Number(l.minutes);},0);
      grid.append(reportTile('Total distance',(dist/1000).toLocaleString('ko-KR',{maximumFractionDigits:2})+' km'),reportTile('Average heart rate',avg?Math.round(avg)+' bpm':'—',hr.length+' of '+logs.length+' logged · '+(hrTimed.length===hr.length?'time-weighted':'per session')),reportTile('Calories',known('calories').length?sum('calories').toLocaleString()+' kcal':'—',known('calories').length+' of '+logs.length+' entered'),reportTile('Average pace',paceM?formatPace(paceT,paceM):'—',paceLogs.length+' of '+logs.length+' with distance and time'));
    }else{
      var active=new Set(logs.map(function(l){return l.date;})).size;
      grid.append(reportTile('Days trained',active+''),reportTile('Routines used',keys.length+'','By name'));
    }
    section.append(grid);if(!logs.length)section.append(el('p',{className:'report-foot',text:'Nothing saved this month. Missing fields stay as —.'}));return section;
  }
  function latestGoalForEvent(state, eventKey) {
    var parts = String(eventKey || "").split("|");
    var latest = null;
    Object.keys(state.representativeGoalIds || {}).sort().forEach(function (month) {
      var goal = BTLStorage.getRepresentative(state, month);
      if (!BTLStorage.isTimedGoal(goal)) return;
      if (goal.stroke !== parts[0] || Number(goal.distanceMeters) !== Number(parts[1])) return;
      latest = goal;
    });
    return latest;
  }
  function monthlyBestPlot(measures,key,month,goal){
    var selected=measures.filter(function(m){return m.key===key;}),by={};selected.forEach(function(m){if(!by[m.month]||m.timeMs<by[m.month].timeMs)by[m.month]=m;});
    var months=Object.keys(by).concat([month,BTLDates.currentMonth()]).sort();var end=months[months.length-1],start=months[0];if(start===end)start=BTLDates.addMonths(end,-5);
    var range=[];for(var cursor=start;cursor<=end&&range.length<240;cursor=BTLDates.addMonths(cursor,1))range.push(cursor);
    var canvas=el('canvas',{width:'1000',height:'310','aria-label':'Monthly bests. Months across, seconds up. Use a point or the buttons to open that month.',role:'img'}),wrap=el('div',{className:'best-chart'},[canvas]),links=el('div',{className:'chart-month-links'});
    range.forEach(function(m){var v=by[m];if(!v)return;var b=el('button',{type:'button',className:'secondary small','aria-pressed':String(m===month),text:m+' · '+BTLDates.formatClockLabel(v.timeMs)});b.addEventListener('click',function(){navigate(hashFor('/records',{month:m,event:key}));});links.append(b);});
    var legend=el('p',{className:'chart-key'},[el('span',{},[el('i',{className:'dot-key'}),'Best that month'])]);
    if(goal) legend.append(el('span',{},[el('i',{className:'goal-key'}),monthPhrase(goal.month)+' goal '+BTLDates.formatClockLabel(goal.targetMs)]));
    var panel=el('div',{},[wrap,legend,links]);
    setTimeout(function(){if(!canvas.isConnected)return;var ctx=canvas.getContext('2d');if(!ctx)return;var values=Object.keys(by).map(function(m){return by[m].timeMs/1000;});if(goal)values.push(goal.targetMs/1000);ctx.fillStyle='#ffffff';ctx.fillRect(0,0,1000,310);ctx.font='16px sans-serif';ctx.fillStyle='#52666c';if(!values.length){ctx.fillText('Add a time trial to plot monthly bests.',70,155);return;}
      var lo=Math.min.apply(null,values),hi=Math.max.apply(null,values),pad=Math.max((hi-lo)*.2,1);lo=Math.max(0,lo-pad);hi+=pad;var points=[];
      for(var j=0;j<5;j++){var v=lo+(hi-lo)*j/4,y=250-j*52;ctx.strokeStyle='#dbe8eb';ctx.beginPath();ctx.moveTo(75,y);ctx.lineTo(955,y);ctx.stroke();ctx.fillStyle='#52666c';ctx.fillText(v.toFixed(1)+'s',8,y+5);}
      if(goal){var gy=250-(goal.targetMs/1000-lo)/(hi-lo)*208;ctx.save();ctx.strokeStyle='#ed7651';ctx.lineWidth=2;ctx.setLineDash([7,5]);ctx.beginPath();ctx.moveTo(75,gy);ctx.lineTo(955,gy);ctx.stroke();ctx.restore();}
      range.forEach(function(m,i){var x=75+i*880/Math.max(1,range.length-1);if(i%Math.max(1,Math.ceil(range.length/9))===0||i===range.length-1){ctx.fillStyle='#52666c';ctx.fillText(m,x-30,285);}if(!by[m])return;var y=250-(by[m].timeMs/1000-lo)/(hi-lo)*208;points.push({x:x,y:y,month:m});ctx.fillStyle='#39b4df';ctx.beginPath();ctx.arc(x,y,m===month?8:5,0,Math.PI*2);ctx.fill();});
      function hit(e){var r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*1000/r.width,y=(e.clientY-r.top)*310/r.height;return points.find(function(p){return Math.hypot(p.x-x,p.y-y)<22;});}
      canvas.addEventListener('mousemove',function(e){var p=hit(e);canvas.style.cursor=p?'pointer':'default';canvas.title=p?p.month+' · '+BTLDates.formatClockLabel(by[p.month].timeMs)+'':'';});canvas.addEventListener('click',function(e){var p=hit(e);if(p)navigate(hashFor('/records',{month:p.month,event:key}));});
    },0);return panel;
  }
  function renderRecords(state,month,eventKey){
    document.title='Records · Beyond the Lane';
    var measures=state.swimMeasures.map(normalizeMeasure).filter(Boolean),keys=[];measures.forEach(function(m){if(keys.indexOf(m.key)<0)keys.push(m.key);});
    var key=keys.indexOf(eventKey)>=0?eventKey:keys[0]||'freestyle|50';if(!keys.length)keys.push(key);
    var selector=el('select',{'aria-label':'Stroke and distance'},keys.map(function(k){return el('option',{value:k,text:eventLabel(k),selected:k===key});}));selector.addEventListener('change',function(){navigate(hashFor('/records',{month:month,event:this.value}));});
    var monthInput=el('input',{type:'month',value:month,'aria-label':'Report month'});monthInput.addEventListener('change',function(){if(BTLDates.isMonth(this.value))navigate(hashFor('/records',{month:this.value,event:key}));});
    var chartGoal=latestGoalForEvent(state,key);
    var chart=el('section',{className:'panel best-panel'},[el('div',{className:'section-heading'},[el('h2',{text:'Monthly bests'}),el('div',{className:'actions'},[selector,el('a',{className:'button secondary small',href:hashFor('/measure'),text:'+ Time trial'})])]),el('p',{className:'hint',text:'Fastest time each month for this stroke and distance. The dashed line is the latest goal for that event. Select a point to open that month. Lower is faster. Months without a time have no point.'}),monthlyBestPlot(measures,key,month,chartGoal)]);
    var swims=state.swimLogs.filter(function(l){return l&&l.date.slice(0,7)===month;}),lands=state.landLogs.filter(function(l){return l&&l.date.slice(0,7)===month;});
    renderShell('/records',[pageTitle('','MONTHLY REFLECTION','',monthInput),chart,compactGoal(state,month,'/records'),monthlyReport(swims,month,false),monthlyReport(lands,month,true),renderMonthlyForm(state,month,'','')]);
  }
  function renderMonthlyForm(state,month){
    var retro=state.retrospectives.filter(function(r){return r&&r.month===month;}).slice(-1)[0]||{};
    var observed=el('textarea',{id:'retro-observed',maxlength:'500',placeholder:'e.g. The finish held up better on the last 25.',text:retro.observed||''}),remaining=el('textarea',{id:'retro-remaining',maxlength:'500',placeholder:'e.g. The kick still pauses when I breathe.',text:retro.remaining||''}),adjust=el('textarea',{id:'retro-adjust',maxlength:'500',placeholder:'e.g. Add the leg routine once a week and watch kick rhythm.',text:retro.adjust||''});
    var retroStatus=el('p',{className:'save-status',role:'status'});
    var retroForm=el('form',{className:'panel reflection-form'},[el('p',{className:'eyebrow',text:'02 / REFLECT'}),el('h2',{text:'Monthly notes'}),el('div',{className:'reflection-grid'},[
      el('div',{},[el('label',{for:'retro-observed',text:'01  What changed'}),observed]),el('div',{},[el('label',{for:'retro-remaining',text:'02  Still to work on'}),remaining]),el('div',{},[el('label',{for:'retro-adjust',text:'03  Adjust next month'}),adjust])]),el('div',{className:'save-bar'},[el('button',{type:'submit',className:'secondary',text:'Save notes'}),retroStatus])]);
    retroForm.addEventListener('submit',function(e){e.preventDefault();if(![observed,remaining,adjust].some(function(x){return x.value.trim();})){retroStatus.textContent='Fill in at least one field.';return;}var message=commit(function(next){var previous=next.retrospectives.filter(function(r){return r.month===month;}).slice(-1)[0];var data={month:month,observed:observed.value.trim(),remaining:remaining.value.trim(),adjust:adjust.value.trim()};if(previous)Object.assign(previous,data);else next.retrospectives.push(data);});retroStatus.textContent=message||'Notes saved.';});
    var nextMonth=BTLDates.addMonths(month,1),goal=BTLStorage.getRepresentative(state,nextMonth),currentGoal=BTLStorage.getRepresentative(state,month),base=goal||currentGoal||{};
    var stroke=selectBox('next-stroke',MEASURE_STROKES.map(function(s){return [s,strokeLabel(s)];}),base.stroke||'freestyle');
    var focus=selectBox('next-focus',BTLStorage.FOCUSES.map(function(s){return [s,focusLabel(s)];}),base.focus||'posture');
    var distance=el('input',{id:'next-distance',type:'number',min:'1',max:'20000',step:'1',value:goal&&goal.distanceMeters?goal.distanceMeters:base.distanceMeters||50,required:'required'});
    var target=el('input',{id:'next-target',type:'text',placeholder:'e.g. 38.50 or 1:05.00',value:goal&&goal.targetMs?BTLDates.formatClock(goal.targetMs):'',required:'required'});
    var swimPlan=el('textarea',{id:'next-swim-plan',maxlength:'500',text:goal&&goal.swimPlan||'',placeholder:'e.g. Swim about 3 times a week and watch the last 25.'});
    var grid=el('div',{className:'routine-grid'}),status=el('p',{className:'save-status',role:'status'}),count=el('p',{className:'selection-count'}),chosen={};
    assignedRoutines(state,nextMonth).forEach(function(r){chosen[r.catalogSourceId||r.id]=r;});
    function draw(reset){if(reset)chosen={};grid.replaceChildren();var options=recommendations(state,stroke.value,focus.value);Object.keys(chosen).forEach(function(id){if(!options.some(function(r){return (r.catalogSourceId||r.id)===id;}))options.push(chosen[id]);});
      options.forEach(function(r){grid.append(routineCard(r,state,nextMonth,true,function(item,yes){if(yes)chosen[item.catalogSourceId||item.id]=item;else delete chosen[item.catalogSourceId||item.id];count.textContent=Object.keys(chosen).length+' routines selected';},!!chosen[r.catalogSourceId||r.id]));});if(!options.length)grid.append(el('p',{text:'No template for this filter. Create one on the Dryland tab.'}));count.textContent=Object.keys(chosen).length+' routines selected';}
    stroke.addEventListener('change',function(){draw(true);});focus.addEventListener('change',function(){draw(true);});draw(false);
    var planForm=el('form',{className:'panel next-plan'},[el('p',{className:'eyebrow',text:'03 / SET YOUR NEXT LANE'}),el('h2',{text:monthPhrase(nextMonth)+' — next goal and routines'}),el('p',{className:'meta',text:'Changing stroke or focus changes the suggestions. Chosen routines show on the '+monthPhrase(nextMonth)+' dryland tab.'}),
      el('div',{className:'plan-fields'},[el('div',{},[el('label',{for:'next-stroke',text:'Stroke'}),stroke]),el('div',{},[el('label',{for:'next-focus',text:'Focus'}),focus]),el('div',{},[el('label',{for:'next-distance',text:'Distance (m)'}),distance]),el('div',{},[el('label',{for:'next-target',text:'Target time'}),target])]),el('label',{for:'next-swim-plan',text:'Next month swim plan'}),swimPlan,
      el('div',{className:'section-heading recommendation-heading'},[el('h3',{text:'Dryland for this goal'}),count]),grid,
      el('p',{className:'hint',text:'These templates sort strength, mobility, and cardio. They do not diagnose you or promise a faster time. Changing the goal clears the selection.'}),
      el('div',{className:'save-bar'},[el('button',{type:'submit',text:monthPhrase(nextMonth)+' goal and routines'}),status])]);
    planForm.addEventListener('submit',function(e){e.preventDefault();var time=BTLDates.parseDurationMs(target.value),meters=Number(distance.value),items=Object.keys(chosen).map(function(id){return chosen[id];});if(!time||!Number.isInteger(meters)||meters<1||meters>20000){status.textContent='Enter a valid distance and target time.';return;}if(!items.length){status.textContent='Choose at least one routine for next month.';return;}
      var message=commit(function(next){var previous=BTLStorage.getRepresentative(next,nextMonth);var input={month:nextMonth,stroke:stroke.value,focus:focus.value,distanceMeters:meters,targetMs:time,writeTimed:true,swimPlan:swimPlan.value.trim(),landPlan:items.map(function(r){return r.name;}).join(' / ')};
        var saved=previous&&previous.stroke===input.stroke&&previous.focus===input.focus&&previous.distanceMeters===input.distanceMeters?BTLStorage.updateGoal(next,previous.id,input):BTLStorage.replaceRepresentative(next,nextMonth,input).goal;
        setMonthlyRoutines(next,nextMonth,saved.id,items,month);
      });status.replaceChildren();if(message){status.textContent=message;return;}status.append('Goal and routines saved. ',el('a',{href:landHash(nextMonth),text:monthPhrase(nextMonth)+' Back to dryland →'}));
    });
    return el('div',{className:'monthly-workflow'},[retroForm,planForm]);
  }
  function renderPerform(state,routineId){
    var params=parseHash().params,existing=state.landLogs.filter(function(l){return l.id===params.get('log');})[0];
    var routine=existing?{id:existing.routineId,name:existing.routineName,exercises:existing.exercises||[],observation:existing.observationQuestion,minutes:existing.minutes,muscles:existing.muscles}:findAnyRoutine(state,routineId);
    if(!routine){renderShell('/perform',[el('h1',{text:'Routine not found'})]);return;}
    document.title='Workout log · Beyond the Lane';
    var date=el('input',{id:'perform-date',type:'date',max:BTLDates.todayISO(),value:existing?existing.date:BTLDates.todayISO(),required:'required'}),minutes=el('input',{id:'perform-minutes',type:'number',min:'1',max:'1440',value:existing&&existing.minutes?existing.minutes:'',placeholder:'Minutes',required:'required'}),effort=selectBox('perform-effort',[['Easy','Easy · reps in reserve'],['Steady','Steady · 2–3 reps left'],['Hard','Hard · focus on form']],existing&&existing.effort||'Steady'),memo=el('textarea',{id:'perform-memo',text:existing&&existing.memo||'',maxlength:'1000',placeholder:'How it felt, rest, what to change next time'});
    var rows=el('div',{className:'perform-exercises'}),status=el('p',{className:'error',role:'alert'});
    (routine.exercises||[]).forEach(function(ex,index){var actual=existing&&(existing.actuals||[])[index];rows.append(el('div',{className:'exercise-editor'},[el('div',{className:'session-head'},[el('h3',{text:ex.name}),el('label',{className:'check-line'},[el('input',{type:'checkbox','data-done':'1',checked:actual?actual.done:false}),'Done'])]),el('p',{className:'meta',text:'Plan '+ex.prescription+(ex.purpose?' · '+ex.purpose:'')}),el('div',{className:'plan-fields two'},[el('div',{},[el('label',{for:'actual-'+index,text:'Actual sets · reps / time'}),el('input',{id:'actual-'+index,type:'text','data-actual':'1',value:actual?actual.actual:ex.prescription,maxlength:'100'})]),el('div',{},[el('label',{for:'weight-'+index,text:'Load, kg (optional)'}),el('input',{id:'weight-'+index,type:'number',min:'0',step:'0.5','data-weight':'1',value:actual&&actual.weight||''})])])]));});
    var form=el('form',{className:'form-panel'},[el('p',{className:'eyebrow',text:'WORKOUT LOG'}),el('h1',{text:existing?'Edit workout':'Today\'s workout'}),el('p',{className:'lede',text:routine.name}),el('div',{className:'plan-fields two'},[el('div',{},[el('label',{for:'perform-date',text:'Date'}),date]),el('div',{},[el('label',{for:'perform-minutes',text:'Minutes'}),minutes])]),el('label',{for:'perform-effort',text:'Effort'}),effort,rows,el('div',{className:'connection-note'},[el('span',{className:'eyebrow',text:'NEXT SWIM'}),el('p',{text:routine.observation||''})]),el('label',{for:'perform-memo',text:'Notes'}),memo,status,el('div',{className:'actions'},[el('button',{type:'submit',text:'Save workout'}),existing?deleteLogButton('land',existing.id,landHash(existing.date.slice(0,7))):null,el('a',{className:'button secondary',href:landHash(date.value.slice(0,7)),text:'Cancel'})])]);
    form.addEventListener('submit',function(e){e.preventDefault();if(!BTLDates.isDate(date.value)||date.value>BTLDates.todayISO()||!(Number(minutes.value)>0)){status.textContent='Use today or an earlier date, and enter the minutes.';return;}
      var actuals=Array.from(rows.children).map(function(box,i){return {name:routine.exercises[i].name,type:routine.exercises[i].type,planned:routine.exercises[i].prescription,done:box.querySelector('[data-done]').checked,actual:box.querySelector('[data-actual]').value.trim(),weight:box.querySelector('[data-weight]').value===''?null:Number(box.querySelector('[data-weight]').value)};});
      if(!actuals.some(function(a){return a.done;})){status.textContent='Mark at least one exercise as done.';return;}
      var message=commit(function(next){var goal=BTLStorage.getRepresentative(next,date.value.slice(0,7));var record=Object.assign({},existing||{},{id:existing?existing.id:BTLStorage.createId(),date:date.value,routineId:routine.id,goalId:existing&&existing.date===date.value?existing.goalId:goal?goal.id:null,routineName:routine.name,exercises:copyExercises(routine.exercises),actuals:actuals,minutes:Number(minutes.value),effort:effort.value,muscles:routine.muscles||'',observationQuestion:routine.observation||'',memo:memo.value.trim()});if(existing){var index=next.landLogs.findIndex(function(l){return l.id===existing.id;});next.landLogs[index]=record;}else next.landLogs.push(record);});status.textContent=message;if(!message)navigate(hashFor('/land',{month:date.value.slice(0,7),week:BTLDates.mondayOf(date.value),day:date.value,stroke:'all',focus:'all'}));
    });renderShell('/perform',[el('section',{className:'panel'},[form])]);
  }

  function ensureJournal(state) {
    if ((state.recordsVersion || 0) >= 3) return false;
    state.routines.forEach(function (routine) {
      if (!routine || !routine.catalogSourceId) return;
      var source = BTLCatalog.find(routine.catalogSourceId);
      if (!source) return;
      routine.name = source.name;
      routine.purpose = source.purpose;
      routine.observation = source.observation;
      routine.muscles = source.muscles || "";
      routine.equipment = source.equipment || "";
      routine.minutes = source.minutes;
      routine.exercises = copyExercises(source.exercises);
    });
    var rand = (function (seed) {
      var value = seed >>> 0;
      return function () {
        value = (value + 0x6D2B79F5) >>> 0;
        var mixed = Math.imul(value ^ (value >>> 15), 1 | value);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
      };
    })(20260901);
    function weekdayIndex(iso) {
      var parts = iso.split("-").map(Number);
      return new Date(parts[0], parts[1] - 1, parts[2]).getDay();
    }
    function pickDates(dates, preferred, count) {
      var limit = Math.min(count, dates.length);
      var picked = dates.filter(function (date) { return preferred.indexOf(weekdayIndex(date)) >= 0; })
        .sort(function (a, b) { return preferred.indexOf(weekdayIndex(a)) - preferred.indexOf(weekdayIndex(b)); })
        .slice(0, limit);
      dates.forEach(function (date) {
        if (picked.length < limit && picked.indexOf(date) === -1) picked.push(date);
      });
      return picked.sort();
    }
    var monthSpecs = {
      "2026-09": {
        stroke: "freestyle",
        targetMs: 42800,
        text: "Freestyle 50m",
        swimPlan: "About three swims a week. Catch-up and fingertip drag, then freestyle at race pace.",
        landPlan: "Freestyle · Lats and triceps / Lower body · Kick and push-off / Freestyle · At-home option",
        routines: ["free-pull", "common-legs", "free-home"]
      },
      "2026-10": {
        stroke: "breaststroke",
        targetMs: 56500,
        text: "Breaststroke 50m",
        swimPlan: "Set the breaststroke kick and glide first. Keep freestyle for the links between sets.",
        landPlan: "Breaststroke · Legs and adductors / Lower body · Kick and push-off / Recovery · T-spine and shoulders",
        routines: ["breast-strength", "common-legs", "mobility"]
      },
      "2026-11": {
        stroke: "freestyle",
        targetMs: 39200,
        text: "Freestyle 50m",
        swimPlan: "Watch the first 15m after the turn and the stroke count on the 50.",
        landPlan: "Freestyle · Lats and triceps / Kick · Leg endurance / Freestyle · At-home option",
        routines: ["free-pull", "kick-strength", "free-home"]
      },
      "2026-12": {
        stroke: "freestyle",
        targetMs: 38500,
        text: "Freestyle 50m",
        swimPlan: "Hold race pace through the last 15m.",
        landPlan: "Freestyle · Lats and triceps / Lower body · Kick and push-off / Recovery · T-spine and shoulders",
        routines: ["free-pull", "common-legs", "mobility"]
      }
    };
    function putGoal(spec, month) {
      var input = {
        month: month,
        stroke: spec.stroke,
        focus: "posture",
        text: spec.text,
        distanceMeters: 50,
        targetMs: spec.targetMs,
        writeTimed: true,
        swimPlan: spec.swimPlan,
        landPlan: spec.landPlan
      };
      var current = BTLStorage.getRepresentative(state, month);
      if (!current) return BTLStorage.createGoal(state, input);
      if (current.stroke !== spec.stroke || Number(current.distanceMeters) !== 50) {
        return BTLStorage.replaceRepresentative(state, month, input).goal;
      }
      return BTLStorage.updateGoal(state, current.id, input);
    }
    Object.keys(monthSpecs).forEach(function (month) {
      var goal = putGoal(monthSpecs[month], month);
      setMonthlyRoutines(state, month, goal.id, monthSpecs[month].routines.map(function (id) {
        return BTLCatalog.find(id);
      }), month);
    });
    var weeks = {};
    for (var cursor = "2026-09-01"; cursor <= "2026-12-15"; cursor = BTLDates.addDays(cursor, 1)) {
      var monday = BTLDates.mondayOf(cursor);
      if (!weeks[monday]) weeks[monday] = [];
      weeks[monday].push(cursor);
    }
    var swimCounts = [3, 2, 4, 3, 3, 2, 4, 3];
    var landCounts = [2, 3, 4, 2, 3, 4, 2, 3];
    var landMemos = [
      "The last set was heavy, but the positions held.",
      "Same loads as last week.",
      "Shoulders felt easy, so I added the mobility work.",
      "Kept the legs short and saved the rest for the swim.",
      "Easy enough to talk. Breathing stayed calm.",
      "Took a little more rest between sets."
    ];
    var efforts = ["Easy", "Steady", "Hard"];
    function compileSet(parts, minutes, memo) {
      var totals = {};
      var blocks = parts.map(function (part) {
        var meters = part.strokes.reduce(function (sum, row) {
          totals[row.stroke] = (totals[row.stroke] || 0) + row.meters;
          return sum + row.meters;
        }, 0);
        return { title: part.section, items: [part.text], meters: meters };
      });
      return {
        minutes: minutes,
        memo: memo,
        blocks: blocks,
        distances: Object.keys(totals).map(function (stroke) {
          return { stroke: stroke, meters: totals[stroke] };
        })
      };
    }
    var freeSets = [
      compileSet([
        { section: "Warm-up", text: "200 easy. Odd 25s fingertip drag, even 25s freestyle", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Main", text: "6 × 50 freestyle, 15s rest. Keep the 50s within 2 seconds", strokes: [{ stroke: "freestyle", meters: 300 }] },
        { section: "Main", text: "6 × 50 as 25 catch-up then 25 freestyle", strokes: [{ stroke: "freestyle", meters: 300 }] },
        { section: "Main", text: "2 × 50 breaststroke. Pull, kick, glide for a count of one", strokes: [{ stroke: "breaststroke", meters: 100 }] },
        { section: "Cool-down", text: "100 easy backstroke", strokes: [{ stroke: "backstroke", meters: 100 }] }
      ], 46, "Freestyle stayed connected after catch-up. The breaststroke glide is still short."),
      compileSet([
        { section: "Warm-up", text: "200 easy freestyle, then 50 backstroke", strokes: [{ stroke: "freestyle", meters: 200 }, { stroke: "backstroke", meters: 50 }] },
        { section: "Main", text: "4 × 100 freestyle negative split. Faster second 50, 20s rest", strokes: [{ stroke: "freestyle", meters: 400 }] },
        { section: "Main", text: "4 × 50 as 25 single-arm freestyle, switch arms, then 25 swim", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Main", text: "4 × 25 single-arm butterfly. Breathe forward, elbows high", strokes: [{ stroke: "butterfly", meters: 100 }] },
        { section: "Cool-down", text: "100 freestyle until breathing settles", strokes: [{ stroke: "freestyle", meters: 100 }] }
      ], 48, "From the third 100 the first 50 got too fast. Butterfly stayed drill-only."),
      compileSet([
        { section: "Warm-up", text: "100 freestyle, 100 backstroke, switching every 25", strokes: [{ stroke: "freestyle", meters: 100 }, { stroke: "backstroke", meters: 100 }] },
        { section: "Main", text: "8 × 50 freestyle. Odd reps race pace, even reps easy, 15s rest", strokes: [{ stroke: "freestyle", meters: 400 }] },
        { section: "Main", text: "4 × 50 as 25 fingertip drag then 25 freestyle", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Main", text: "2 × 50 breaststroke, 2 kicks 1 pull. Head down on the second kick", strokes: [{ stroke: "breaststroke", meters: 100 }] },
        { section: "Main", text: "4 × 50 freestyle side kick, switch sides each 25", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Cool-down", text: "100 easy freestyle", strokes: [{ stroke: "freestyle", meters: 100 }] }
      ], 52, "On the race-pace 50s the first 15m off the wall was the longest. 2-kick 1-pull found a rhythm."),
      compileSet([
        { section: "Warm-up", text: "200 freestyle. Odd 50s fingertip drag, even 50s swim", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Main", text: "3 × 100 freestyle with a pull buoy. High elbow on the catch, 20s rest", strokes: [{ stroke: "freestyle", meters: 300 }] },
        { section: "Main", text: "6 × 25 catch-up. Wait until the hands meet", strokes: [{ stroke: "freestyle", meters: 150 }] },
        { section: "Main", text: "4 × 25 six-beat side kick", strokes: [{ stroke: "freestyle", meters: 100 }] },
        { section: "Main", text: "2 × 25 butterfly kick, no board", strokes: [{ stroke: "butterfly", meters: 50 }] },
        { section: "Cool-down", text: "100 backstroke", strokes: [{ stroke: "backstroke", meters: 100 }] }
      ], 44, "Stroke count dropped on the pull-buoy 100s. Butterfly kick stayed short."),
      compileSet([
        { section: "Warm-up", text: "300 easy freestyle, with 4 × 25 catch-up mixed in", strokes: [{ stroke: "freestyle", meters: 300 }] },
        { section: "Main", text: "4 × 100 freestyle, hold the same pace, 20s rest", strokes: [{ stroke: "freestyle", meters: 400 }] },
        { section: "Main", text: "4 × 50 build. 1 easy, 4 race pace, 15s rest", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Main", text: "4 × 50 breaststroke, 2 kicks 1 pull", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Main", text: "4 × 25 backstroke kick, check the line, do not sprint", strokes: [{ stroke: "backstroke", meters: 100 }] },
        { section: "Cool-down", text: "200 freestyle", strokes: [{ stroke: "freestyle", meters: 200 }] }
      ], 58, "The fourth build 50 had a late turn. Longest swim of the stretch."),
      compileSet([
        { section: "Warm-up", text: "100 freestyle, 100 breaststroke, both easy enough to talk", strokes: [{ stroke: "freestyle", meters: 100 }, { stroke: "breaststroke", meters: 100 }] },
        { section: "Main", text: "8 × 50 freestyle, descend 1–4 and repeat, 15s rest", strokes: [{ stroke: "freestyle", meters: 400 }] },
        { section: "Main", text: "4 × 50 as 25 fingertip drag + 25 freestyle", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Main", text: "4 × 25 single-arm butterfly", strokes: [{ stroke: "butterfly", meters: 100 }] },
        { section: "Cool-down", text: "100 freestyle", strokes: [{ stroke: "freestyle", meters: 100 }] }
      ], 45, "On the fourth descend the shoulder popped up. Settled it on the cool-down.")
    ];
    var breastSets = [
      compileSet([
        { section: "Warm-up", text: "200 easy freestyle", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Main", text: "6 × 50 breaststroke kick. No board, streamline, knees inside shoulder width", strokes: [{ stroke: "breaststroke", meters: 300 }] },
        { section: "Main", text: "8 × 25, 2 kicks 1 pull. Head down on the second kick", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Main", text: "4 × 50 breaststroke. Pull, kick, glide, count to two", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Cool-down", text: "100 backstroke", strokes: [{ stroke: "backstroke", meters: 100 }] }
      ], 48, "Breaststroke was less rushed after 2-kick 1-pull. The two-count glide only held on the last two."),
      compileSet([
        { section: "Warm-up", text: "150 easy breaststroke. First 25 is front scull", strokes: [{ stroke: "breaststroke", meters: 150 }] },
        { section: "Main", text: "4 × 100 breaststroke. Count strokes each 25, 25s rest", strokes: [{ stroke: "breaststroke", meters: 400 }] },
        { section: "Main", text: "6 × 25, 3 kicks 1 pull. Streamline between kicks", strokes: [{ stroke: "breaststroke", meters: 150 }] },
        { section: "Main", text: "3 × 50 freestyle. 25 catch-up, then 25 swim", strokes: [{ stroke: "freestyle", meters: 150 }] },
        { section: "Main", text: "2 × 50 easy freestyle", strokes: [{ stroke: "freestyle", meters: 100 }] },
        { section: "Cool-down", text: "100 backstroke", strokes: [{ stroke: "backstroke", meters: 100 }] }
      ], 50, "Stroke count dropped by one on the third 100. Freestyle was only to loosen the shoulders."),
      compileSet([
        { section: "Warm-up", text: "200 breaststroke with 4 × 25 front scull inside it", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Main", text: "8 × 50 breaststroke. Odd reps easy, even reps a bit faster, 20s rest", strokes: [{ stroke: "breaststroke", meters: 400 }] },
        { section: "Main", text: "4 × 50, 3 kicks 1 pull", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Main", text: "4 × 50 freestyle, 25 fingertip drag + 25 swim", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Cool-down", text: "100 backstroke, then 50 slow single-arm butterfly", strokes: [{ stroke: "backstroke", meters: 100 }, { stroke: "butterfly", meters: 50 }] }
      ], 52, "The even 50s ate the glide. Butterfly only showed up in the cool-down."),
      compileSet([
        { section: "Warm-up", text: "150 breaststroke kick, breathe every second kick", strokes: [{ stroke: "breaststroke", meters: 150 }] },
        { section: "Main", text: "6 × 50 breaststroke kick on the stomach, streamline", strokes: [{ stroke: "breaststroke", meters: 300 }] },
        { section: "Main", text: "4 × 50 separation: 25 drill, then 25 full breaststroke", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Main", text: "150 easy freestyle", strokes: [{ stroke: "freestyle", meters: 150 }] },
        { section: "Cool-down", text: "100 backstroke", strokes: [{ stroke: "backstroke", meters: 100 }] }
      ], 44, "Breaststroke lined up a beat better after the separation drill."),
      compileSet([
        { section: "Warm-up", text: "200 easy freestyle", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Main", text: "5 × 100 breaststroke. Keep pull, kick, glide in order, 20s rest", strokes: [{ stroke: "breaststroke", meters: 500 }] },
        { section: "Main", text: "4 × 50, 2 kicks 1 pull", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Main", text: "4 × 50 breaststroke stroke-count. Drop one stroke per 25 if you can", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Main", text: "50 easy freestyle", strokes: [{ stroke: "freestyle", meters: 50 }] },
        { section: "Cool-down", text: "150 backstroke", strokes: [{ stroke: "backstroke", meters: 150 }] }
      ], 56, "The count came down by two, then the glide broke."),
      compileSet([
        { section: "Warm-up", text: "200 easy breaststroke", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Main", text: "6 × 50 breaststroke kick, face-down streamline", strokes: [{ stroke: "breaststroke", meters: 300 }] },
        { section: "Main", text: "4 × 50 pull-kick-glide. Count two, then pull", strokes: [{ stroke: "breaststroke", meters: 200 }] },
        { section: "Main", text: "4 × 50 freestyle. Odd 25s are fingertip drag", strokes: [{ stroke: "freestyle", meters: 200 }] },
        { section: "Cool-down", text: "100 single-arm butterfly, no extra speed", strokes: [{ stroke: "butterfly", meters: 100 }] }
      ], 46, "Holding the two-count glide made the 50s easier.")
    ];
    var observations = [
      "The finish still had some pressure on the last 25.",
      "The line came back right after the push-off.",
      "The kick still skipped a beat on the breath.",
      "Same distance, breathing was easier than last week.",
      "Shoulders were loose, so the first 400 felt light."
    ];
    var landLogs = [];
    var swimLogs = [];
    var monthLandCount = {};
    var monthSwimCount = {};
    Object.keys(weeks).sort().forEach(function (monday, weekIndex) {
      pickDates(weeks[monday], [2, 4, 6, 0], landCounts[weekIndex % landCounts.length]).forEach(function (date) {
        var month = date.slice(0, 7);
        var planned = assignedRoutines(state, month);
        var index = monthLandCount[month] || 0;
        monthLandCount[month] = index + 1;
        var routine = index % 8 === 7
          ? BTLCatalog.find("endurance")
          : planned[index % planned.length];
        var actuals = (routine.exercises || []).map(function (exercise, exerciseIndex) {
          var done = exerciseIndex === 0 || rand() > 0.08;
          var weighted = exercise.type === "strength" && !/plank|dead bug|push-up|band|wall|slide|rotation|warm-up|cool-down|run|bike|squeeze/i.test(exercise.name);
          var weight = done && weighted ? Math.round((10 + rand() * 18) * 2) / 2 : null;
          return {
            name: exercise.name,
            type: exercise.type,
            planned: exercise.prescription,
            done: done,
            actual: done ? exercise.prescription : "",
            weight: weight
          };
        });
        var goal = BTLStorage.getRepresentative(state, month);
        landLogs.push({
          id: BTLStorage.createId(),
          date: date,
          routineId: routine.id,
          goalId: goal ? goal.id : null,
          routineName: routine.name,
          exercises: copyExercises(routine.exercises),
          actuals: actuals,
          minutes: Math.max(15, routine.minutes + Math.floor(rand() * 9) - 3),
          effort: efforts[Math.floor(rand() * efforts.length)],
          muscles: routine.muscles || "",
          observationQuestion: routine.observation || "",
          memo: landMemos[index % landMemos.length]
        });
      });
      pickDates(weeks[monday], [1, 3, 5, 6], swimCounts[weekIndex % swimCounts.length]).forEach(function (date) {
        var month = date.slice(0, 7);
        var sets = monthSpecs[month].stroke === "breaststroke" ? breastSets : freeSets;
        var index = monthSwimCount[month] || 0;
        monthSwimCount[month] = index + 1;
        var set = sets[index % sets.length];
        var meters = set.distances.reduce(function (sum, row) { return sum + row.meters; }, 0);
        var minutes = set.minutes + Math.floor(rand() * 5) - 2;
        var goal = BTLStorage.getRepresentative(state, month);
        var earlier = landLogs.filter(function (log) {
          return log.date < date && log.date >= BTLDates.addDays(date, -4);
        }).sort(function (a, b) { return b.date.localeCompare(a.date); })[0];
        var linked = earlier && rand() < 0.45 ? earlier : null;
        swimLogs.push({
          id: BTLStorage.createId(),
          date: date,
          title: "Total " + meters + "m",
          distances: set.distances.map(function (row) { return { stroke: row.stroke, meters: row.meters }; }),
          minutes: minutes,
          heartRate: 126 + Math.floor(rand() * 26),
          calories: Math.round(minutes * (7.2 + rand() * 2)),
          poolName: "",
          timeOfDay: "",
          routine: { blocks: set.blocks.map(function (block) { return { title: block.title, items: block.items.slice(), meters: block.meters }; }) },
          memo: set.memo,
          goalId: goal ? goal.id : null,
          sourceLandLogId: linked ? linked.id : null,
          observationQuestion: linked ? linked.observationQuestion : "",
          observationNote: linked ? observations[index % observations.length] : ""
        });
      });
    });
    [
      ["2026-09-24", "freestyle", 50, 43780],
      ["2026-10-29", "freestyle", 50, 40820],
      ["2026-10-29", "breaststroke", 50, 58220],
      ["2026-11-03", "freestyle", 50, 39690],
      ["2026-11-03", "breaststroke", 50, 54410],
      ["2026-11-15", "freestyle", 50, 39420],
      ["2026-11-26", "medley", 100, 114870]
    ].forEach(function (row) {
      var exists = state.swimMeasures.some(function (item) {
        return item && item.date === row[0] && item.stroke === row[1] && Number(item.distanceMeters) === row[2] && Number(item.timeMs) === row[3];
      });
      if (exists) return;
      state.swimMeasures.push({
        id: BTLStorage.createId(),
        date: row[0],
        stroke: row[1],
        distanceMeters: row[2],
        timeMs: row[3],
        memo: "",
        title: strokeLabel(row[1]) + " " + row[2] + "m"
      });
    });
    state.landLogs = state.landLogs.filter(function (log) {
      return !(log && log.date >= "2026-09-01" && log.date <= "2026-12-15");
    }).concat(landLogs);
    state.swimLogs = state.swimLogs.filter(function (log) {
      return !(log && log.date >= "2026-09-01" && log.date <= "2026-12-15");
    }).concat(swimLogs);
    state.recordsVersion = 3;
    try {
      BTLStorage.save(state);
      return true;
    } catch (error) {
      return false;
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    window.addEventListener("hashchange", render);
    render();
  });
})();
