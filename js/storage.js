(function (root) {
  "use strict";

  /*
   * 같은 브라우저, 같은 사이트 주소의 localStorage에만 저장한다.
   * 연결은 이름이나 태그가 아니라 ID로 판단한다.
   *
   * goals[]                    월별 목표. 수정은 같은 id, 교체는 새 id.
   * representativeGoalIds{}    월(YYYY-MM) -> 그 달의 대표 목표 id
   * routines[]                 내 루틴. 기본 루틴 원본은 여기 넣지 않는다.
   * routinePicks[]             오늘 선택한 루틴. 수행 기록이 아니다.
   * landLogs[]                 지상훈련 수행 기록. 저장 당시의 이름·구성·질문을 함께 둔다.
   * swimLogs[]                 일반 수영 기록. sourceLandLogId와 당시 관찰 질문을 선택적으로 둔다.
   * swimMeasures[]             종목별 측정. 일반 수영 거리에 합산하지 않는다.
   * journals[]                 월간 관찰 일지. swimLogId로 일반 기록과 연결할 수 있다.
   * retrospectives[]           월별 회고.
   * plans[]                    작성 월과 적용 월을 구분한 다음 달 계획.
   */

  var DATA_KEY = "beyond-the-lane.v1";
  var VIEW_MONTH_KEY = "beyond-the-lane.view-month";
  var STROKES = ["freestyle", "backstroke", "breaststroke", "butterfly", "medley", "common"];
  var FOCUSES = ["posture", "kick", "endurance"];
  var memory = null;
  var unreadable = false;

  function emptyState() {
    return {
      version: 1,
      onboardingComplete: false,
      goals: [],
      representativeGoalIds: {},
      routines: [],
      routinePicks: [],
      landLogs: [],
      swimLogs: [],
      swimMeasures: [],
      journals: [],
      retrospectives: [],
      plans: [],
      recordsReady: false,
      recordsVersion: 0
    };
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function asMap(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return value;
  }

  function browserStorage(name) {
    try {
      var store = root[name];
      if (store && typeof store.getItem === "function") return store;
    } catch (error) {
      return null;
    }
    return null;
  }

  function createId() {
    if (root.crypto && typeof root.crypto.randomUUID === "function") {
      return root.crypto.randomUUID();
    }
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function normalize(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("invalid storage");
    }
    var state = emptyState();
    state.onboardingComplete = parsed.onboardingComplete === true;
    state.goals = asArray(parsed.goals);
    state.representativeGoalIds = asMap(parsed.representativeGoalIds);
    state.routines = asArray(parsed.routines);
    state.routinePicks = asArray(parsed.routinePicks);
    state.landLogs = asArray(parsed.landLogs);
    state.swimLogs = asArray(parsed.swimLogs);
    state.swimMeasures = asArray(parsed.swimMeasures);
    state.journals = asArray(parsed.journals);
    state.retrospectives = asArray(parsed.retrospectives);
    state.plans = asArray(parsed.plans);
    state.recordsReady = parsed.recordsReady === true;
    state.recordsVersion = typeof parsed.recordsVersion === "number" ? parsed.recordsVersion : 0;
    return state;
  }

  function load() {
    if (unreadable) return { unreadable: true };
    if (memory) return clone(memory);
    var store = browserStorage("localStorage");
    if (!store) {
      memory = emptyState();
      return clone(memory);
    }
    var raw = null;
    try {
      raw = store.getItem(DATA_KEY);
    } catch (error) {
      memory = emptyState();
      return clone(memory);
    }
    if (!raw) {
      memory = emptyState();
      return clone(memory);
    }
    try {
      memory = normalize(JSON.parse(raw));
      return clone(memory);
    } catch (error) {
      unreadable = true;
      memory = null;
      return { unreadable: true };
    }
  }

  function save(state) {
    if (unreadable || !state || state.unreadable) {
      throw new Error("refusing to overwrite unreadable storage");
    }
    var store = browserStorage("localStorage");
    if (!store) throw new Error("localStorage unavailable");
    var next = clone(state);
    store.setItem(DATA_KEY, JSON.stringify(next));
    memory = next;
  }

  function clearAll() {
    var store = browserStorage("localStorage");
    if (store) store.removeItem(DATA_KEY);
    memory = emptyState();
    unreadable = false;
  }

  function isStroke(value) {
    return STROKES.indexOf(value) !== -1;
  }

  function isFocus(value) {
    return FOCUSES.indexOf(value) !== -1;
  }

  function getGoal(state, id) {
    if (!id) return null;
    for (var i = 0; i < state.goals.length; i += 1) {
      if (state.goals[i] && state.goals[i].id === id) return state.goals[i];
    }
    return null;
  }

  function getRepresentative(state, month) {
    if (!state || state.unreadable || !root.BTLDates.isMonth(month)) return null;
    var id = state.representativeGoalIds[month];
    var goal = getGoal(state, id);
    if (!goal || goal.month !== month) return null;
    return goal;
  }

  function isTimedGoal(goal) {
    return !!(goal &&
      typeof goal.distanceMeters === "number" && goal.distanceMeters > 0 &&
      typeof goal.targetMs === "number" && goal.targetMs > 0);
  }

  function applyTimedFields(goal, input) {
    goal.distanceMeters = input.distanceMeters;
    goal.targetMs = input.targetMs;
    goal.poolLength = null;
  }

  function applySharedFields(goal, input) {
    if (typeof input.stroke === "string") goal.stroke = input.stroke;
    if (typeof input.focus === "string") goal.focus = input.focus;
    if (typeof input.text === "string") goal.text = input.text;
    if (typeof input.observation === "string") goal.observation = input.observation;
    if (typeof input.swimPlan === "string") goal.swimPlan = input.swimPlan;
    if (typeof input.landPlan === "string") goal.landPlan = input.landPlan;
    if (input.writeTimed) applyTimedFields(goal, input);
  }

  function createGoal(state, input) {
    var now = new Date().toISOString();
    var goal = {
      id: createId(),
      month: input.month,
      stroke: input.stroke,
      focus: input.focus,
      text: typeof input.text === "string" ? input.text : "",
      observation: "",
      swimPlan: "",
      landPlan: "",
      createdAt: now,
      updatedAt: now,
      status: "active",
      replacedBy: null
    };
    applySharedFields(goal, input);
    state.goals.push(goal);
    state.representativeGoalIds[goal.month] = goal.id;
    return goal;
  }

  function updateGoal(state, id, input) {
    var goal = getGoal(state, id);
    if (!goal) return null;
    applySharedFields(goal, input);
    goal.updatedAt = new Date().toISOString();
    return goal;
  }

  /*
   * 교체는 새 목표를 그 달의 대표로 둔다.
   * 이전 목표 객체와 id는 남긴다. 다른 기록의 goalId는 바꾸지 않는다.
   */
  function replaceRepresentative(state, month, input) {
    var previous = getRepresentative(state, month);
    var goal = createGoal(state, Object.assign({}, input, { month: month }));
    if (previous) {
      previous.status = "replaced";
      previous.replacedBy = goal.id;
      previous.updatedAt = goal.createdAt;
    }
    return { goal: goal, previous: previous };
  }

  function readViewMonth() {
    var store = browserStorage("sessionStorage");
    var fallback = root.BTLDates.currentMonth();
    if (!store) return fallback;
    var value = store.getItem(VIEW_MONTH_KEY);
    return root.BTLDates.isMonth(value) ? value : fallback;
  }

  function writeViewMonth(month) {
    var store = browserStorage("sessionStorage");
    if (!store || !root.BTLDates.isMonth(month)) return;
    try {
      store.setItem(VIEW_MONTH_KEY, month);
    } catch (error) {
      return;
    }
  }

  function resetViewMonth() {
    writeViewMonth(root.BTLDates.currentMonth());
  }

  root.BTLStorage = {
    DATA_KEY: DATA_KEY,
    VIEW_MONTH_KEY: VIEW_MONTH_KEY,
    STROKES: STROKES,
    FOCUSES: FOCUSES,
    emptyState: emptyState,
    load: load,
    save: save,
    clearAll: clearAll,
    isStroke: isStroke,
    isFocus: isFocus,
    isTimedGoal: isTimedGoal,
    createId: createId,
    getGoal: getGoal,
    getRepresentative: getRepresentative,
    createGoal: createGoal,
    updateGoal: updateGoal,
    replaceRepresentative: replaceRepresentative,
    readViewMonth: readViewMonth,
    writeViewMonth: writeViewMonth,
    resetViewMonth: resetViewMonth
  };
})(typeof window !== "undefined" ? window : globalThis);
