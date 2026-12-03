// ==========================================
// EXPORTER.JS - Gestor Avanzado de Exportación (KMZ/KML jerárquico, GPX mixto y Web Share)
// ==========================================

const RouteExporter = {
    // ==== 1. INTERFAZ Y COMPARTIR ====
    init() {
        this.injectOruxOpenButton();
        this.setupEvents();
    },

    isMobileOrTablet() {
        const ua = (navigator.userAgent || navigator.vendor || window.opera || "").toLowerCase();
        const platform = (navigator.userAgentData?.platform || navigator.platform || "").toLowerCase();

        const isAndroid = /android/.test(ua) || /android/.test(platform) || (/linux/.test(platform) && navigator.maxTouchPoints > 0);
        const isIOS = /iphone|ipad|ipod/.test(ua) || /iphone|ipad|ipod/.test(platform) || (platform === 'macintel' && navigator.maxTouchPoints > 1);
        const isCoarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

        return isAndroid || isIOS || isCoarsePointer;
    },

    canShareFiles(fileObj) {
        return typeof navigator.share === "function" &&
            typeof navigator.canShare === "function" &&
            navigator.canShare({ files: [fileObj] });
    },

    cdata(value) {
        return `<![CDATA[${String(value ?? "").replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
    },

    sanitizeFilename(rawName, format) {
        const ext = `.${format.toLowerCase()}`;
        let base = String(rawName ?? "").trim().replace(/[\/\\:*?"<>|]/g, "_");
        base = base.replace(/\.(kml|kmz|gpx)$/i, "").trim();
        return `${base || "otromundo_ruta"}${ext}`;
    },

    showExportNotice(message, isError = false) {
        document.getElementById("exporter-floating-toast")?.remove();

        const toast = document.createElement("div");
        toast.id = "exporter-floating-toast";
        toast.style.cssText = `
            position: fixed;
            top: 24px;
            left: 50%;
            transform: translateX(-50%);
            background: rgba(18, 18, 20, 0.96);
            color: ${isError ? '#ff5252' : '#00e5ff'};
            border: 1.5px solid ${isError ? '#ff5252' : '#00e5ff'};
            border-radius: 12px;
            padding: 10px 18px;
            font-family: sans-serif;
            font-size: 0.85rem;
            font-weight: bold;
            z-index: 60000;
            box-shadow: 0 8px 24px rgba(0,0,0,0.75);
            text-align: center;
            max-width: 88vw;
            pointer-events: none;
        `;
        toast.innerText = message;
        document.body.appendChild(toast);

        setTimeout(() => {
            toast.remove();
        }, 3200);
    },

    injectOruxOpenButton() {
        const btnDownload = document.getElementById("opt-btn-download-file");
        if (!btnDownload || document.getElementById("opt-btn-open-orux")) return;

        const parent = btnDownload.parentElement;
        if (!parent) return;

        const rowWrapper = document.createElement("div");
        rowWrapper.style.cssText = `
            display: flex;
            align-items: stretch;
            gap: 8px;
            width: 100%;
        `;

        parent.insertBefore(rowWrapper, btnDownload);

        btnDownload.style.flex = "1";
        btnDownload.style.minWidth = "0";
        rowWrapper.appendChild(btnDownload);

        const btnOrux = document.createElement("button");
        btnOrux.id = "opt-btn-open-orux";
        btnOrux.type = "button";
        btnOrux.title = this.isMobileOrTablet()
            ? "Compartir archivo de ruta (OruxMaps, mensajería, Archivos...)"
            : "Compartir archivo de ruta (si el navegador lo admite) o descargar";
        btnOrux.style.cssText = `
            flex: 1.2;
            min-width: 0;
            background: rgba(0, 229, 255, 0.14);
            color: #00e5ff;
            border: 1.5px solid #00e5ff;
            border-radius: 10px;
            padding: 10px 8px;
            font-weight: bold;
            font-size: 0.82rem;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            box-shadow: 0 4px 12px rgba(0, 229, 255, 0.18);
        `;

        btnOrux.innerHTML = `
            <img src="ui-icons/fi-rr-share.svg" width="16" height="16" style="filter: brightness(0) saturate(100%) invert(77%) sepia(87%) saturate(1637%) hue-rotate(155deg); object-fit: contain; flex-shrink: 0;" alt="Compartir">
            <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Compartir</span>
        `;

        rowWrapper.appendChild(btnOrux);
    },

    setupEvents() {
        document.querySelectorAll('input[name="export-format"]').forEach(radio => {
            radio.addEventListener("change", (e) => {
                const input = document.getElementById("export-filename-input");
                if (!input) return;
                input.value = this.sanitizeFilename(input.value, e.target.value);
            });
        });

        const btnDownload = document.getElementById("opt-btn-download-file");
        if (btnDownload) {
            btnDownload.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.executeExport(false);
            });
        }

        const btnOpenOrux = document.getElementById("opt-btn-open-orux");
        if (btnOpenOrux) {
            btnOpenOrux.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.executeExport(true);
            });
        }
    },

    getExportParams() {
        const planner = window.RoutePlanner || (typeof RoutePlanner !== 'undefined' ? RoutePlanner : null);
        const poiMgr = window.PoiManager || (typeof PoiManager !== 'undefined' ? PoiManager : null);

        const hasRouteOrPoints = planner && ((planner.points && planner.points.length > 0) || planner.currentRouteData);
        const hasPois = poiMgr && Array.isArray(poiMgr.pois) && poiMgr.pois.length > 0;

        if (!hasRouteOrPoints && !hasPois) {
            this.showExportNotice("⚠️ No hay ruta, puntos ni POIs para exportar", true);
            return null;
        }

        let format = 'kml';
        document.querySelectorAll('input[name="export-format"]').forEach(r => {
            if (r.checked) format = r.value.toLowerCase();
        });

        const inputNombre = document.getElementById("export-filename-input");
        const filename = this.sanitizeFilename(inputNombre ? inputNombre.value : "", format);

        return { planner: planner || {}, format, filename };
    },

    // Carga JSZip priorizando copia local (para offline) con respaldo CDN
    async ensureJSZip() {
        if (window.JSZip) return window.JSZip;
        const loadScript = (src) => new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = src;
            script.onload = () => resolve(window.JSZip);
            script.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
            document.head.appendChild(script);
        });

        try {
            return await loadScript("lib/jszip.min.js");
        } catch {
            return await loadScript("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js");
        }
    },

    async executeExport(openInOrux = false) {
        const params = this.getExportParams();
        if (!params) return;

        const { planner, format, filename } = params;
        let payload;
        let mimeType;

        try {
            if (format === 'kmz') {
                payload = await this.buildKmzBlob(filename, planner);
                mimeType = 'application/vnd.google-earth.kmz';
            } else if (format === 'kml') {
                payload = this.buildKmlHierarchical(filename, planner, false);
                mimeType = 'application/vnd.google-earth.kml+xml';
            } else {
                payload = this.buildGpx(filename, planner);
                mimeType = 'application/gpx+xml';
            }
        } catch (err) {
            console.error("Error generando archivo:", err);
            this.showExportNotice("⚠️ Error al generar el archivo", true);
            return;
        }

        if (!openInOrux) {
            this.triggerBlobDownload(payload, filename, mimeType);
            document.getElementById("side-panel-planner-options")?.classList.remove("active");
            this.showExportNotice(`Archivo ${filename} descargado`);
            return;
        }

        await this.shareTrackFile(payload, filename, mimeType);
    },

    async shareTrackFile(contentOrBlob, filename, mimeType) {
        const btnShare = document.getElementById("opt-btn-open-orux");
        const originalHTML = btnShare ? btnShare.innerHTML : "";

        if (btnShare) {
            btnShare.disabled = true;
            btnShare.innerHTML = `<span>Preparando...</span>`;
        }

        try {
            const fileObj = new File([contentOrBlob], filename, { type: mimeType });
            if (this.canShareFiles(fileObj)) {
                document.getElementById("side-panel-planner-options")?.classList.remove("active");
                await navigator.share({
                    files: [fileObj],
                    title: filename
                });
                return;
            }
        } catch (err) {
            if (err && err.name === "AbortError") {
                return;
            }
            console.warn("No se pudo abrir la hoja de compartir nativa:", err);
        } finally {
            if (btnShare) {
                btnShare.disabled = false;
                btnShare.innerHTML = originalHTML;
            }
        }

        this.showExportNotice(`Descargando ${filename}...`);
        document.getElementById("side-panel-planner-options")?.classList.remove("active");
        this.triggerBlobDownload(contentOrBlob, filename, mimeType);
    },

    // ==== 2. INDICACIONES DE GIRO ====
    includeTurnIndicators() {
        const toggle = document.getElementById("toggle-export-turn-indicators");
        return toggle ? toggle.checked : true;
    },

    getTurnCommandInfo(cmdCode, exitNumber, turnAngle) {
        const code = parseInt(cmdCode, 10);
        const exit = Math.abs(parseInt(exitNumber, 10)) || 0;

        const map = {
            1:  { text: "Continuar recto",              sym: "Straight",     iconId: 1002, iconKey: "continue" },
            2:  { text: "Giro a la izquierda",          sym: "Left",         iconId: 1000, iconKey: "turn_left" },
            3:  { text: "Giro suave a la izquierda",    sym: "Slight Left",  iconId: 1017, iconKey: "turn_slight_left" },
            4:  { text: "Giro cerrado a la izquierda",  sym: "Sharp Left",   iconId: 1019, iconKey: "turn_sharp_left" },
            5:  { text: "Giro a la derecha",            sym: "Right",        iconId: 1001, iconKey: "turn_right" },
            6:  { text: "Giro suave a la derecha",      sym: "Slight Right", iconId: 1016, iconKey: "turn_slight_right" },
            7:  { text: "Giro cerrado a la derecha",    sym: "Sharp Right",  iconId: 1018, iconKey: "turn_sharp_right" },
            8:  { text: "Mantenerse a la izquierda",    sym: "Slight Left",  iconId: 1015, iconKey: "fork_slight_left" },
            9:  { text: "Mantenerse a la derecha",      sym: "Slight Right", iconId: 1014, iconKey: "fork_slight_right" },
            10: { text: "Media vuelta a la izquierda",  sym: "U-turn",       iconId: 1003, iconKey: "uturn" },
            11: { text: "Media vuelta a la derecha",    sym: "U-turn",       iconId: 1003, iconKey: "uturn" },
            15: { text: "Media vuelta",                 sym: "U-turn",       iconId: 1003, iconKey: "uturn" }
        };

        if (code === 13 || code === 14) {
            const n = exit > 0 ? exit : 1;
            const iconId = n <= 5 ? 1008 + n : 1020;

            let iconKey = "roundabout_straight";
            if (n === 1) iconKey = "roundabout_right";
            else if (n === 2) iconKey = "roundabout_straight";
            else if (n === 3) iconKey = "roundabout_left";
            else iconKey = "roundabout_sharp_left";

            return {
                text: exit > 0 ? `Rotonda: ${n}.ª salida` : "Rotonda",
                sym: "Roundabout",
                iconId,
                iconKey
            };
        }

        return map[code] || { text: "Indicacion de giro", sym: "Waypoint", iconId: 1002, iconKey: "continue" };
    },

    getTurnIconFilename(cmdOrKey) {
        const key = String(cmdOrKey ?? "").trim().toLowerCase();
        const map = {
            "arrive": "arrive.svg",
            "close": "close.svg",
            "continue": "continue.svg",
            "fork": "fork.svg",
            "fork_slight_left": "fork_slight_left.svg",
            "fork_slight_right": "fork_slight_right.svg",
            "fork_straight": "fork_straight.svg",
            "off_ramp_left": "off_ramp_left.svg",
            "off_ramp_right": "off_ramp_right.svg",
            "roundabout_left": "roundabout_left.svg",
            "roundabout_right": "roundabout_right.svg",
            "roundabout_sharp_left": "roundabout_sharp_left.svg",
            "roundabout_sharp_right": "roundabout_sharp_right.svg",
            "roundabout_slight_left": "roundabout_slight_left.svg",
            "roundabout_slight_right": "roundabout_slight_right.svg",
            "roundabout_straight": "roundabout_straight.svg",
            "start": "start.svg",
            "straight_left": "straight_left.svg",
            "straight_right": "straight_right.svg",
            "turn_left": "turn_left.svg",
            "turn_right": "turn_right.svg",
            "turn_sharp_left": "turn_sharp_left.svg",
            "turn_sharp_right": "turn_sharp_right.svg",
            "turn_slight_left": "turn_slight_left.svg",
            "turn_slight_right": "turn_slight_right.svg",
            "uturn": "uturn.svg"
        };
        return map[key] || "continue.svg";
    },

    getTurnIconUrl(cmdOrKey, isKmz = false) {
        const file = this.getTurnIconFilename(cmdOrKey);
        if (isKmz) return `files/${file}`;
        return `https://tronpo.github.io/otromundo/turn-icons/${file}`;
    },

    getHintsFromSource(src) {
        if (!src || typeof src !== "object") return [];
        const raw = src.voiceHints || src.voice_hints || src.turnHints || src.instructions;
        return Array.isArray(raw) ? raw : [];
    },

    mapSegmentHintIndex(localIdx, segIdx, segCoordsLength, combinedLengthSoFar) {
        const parsedLocal = parseInt(localIdx, 10);
        if (Number.isNaN(parsedLocal) || parsedLocal < 0) return 0;

        if (segIdx === 0) return parsedLocal;

        const junctionIdx = Math.max(0, combinedLengthSoFar - 1);
        if (parsedLocal === 0) return junctionIdx;

        const clampedLocal = Math.min(parsedLocal, Math.max(0, segCoordsLength - 1));
        return junctionIdx + clampedLocal;
    },

    extractRouteTurnHints(planner) {
        const activeRoute = Array.isArray(planner.routesList)
            ? planner.routesList[planner.currentRouteIndex || 0]
            : null;
        const coords = planner.currentRouteData?.coordinates || activeRoute?.coordinates || [];
        let hints = this.getHintsFromSource(planner.currentRouteData);
        if (hints.length === 0) hints = this.getHintsFromSource(activeRoute);

        if ((!Array.isArray(hints) || hints.length === 0) && Array.isArray(planner.segments)) {
            const combined = [];
            let combinedLengthSoFar = 0;

            planner.segments.forEach((seg, idx) => {
                const segCoords = Array.isArray(seg.coordinates) ? seg.coordinates : [];
                const segHints = this.getHintsFromSource(seg);

                if (segHints.length > 0) {
                    segHints.forEach(h => {
                        if (!Array.isArray(h) || h.length < 2) return;
                        const adjIdx = this.mapSegmentHintIndex(h[0], idx, segCoords.length, combinedLengthSoFar);
                        combined.push([adjIdx, h[1], ...(h.slice(2))]);
                    });
                }

                if (segCoords.length > 0) {
                    combinedLengthSoFar = idx === 0
                        ? segCoords.length
                        : combinedLengthSoFar + Math.max(0, segCoords.length - 1);
                }
            });
            hints = combined;
        }

        if (!Array.isArray(hints) || hints.length === 0 || !Array.isArray(coords) || coords.length === 0) {
            return [];
        }

        return hints
            .map((h) => {
                if (!Array.isArray(h) || h.length < 2) return null;
                const rawIdx = parseInt(h[0], 10);
                if (Number.isNaN(rawIdx)) return null;

                const coordIdx = Math.max(0, Math.min(coords.length - 1, rawIdx));
                const pt = coords[coordIdx];
                if (!pt || pt[0] === undefined || pt[1] === undefined) return null;

                const cmd = parseInt(h[1], 10);
                if (Number.isNaN(cmd)) return null;
                if (cmd === 12 || cmd === 16) return null;

                const exitNumber = parseInt(h[2], 10);
                const turnAngle = h[4] !== undefined ? parseFloat(h[4]) : NaN;
                const info = this.getTurnCommandInfo(cmd, exitNumber, turnAngle);

                return {
                    coordIdx,
                    lon: pt[0],
                    lat: pt[1],
                    ele: pt[2],
                    cmd,
                    name: info.text,
                    desc: info.text,
                    sym: info.sym,
                    iconId: info.iconId,
                    iconKey: info.iconKey
                };
            })
            .filter(Boolean)
            .sort((a, b) => a.coordIdx - b.coordIdx)
            .map((turn, i, arr) => {
                const next = arr[i + 1];
                const endIdx = next ? next.coordIdx : coords.length - 1;
                let d = 0;
                for (let k = turn.coordIdx; k < endIdx; k++) {
                    d += this.haversineMeters(coords[k][1], coords[k][0], coords[k + 1][1], coords[k + 1][0]);
                }
                d = Math.round(d);
                if (d > 0) turn.desc = `${turn.name} · ${d} m`;
                return turn;
            });
    },

    haversineMeters(lat1, lon1, lat2, lon2) {
        const R = 6371000;
        const toRad = (x) => x * Math.PI / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(a));
    },

    hexToKmlColor(hex) {
        if (!hex || !hex.startsWith('#') || hex.length < 7) return 'ff00e5ff';
        const r = hex.substring(1, 3);
        const g = hex.substring(3, 5);
        const b = hex.substring(5, 7);
        return `ff${b}${g}${r}`;
    },

    // ==== 3. GENERADORES DE ARCHIVO ====
    getPureRouteWaypoints(planner) {
        if (!Array.isArray(planner.points) || planner.points.length === 0) return [];
        const poiMgr = window.PoiManager || (typeof PoiManager !== "undefined" ? PoiManager : null);
        const pois = (poiMgr && Array.isArray(poiMgr.pois)) ? poiMgr.pois : [];
        if (pois.length === 0) return planner.points;

        const poiIds = new Set(pois.map(poi => String(poi.id)));

        return planner.points.filter((pt) => {
            const linkedId = pt.linkedPoiId ?? pt.poiId;
            if (linkedId !== undefined && linkedId !== null && poiIds.has(String(linkedId))) {
                return false;
            }
            const isSameAsPoi = pois.some((poi) =>
                Array.isArray(poi.coords) &&
                Array.isArray(pt.coords) &&
                Math.abs(poi.coords[0] - pt.coords[0]) < 1e-6 &&
                Math.abs(poi.coords[1] - pt.coords[1]) < 1e-6 &&
                (poi.name || "").trim() === (pt.name || "").trim()
            );
            return !isSameAsPoi;
        });
    },

    getAltRoutes(planner) {
        if (planner.altRoutesStale) return [];
        const activeRouteIdx = planner.currentRouteIndex || 0;
        if (!Array.isArray(planner.routesList)) return [];

        return planner.routesList
            .map((r, idx) => ({ route: r, idx }))
            .filter(item =>
                item.idx !== activeRouteIdx &&
                Array.isArray(item.route?.coordinates) &&
                item.route.coordinates.length >= 2
            );
    },

    getFallbackTrackCoords(planner) {
        const activeRoute = Array.isArray(planner.routesList)
            ? planner.routesList[planner.currentRouteIndex || 0]
            : null;
        const coords = planner.currentRouteData?.coordinates || activeRoute?.coordinates || [];
        return Array.isArray(coords) && coords.length >= 2 ? coords : [];
    },

    buildKmlHierarchical(filename, planner, isKmz = false) {
        const docTitle = filename.replace(/\.(kml|kmz)$/i, '');
        const hasSegments = Array.isArray(planner.segments) && planner.segments.length > 0 && Array.isArray(planner.points) && planner.points.length >= 2;
        const fallbackCoords = !hasSegments ? this.getFallbackTrackCoords(planner) : [];
        const altRoutes = this.getAltRoutes(planner);

        let kml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
        kml += `<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:om="http://www.oruxmaps.com/oruxmapsextensions/1/0" xmlns:gx="http://www.google.com/kml/ext/2.2">\n`;
        kml += `<Document>\n`;
        kml += `  <name>${this.cdata(docTitle)}</name>\n`;

        if (hasSegments) {
            planner.segments.forEach((seg, sIdx) => {
                const isManual = seg.profile === "manual-straight";
                const styleId = `seg_style_${sIdx}`;
                const kmlColor = this.hexToKmlColor(seg.color || '#00e5ff');

                kml += `  <Style id="${styleId}">\n`;
                kml += `    <LineStyle>\n`;
                kml += `      <color>${kmlColor}</color>\n`;
                kml += `      <width>${isManual ? 3.5 : 4}</width>\n`;
                kml += `    </LineStyle>\n`;
                kml += `  </Style>\n`;
            });
        } else if (fallbackCoords.length >= 2) {
            kml += `  <Style id="seg_style_0">\n`;
            kml += `    <LineStyle>\n`;
            kml += `      <color>ff00e5ff</color>\n`;
            kml += `      <width>4</width>\n`;
            kml += `    </LineStyle>\n`;
            kml += `  </Style>\n`;
        }

        if (altRoutes.length > 0) {
            kml += `  <Style id="alt_route_style">\n`;
            kml += `    <LineStyle>\n`;
            kml += `      <color>aa999999</color>\n`;
            kml += `      <width>3</width>\n`;
            kml += `    </LineStyle>\n`;
            kml += `  </Style>\n`;
        }

        const turnHints = this.includeTurnIndicators() ? this.extractRouteTurnHints(planner) : [];
        const definedTurnStyleCmds = new Set();

        if (turnHints.length > 0) {
            const uniqueKeys = [...new Set(turnHints.map(t => t.iconKey))];
            uniqueKeys.forEach((key) => {
                definedTurnStyleCmds.add(key);
                kml += `  <Style id="turn_${key}">\n`;
                kml += `    <IconStyle>\n`;
                kml += `      <scale>0.9</scale>\n`;
                kml += `      <Icon>\n`;
                kml += `        <href>${this.getTurnIconUrl(key, isKmz)}</href>\n`;
                kml += `      </Icon>\n`;
                kml += `    </IconStyle>\n`;
                kml += `  </Style>\n`;
            });
        }

        const routeWaypoints = this.getPureRouteWaypoints(planner);
        if (routeWaypoints.length > 0) {
            kml += `  <Folder>\n`;
            kml += `    <name>${this.cdata("Waypoints de Ruta")}</name>\n`;
            routeWaypoints.forEach((p, idx) => {
                const puntoName = p.name || (`Punto ${idx + 1}`);
                const ele = Number.isFinite(p.coords[2]) ? p.coords[2] : 0;
                kml += `    <Placemark>\n`;
                kml += `      <name>${this.cdata(puntoName)}</name>\n`;
                kml += `      <Point>\n`;
                kml += `        <coordinates>${p.coords[0]},${p.coords[1]},${ele}</coordinates>\n`;
                kml += `      </Point>\n`;
                kml += `    </Placemark>\n`;
            });
            kml += `  </Folder>\n`;
        }

        if (turnHints.length > 0) {
            kml += `  <Folder>\n`;
            kml += `    <name>${this.cdata("Indicadores de Dirección")}</name>\n`;
            turnHints.forEach((turn) => {
                const styleTag = definedTurnStyleCmds.has(turn.iconKey)
                    ? `      <styleUrl>#turn_${turn.iconKey}</styleUrl>\n`
                    : ``;
                const ele = Number.isFinite(turn.ele) ? turn.ele : 0;
                kml += `    <Placemark>\n`;
                kml += `      <name>${this.cdata(turn.name)}</name>\n`;
                kml += `      <description>${this.cdata(turn.desc)}</description>\n`;
                kml += styleTag;
                kml += `      <ExtendedData>\n`;
                kml += `        <Data name="ICON"><value>${turn.iconId}</value></Data>\n`;
                kml += `        <Data name="ICON_SUBTYPE"><value>0</value></Data>\n`;
                kml += `      </ExtendedData>\n`;
                kml += `      <Point>\n`;
                kml += `        <coordinates>${turn.lon},${turn.lat},${ele}</coordinates>\n`;
                kml += `      </Point>\n`;
                kml += `    </Placemark>\n`;
            });
            kml += `  </Folder>\n`;
        }

        if (hasSegments) {
            kml += `  <Folder>\n`;
            kml += `    <name>${this.cdata("Traza de Ruta (Mixta)")}</name>\n`;

            planner.segments.forEach((seg, sIdx) => {
                const pStart = planner.points[sIdx]?.coords;
                const pEnd = planner.points[sIdx + 1]?.coords;
                if (!pStart || !pEnd) return;

                const isManual = seg.profile === "manual-straight";
                const subCoords = isManual
                    ? [pStart, pEnd]
                    : (seg.coordinates && seg.coordinates.length >= 2 ? seg.coordinates : [pStart, pEnd]);

                const segName = seg.name || `Tramo ${sIdx + 1} (${isManual ? 'Punto a punto' : 'BRouter'})`;
                const styleId = `seg_style_${sIdx}`;

                kml += `    <Placemark>\n`;
                kml += `      <name>${this.cdata(segName)}</name>\n`;
                kml += `      <styleUrl>#${styleId}</styleUrl>\n`;
                if (isManual) {
                    kml += `      <ExtendedData>\n`;
                    kml += `        <Data name="dasharray"><value>3,3</value></Data>\n`;
                    kml += `      </ExtendedData>\n`;
                }
                kml += `      <LineString>\n`;
                kml += `        <tessellate>1</tessellate>\n`;
                kml += `        <coordinates>\n`;
                kml += `          `;
                kml += subCoords.map(c => `${c[0]},${c[1]},${Number.isFinite(c[2]) ? c[2] : 0}`).join(" ");
                kml += `\n        </coordinates>\n`;
                kml += `      </LineString>\n`;
                kml += `    </Placemark>\n`;
            });

            kml += `  </Folder>\n`;
        } else if (fallbackCoords.length >= 2) {
            kml += `  <Folder>\n`;
            kml += `    <name>${this.cdata("Traza de Ruta")}</name>\n`;
            kml += `    <Placemark>\n`;
            kml += `      <name>${this.cdata(docTitle)}</name>\n`;
            kml += `      <styleUrl>#seg_style_0</styleUrl>\n`;
            kml += `      <LineString>\n`;
            kml += `        <tessellate>1</tessellate>\n`;
            kml += `        <coordinates>\n`;
            kml += `          `;
            kml += fallbackCoords.map(c => `${c[0]},${c[1]},${Number.isFinite(c[2]) ? c[2] : 0}`).join(" ");
            kml += `\n        </coordinates>\n`;
            kml += `      </LineString>\n`;
            kml += `    </Placemark>\n`;
            kml += `  </Folder>\n`;
        }

        if (altRoutes.length > 0) {
            kml += `  <Folder>\n`;
            kml += `    <name>${this.cdata("Rutas Alternativas")}</name>\n`;
            altRoutes.forEach(({ route, idx }) => {
                const distKm = route.distance ? ` (${(route.distance / 1000).toFixed(1).replace('.', ',')} km)` : '';
                const altName = route.name || `Alternativa ${idx + 1}${distKm}`;

                kml += `    <Placemark>\n`;
                kml += `      <name>${this.cdata(altName)}</name>\n`;
                kml += `      <styleUrl>#alt_route_style</styleUrl>\n`;
                kml += `      <ExtendedData>\n`;
                kml += `        <Data name="dasharray"><value>4,4</value></Data>\n`;
                kml += `      </ExtendedData>\n`;
                kml += `      <LineString>\n`;
                kml += `        <tessellate>1</tessellate>\n`;
                kml += `        <coordinates>\n`;
                kml += `          `;
                kml += route.coordinates.map(c => `${c[0]},${c[1]},${Number.isFinite(c[2]) ? c[2] : 0}`).join(" ");
                kml += `\n        </coordinates>\n`;
                kml += `      </LineString>\n`;
                kml += `    </Placemark>\n`;
            });
            kml += `  </Folder>\n`;
        }

        kml += `</Document>\n`;
        kml += `</kml>`;
        return kml;
    },

    // Construye el archivo KMZ (ZIP con doc.kml y los iconos SVG usados de giros y POIs en files/)
    async buildKmzBlob(filename, planner) {
        const JSZipLib = await this.ensureJSZip();
        const zip = new JSZipLib();

        const kmlContent = this.buildKmlHierarchical(filename, planner, true);
        zip.file("doc.kml", kmlContent);

        const filesFolder = zip.folder("files");

        // 1. Iconos SVG de indicaciones de giro
        const turnHints = this.includeTurnIndicators() ? this.extractRouteTurnHints(planner) : [];
        const uniqueTurnFiles = [...new Set(turnHints.map(t => this.getTurnIconFilename(t.iconKey)))];

        await Promise.all(uniqueTurnFiles.map(async (iconFile) => {
            try {
                const resp = await fetch(`turn-icons/${iconFile}`);
                if (resp.ok) {
                    filesFolder.file(iconFile, await resp.text());
                }
            } catch (e) {
                console.warn(`No se pudo empaquetar el icono de giro ${iconFile}:`, e);
            }
        }));

        // 2. Iconos SVG de POIs (si PoiManager está cargado y tiene POIs)
        const poiMgr = window.PoiManager || (typeof PoiManager !== "undefined" ? PoiManager : null);
        if (poiMgr && Array.isArray(poiMgr.pois) && poiMgr.pois.length > 0 && typeof poiMgr.getPoiVisualMeta === "function") {
            const uniquePoiPaths = new Set();
            poiMgr.pois.forEach((p) => {
                try {
                    const iconPath = poiMgr.getPoiVisualMeta(p)?.icon;
                    if (iconPath) uniquePoiPaths.add(iconPath);
                } catch (e) {
                    console.warn("No se pudo obtener el icono visual de un POI:", e);
                }
            });

            await Promise.all([...uniquePoiPaths].map(async (relPath) => {
                try {
                    const resp = await fetch(relPath);
                    if (resp.ok) {
                        filesFolder.file(relPath, await resp.text());
                    }
                } catch (e) {
                    console.warn(`No se pudo empaquetar el icono POI ${relPath}:`, e);
                }
            }));
        }

        return await zip.generateAsync({
            type: "blob",
            mimeType: "application/vnd.google-earth.kmz",
            compression: "DEFLATE"
        });
    },

    buildGpx(filename, planner) {
        const trackTitle = filename.replace(/\.gpx$/i, '');
        const hasSegments = Array.isArray(planner.segments) && planner.segments.length > 0 && Array.isArray(planner.points) && planner.points.length >= 2;
        const fallbackCoords = !hasSegments ? this.getFallbackTrackCoords(planner) : [];

        let gpx = `<?xml version="1.0" encoding="UTF-8"?>\n`;
        gpx += `<gpx version="1.1" creator="Otromundo - PWA" xmlns="http://www.topografix.com/GPX/1/1" xmlns:om="http://www.oruxmaps.com/oruxmapsextensions/1/0">\n`;
        gpx += `  <metadata>\n`;
        gpx += `    <name>${this.cdata(trackTitle)}</name>\n`;
        gpx += `    <time>${new Date().toISOString()}</time>\n`;
        gpx += `  </metadata>\n`;

        const routeWaypoints = this.getPureRouteWaypoints(planner);
        if (routeWaypoints.length > 0) {
            routeWaypoints.forEach((p, idx) => {
                gpx += `  <wpt lat="${p.coords[1]}" lon="${p.coords[0]}">\n`;
                if (Number.isFinite(p.coords[2])) gpx += `    <ele>${p.coords[2]}</ele>\n`;
                gpx += `    <name>${this.cdata(p.name || ('Punto ' + (idx + 1)))}</name>\n`;
                gpx += `  </wpt>\n`;
            });
        }

        if (this.includeTurnIndicators()) {
            const turnHints = this.extractRouteTurnHints(planner);
            turnHints.forEach((turn) => {
                gpx += `  <wpt lat="${turn.lat}" lon="${turn.lon}">\n`;
                if (Number.isFinite(turn.ele)) gpx += `    <ele>${turn.ele}</ele>\n`;
                gpx += `    <name>${this.cdata(turn.name)}</name>\n`;
                gpx += `    <desc>${this.cdata(turn.desc)}</desc>\n`;
                gpx += `    <extensions>\n`;
                gpx += `      <om:oruxmapsextensions xmlns:om="http://www.oruxmaps.com/oruxmapsextensions/1/0">\n`;
                gpx += `        <om:ext type="ICON" subtype="0">${turn.iconId}</om:ext>\n`;
                gpx += `      </om:oruxmapsextensions>\n`;
                gpx += `    </extensions>\n`;
                gpx += `  </wpt>\n`;
            });
        }

        if (hasSegments) {
            gpx += `  <trk>\n`;
            gpx += `    <name>${this.cdata(trackTitle)}</name>\n`;
            gpx += `    <trkseg>\n`;

            planner.segments.forEach((seg, sIdx) => {
                const pStart = planner.points[sIdx]?.coords;
                const pEnd = planner.points[sIdx + 1]?.coords;
                if (!pStart || !pEnd) return;

                const isManual = seg.profile === "manual-straight";
                const subCoords = isManual
                    ? [pStart, pEnd]
                    : (seg.coordinates && seg.coordinates.length >= 2 ? seg.coordinates : [pStart, pEnd]);

                subCoords.forEach((c, cIdx) => {
                    if (sIdx > 0 && cIdx === 0) return;

                    gpx += `      <trkpt lat="${c[1]}" lon="${c[0]}">\n`;
                    if (Number.isFinite(c[2])) gpx += `        <ele>${c[2]}</ele>\n`;
                    gpx += `      </trkpt>\n`;
                });
            });

            gpx += `    </trkseg>\n`;
            gpx += `  </trk>\n`;
        } else if (fallbackCoords.length >= 2) {
            gpx += `  <trk>\n`;
            gpx += `    <name>${this.cdata(trackTitle)}</name>\n`;
            gpx += `    <trkseg>\n`;
            fallbackCoords.forEach((c) => {
                gpx += `      <trkpt lat="${c[1]}" lon="${c[0]}">\n`;
                if (Number.isFinite(c[2])) gpx += `        <ele>${c[2]}</ele>\n`;
                gpx += `      </trkpt>\n`;
            });
            gpx += `    </trkseg>\n`;
            gpx += `  </trk>\n`;
        }

        const altRoutes = this.getAltRoutes(planner);
        altRoutes.forEach(({ route, idx }) => {
            const distKm = route.distance ? ` (${(route.distance / 1000).toFixed(1).replace('.', ',')} km)` : '';
            const altName = route.name || `Alternativa ${idx + 1}${distKm}`;
            gpx += `  <trk>\n`;
            gpx += `    <name>${this.cdata(altName)}</name>\n`;
            gpx += `    <trkseg>\n`;
            route.coordinates.forEach((c) => {
                gpx += `      <trkpt lat="${c[1]}" lon="${c[0]}">\n`;
                if (Number.isFinite(c[2])) gpx += `        <ele>${c[2]}</ele>\n`;
                gpx += `      </trkpt>\n`;
            });
            gpx += `    </trkseg>\n`;
            gpx += `  </trk>\n`;
        });

        gpx += `</gpx>`;
        return gpx;
    },

    // ==== 4. DESCARGA ====
    triggerBlobDownload(contentOrBlob, filename, contentType) {
        const blob = contentOrBlob instanceof Blob
            ? contentOrBlob
            : new Blob([contentOrBlob], { type: contentType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 100);
    }
};

window.RouteExporter = RouteExporter;
document.addEventListener("DOMContentLoaded", () => {
    RouteExporter.init();
});
