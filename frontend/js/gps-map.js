/**
 * IBA PRACTICE CONTROL — GPS (faqat davomat paytida) va Admin Xarita moduli
 */

window.IBA_GPS_MAP = (function () {
  let googleMapsLoadedKey = '';
  let googleMapsPromise = null;
  let leafletPromise = null;
  let leafletInstance = null;
  let googleMapInstance = null;

  function ensureLeafletLoaded() {
    if (typeof L !== 'undefined') return Promise.resolve();
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise(function (resolve, reject) {
      if (!document.querySelector('link[data-iba-leaflet]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        link.setAttribute('data-iba-leaflet', '1');
        document.head.appendChild(link);
      }
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.async = true;
      script.onload = function () { resolve(); };
      script.onerror = function () {
        leafletPromise = null;
        reject(new Error('Xarita kutubxonasi yuklanmadi.'));
      };
      document.head.appendChild(script);
    });
    return leafletPromise;
  }

  function captureOnDemandGps(gpsEnabled) {
    if (!gpsEnabled) {
      return Promise.resolve({ gps: null, gpsStatus: 'DISABLED' });
    }
    if (!navigator.geolocation) {
      return Promise.resolve({ gps: null, gpsStatus: 'UNAVAILABLE' });
    }
    return new Promise(function (resolve) {
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          resolve({
            gps: {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy
            },
            gpsStatus: 'OK'
          });
        },
        function (err) {
          let status = 'UNAVAILABLE';
          if (err && err.code === 1) status = 'DENIED';
          else if (err && err.code === 3) status = 'TIMEOUT';
          resolve({ gps: null, gpsStatus: status });
        },
        {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0
        }
      );
    });
  }

  function loadGoogleMapsScript(apiKey) {
    if (window.google && window.google.maps && googleMapsLoadedKey === apiKey) {
      return Promise.resolve();
    }
    if (googleMapsPromise && googleMapsLoadedKey === apiKey) {
      return googleMapsPromise;
    }
    googleMapsLoadedKey = apiKey;
    googleMapsPromise = new Promise(function (resolve, reject) {
      const cbName = '__ibaGoogleMapsReady_' + Date.now();
      window[cbName] = function () {
        delete window[cbName];
        resolve();
      };
      const script = document.createElement('script');
      script.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(apiKey) + '&callback=' + cbName;
      script.async = true;
      script.onerror = function () {
        reject(new Error('Google Maps JS API yuklanmadi.'));
      };
      document.head.appendChild(script);
    });
    return googleMapsPromise;
  }

  function buildPopupHtml(marker, photoElemId) {
    const esc = window.IBA_UTILS.esc;
    const isKeldi = marker.type === 'KELDI';
    const badgeClass = isKeldi ? 'badge-keldi' : 'badge-ketdi';
    const mapsHref = marker.mapsUrl || ('https://www.google.com/maps?q=' + marker.latitude + ',' + marker.longitude);

    return `
      <div style="min-width:230px;font-family:Inter,sans-serif;line-height:1.45;">
        <div style="display:flex;gap:10px;align-items:center;margin-bottom:8px;">
          <div id="${esc(photoElemId)}" style="width:52px;height:52px;border-radius:10px;background:#e2e8f0;overflow:hidden;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:11px;color:#64748b;">
            Rasm...
          </div>
          <div>
            <div style="font-weight:700;color:#0b1f3a;font-size:13.5px;">${esc(marker.fio)}</div>
            <div style="font-size:12px;color:#52637a;">Guruh: <b>${esc(marker.group)}</b></div>
            <span class="badge ${badgeClass}" style="margin-top:3px;">${esc(marker.type)} — ${esc(marker.time)}</span>
          </div>
        </div>
        <div style="font-size:12px;color:#334155;border-top:1px solid #e2e8f0;padding-top:6px;">
          <div>🟢 KELDI: <b>${esc(marker.keldiTime || '—')}</b></div>
          <div>🔴 KETDI: <b>${esc(marker.ketdiTime || '—')}</b></div>
          <div>📍 Koordinata: <b>${esc(marker.latitude)}, ${esc(marker.longitude)}</b></div>
          <div>🎯 Aniqlik: <b>${marker.gpsAccuracy ? ('±' + esc(marker.gpsAccuracy) + ' m') : 'N/A'}</b></div>
        </div>
        <div style="margin-top:8px;">
          <a href="${esc(mapsHref)}" target="_blank" rel="noopener noreferrer"
             style="display:inline-block;padding:6px 10px;background:#0b1f3a;color:#fff;border-radius:8px;text-decoration:none;font-size:12px;font-weight:600;">
            🗺 Google Maps orqali ochish
          </a>
        </div>
      </div>
    `;
  }

  function hydratePopupPhoto(photoElemId, fileId) {
    if (!fileId) {
      const el = document.getElementById(photoElemId);
      if (el) el.textContent = 'Yo\'q';
      return;
    }
    window.IBA_API.fetchSecurePhoto(fileId).then(function (dataUrl) {
      const el = document.getElementById(photoElemId);
      if (!el) return;
      if (dataUrl) {
        el.innerHTML = '<img src="' + dataUrl + '" alt="Talaba" style="width:100%;height:100%;object-fit:cover;">';
      } else {
        el.textContent = 'Yo\'q';
      }
    }).catch(function () {
      const el = document.getElementById(photoElemId);
      if (el) el.textContent = 'Xato';
    });
  }

  async function renderLeafletMap(container, validMarkers) {
    try {
      await ensureLeafletLoaded();
    } catch (e) {
      container.innerHTML = '<div style="padding:30px;text-align:center;color:var(--text-muted);">Xarita kutubxonasi yuklanmadi. Internet ulanishini tekshiring.</div>';
      return { engine: 'NONE', count: 0 };
    }
    if (typeof L === 'undefined') {
      container.innerHTML = '<div style="padding:30px;text-align:center;color:var(--text-muted);">Xarita kutubxonasi yuklanmadi. Internet ulanishini tekshiring.</div>';
      return { engine: 'NONE', count: 0 };
    }

    if (leafletInstance) {
      try { leafletInstance.remove(); } catch (e) {}
      leafletInstance = null;
    }
    container.innerHTML = '';

    const defaultCenter = validMarkers.length > 0
      ? [validMarkers[0].latitude, validMarkers[0].longitude]
      : [41.2995, 69.2401];

    leafletInstance = L.map(container).setView(defaultCenter, validMarkers.length === 1 ? 15 : (validMarkers.length > 1 ? 12 : 6));
    const streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap | IBA Practice Control'
    }).addTo(leafletInstance);

    const satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: '&copy; Esri Satellite'
    });

    L.control.layers({ '🗺 Xarita': streetLayer, '🛰 Sun’iy yo‘ldosh': satLayer }).addTo(leafletInstance);

    const groupLatLngs = [];
    const createdCircles = [];
    validMarkers.forEach(function (m, idx) {
      const isKeldi = m.type === 'KELDI';
      const circle = L.circleMarker([m.latitude, m.longitude], {
        radius: 10,
        color: '#ffffff',
        weight: 2.5,
        fillColor: isKeldi ? '#0e9f6e' : '#e02424',
        fillOpacity: 0.95
      }).addTo(leafletInstance);

      const photoId = 'lfPhoto_' + idx + '_' + Date.now();
      circle.bindPopup(buildPopupHtml(m, photoId), { maxWidth: 280 });
      circle.bindTooltip(m.fio + ' (' + m.type + ')', { direction: 'top', offset: [0, -6] });
      circle.on('popupopen', function () {
        setTimeout(function () {
          hydratePopupPhoto(photoId, m.photoFileId);
        }, 40);
      });
      groupLatLngs.push([m.latitude, m.longitude]);
      createdCircles.push(circle);
    });

    if (groupLatLngs.length > 1) {
      leafletInstance.fitBounds(groupLatLngs, { padding: [44, 44], maxZoom: 15 });
    } else if (createdCircles.length === 1) {
      createdCircles[0].openPopup();
    }

    setTimeout(function () {
      if (leafletInstance) leafletInstance.invalidateSize();
    }, 180);

    return { engine: 'LEAFLET', count: validMarkers.length };
  }

  let googleAuthFailed = false;

  async function renderMap(containerId, markers, googleMapsApiKey) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const validMarkers = (markers || []).filter(function (m) {
      return m.hasGps && isFinite(m.latitude) && isFinite(m.longitude);
    });

    if (leafletInstance) {
      try { leafletInstance.remove(); } catch (e) {}
      leafletInstance = null;
    }
    googleMapInstance = null;
    container.innerHTML = '';

    // 1. Agar Google Maps API Key kiritilgan va xatosiz bo'lsa — Google Maps, aks holda avtomatik Leaflet
    if (googleMapsApiKey && !googleAuthFailed) {
      try {
        window.gm_authFailure = function () {
          googleAuthFailed = true;
          const el = document.getElementById(containerId);
          if (el) renderLeafletMap(el, validMarkers);
        };

        await loadGoogleMapsScript(googleMapsApiKey);
        if (googleAuthFailed) {
          return renderLeafletMap(container, validMarkers);
        }

        const center = validMarkers.length > 0
          ? { lat: validMarkers[0].latitude, lng: validMarkers[0].longitude }
          : { lat: 41.2995, lng: 69.2401 };

        googleMapInstance = new google.maps.Map(container, {
          center: center,
          zoom: validMarkers.length === 1 ? 15 : (validMarkers.length > 1 ? 12 : 6),
          mapTypeControl: true,
          streetViewControl: false
        });

        const bounds = new google.maps.LatLngBounds();
        const infoWindow = new google.maps.InfoWindow();

        validMarkers.forEach(function (m, idx) {
          const isKeldi = m.type === 'KELDI';
          const pin = new google.maps.Marker({
            position: { lat: m.latitude, lng: m.longitude },
            map: googleMapInstance,
            title: m.fio + ' (' + m.type + ')',
            icon: {
              path: google.maps.SymbolPath.CIRCLE,
              scale: 9,
              fillColor: isKeldi ? '#0e9f6e' : '#e02424',
              fillOpacity: 0.95,
              strokeColor: '#ffffff',
              strokeWeight: 2
            }
          });
          bounds.extend(pin.getPosition());
          pin.addListener('click', function () {
            const photoId = 'mapPhoto_' + idx + '_' + Date.now();
            infoWindow.setContent(buildPopupHtml(m, photoId));
            infoWindow.open(googleMapInstance, pin);
            setTimeout(function () {
              hydratePopupPhoto(photoId, m.photoFileId);
            }, 60);
          });
        });

        if (validMarkers.length > 1) {
          googleMapInstance.fitBounds(bounds);
        }

        // Google Maps key billing/domen xatosi bo'lsa avtomatik Leaflet xaritaga o'tish
        setTimeout(function () {
          if (container && container.querySelector('.gm-err-container')) {
            googleAuthFailed = true;
            renderLeafletMap(container, validMarkers);
          }
        }, 1200);

        return { engine: 'GOOGLE_MAPS', count: validMarkers.length };
      } catch (err) {
        console.warn('Google Maps fallback to Leaflet:', err);
      }
    }

    // 2. Bepul interaktiv Leaflet xaritasi + Google Maps havolalari
    return renderLeafletMap(container, validMarkers);
  }

  return {
    captureOnDemandGps: captureOnDemandGps,
    renderMap: renderMap
  };
})();
