/* Localização pontual do Radar. Não inicia jornada nem altera consentimento GPS. */
(function (root) {
  'use strict';
  class FuelLocationError extends Error {
    constructor(code,message) { super(message); this.name = 'FuelLocationError'; this.code = code; }
  }
  const messages = Object.freeze({
    CANCELLED:'A busca de localização foi cancelada. Você pode pesquisar manualmente.',
    PERMISSION_DENIED:'A localização não foi autorizada. Pesquise pelo município ou endereço.',
    TIMEOUT:'A localização demorou para responder. Tente novamente ou pesquise manualmente.',
    UNAVAILABLE:'A localização não está disponível. Pesquise pelo município ou endereço.',
    IMPRECISE:'A posição recebida está imprecisa ou antiga. Tente novamente ou pesquise manualmente.'
  });
  function create(options = {}) {
    const navigator = options.navigator || root.navigator;
    const setTimer = options.setTimeout || root.setTimeout?.bind(root) || setTimeout;
    const clearTimer = options.clearTimeout || root.clearTimeout?.bind(root) || clearTimeout;
    const now = typeof options.now === 'function' ? options.now : Date.now;
    let active = null, permission = null, permissionState, disposed = false;
    function detachPermission() {
      if (permission?.removeEventListener) permission.removeEventListener('change',permissionChanged);
      else if (permission && permission.onchange === permissionChanged) permission.onchange = null;
      permission = null; permissionState = undefined;
    }
    function finish(attempt,error,position) {
      if (active !== attempt || attempt.done) return;
      attempt.done = true; clearTimer(attempt.timer); active = null;
      if (error) attempt.reject(error); else attempt.resolve(position);
    }
    function cancel(code = 'CANCELLED') {
      if (active) finish(active,new FuelLocationError(code,messages[code] || messages.CANCELLED));
    }
    function permissionChanged() {
      const previous = permissionState; permissionState = permission?.state;
      if (permissionState === 'denied' || previous === 'granted' && permissionState !== 'granted') {
        cancel('PERMISSION_DENIED');
        try { options.onRevoke?.(); } catch { /* A revogação continua efetiva. */ }
      }
    }
    async function observe(attempt) {
      if (!navigator?.permissions?.query) return;
      try {
        const value = await navigator.permissions.query({name:'geolocation'});
        if (active !== attempt || disposed) return;
        if (permission !== value) {
          detachPermission(); permission = value;
          if (permission.addEventListener) permission.addEventListener('change',permissionChanged);
          else permission.onchange = permissionChanged;
        }
        permissionChanged();
      } catch { /* A API de posição ainda pode apresentar sua própria permissão. */ }
    }
    function request(input = {}) {
      if (disposed) return Promise.reject(new FuelLocationError('CANCELLED',messages.CANCELLED));
      cancel();
      const timeoutMs = Number.isInteger(input.timeoutMs) && input.timeoutMs >= 1000 && input.timeoutMs <= 20000 ? input.timeoutMs : 15000;
      const maximumAccuracy = Number.isFinite(input.maximumAccuracyMeters) && input.maximumAccuracyMeters >= 1 && input.maximumAccuracyMeters <= 1000 ? input.maximumAccuracyMeters : 250;
      return new Promise((resolve,reject) => {
        const attempt = {resolve,reject,done:false,timer:null}; active = attempt;
        attempt.timer = setTimer(() => finish(attempt,new FuelLocationError('TIMEOUT',messages.TIMEOUT)),timeoutMs);
        if (!navigator?.geolocation?.getCurrentPosition) {
          finish(attempt,new FuelLocationError('UNAVAILABLE',messages.UNAVAILABLE)); return;
        }
        // Includes a stalled Permissions API in the same bounded attempt.
        observe(attempt).then(() => {
          if (active !== attempt || disposed) return;
          if (permission?.state === 'denied') { finish(attempt,new FuelLocationError('PERMISSION_DENIED',messages.PERMISSION_DENIED)); return; }
          try {
            navigator.geolocation.getCurrentPosition(position => {
              if (active !== attempt || disposed) return;
              const coords = position?.coords, timestamp = position?.timestamp;
              if (!coords || !Number.isFinite(coords.latitude) || Math.abs(coords.latitude) > 90 ||
                  !Number.isFinite(coords.longitude) || Math.abs(coords.longitude) > 180 ||
                  !Number.isFinite(coords.accuracy) || coords.accuracy < 0 || coords.accuracy > maximumAccuracy ||
                  !Number.isFinite(timestamp) || timestamp < 0 || now()-timestamp > 45000 || timestamp-now() > 1000) {
                finish(attempt,new FuelLocationError('IMPRECISE',messages.IMPRECISE)); return;
              }
              finish(attempt,null,Object.freeze({latitude:coords.latitude,longitude:coords.longitude,
                accuracyMeters:coords.accuracy,observedAt:new Date(timestamp).toISOString()}));
            },error => {
              if (active !== attempt || disposed) return;
              const code = error?.code === 1 ? 'PERMISSION_DENIED' : error?.code === 3 ? 'TIMEOUT' : 'UNAVAILABLE';
              finish(attempt,new FuelLocationError(code,messages[code]));
              if (code === 'PERMISSION_DENIED') { try { options.onRevoke?.(); } catch {} }
            },{enableHighAccuracy:false,maximumAge:0,timeout:timeoutMs});
          } catch { finish(attempt,new FuelLocationError('UNAVAILABLE',messages.UNAVAILABLE)); }
        });
      });
    }
    function dispose() { cancel(); disposed = true; detachPermission(); }
    return Object.freeze({request,cancel,dispose});
  }
  const api = Object.freeze({create,FuelLocationError});
  root.RodagemFuelLocation = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
