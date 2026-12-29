/* Shared sound settings. Volume and quiet mode live in localStorage.
   Output is scaled here. Nothing ducks music in other apps — a page can't. */
(function () {
  var KEY = "bb-hub-settings";
  var masters = [];
  var clips = [];
  var ctx = null;
  var flashTimer = 0;
  var volumeDesc = null;

  function defaults() {
    return { v: 1, volume: 0.5, quiet: false };
  }

  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!saved || typeof saved !== "object") return defaults();
      var volume = Number(saved.volume);
      if (!(volume >= 0 && volume <= 1)) volume = 0.5;
      return { v: 1, volume: volume, quiet: !!saved.quiet };
    } catch (e) {
      return defaults();
    }
  }

  function gainValue() {
    var settings = load();
    return settings.quiet ? 0 : settings.volume;
  }

  function apply() {
    var level = gainValue();
    for (var i = 0; i < masters.length; i++) {
      try { masters[i].gain.value = level; } catch (e) {}
    }
    if (!volumeDesc) return;
    for (var j = 0; j < clips.length; j++) {
      var clip = clips[j];
      try { volumeDesc.set.call(clip, Math.max(0, Math.min(1, (clip.__bbVol || 1) * level))); } catch (e) {}
    }
  }

  function save(next) {
    var settings = {
      v: 1,
      volume: Math.max(0, Math.min(1, Number(next.volume))),
      quiet: !!next.quiet
    };
    if (!(settings.volume >= 0)) settings.volume = 0.5;
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) {}
    apply();
    return settings;
  }

  function installOutput() {
    if (installOutput.done) return;
    installOutput.done = true;
    try {
      var nativeConnect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (dest) {
        if (dest && typeof AudioDestinationNode === "function" && dest instanceof AudioDestinationNode) {
          var context = dest.context;
          var master = context.__bbMaster;
          if (!master) {
            master = context.createGain();
            master.gain.value = gainValue();
            context.__bbMaster = master;
            masters.push(master);
            nativeConnect.call(master, dest);
          }
          if (this === master) return nativeConnect.call(this, dest);
          return nativeConnect.call(this, master);
        }
        return nativeConnect.apply(this, arguments);
      };
    } catch (e) {}

    try {
      volumeDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "volume");
      if (volumeDesc && volumeDesc.set && volumeDesc.configurable) {
        Object.defineProperty(HTMLMediaElement.prototype, "volume", {
          configurable: true,
          enumerable: volumeDesc.enumerable,
          get: function () { return volumeDesc.get.call(this); },
          set: function (value) {
            this.__bbVol = value;
            if (clips.indexOf(this) === -1) clips.push(this);
            volumeDesc.set.call(this, Math.max(0, Math.min(1, Number(value) * gainValue())));
          }
        });
      } else {
        volumeDesc = null;
      }
    } catch (e) {
      volumeDesc = null;
    }

    try {
      var session = navigator.audioSession;
      if (session && Object.getOwnPropertyDescriptor(Object.getPrototypeOf(session), "type")) {
        var desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(session), "type");
        if (desc && desc.set && desc.configurable) {
          Object.defineProperty(session, "type", {
            configurable: true,
            get: function () { return "ambient"; },
            set: function () { desc.set.call(session, "ambient"); }
          });
        }
      }
    } catch (e) {}
  }

  function audio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function play(notes) {
    if (load().quiet) return false;
    var context = audio();
    if (!context) return false;
    var t = context.currentTime;
    for (var i = 0; i < notes.length; i++) {
      var note = notes[i];
      var osc = context.createOscillator();
      var amp = context.createGain();
      var start = t + (note.at || 0);
      var dur = note.dur || 0.1;
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, start);
      amp.gain.setValueAtTime(0.0001, start);
      amp.gain.exponentialRampToValueAtTime(0.22, start + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(amp);
      amp.connect(context.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
    return true;
  }

  var gestured = false;
  function markGesture() { gestured = true; }
  document.addEventListener("pointerdown", markGesture, true);
  document.addEventListener("touchstart", markGesture, true);
  document.addEventListener("keydown", markGesture, true);
  document.addEventListener("mousedown", markGesture, true);

  function vibrate(pattern) {
    if (!gestured) return;
    try {
      if (window.GnLife && window.GnLife.vibe) { window.GnLife.vibe(pattern); return; }
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) {}
  }

  function flash() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.body.classList.add("is-quiet-flash");
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () {
      document.body.classList.remove("is-quiet-flash");
    }, 160);
  }

  function bindSheet() {
    var open = document.getElementById("open-settings");
    var dialog = document.getElementById("settings-dialog");
    var volume = document.getElementById("volume");
    var quiet = document.getElementById("quiet");
    var readout = document.getElementById("volume-readout");
    if (!open || !dialog || !volume || !quiet) return;
    function show() {
      var settings = load();
      volume.value = String(Math.round(settings.volume * 100));
      quiet.checked = settings.quiet;
      if (readout) readout.textContent = volume.value;
    }
    function commit() {
      save({ volume: Number(volume.value) / 100, quiet: quiet.checked });
      if (readout) readout.textContent = volume.value;
    }
    open.addEventListener("click", function () {
      show();
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    });
    volume.addEventListener("input", commit);
    quiet.addEventListener("change", commit);
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog && dialog.close) dialog.close();
    });
    show();
  }

  installOutput();
  window.HubSound = {
    load: load,
    save: save,
    play: play,
    vibrate: vibrate,
    flash: flash,
    quiet: function () { return load().quiet; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindSheet);
  else bindSheet();
})();
