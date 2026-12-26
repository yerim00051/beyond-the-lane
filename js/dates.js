(function (root) {
  "use strict";

  function pad(number) {
    return String(number).padStart(2, "0");
  }

  function todayISO(date) {
    var current = date || new Date();
    return current.getFullYear() + "-" + pad(current.getMonth() + 1) + "-" + pad(current.getDate());
  }

  function currentMonth(date) {
    return todayISO(date).slice(0, 7);
  }

  function isMonth(value) {
    if (!/^\d{4}-\d{2}$/.test(value)) return false;
    var month = Number(value.slice(5, 7));
    return month >= 1 && month <= 12;
  }

  function isDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var parts = value.split("-").map(Number);
    var parsed = new Date(parts[0], parts[1] - 1, parts[2]);
    return parsed.getFullYear() === parts[0] &&
      parsed.getMonth() === parts[1] - 1 &&
      parsed.getDate() === parts[2];
  }

  function monthOf(isoDate) {
    return isoDate.slice(0, 7);
  }

  function addMonths(month, delta) {
    var parts = month.split("-").map(Number);
    var shifted = new Date(parts[0], parts[1] - 1 + delta, 1);
    return shifted.getFullYear() + "-" + pad(shifted.getMonth() + 1);
  }

  var MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function formatMonth(month) {
    var parts = month.split("-");
    return MONTH_NAMES[Number(parts[1]) - 1] + " " + parts[0];
  }

  function formatDate(isoDate) {
    var parts = isoDate.split("-");
    return MONTH_NAMES[Number(parts[1]) - 1] + " " + Number(parts[2]) + ", " + parts[0];
  }

  function formatMonthDay(isoDate) {
    var parts = isoDate.split("-");
    return MONTH_SHORT[Number(parts[1]) - 1] + " " + Number(parts[2]);
  }

  function addDays(isoDate, delta) {
    var parts = isoDate.split("-").map(Number);
    var shifted = new Date(parts[0], parts[1] - 1, parts[2] + delta);
    return todayISO(shifted);
  }

  function mondayOf(isoDate) {
    var parts = isoDate.split("-").map(Number);
    var weekday = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
    var delta = weekday === 0 ? -6 : 1 - weekday;
    return addDays(isoDate, delta);
  }

  function weekdayName(isoDate) {
    var names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var parts = isoDate.split("-").map(Number);
    return names[new Date(parts[0], parts[1] - 1, parts[2]).getDay()];
  }

  function parseDurationMs(raw) {
    if (typeof raw !== "string") return null;
    var text = raw.trim().replace(/초$/, "").trim();
    if (!text) return null;
    var clock = text.match(/^(\d+):([0-5]\d)(?:\.(\d{1,2}))?$/);
    var secondsOnly = text.match(/^(\d+)(?:\.(\d{1,2}))?$/);
    var match = clock || secondsOnly;
    if (!match) return null;
    var fraction = match[clock ? 3 : 2] ? (clock ? match[3] : match[2]).padEnd(2, "0") : "00";
    var milliseconds = clock
      ? (Number(match[1]) * 60 + Number(match[2])) * 1000 + Number(fraction) * 10
      : Number(match[1]) * 1000 + Number(fraction) * 10;
    if (!(milliseconds > 0) || milliseconds > 60 * 60 * 1000) return null;
    return milliseconds;
  }

  function formatClock(milliseconds) {
    if (typeof milliseconds !== "number" || !(milliseconds > 0)) return "";
    var centiseconds = Math.round(milliseconds / 10);
    var fraction = centiseconds % 100;
    var totalSeconds = Math.floor(centiseconds / 100);
    var seconds = totalSeconds % 60;
    var minutes = Math.floor(totalSeconds / 60);
    var fractionText = pad(fraction);
    if (minutes > 0) return minutes + ":" + pad(seconds) + "." + fractionText;
    return String(totalSeconds) + "." + fractionText;
  }

  function formatClockLabel(milliseconds) {
    var clock = formatClock(milliseconds);
    if (!clock) return "";
    return clock.indexOf(":") === -1 ? clock + "s" : clock;
  }

  root.BTLDates = {
    todayISO: todayISO,
    currentMonth: currentMonth,
    isMonth: isMonth,
    isDate: isDate,
    monthOf: monthOf,
    addMonths: addMonths,
    addDays: addDays,
    mondayOf: mondayOf,
    weekdayName: weekdayName,
    formatMonth: formatMonth,
    formatDate: formatDate,
    formatMonthDay: formatMonthDay,
    parseDurationMs: parseDurationMs,
    formatClock: formatClock,
    formatClockLabel: formatClockLabel
  };
})(typeof window !== "undefined" ? window : globalThis);
