// Extended-UI (v1.2.0) - Crash-safe Mindustry v8 (build 150+) Remake
// Works on iOS, Android, and Desktop (100% JavaScript, client-side only)

var EUI8 = {
    // Cached boolean preferences (refreshed on load + every 20 frames instead of 15-20 Java calls/frame)
    _pProg: true,
    _pEff: true,
    _pUnits: true,
    _pPower: true,
    _pRes: true,
    _pOres: true,
    _pPaths: true,
    _pZoom: true,
    _prefTimer: 0,
    _zoomApplied: false,
    _fullMapOpen: false,
    _allItems: null,
    _itemTags: [],
    _resParts: [],
    _resLines: [],

    pref: function(key, defVal) {
        try {
            return Core.settings.getBool(key, defVal);
        } catch (e) {}
        return defVal;
    },
    _refreshPrefs: function() {
        EUI8._pProg = EUI8.pref("eui8-factory-progress", true);
        EUI8._pEff = EUI8.pref("eui8-efficiency", true);
        EUI8._pUnits = EUI8.pref("eui8-unit-bars", true);
        EUI8._pPower = EUI8.pref("eui8-power-hud", true);
        EUI8._pRes = EUI8.pref("eui8-resource-hud", true);
        EUI8._pOres = EUI8.pref("eui8-map-ores", true);
        EUI8._pPaths = EUI8.pref("eui8-map-paths", true);
        var z = EUI8.pref("eui8-zoom", true);
        if (z !== EUI8._pZoom) {
            EUI8._pZoom = z;
            EUI8._zoomApplied = false;
        }
        if (z && !EUI8._zoomApplied) {
            try {
                Vars.renderer.minZoom = 0.5;
                Vars.renderer.maxZoom = 12.0;
                EUI8._zoomApplied = true;
            } catch (e) {}
        }
    },
    readNum: function(obj, prop) {
        try {
            var v = obj[prop];
            if (typeof v === "function") return Number(v.call(obj));
            if (typeof v === "number") return v;
        } catch (e) {}
        return NaN;
    },
    // Cached reflection lookup (caches both hits and misses so it never throws per frame on iOS RoboVM)
    _fieldCache: {},
    getField: function(obj, name) {
        try {
            if (obj == null) return null;
            var cls = obj.getClass();
            var cacheKey = String(cls.getName()) + "#" + name;
            var cached = EUI8._fieldCache[cacheKey];
            if (cached === false) return null;
            if (cached !== undefined) {
                return cached.get(obj);
            }
            var cur = cls;
            while (cur != null) {
                try {
                    var f = cur.getDeclaredField(name);
                    f.setAccessible(true);
                    EUI8._fieldCache[cacheKey] = f;
                    return f.get(obj);
                } catch (e) {
                    cur = cur.getSuperclass();
                }
            }
            EUI8._fieldCache[cacheKey] = false;
        } catch (e) {}
        return null;
    },
    sameTeam: function(a, b) {
        if (a == null || b == null) return false;
        try {
            return a.id === b.id;
        } catch (e) {}
        return a == b;
    },
    sameContent: function(a, b) {
        if (a == null || b == null) return false;
        try {
            if (typeof a.id === "number" && typeof b.id === "number" && a.id === b.id) return true;
        } catch (e) {}
        try {
            return String(a.name) === String(b.name);
        } catch (e2) {}
        return a == b;
    },
    getBuildKey: function(b) {
        try {
            return b.tileX() * 4096 + b.tileY();
        } catch (e) {}
        return -1;
    },
    _useDateNow: -1,
    _nowMs: function() {
        if (EUI8._useDateNow === 1) return Date.now();
        if (EUI8._useDateNow === 0) return (new Date()).getTime();
        try {
            if (typeof Date.now === "function") {
                var t = Date.now();
                if (typeof t === "number" && !isNaN(t)) {
                    EUI8._useDateNow = 1;
                    return t;
                }
            }
        } catch (e) {}
        EUI8._useDateNow = 0;
        return (new Date()).getTime();
    },
    isSolidTerrainBlock: function(tile) {
        if (tile == null) return false;
        try {
            var b = tile.block();
            if (b == null || String(b.name) === "air") return false;
            // Keep player, enemy, and derelict buildings (drills, conveyors, pumps, etc.) visible
            if (tile.build != null) return false;
            if (typeof b.hasBuilding === "function" && b.hasBuilding()) return false;
            // Solid natural terrain (StaticWall, Cliff, TreeBlock, etc.) blocks floor/overlay resources
            if (b.solid === true) return true;
            if (typeof b.isStatic === "function" && b.isStatic()) return true;
        } catch (e) {}
        return false;
    },
    getTileItemDrop: function(tile) {
        if (tile == null) return null;
        try {
            if (EUI8.isSolidTerrainBlock(tile)) {
                // Ignore buried floor/overlay ores under solid walls; only allow true wall ores
                if (typeof tile.wallDrop === "function") {
                    var wd = tile.wallDrop();
                    if (wd != null) return wd;
                }
                return null;
            }
            if (tile.overlay() != null && tile.overlay().itemDrop != null) {
                return tile.overlay().itemDrop;
            }
            if (tile.floor() != null && tile.floor().itemDrop != null) {
                return tile.floor().itemDrop;
            }
        } catch (e) {}
        return null;
    },
    getTileLiquidDrop: function(tile) {
        if (tile == null) return null;
        try {
            if (EUI8.isSolidTerrainBlock(tile)) return null;
            var fl = tile.floor();
            if (fl != null && fl.liquidDrop != null) {
                if (typeof fl.liquidMultiplier === "number" && fl.liquidMultiplier <= 0) return null;
                return fl.liquidDrop;
            }
        } catch (e) {}
        return null;
    },
    formatCount: function(n) {
        var val = Math.floor(Number(n));
        if (isNaN(val)) return String(n);
        try {
            if (typeof UI !== "undefined" && UI != null && typeof UI.formatAmount === "function") {
                var formatted = String(UI.formatAmount(val));
                if (formatted && formatted.length > 0) return formatted;
            }
        } catch (e) {}
        if (val >= 1000000) {
            var m = Math.floor(val / 100000);
            return Math.floor(m / 10) + "." + (m % 10) + "M";
        }
        if (val >= 10000) {
            return Math.floor(val / 1000) + "k";
        }
        if (val >= 1000) {
            var k = Math.floor(val / 100);
            return Math.floor(k / 10) + "." + (k % 10) + "k";
        }
        return String(val);
    },
    getContentTag: function(content) {
        try {
            if (typeof content.emoji === "function") {
                var em = String(content.emoji());
                if (em && em.length > 0) return em;
            }
        } catch (e) {}
        try {
            var hex = String(content.color.toString()).substring(0, 6);
            return "[#" + hex + "]" + String(content.localizedName).substring(0, 3) + "[]";
        } catch (e) {}
        return "?";
    },
    _tmpColor: null,
    _blackRgba: 0,
    _initColors: function() {
        if (EUI8._tmpColor == null) {
            EUI8._tmpColor = new Color(1, 1, 1, 1);
            EUI8._blackRgba = new Color(0, 0, 0, 0.9).rgba();
        }
    },
    rgbaFromRGB: function(r, g, b, a) {
        EUI8._initColors();
        EUI8._tmpColor.set(r, g, b, a);
        return EUI8._tmpColor.rgba();
    },
    writeVividRGBA: function(baseCol) {
        var r = baseCol.r, g = baseCol.g, b = baseCol.b;
        var lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < 0.28) {
            var lift = 0.28 - lum;
            r = Math.min(1, r + lift + 0.15);
            g = Math.min(1, g + lift + 0.15);
            b = Math.min(1, b + lift + 0.15);
        }
        EUI8._tmpBorderRgba = EUI8.rgbaFromRGB(r, g, b, 1.0);
        EUI8._tmpFillRgba = EUI8.rgbaFromRGB(r * 0.85, g * 0.85, b * 0.85, 0.85);
    },
    _tmpBorderRgba: 0,
    _tmpFillRgba: 0,
    isFullMapOpen: function() {
        try {
            return Vars.ui != null && Vars.ui.minimapfrag != null && Vars.ui.minimapfrag.shown();
        } catch (e) {}
        return false;
    },
    getMapZoomTier: function() {
        try {
            var mf = Vars.ui != null ? Vars.ui.minimapfrag : null;
            var z = Number(EUI8.getField(mf, "zoom"));
            if (isNaN(z) || z <= 0) z = 1;
            if (z >= 3.25) return 2; // High zoom: exact tile resolution
            if (z >= 1.75) return 1; // Medium zoom: tight 4x4 clusters
            return 0;                // Low zoom: coarse vein boxes
        } catch (e) {}
        return 0;
    },

    // =========================================================
    // Multi-resolution lazy map ore & liquid state (iOS Rhino safe)
    // =========================================================
    resTiles: {},        // key -> flat array [x0, y0, x1, y1, ...] (Tier 2: exact tiles)
    resBoxesMed: {},     // key -> lazily computed 4x4 spatial cluster boxes (Tier 1)
    resBoxesCoarse: {},  // key -> lazily computed vein / 12x12 cluster boxes (Tier 0)
    resList: [],         // array of { key, content, isLiquid, tiles, cid } available on THIS map
    resByKey: {},        // key -> entry
    selectedKeys: {},    // key -> true/false (independent multi-toggle filters)
    _hasSelectedOre: false,
    _hasSelectedPath: false,
    _selectedPathCount: 0,
    oreScanned: false,
    oreScanFailed: false,
    _oreScanState: 0,    // 0 = idle (deferred until full map opens), 1 = scanning, 2 = done
    _oreScanText: "Scanning map...",
    _scanW: 0,
    _scanH: 0,
    _scanY: 0,
    _scanX: 0,
    _scanUseRaw: false,
    _scanUseIds: false,
    _scanItemsFound: null,
    _scanLiqsFound: null,
    _scanItemById: {},
    _scanLiqById: {},
    _scanBarBuilt: false,
    // Per-block ID caches (turns millions of method/string calls into array lookups)
    _blkKindById: [],    // 0 = open/air, 1 = building, 2 = solid natural terrain
    _ovItemCache: {},    // ovId -> entry | false
    _flItemCache: {},    // flId -> entry | false
    _flLiqCache: {},     // flId -> entry | false
    _wallDropCache: {},  // (blkId * 65536 + ovId) -> entry | false
    // Reusable integer-indexed clustering buffers (zero string keys)
    _cStampArr: null,
    _cStampId: 0,
    _cMapStampArr: null,
    _cVisStampArr: null,
    _cBfsStampId: 0,
    _cBfsQueue: [],
    _cBucketRef: null,
    _cBucketKeys: [],

    oreBar: null,
    pixmapMode: false,
    pixmapFailed: false,
    lastMapTier: -1,
    _zoomCheckTimer: 0,
    _mapOpenCheckTimer: 0,
    _minimapCooldown: 0,
    _minimapDirtyTier: -1,

    hasAnySelected: function() {
        return EUI8._hasSelectedOre;
    },
    _syncSelectedOreFlag: function() {
        for (var i = 0; i < EUI8.resList.length; i++) {
            if (EUI8.selectedKeys[EUI8.resList[i].key]) {
                EUI8._hasSelectedOre = true;
                return;
            }
        }
        EUI8._hasSelectedOre = false;
    },
    _syncSelectedPathFlags: function() {
        var c = 0;
        for (var g = 0; g < EUI8.pathCatalog.length; g++) {
            var list = EUI8.pathCatalog[g].entries;
            for (var i = 0; i < list.length; i++) {
                if (EUI8.selectedPaths[list[i].key]) c++;
            }
        }
        EUI8._selectedPathCount = c;
        EUI8._hasSelectedPath = (c > 0);
    },

    // =========================================================
    // Unit-tier Pathfinding State (iOS Rhino safe, no Map/Set)
    // =========================================================
    pathMenuOpen: false,
    pathPanel: null,
    pathCatalog: [],      // array of { group: "Ground"|"Legs"|"Air"|"Naval", entries: [...] }
    pathByKey: {},        // key -> entry
    selectedPaths: {},    // key -> true/false
    activePaths: [],      // array of path result objects (collinearly compressed!)
    pathDirty: false,
    pathDirtyTimer: 0,
    pathRecheckCount: 0,
    pathRecheckTimer: 0,
    pathPollTimer: 0,
    pathPendingNative: false,
    lastPathSig: "",
    pathStatusText: "Tap tiers to compare",
    pathStatusDisplay: "[#cfd8dc]Tap tiers to compare[]",
    pathCatalogBuilt: false,
    _loggedPathErr: false,

    // Map revision & cached fallback A* results (prevents re-running A* when nothing changed)
    _mapRev: 1,
    _fallbackCache: {},       // cacheKey -> { rev, tr }
    _astarJob: null,          // active time-sliced A* job
    _astarQueue: [],          // pending jobs [{ cacheKey, spawnTile, costId, enemyTeam, cores, isNaval, rev }]
    _nativeRecheckLeft: 0,

    // Reusable integer-stamp arrays (zero string allocations, zero GC churn)
    _visitStamp: null,
    _stampId: 0,
    _astarClosed: null,
    _astarG: null,
    _astarParent: null,
    _astarCostCache: null,
    _astarCostStampArr: null,
    _astarStamp: 0,
    _astarHeapIdx: [],
    _astarHeapF: [],

    // Cached native path cost / collision probes (reset on map change)
    _nativeCostMode: null,  // "tiles2d" | "tiles1d" | "pack" | "manual"
    _nativeTilesRef: null,
    _costFnCache: {},
    _legsSolidFn: null,
    _legsSolidChecked: false,

    // Cached flyer spawn Floatc2 callback + live wave-spawn calibration + diagnostics
    _flyerPoints: null,
    _flyerCons: null,
    _flyerConsKind: "none",
    _flyerConsFailed: false,
    _flyerDiagLogged: false,
    _flyerLastSrc: "proj",
    _liveAirSpawns: [],       // [{ wx, wy, count, unitName }]
    _liveAirByUnit: {},       // unitName -> [{ wx, wy, count }]
    _lastWaveTime: -99999,
    _lastWaveNum: -1,

    // Single-pass Air target scan & near-factory helper state
    _airQueryFlags: null,
    _airQueryTeam: null,
    _airScanResults: null,
    _airScanCons: null,
    _nearFacX: 0,
    _nearFacY: 0,
    _nearFacTeam: null,
    _nearFacHit: false,
    _nearFacCons: null,

    setPathStatus: function(txt) {
        if (EUI8.pathStatusText !== txt) {
            EUI8.pathStatusText = txt;
            EUI8.pathStatusDisplay = "[#cfd8dc]" + txt + "[]";
        }
    },

    getPathfinderClass: function() {
        try {
            if (typeof Pathfinder !== "undefined" && Pathfinder != null) return Pathfinder;
        } catch (e) {}
        try {
            return Packages.mindustry.ai.Pathfinder;
        } catch (e) {}
        return null;
    },

    getEntityCollisionsClass: function() {
        try {
            if (typeof EntityCollisions !== "undefined" && EntityCollisions != null) return EntityCollisions;
        } catch (e) {}
        try {
            return Packages.mindustry.entities.EntityCollisions;
        } catch (e) {}
        return null;
    },

    getEventType: function(name) {
        try {
            var ev = null;
            if (name === "TileChangeEvent" && typeof TileChangeEvent !== "undefined") ev = TileChangeEvent;
            else if (name === "BlockBuildEndEvent" && typeof BlockBuildEndEvent !== "undefined") ev = BlockBuildEndEvent;
            else if (name === "BlockDestroyEvent" && typeof BlockDestroyEvent !== "undefined") ev = BlockDestroyEvent;
            else if (name === "WaveEvent" && typeof WaveEvent !== "undefined") ev = WaveEvent;
            else if (name === "UnitSpawnEvent" && typeof UnitSpawnEvent !== "undefined") ev = UnitSpawnEvent;
            if (ev != null) return ev;
        } catch (e) {}
        try {
            return Packages.mindustry.game.EventType[name];
        } catch (e) {}
        return null;
    },

    getCoreBlockClass: function() {
        try {
            if (typeof CoreBlock !== "undefined" && CoreBlock != null) return CoreBlock;
        } catch (e) {}
        try {
            return Packages.mindustry.world.blocks.storage.CoreBlock;
        } catch (e) {}
        return null;
    },

    findUnitType: function(unitName) {
        try {
            if (Vars.content != null && typeof Vars.content.unit === "function") {
                var u1 = Vars.content.unit(unitName);
                if (u1 != null) return u1;
            }
        } catch (e) {}
        try {
            if (Vars.content != null && typeof ContentType !== "undefined") {
                var u2 = Vars.content.getByName(ContentType.unit, unitName);
                if (u2 != null) return u2;
            }
        } catch (e) {}
        try {
            if (Vars.content != null && Vars.content.units != null) {
                var all = Vars.content.units();
                for (var i = 0; i < all.size; i++) {
                    var u3 = all.get(i);
                    if (u3 != null && String(u3.name) === unitName) return u3;
                }
            }
        } catch (e) {}
        return null;
    },

    getWaveEnemyTeam: function() {
        var pTeam = Team.sharded;
        try {
            if (Vars.player != null && Vars.player.team() != null) pTeam = Vars.player.team();
        } catch (e) {}
        try {
            if (Vars.state != null && Vars.state.rules != null && Vars.state.rules.waveTeam != null) {
                var wt = Vars.state.rules.waveTeam;
                if (!EUI8.sameTeam(wt, pTeam)) return wt;
            }
        } catch (e) {}
        return EUI8.sameTeam(pTeam, Team.crux) ? Team.sharded : Team.crux;
    },

    detectIsErekir: function() {
        try {
            if (Vars.state != null && Vars.state.rules != null && Vars.state.rules.planet != null) {
                if (String(Vars.state.rules.planet.name) === "erekir") return true;
            }
        } catch (e) {}
        try {
            if (Vars.state != null && Vars.state.rules != null && Vars.state.rules.spawns != null) {
                var spawns = Vars.state.rules.spawns;
                var erekirNames = {
                    "stell": true, "locus": true, "precept": true, "vanquish": true, "conquer": true,
                    "merui": true, "cleroi": true, "anthicus": true, "tecta": true, "collaris": true,
                    "elude": true, "avert": true, "obviate": true, "quell": true, "disrupt": true
                };
                var eCnt = 0, sCnt = 0;
                for (var i = 0; i < spawns.size; i++) {
                    var sg = spawns.get(i);
                    if (sg != null && sg.type != null) {
                        var nm = String(sg.type.name);
                        if (erekirNames[nm]) eCnt++;
                        else sCnt++;
                    }
                }
                if (eCnt > 0 && sCnt === 0) return true;
            }
        } catch (e) {}
        return false;
    },

    getPathCostId: function(ut) {
        var PF = EUI8.getPathfinderClass();
        var cGround = (PF != null && typeof PF.costGround === "number") ? PF.costGround : 0;
        var cLegs   = (PF != null && typeof PF.costLegs === "number") ? PF.costLegs : 1;
        var cNaval  = (PF != null && typeof PF.costNaval === "number") ? PF.costNaval : 2;
        var cHover  = (PF != null && typeof PF.costHover === "number") ? PF.costHover : -1;

        var maxCostTypes = 3;
        try {
            if (PF != null && PF.costTypes != null && typeof PF.costTypes.size === "number") {
                maxCostTypes = PF.costTypes.size;
            }
        } catch (e) {}

        if (ut == null) return cGround;

        // 1. Prefer the exact PathCost object / flowfieldPathType set by Mindustry v8 itself
        try {
            if (PF != null && PF.costTypes != null && ut.pathCost != null) {
                var pcIdx = PF.costTypes.indexOf(ut.pathCost);
                if (pcIdx >= 0 && pcIdx < maxCostTypes) return pcIdx;
            }
        } catch (e) {}
        try {
            var fpt = ut.flowfieldPathType;
            if (typeof fpt === "number" && fpt >= 0 && fpt < maxCostTypes) return fpt;
        } catch (e) {}

        // 2. Fallback to unit locomotion flags
        try {
            if (ut.naval === true && cNaval < maxCostTypes) return cNaval;
        } catch (e) {}
        try {
            if (ut.allowLegStep === true && cLegs < maxCostTypes) return cLegs;
        } catch (e) {}
        try {
            if (cHover >= 0 && cHover < maxCostTypes && ut.hovering === true) return cHover;
        } catch (e) {}
        return cGround;
    },

    getCostLabel: function(ut, isAir) {
        if (isAir) return "air";
        var PF = EUI8.getPathfinderClass();
        var cLegs = (PF != null && typeof PF.costLegs === "number") ? PF.costLegs : 1;
        var cNaval = (PF != null && typeof PF.costNaval === "number") ? PF.costNaval : 2;
        var cHover = (PF != null && typeof PF.costHover === "number") ? PF.costHover : -1;
        var cid = EUI8.getPathCostId(ut);
        if (cid === cNaval) return "naval";
        if (cid === cLegs) return "legs";
        if (cHover >= 0 && cid === cHover) return "hover";
        return "ground";
    },

    buildPathCatalog: function() {
        EUI8.pathCatalog = [];
        EUI8.pathByKey = {};
        EUI8._initColors();
        var isErekir = EUI8.detectIsErekir();

        var defs = isErekir ? [
            {
                group: "Ground",
                units: ["stell", "locus", "precept", "vanquish", "conquer"],
                colors: [[1.0, 0.70, 0.28], [1.0, 0.50, 0.16], [1.0, 0.32, 0.24], [0.95, 0.14, 0.32], [1.0, 0.20, 0.62]]
            },
            {
                group: "Legs",
                units: ["merui", "cleroi", "anthicus", "tecta", "collaris"],
                colors: [[0.84, 0.61, 1.0], [0.68, 0.36, 1.0], [0.78, 0.20, 0.92], [0.96, 0.45, 0.72], [0.99, 0.44, 0.52]]
            },
            {
                group: "Air",
                units: ["elude", "avert", "obviate", "quell", "disrupt"],
                colors: [[1.0, 0.94, 0.54], [0.98, 0.80, 0.08], [0.64, 0.90, 0.21], [0.29, 0.87, 0.50], [0.18, 0.83, 0.75]]
            }
        ] : [
            {
                group: "Ground",
                units: ["dagger", "mace", "fortress", "scepter", "reign"],
                colors: [[1.0, 0.70, 0.28], [1.0, 0.50, 0.16], [1.0, 0.32, 0.24], [0.95, 0.14, 0.32], [1.0, 0.20, 0.62]]
            },
            {
                group: "Legs",
                units: ["crawler", "atrax", "spiroct", "arkyid", "toxopid"],
                colors: [[0.84, 0.61, 1.0], [0.68, 0.36, 1.0], [0.78, 0.20, 0.92], [0.96, 0.45, 0.72], [0.99, 0.44, 0.52]]
            },
            {
                group: "Air",
                units: ["flare", "horizon", "zenith", "antumbra", "eclipse"],
                colors: [[1.0, 0.94, 0.54], [0.98, 0.80, 0.08], [0.64, 0.90, 0.21], [0.29, 0.87, 0.50], [0.18, 0.83, 0.75]]
            },
            {
                group: "Naval",
                units: ["risso", "minke", "bryde", "sei", "omura"],
                colors: [[0.49, 0.98, 1.0], [0.22, 0.88, 0.92], [0.55, 0.95, 0.78], [0.78, 0.65, 1.0], [0.95, 0.48, 0.98]]
            }
        ];

        for (var g = 0; g < defs.length; g++) {
            var gd = defs[g];
            var entries = [];
            for (var i = 0; i < gd.units.length; i++) {
                var ut = EUI8.findUnitType(gd.units[i]);
                if (ut == null) continue;
                var rgb = gd.colors[i];
                var isAir = false;
                try { isAir = (ut.flying === true); } catch (e) {}
                var key = "P:" + gd.group + ":T" + (i + 1) + ":" + String(ut.name);
                var entry = {
                    key: key,
                    group: gd.group,
                    tier: i + 1,
                    unit: ut,
                    isAir: isAir,
                    costId: EUI8.getPathCostId(ut),
                    costLabel: EUI8.getCostLabel(ut, isAir),
                    color: new Color(rgb[0], rgb[1], rgb[2], 1.0),
                    rgba: EUI8.rgbaFromRGB(rgb[0], rgb[1], rgb[2], 1.0),
                    rgb: rgb
                };
                entries.push(entry);
                EUI8.pathByKey[key] = entry;
            }
            if (entries.length > 0) {
                EUI8.pathCatalog.push({ group: gd.group, entries: entries });
            }
        }
        EUI8.pathCatalogBuilt = true;
    },

    hasAnyPathSelected: function() {
        return EUI8._hasSelectedPath;
    },

    countSelectedPaths: function() {
        return EUI8._selectedPathCount;
    },

    // Reusable Cons callbacks & scratch fields (ZERO dynamic Java Proxy allocation per frame!)
    _coreBuildList: null,
    _coreEnemyTeam: null,
    _coreCls: null,
    _coreBuildCons: null,

    _flagTarget: null,
    _flagBestD2: 1e30,
    _flagWX: 0,
    _flagWY: 0,
    _flagEnemyTeam: null,
    _flagValue: null,
    _flagBuildCons: null,

    _powerGraphs: null,
    _powerTeam: null,
    _powerNetTotal: 0,
    _powerStored: 0,
    _powerCap: 0,
    _powerBuildCons: null,

    _drawBounds: null,
    _drawShowProg: false,
    _drawShowEff: false,
    _drawBuildCons: null,
    _drawUnitCons: null,

    _initCallbacks: function() {
        if (EUI8._powerGraphs == null) {
            EUI8._powerGraphs = new ObjectSet();
        }
        if (EUI8._coreBuildCons == null) {
            EUI8._coreBuildCons = cons(function(b) {
                if (b == null || b.block == null) return;
                var et = EUI8._coreEnemyTeam;
                if (EUI8.sameTeam(b.team, et) || EUI8.sameTeam(b.team, Team.derelict)) return;
                var cc = EUI8._coreCls;
                if (cc != null && b.block instanceof cc) {
                    EUI8._coreBuildList.push(b);
                } else if (String(b.block.name).indexOf("core-") === 0) {
                    EUI8._coreBuildList.push(b);
                }
            });
        }
        if (EUI8._airScanCons == null) {
            EUI8._airScanCons = cons(function(b) {
                if (b == null || b.block == null || b.block.flags == null) return;
                var et = EUI8._airQueryTeam;
                if (EUI8.sameTeam(b.team, et) || EUI8.sameTeam(b.team, Team.derelict)) return;
                var bFlags = b.block.flags;
                var qFlags = EUI8._airQueryFlags;
                var mask = 0;
                for (var fi = 0; fi < qFlags.length; fi++) {
                    if (bFlags.contains(qFlags[fi])) {
                        mask |= (1 << fi);
                    }
                }
                if (mask === 0) return;
                EUI8._airScanResults.push({
                    x: b.x,
                    y: b.y,
                    tx: b.tileX(),
                    ty: b.tileY(),
                    name: b.block != null ? String(b.block.localizedName) : "target",
                    key: EUI8.getBuildKey(b),
                    mask: mask
                });
            });
        }
        if (EUI8._nearFacCons == null) {
            EUI8._nearFacCons = cons(function(b) {
                if (EUI8._nearFacHit || b == null || b.block == null) return;
                if (!EUI8.sameTeam(b.team, EUI8._nearFacTeam)) return;
                var blk = b.block;
                var isFac = (blk instanceof UnitFactory) || (blk instanceof Reconstructor);
                if (!isFac) {
                    try {
                        var nm = String(blk.name);
                        if (nm.indexOf("assembler") >= 0 || nm.indexOf("factory") >= 0) isFac = true;
                    } catch (en) {}
                }
                if (!isFac) return;
                var dx = b.x - EUI8._nearFacX;
                var dy = b.y - EUI8._nearFacY;
                var r = (blk.size * Vars.tilesize) * 0.5 + Vars.tilesize * 8.0;
                if (dx * dx + dy * dy <= r * r) {
                    EUI8._nearFacHit = true;
                }
            });
        }
        if (EUI8._powerBuildCons == null) {
            EUI8._powerBuildCons = cons(function(b) {
                if (b == null || !EUI8.sameTeam(b.team, EUI8._powerTeam) || b.power == null || b.power.graph == null) return;
                var g = b.power.graph;
                if (EUI8._powerGraphs.add(g)) {
                    var bal = EUI8.readNum(g, "getPowerBalance");
                    if (!isNaN(bal)) {
                        EUI8._powerNetTotal += bal * 60;
                    } else {
                        var pVal = EUI8.readNum(g, "getLastPowerProduced");
                        var cVal = EUI8.readNum(g, "getLastPowerNeeded");
                        if (!isNaN(pVal)) EUI8._powerNetTotal += pVal * 60;
                        if (!isNaN(cVal)) EUI8._powerNetTotal -= cVal * 60;
                    }
                    var sVal = EUI8.readNum(g, "getLastPowerStored");
                    var capVal = EUI8.readNum(g, "getLastCapacity");
                    if (!isNaN(sVal) && sVal > 0) EUI8._powerStored += sVal;
                    if (!isNaN(capVal) && capVal > 0) EUI8._powerCap += capVal;
                }
            });
        }
        if (EUI8._drawBuildCons == null) {
            EUI8._drawBuildCons = cons(function(b) {
                if (b == null || b.block == null) return;
                if (!EUI8._drawBounds.contains(b.x, b.y)) return;

                var block = b.block;
                var sizePx = block.size * Vars.tilesize;
                var half = sizePx / 2.0;
                var barW = sizePx - 2.0;
                var barH = 2.4;

                var isCrafter = block instanceof GenericCrafter;
                var isUnitFac = (block instanceof UnitFactory) || (block instanceof Reconstructor);
                var isDrillOrGen = (block instanceof Drill) || (block instanceof PowerGenerator);

                if (EUI8._drawShowProg && (isCrafter || isUnitFac)) {
                    var prog = NaN;
                    if (isUnitFac) {
                        prog = EUI8.readNum(b, "fraction");
                        if (isNaN(prog) || prog < 0) prog = EUI8.readNum(b, "progress");
                    } else {
                        prog = EUI8.readNum(b, "progress");
                    }

                    if (!isNaN(prog) && prog >= 0) {
                        prog = Mathf.clamp(prog, 0, 1);
                        var py = b.y - half + 2.0;
                        Draw.color(Color.black, 0.75);
                        Fill.rect(b.x, py, barW + 1.0, barH + 1.0);
                        if (prog > 0.01) {
                            Draw.color(Pal.techBlue, 0.95);
                            Fill.rect(b.x - barW / 2.0 + (barW * prog) / 2.0, py, barW * prog, barH);
                        }
                    }
                }

                if (EUI8._drawShowEff && (isCrafter || isDrillOrGen || isUnitFac)) {
                    var eff = EUI8.readNum(b, "efficiency");
                    if (isNaN(eff) || eff < 0) eff = 0;
                    var effClamped = Mathf.clamp(eff, 0, 1);
                    var ey = b.y + half - 2.0;

                    Draw.color(Color.black, 0.75);
                    Fill.rect(b.x, ey, barW + 1.0, barH + 1.0);

                    if (effClamped >= 0.9) {
                        Draw.color(Pal.heal, 0.95);
                        Fill.rect(b.x - barW / 2.0 + (barW * effClamped) / 2.0, ey, barW * effClamped, barH);
                    } else if (effClamped >= 0.4) {
                        Draw.color(Pal.accent, 0.95);
                        Fill.rect(b.x - barW / 2.0 + (barW * effClamped) / 2.0, ey, barW * effClamped, barH);
                    } else if (effClamped > 0.05) {
                        Draw.color(Pal.remove, 0.95);
                        Fill.rect(b.x - barW / 2.0 + (barW * effClamped) / 2.0, ey, barW * effClamped, barH);
                    } else {
                        Draw.color(Pal.remove, 0.45);
                        Fill.rect(b.x, ey, barW, barH);
                    }
                }
            });
        }
        if (EUI8._drawUnitCons == null) {
            EUI8._drawUnitCons = cons(function(u) {
                if (u == null || u.dead || u.type == null) return;
                if (!EUI8._drawBounds.contains(u.x, u.y)) return;

                var maxHp = u.maxHealth;
                if (maxHp <= 0) return;

                var hpFrac = Mathf.clamp(u.health / maxHp, 0, 1);
                var hasShield = u.shield > 0.1;

                if (hpFrac >= 0.999 && !hasShield) return;

                var w = Math.max(u.hitSize * 1.4, 12.0);
                var h = 2.2;
                var y = u.y + u.hitSize * 0.8 + 4.0;

                Draw.color(Color.black, 0.7);
                Fill.rect(u.x, y, w + 1.0, h + 1.0);

                if (hpFrac > 0.6) {
                    Draw.color(Pal.heal, 0.95);
                } else if (hpFrac > 0.3) {
                    Draw.color(Pal.accent, 0.95);
                } else {
                    Draw.color(Pal.remove, 0.95);
                }
                Fill.rect(u.x - w / 2.0 + (w * hpFrac) / 2.0, y, w * hpFrac, h);

                if (hasShield) {
                    var shFrac = Mathf.clamp(u.shield / maxHp, 0, 1);
                    Draw.color(Pal.techBlue, 0.9);
                    Fill.rect(u.x - w / 2.0 + (w * shFrac) / 2.0, y + h + 0.8, w * shFrac, 1.4);
                }
            });
        }
    },

    _testFlyerWrapper: function(cand) {
        if (cand == null) return false;
        try {
            var testPts = [];
            EUI8._flyerPoints = testPts;
            Vars.spawner.eachFlyerSpawn(cand);
            EUI8._flyerPoints = null;
            return testPts.length > 0;
        } catch (e) {
            EUI8._flyerPoints = null;
            return false;
        }
    },

    _initFlyerCallback: function() {
        if (EUI8._flyerCons != null || EUI8._flyerConsFailed) return;
        var fn = function(fx, fy) {
            if (EUI8._flyerPoints != null && !isNaN(fx) && !isNaN(fy)) {
                EUI8._flyerPoints.push(Number(fx), Number(fy));
            }
        };
        var hasSpawns = false;
        try {
            hasSpawns = (EUI8.getSpawnTiles().length > 0);
        } catch (es) {}

        var candidates = [];
        try { if (typeof floatc2 === "function") candidates.push(["floatc2()", function() { return floatc2(fn); }]); } catch (e0) {}
        try { if (typeof Packages !== "undefined" && Packages.arc != null && Packages.arc.func != null && Packages.arc.func.Floatc2 != null) candidates.push(["Packages.Floatc2({})", function() { return new Packages.arc.func.Floatc2({ get: fn }); }]); } catch (e1) {}
        try { if (typeof Packages !== "undefined" && Packages.arc != null && Packages.arc.func != null && Packages.arc.func.Floatc2 != null) candidates.push(["Packages.Floatc2(fn)", function() { return new Packages.arc.func.Floatc2(fn); }]); } catch (e2) {}
        try { if (typeof Floatc2 !== "undefined" && Floatc2 != null) candidates.push(["Floatc2({})", function() { return new Floatc2({ get: fn }); }]); } catch (e3) {}
        try { if (typeof Floatc2 !== "undefined" && Floatc2 != null) candidates.push(["Floatc2(fn)", function() { return new Floatc2(fn); }]); } catch (e4) {}
        try { if (typeof JavaAdapter === "function" && typeof Packages !== "undefined" && Packages.arc != null && Packages.arc.func != null && Packages.arc.func.Floatc2 != null) candidates.push(["JavaAdapter(Floatc2)", function() { return new JavaAdapter(Packages.arc.func.Floatc2, { get: fn }); }]); } catch (e5) {}

        var firstBuilt = null;
        var firstKind = "none";
        for (var i = 0; i < candidates.length; i++) {
            var kind = candidates[i][0];
            var cand = null;
            try { cand = candidates[i][1](); } catch (eb) { cand = null; }
            if (cand == null) continue;
            if (firstBuilt == null) {
                firstBuilt = cand;
                firstKind = kind;
            }
            if (hasSpawns && Vars.spawner != null && typeof Vars.spawner.eachFlyerSpawn === "function") {
                if (EUI8._testFlyerWrapper(cand)) {
                    EUI8._flyerCons = cand;
                    EUI8._flyerConsKind = kind;
                    return;
                }
            }
        }
        if (firstBuilt != null && !hasSpawns) {
            EUI8._flyerCons = firstBuilt;
            EUI8._flyerConsKind = firstKind;
            return;
        }
        EUI8._flyerConsFailed = true;
        EUI8._flyerConsKind = "failed";
        try {
            Log.err("[Extended-UI] eachFlyerSpawn Floatc2 binding failed; using sqrt2 fallback.");
        } catch (el) {}
    },

    getSpawnerMargin: function() {
        try {
            if (Vars.spawner != null) {
                var m = Number(EUI8.getField(Vars.spawner, "margin"));
                if (!isNaN(m) && m >= 0 && m <= 600) return m;
            }
        } catch (e) {}
        return 40.0;
    },

    _isNearEnemyFactory: function(wx, wy, enemyTeam) {
        try {
            EUI8._initCallbacks();
            EUI8._nearFacX = wx;
            EUI8._nearFacY = wy;
            EUI8._nearFacTeam = enemyTeam;
            EUI8._nearFacHit = false;
            Groups.build.each(EUI8._nearFacCons);
            return EUI8._nearFacHit;
        } catch (e) {}
        return false;
    },

    _recordIntoSpawnList: function(list, wx, wy, unitName, clusterDistPx) {
        var d2Max = clusterDistPx * clusterDistPx;
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            var dx = c.wx - wx;
            var dy = c.wy - wy;
            if (dx * dx + dy * dy <= d2Max) {
                var n = c.count + 1;
                c.wx = (c.wx * c.count + wx) / n;
                c.wy = (c.wy * c.count + wy) / n;
                c.count = n;
                return false;
            }
        }
        if (list.length >= 12) return false;
        list.push({ wx: wx, wy: wy, count: 1, unitName: unitName });
        return true;
    },

    recordLiveAirSpawn: function(u) {
        try {
            if (u == null || u.type == null || !Vars.state.isGame() || Vars.world == null) return;
            if (u.type.flying !== true) return;
            var enemyTeam = EUI8.getWaveEnemyTeam();
            if (!EUI8.sameTeam(u.team, enemyTeam)) return;

            var ts = Vars.tilesize;
            var unitW = Vars.world.width() * ts;
            var unitH = Vars.world.height() * ts;
            var ux = Number(u.x);
            var uy = Number(u.y);
            if (isNaN(ux) || isNaN(uy)) return;

            var inWaveWindow = (Time.globalTime - EUI8._lastWaveTime) <= 420;
            var nearEdge = (ux <= ts * 8 || uy <= ts * 8 || ux >= unitW - ts * 8 || uy >= unitH - ts * 8);
            if (!inWaveWindow && !nearEdge) return;
            if (EUI8._liveAirSpawns.length >= 12) return;
            if (!nearEdge && EUI8._isNearEnemyFactory(ux, uy, enemyTeam)) return;

            var uName = String(u.type.name);
            var clusterPx = ts * 16.0;
            var addedAll = EUI8._recordIntoSpawnList(EUI8._liveAirSpawns, ux, uy, uName, clusterPx);
            if (!EUI8._liveAirByUnit[uName]) EUI8._liveAirByUnit[uName] = [];
            var addedUnit = EUI8._recordIntoSpawnList(EUI8._liveAirByUnit[uName], ux, uy, uName, clusterPx);

            if (addedAll || addedUnit) {
                try {
                    Log.info("[Extended-UI] Recorded live air spawn for " + uName + " at tile (" + Math.round(ux / ts) + ", " + Math.round(uy / ts) + ")");
                } catch (el) {}
                EUI8.markPathsDirty();
            }
        } catch (e) {}
    },

    getOpposingCores: function(enemyTeam) {
        var cores = [];
        try {
            EUI8._initCallbacks();
            EUI8._coreBuildList = cores;
            EUI8._coreEnemyTeam = enemyTeam;
            EUI8._coreCls = EUI8.getCoreBlockClass();
            Groups.build.each(EUI8._coreBuildCons);
            EUI8._coreBuildList = null;
        } catch (e) {}
        return cores;
    },

    findClosestCore: function(sx, sy, cores) {
        var bestCore = null;
        var bestD2 = 1e30;
        for (var c = 0; c < cores.length; c++) {
            var cb = cores[c];
            var dx = cb.x - sx;
            var dy = cb.y - sy;
            var d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
                bestD2 = d2;
                bestCore = cb;
            }
        }
        return bestCore;
    },

    // Single-pass scan of Groups.build for all targetFlags used by the selected Air units
    _collectAirTargets: function(selectedAirEntries, enemyTeam) {
        var flagList = [];
        var flagBitByEntry = [];
        var findFlagIndex = function(f) {
            for (var k = 0; k < flagList.length; k++) {
                if (flagList[k] == f) return k;
            }
            if (flagList.length >= 30) return -1;
            flagList.push(f);
            return flagList.length - 1;
        };

        for (var i = 0; i < selectedAirEntries.length; i++) {
            var ut = selectedAirEntries[i].unit;
            var bits = [];
            try {
                var flags = ut.targetFlags;
                if (flags != null && flags.length > 0) {
                    for (var fi = 0; fi < flags.length; fi++) {
                        var flag = flags[fi];
                        if (flag == null) break;
                        var fIdx = findFlagIndex(flag);
                        if (fIdx >= 0) bits.push(1 << fIdx);
                    }
                }
            } catch (e) {}
            flagBitByEntry.push(bits);
        }

        var scanned = [];
        if (flagList.length > 0) {
            try {
                EUI8._initCallbacks();
                EUI8._airQueryFlags = flagList;
                EUI8._airQueryTeam = enemyTeam;
                EUI8._airScanResults = scanned;
                Groups.build.each(EUI8._airScanCons);
                EUI8._airScanResults = null;
                EUI8._airQueryFlags = null;
            } catch (es) {
                EUI8._airScanResults = null;
                EUI8._airQueryFlags = null;
            }
        }
        return { targets: scanned, flagBits: flagBitByEntry };
    },

    // Pure-JS multi-hop FlyingAI simulation using pre-collected targets (Spawn -> targetFlags -> Core)
    traceAirPath: function(ast, ut, flagBits, candidates, cores) {
        var pts = [ast.mapX, ast.mapY];
        var midPts = [];
        var destroyed = {};
        var curX = ast.wx;
        var curY = ast.wy;
        var lastX = ast.mapX;
        var lastY = ast.mapY;
        var firstTargetName = "";
        var totalFlagTargets = 0;
        var truncated = false;
        var reachedCore = false;
        var minHopTiles2 = 2.5 * 2.5;
        var maxMidWaypoints = 12;
        var maxSimDestroy = 45;

        var uRange = 0;
        try {
            if (typeof ut.range === "number" && !isNaN(ut.range) && ut.range > 0) {
                uRange = ut.range;
            }
        } catch (er) {}

        if (flagBits != null && flagBits.length > 0 && candidates != null && candidates.length > 0) {
            for (var step = 0; step < maxSimDestroy; step++) {
                // FlyingAI attacks Core first if already within weapon range
                var nearCore = EUI8.findClosestCore(curX, curY, cores);
                if (nearCore != null && uRange > 0) {
                    var cdx = nearCore.x - curX;
                    var cdy = nearCore.y - curY;
                    if (cdx * cdx + cdy * cdy <= uRange * uRange) {
                        var ctx = nearCore.tileX();
                        var cty = nearCore.tileY();
                        if (ctx !== lastX || cty !== lastY) pts.push(ctx, cty);
                        if (firstTargetName.length === 0) firstTargetName = "Core";
                        reachedCore = true;
                        break;
                    }
                }

                var chosen = null;
                for (var bi = 0; bi < flagBits.length; bi++) {
                    var bit = flagBits[bi];
                    var bestD2 = 1e30;
                    for (var ci = 0; ci < candidates.length; ci++) {
                        var cand = candidates[ci];
                        if ((cand.mask & bit) === 0) continue;
                        if (cand.key >= 0 && destroyed[cand.key]) continue;
                        var dx = cand.x - curX;
                        var dy = cand.y - curY;
                        var d2 = dx * dx + dy * dy;
                        if (d2 < bestD2) {
                            bestD2 = d2;
                            chosen = cand;
                        }
                    }
                    if (chosen != null) break;
                }

                if (chosen == null) break;
                if (chosen.key >= 0) {
                    if (destroyed[chosen.key]) break;
                    destroyed[chosen.key] = true;
                } else {
                    break;
                }

                curX = chosen.x;
                curY = chosen.y;
                totalFlagTargets++;
                if (firstTargetName.length === 0) firstTargetName = chosen.name;

                var hdx = chosen.tx - lastX;
                var hdy = chosen.ty - lastY;
                if (hdx * hdx + hdy * hdy >= minHopTiles2) {
                    if (midPts.length < maxMidWaypoints) {
                        pts.push(chosen.tx, chosen.ty);
                        midPts.push({ x: chosen.tx, y: chosen.ty, name: chosen.name });
                        lastX = chosen.tx;
                        lastY = chosen.ty;
                    } else {
                        truncated = true;
                    }
                }
            }
        }

        var finalCore = EUI8.findClosestCore(curX, curY, cores);
        var finalX = lastX;
        var finalY = lastY;
        var targetName = firstTargetName.length > 0 ? firstTargetName : "Core";
        if (finalCore != null) {
            finalX = finalCore.tileX();
            finalY = finalCore.tileY();
            if (!reachedCore) {
                if (finalX !== lastX || finalY !== lastY || pts.length < 4) pts.push(finalX, finalY);
                reachedCore = true;
            }
            if (firstTargetName.length === 0) {
                targetName = finalCore.block != null ? String(finalCore.block.localizedName) : "Core";
            }
        }

        if (pts.length < 4) return null;
        return {
            pts: pts,
            midPts: midPts,
            targetX: finalX,
            targetY: finalY,
            targetName: targetName,
            hopCount: midPts.length,
            totalFlagTargets: totalFlagTargets,
            truncated: truncated,
            reachedCore: reachedCore
        };
    },

    getSpawnTiles: function() {
        var out = [];
        try {
            if (Vars.spawner != null && typeof Vars.spawner.getSpawns === "function") {
                var seq = Vars.spawner.getSpawns();
                if (seq != null) {
                    for (var i = 0; i < seq.size; i++) {
                        var t = seq.get(i);
                        if (t != null) out.push(t);
                    }
                }
            }
        } catch (e) {}
        return out;
    },

    // Priority: live UnitSpawnEvent > native eachFlyerSpawn > rule SpawnGroup > sqrt2 projection
    getAirSpawns: function(unitType, groundSpawns) {
        var out = [];
        var w = Vars.world.width();
        var h = Vars.world.height();
        var ts = Vars.tilesize;
        var unitW = w * ts;
        var unitH = h * ts;
        var margin = EUI8.getSpawnerMargin();
        var diagInfo = [];

        var pushUnique = function(wx, wy, source) {
            var rawTx = wx / ts;
            var rawTy = wy / ts;
            var mapX = Mathf.clamp(Math.round(rawTx), 0, w - 1);
            var mapY = Mathf.clamp(Math.round(rawTy), 0, h - 1);
            for (var i = 0; i < out.length; i++) {
                var dx = out[i].mapX - mapX;
                var dy = out[i].mapY - mapY;
                if (dx * dx + dy * dy <= 9) return;
            }
            out.push({ wx: wx, wy: wy, tx: rawTx, ty: rawTy, mapX: mapX, mapY: mapY, source: source });
        };

        var projectFromCenter = function(wx, wy) {
            var cx = unitW * 0.5;
            var cy = unitH * 0.5;
            var dx = wx - cx;
            var dy = wy - cy;
            var len = Math.sqrt(dx * dx + dy * dy);
            if (len < 0.001) return { wx: cx, wy: unitH + margin };
            // Exact Mathf.sqrt2 (1.41421356) matching Mindustry WaveSpawner.eachFlyerSpawn()
            var trns = Math.max(unitW, unitH) * 1.41421356;
            var sx = Mathf.clamp(cx + (dx / len) * trns, -margin, unitW + margin);
            var sy = Mathf.clamp(cy + (dy / len) * trns, -margin, unitH + margin);
            return { wx: sx, wy: sy };
        };

        var uName = unitType != null ? String(unitType.name) : "";
        var liveUnit = EUI8._liveAirByUnit[uName];
        if (liveUnit != null && liveUnit.length > 0) {
            for (var lu = 0; lu < liveUnit.length; lu++) pushUnique(liveUnit[lu].wx, liveUnit[lu].wy, "live");
        } else if (EUI8._liveAirSpawns.length > 0) {
            for (var la = 0; la < EUI8._liveAirSpawns.length; la++) pushUnique(EUI8._liveAirSpawns[la].wx, EUI8._liveAirSpawns[la].wy, "live");
        }

        if (out.length === 0) {
            try {
                if (Vars.spawner != null && typeof Vars.spawner.eachFlyerSpawn === "function") {
                    EUI8._initFlyerCallback();
                    if (EUI8._flyerCons != null) {
                        var pts = [];
                        EUI8._flyerPoints = pts;
                        Vars.spawner.eachFlyerSpawn(EUI8._flyerCons);
                        EUI8._flyerPoints = null;
                        for (var pi = 0; pi < pts.length; pi += 2) {
                            pushUnique(pts[pi], pts[pi + 1], "native");
                        }
                    }
                }
            } catch (e) {
                EUI8._flyerPoints = null;
                diagInfo.push("eachFlyerSpawnErr=" + e);
            }
        }

        var ruleHits = [];
        try {
            if (Vars.state != null && Vars.state.rules != null && Vars.state.rules.spawns != null) {
                var ruleSpawns = Vars.state.rules.spawns;
                var matchedSpecific = false;
                for (var ri = 0; ri < ruleSpawns.size; ri++) {
                    var sg = ruleSpawns.get(ri);
                    if (sg == null || sg.type == null) continue;
                    var sgFlying = false;
                    try { sgFlying = (sg.type.flying === true); } catch (ef) {}
                    if (!sgFlying) continue;
                    var packed = sg.spawn;
                    if (typeof packed !== "number" || packed === -1) continue;
                    var gx = packed >> 16;
                    var gy = (packed << 16) >> 16;
                    if (gx < 0 || gy < 0 || gx >= w || gy >= h) continue;
                    ruleHits.push(String(sg.type.name) + "@(" + gx + "," + gy + ")");
                    if (EUI8.sameContent(sg.type, unitType)) {
                        var pSpec = projectFromCenter(gx * ts, gy * ts);
                        pushUnique(pSpec.wx, pSpec.wy, "rule");
                        matchedSpecific = true;
                    }
                }
                if (!matchedSpecific && out.length === 0 && ruleHits.length > 0) {
                    for (var ri2 = 0; ri2 < ruleSpawns.size; ri2++) {
                        var sg2 = ruleSpawns.get(ri2);
                        if (sg2 == null || sg2.type == null) continue;
                        var sgFlying2 = false;
                        try { sgFlying2 = (sg2.type.flying === true); } catch (ef2) {}
                        if (!sgFlying2) continue;
                        var packed2 = sg2.spawn;
                        if (typeof packed2 !== "number" || packed2 === -1) continue;
                        var gx2 = packed2 >> 16;
                        var gy2 = (packed2 << 16) >> 16;
                        if (gx2 < 0 || gy2 < 0 || gx2 >= w || gy2 >= h) continue;
                        var pSpec2 = projectFromCenter(gx2 * ts, gy2 * ts);
                        pushUnique(pSpec2.wx, pSpec2.wy, "rule");
                    }
                }
            }
        } catch (e2) {}

        if (out.length === 0) {
            for (var gi = 0; gi < groundSpawns.length; gi++) {
                var gt = groundSpawns[gi];
                if (gt == null) continue;
                var proj = projectFromCenter(gt.worldx(), gt.worldy());
                pushUnique(proj.wx, proj.wy, "proj");
            }
        }

        EUI8._flyerLastSrc = out.length > 0 ? out[0].source : "none";

        if (!EUI8._flyerDiagLogged) {
            EUI8._flyerDiagLogged = true;
            try {
                var gsTxt = [];
                for (var gsi = 0; gsi < groundSpawns.length && gsi < 6; gsi++) {
                    gsTxt.push("(" + groundSpawns[gsi].x + "," + groundSpawns[gsi].y + ")");
                }
                var fsTxt = [];
                for (var fsi = 0; fsi < out.length && fsi < 6; fsi++) {
                    fsTxt.push(out[fsi].source + ":(" + Math.round(out[fsi].tx) + "," + Math.round(out[fsi].ty) + ")");
                }
                Log.info(
                    "[Extended-UI] AirSpawn map=" + w + "x" + h +
                    " margin=" + margin +
                    " floatc2=" + EUI8._flyerConsKind +
                    " gSpawns=[" + gsTxt.join(",") + "]" +
                    " rules=[" + ruleHits.slice(0, 6).join(",") + "]" +
                    " out=[" + fsTxt.join(",") + "]" +
                    (diagInfo.length > 0 ? " " + diagInfo.join(" ") : "")
                );
            } catch (el) {}
        }

        return out;
    },

    findNearbyLiquidTile: function(originTile, maxRadius) {
        var w = Vars.world.width();
        var h = Vars.world.height();
        var ox = originTile.x;
        var oy = originTile.y;
        var best = null;
        var bestD2 = 1e30;
        for (var dx = -maxRadius; dx <= maxRadius; dx++) {
            for (var dy = -maxRadius; dy <= maxRadius; dy++) {
                var tx = ox + dx;
                var ty = oy + dy;
                if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
                var t = Vars.world.tile(tx, ty);
                if (t == null || t.floor() == null || !t.floor().isLiquid) continue;
                var d2 = dx * dx + dy * dy;
                if (d2 < bestD2) {
                    bestD2 = d2;
                    best = t;
                }
            }
        }
        return best;
    },

    // Collapse collinear straight segments so rendering on world/minimap uses ~10x fewer line calls
    compressPath: function(pts) {
        var len = pts.length;
        if (len <= 6) return pts;
        var out = [pts[0], pts[1]];
        var prevDx = pts[2] - pts[0];
        var prevDy = pts[3] - pts[1];
        for (var i = 4; i < len; i += 2) {
            var dx = pts[i] - pts[i - 2];
            var dy = pts[i + 1] - pts[i - 1];
            if (dx !== prevDx || dy !== prevDy) {
                out.push(pts[i - 2], pts[i - 1]);
                prevDx = dx;
                prevDy = dy;
            }
        }
        out.push(pts[len - 2], pts[len - 1]);
        return out;
    },

    // Zero-string-allocation integer stamp array for path cycle checks
    _getStamp: function(totalSize) {
        if (EUI8._visitStamp == null || EUI8._visitStamp.length !== totalSize) {
            EUI8._visitStamp = new Array(totalSize);
            for (var i = 0; i < totalSize; i++) EUI8._visitStamp[i] = 0;
            EUI8._stampId = 1;
            return 1;
        }
        EUI8._stampId++;
        if (EUI8._stampId > 1000000000) {
            for (var j = 0; j < totalSize; j++) EUI8._visitStamp[j] = 0;
            EUI8._stampId = 1;
        }
        return EUI8._stampId;
    },

    // Reusable A* buffers + per-job tile cost cache (zero object churn on iOS RoboVM)
    _ensureAstarBuffers: function(totalSize) {
        if (EUI8._astarClosed == null || EUI8._astarClosed.length !== totalSize) {
            EUI8._astarClosed = new Array(totalSize);
            EUI8._astarG = new Array(totalSize);
            EUI8._astarParent = new Array(totalSize);
            EUI8._astarCostCache = new Array(totalSize);
            EUI8._astarCostStampArr = new Array(totalSize);
            for (var i = 0; i < totalSize; i++) {
                EUI8._astarClosed[i] = 0;
                EUI8._astarG[i] = 0;
                EUI8._astarParent[i] = -1;
                EUI8._astarCostCache[i] = 0;
                EUI8._astarCostStampArr[i] = 0;
            }
            EUI8._astarStamp = 1;
            return 1;
        }
        EUI8._astarStamp++;
        if (EUI8._astarStamp > 1000000000) {
            for (var j = 0; j < totalSize; j++) {
                EUI8._astarClosed[j] = 0;
                EUI8._astarG[j] = 0;
                EUI8._astarCostStampArr[j] = 0;
            }
            EUI8._astarStamp = 1;
        }
        return EUI8._astarStamp;
    },

    // Probe Mindustry's native read-only PathCost function & tile table once per map
    _prepareNativeCost: function(costId, w, h) {
        var PF = EUI8.getPathfinderClass();
        if (PF == null || Vars.pathfinder == null) {
            EUI8._nativeCostMode = "manual";
            return null;
        }
        if (EUI8._nativeCostMode === "manual") return null;

        var costFn = EUI8._costFnCache[String(costId)];
        if (costFn === false) return null;
        if (costFn === undefined) {
            try {
                if (PF.costTypes != null && costId >= 0 && costId < PF.costTypes.size) {
                    costFn = PF.costTypes.get(costId);
                    EUI8._costFnCache[String(costId)] = costFn != null ? costFn : false;
                } else {
                    EUI8._costFnCache[String(costId)] = false;
                    return null;
                }
            } catch (e) {
                EUI8._costFnCache[String(costId)] = false;
                return null;
            }
            if (!costFn) return null;
        }

        if (EUI8._nativeCostMode == null) {
            try {
                var tilesArr = EUI8.getField(Vars.pathfinder, "tiles");
                if (tilesArr != null && typeof tilesArr.length === "number") {
                    if (tilesArr.length === w * h) {
                        if (typeof tilesArr[0] === "number") {
                            EUI8._nativeTilesRef = tilesArr;
                            EUI8._nativeCostMode = "tiles1d";
                        }
                    } else if (tilesArr.length === w && tilesArr[0] != null && tilesArr[0].length === h) {
                        EUI8._nativeTilesRef = tilesArr;
                        EUI8._nativeCostMode = "tiles2d";
                    }
                }
            } catch (et) {}

            if (EUI8._nativeCostMode == null) {
                try {
                    if (typeof Vars.pathfinder.packTile === "function") {
                        var sampleTile = Vars.world.tile(0, 0);
                        if (sampleTile != null) {
                            var testPack = Vars.pathfinder.packTile(sampleTile);
                            if (typeof testPack === "number") {
                                EUI8._nativeCostMode = "pack";
                            }
                        }
                    }
                } catch (ep) {}
            }

            if (EUI8._nativeCostMode == null) {
                EUI8._nativeCostMode = "manual";
                return null;
            }
        }
        return costFn;
    },

    _checkLegsSolid: function(nx, ny) {
        if (!EUI8._legsSolidChecked) {
            EUI8._legsSolidChecked = true;
            try {
                var EC = EUI8.getEntityCollisionsClass();
                if (EC != null && typeof EC.legsSolid === "function") {
                    EC.legsSolid(nx, ny);
                    EUI8._legsSolidFn = EC;
                }
            } catch (e) {
                EUI8._legsSolidFn = null;
            }
        }
        if (EUI8._legsSolidFn != null) {
            try {
                return !!EUI8._legsSolidFn.legsSolid(nx, ny);
            } catch (e2) {
                EUI8._legsSolidFn = null;
            }
        }
        return null;
    },

    // Returns step cost for tile (nx, ny), or -1 if impassable
    _getTileStepCost: function(nt, nx, ny, w, costFn, costId, enemyTeamId, enemyTeam, isLegs, isNaval) {
        if (costFn != null && EUI8._nativeCostMode !== "manual") {
            try {
                var packed = 0;
                if (EUI8._nativeCostMode === "tiles1d") {
                    packed = EUI8._nativeTilesRef[ny * w + nx];
                } else if (EUI8._nativeCostMode === "tiles2d") {
                    packed = EUI8._nativeTilesRef[nx][ny];
                } else if (EUI8._nativeCostMode === "pack") {
                    packed = Vars.pathfinder.packTile(nt);
                }
                var c = Number(costFn.getCost(enemyTeamId, packed));
                if (!isNaN(c)) {
                    if (c < 0 || c >= 1000000) return -1;
                    return c < 1 ? 1 : c;
                }
            } catch (e) {
                EUI8._nativeCostMode = "manual";
            }
        }

        var fl = nt.floor();
        var bk = nt.block();

        if (isNaval) {
            if (EUI8.isSolidTerrainBlock(nt)) return -1;
            if (fl == null || !fl.isLiquid) return -1;
            if (nt.build != null && bk != null && bk.solid === true) return -1;
            return fl.isDeep() ? 1 : 2;
        }

        if (isLegs) {
            var ls = EUI8._checkLegsSolid(nx, ny);
            if (ls === true) return -1;
            if (ls === null && EUI8.isSolidTerrainBlock(nt)) return -1;
            var legCost = 1;
            if (fl != null && fl.isDeep()) legCost += 600;
            if (nt.build != null && bk != null && bk.solid === true) legCost += 2;
            return legCost;
        }

        if (EUI8.isSolidTerrainBlock(nt)) return -1;
        if (fl != null && fl.isDeep()) return -1;
        var gCost = 1;
        if (nt.build != null && bk != null && bk.solid === true && !EUI8.sameTeam(nt.build.team, enemyTeam) && !EUI8.sameTeam(nt.build.team, Team.derelict)) {
            gCost += 5 + Math.min(400, Math.floor((nt.build.maxHealth || 100) / 40) * 5);
        }
        return gCost;
    },

    // Trace path using Mindustry's native Pathfinder Flowfield (fast O(1) pending check + core-size-aware goal check)
    traceNativeFlowfield: function(spawnTile, costId, enemyTeam, cores, isNaval) {
        var res = { pts: [], status: "pending", targetX: -1, targetY: -1, isEstimate: false };
        try {
            if (Vars.pathfinder == null) {
                res.status = "error";
                return res;
            }
            var PF = EUI8.getPathfinderClass();
            var fieldCore = (PF != null && typeof PF.fieldCore === "number") ? PF.fieldCore : 0;
            var field = Vars.pathfinder.getField(enemyTeam, costId, fieldCore);
            if (field == null) {
                res.status = "pending";
                return res;
            }

            // Skip walking an unfinished flowfield (avoids wasted bridge calls)
            var fieldComplete = null;
            try {
                var cv = EUI8.getField(field, "complete");
                if (typeof cv === "boolean") fieldComplete = cv;
            } catch (ec) {}
            if (fieldComplete === false) {
                res.status = "pending";
                return res;
            }

            var w = Vars.world.width();
            var h = Vars.world.height();
            var total = w * h;
            if (total <= 0 || total > 400000) {
                res.status = "error";
                return res;
            }

            var coreCnt = cores.length;
            var coreX = new Array(coreCnt);
            var coreY = new Array(coreCnt);
            var coreHalf = new Array(coreCnt);
            for (var c0 = 0; c0 < coreCnt; c0++) {
                var cblk = cores[c0];
                coreX[c0] = cblk.tileX();
                coreY[c0] = cblk.tileY();
                var sz = (cblk.block != null && typeof cblk.block.size === "number") ? cblk.block.size : 3;
                coreHalf[c0] = Math.floor(sz * 0.5) + 1;
            }

            var maxSteps = Math.min(total, 2500);
            var stamp = EUI8._getStamp(total);
            var visited = EUI8._visitStamp;

            var curr = spawnTile;
            var pts = [curr.x, curr.y];
            visited[curr.y * w + curr.x] = stamp;

            var hitCore = false;
            var moved = false;

            for (var step = 0; step < maxSteps; step++) {
                for (var ci = 0; ci < coreCnt; ci++) {
                    var hRad = coreHalf[ci];
                    if (Math.abs(curr.x - coreX[ci]) <= hRad && Math.abs(curr.y - coreY[ci]) <= hRad) {
                        hitCore = true;
                        break;
                    }
                }
                if (hitCore) break;

                var next = Vars.pathfinder.getTargetTile(curr, field);
                if (next == null || (next.x === curr.x && next.y === curr.y)) break;
                var nIdx = next.y * w + next.x;
                if (nIdx < 0 || nIdx >= total || visited[nIdx] === stamp) break;
                visited[nIdx] = stamp;
                moved = true;
                curr = next;
                pts.push(curr.x, curr.y);
            }

            if (moved) {
                res.pts = EUI8.compressPath(pts);
                res.targetX = curr.x;
                res.targetY = curr.y;
                res.status = hitCore ? "ok" : (isNaval ? "naval_end" : "partial");
            } else {
                if (isNaval) {
                    res.status = "no_water";
                } else {
                    res.status = (fieldComplete === true) ? "blocked" : "pending";
                }
            }
        } catch (e) {
            res.status = "error";
            if (!EUI8._loggedPathErr) {
                EUI8._loggedPathErr = true;
                Log.err("[Extended-UI] Path trace error: " + e);
            }
        }
        return res;
    },

    // Queue a time-sliced incremental A* fallback job (deduplicated by cacheKey)
    _enqueueAstarJob: function(cacheKey, spawnTile, costId, enemyTeam, cores, isNaval, rev) {
        if (EUI8._astarJob != null && EUI8._astarJob.cacheKey === cacheKey && EUI8._astarJob.rev === rev) {
            return;
        }
        for (var i = 0; i < EUI8._astarQueue.length; i++) {
            var q = EUI8._astarQueue[i];
            if (q.cacheKey === cacheKey && q.rev === rev) return;
        }
        if (EUI8._astarQueue.length >= 16) return;
        EUI8._astarQueue.push({
            cacheKey: cacheKey,
            spawnTile: spawnTile,
            costId: costId,
            enemyTeam: enemyTeam,
            cores: cores,
            isNaval: isNaval,
            rev: rev
        });
    },

    _startAstarJob: function(req) {
        var res = { pts: [], status: "blocked", targetX: -1, targetY: -1, isEstimate: true };
        try {
            if (req.cores == null || req.cores.length === 0 || Vars.world == null || Vars.world.tiles == null) {
                EUI8._fallbackCache[req.cacheKey] = { rev: req.rev, tr: res };
                return null;
            }
            var w = Vars.world.width();
            var h = Vars.world.height();
            var total = w * h;
            if (total <= 0 || total > 400000) {
                EUI8._fallbackCache[req.cacheKey] = { rev: req.rev, tr: res };
                return null;
            }

            var PF = EUI8.getPathfinderClass();
            var cLegs = (PF != null && typeof PF.costLegs === "number") ? PF.costLegs : 1;
            var cNaval = (PF != null && typeof PF.costNaval === "number") ? PF.costNaval : 2;
            var isLegs = (req.costId === cLegs);
            var isNaval = (req.costId === cNaval);
            var enemyTeamId = (req.enemyTeam != null && typeof req.enemyTeam.id === "number") ? req.enemyTeam.id : 2;
            var costFn = EUI8._prepareNativeCost(req.costId, w, h);

            var coreCount = req.cores.length;
            var coreX = new Array(coreCount);
            var coreY = new Array(coreCount);
            var coreHalf = new Array(coreCount);
            for (var c = 0; c < coreCount; c++) {
                var cb = req.cores[c];
                coreX[c] = cb.tileX();
                coreY[c] = cb.tileY();
                var sz = (cb.block != null && typeof cb.block.size === "number") ? cb.block.size : 3;
                coreHalf[c] = Math.floor(sz * 0.5) + 1;
            }

            var stamp = EUI8._ensureAstarBuffers(total);
            var sx = req.spawnTile.x;
            var sy = req.spawnTile.y;
            var startIdx = sy * w + sx;

            EUI8._astarG[startIdx] = 0;
            EUI8._astarParent[startIdx] = -1;
            EUI8._astarClosed[startIdx] = -stamp;

            var hStart = 1e9;
            for (var hc = 0; hc < coreCount; hc++) {
                var hd = Math.abs(coreX[hc] - sx) + Math.abs(coreY[hc] - sy);
                if (hd < hStart) hStart = hd;
            }

            EUI8._astarHeapIdx.length = 0;
            EUI8._astarHeapF.length = 0;
            EUI8._astarHeapIdx.push(startIdx);
            EUI8._astarHeapF.push(hStart * 1.01);

            return {
                cacheKey: req.cacheKey,
                rev: req.rev,
                w: w,
                h: h,
                total: total,
                costId: req.costId,
                enemyTeam: req.enemyTeam,
                enemyTeamId: enemyTeamId,
                costFn: costFn,
                isLegs: isLegs,
                isNaval: isNaval,
                coreCount: coreCount,
                coreX: coreX,
                coreY: coreY,
                coreHalf: coreHalf,
                stamp: stamp,
                startIdx: startIdx,
                expanded: 0,
                maxExpand: 22000,
                bestNearIdx: startIdx,
                bestNearH: hStart
            };
        } catch (e) {
            if (!EUI8._loggedPathErr) {
                EUI8._loggedPathErr = true;
                Log.err("[Extended-UI] Fallback init error: " + e);
            }
            EUI8._fallbackCache[req.cacheKey] = { rev: req.rev, tr: res };
            return null;
        }
    },

    // Runs at most ~2ms / 220 node expansions per frame so the game NEVER freezes on iOS Rhino!
    _stepAstarWorker: function() {
        try {
            if (EUI8._astarJob == null) {
                while (EUI8._astarQueue.length > 0) {
                    var nextReq = EUI8._astarQueue.shift();
                    if (nextReq.rev !== EUI8._mapRev) continue;
                    var existing = EUI8._fallbackCache[nextReq.cacheKey];
                    if (existing != null && existing.rev === nextReq.rev) continue;
                    EUI8._astarJob = EUI8._startAstarJob(nextReq);
                    if (EUI8._astarJob != null) break;
                }
                if (EUI8._astarJob == null) return;
            }

            var job = EUI8._astarJob;
            if (job.rev !== EUI8._mapRev || !EUI8._hasSelectedPath || !EUI8._pPaths) {
                EUI8._astarJob = null;
                return;
            }

            var w = job.w;
            var h = job.h;
            var total = job.total;
            var stamp = job.stamp;
            var closed = EUI8._astarClosed;
            var gScore = EUI8._astarG;
            var parent = EUI8._astarParent;
            var cCache = EUI8._astarCostCache;
            var cStamp = EUI8._astarCostStampArr;
            var heapIdx = EUI8._astarHeapIdx;
            var heapF = EUI8._astarHeapF;
            var coreCount = job.coreCount;
            var coreX = job.coreX;
            var coreY = job.coreY;
            var coreHalf = job.coreHalf;
            var costFn = job.costFn;
            var costId = job.costId;
            var enemyTeamId = job.enemyTeamId;
            var enemyTeam = job.enemyTeam;
            var isLegs = job.isLegs;
            var isNaval = job.isNaval;
            var world = Vars.world;

            var startMs = EUI8._nowMs();
            var slice = 0;
            var maxSlice = 220;
            var foundIdx = -1;
            var hWeight = 1.01; // Slight greedy tie-breaker: ~15-60x fewer nodes on flat terrain!

            while (heapIdx.length > 0 && job.expanded < job.maxExpand) {
                if (slice >= maxSlice) break;
                if (slice > 0 && (slice & 7) === 0 && (EUI8._nowMs() - startMs) >= 2) break;

                // Inline heapPop
                var cur = heapIdx[0];
                var lastIdx = heapIdx.pop();
                var lastF = heapF.pop();
                var hLen = heapIdx.length;
                if (hLen > 0) {
                    var hi = 0;
                    while (true) {
                        var hl = (hi << 1) + 1;
                        var hr = hl + 1;
                        var smallest = hi;
                        var sf = lastF;
                        if (hl < hLen && heapF[hl] < sf) { smallest = hl; sf = heapF[hl]; }
                        if (hr < hLen && heapF[hr] < sf) { smallest = hr; sf = heapF[hr]; }
                        if (smallest === hi) break;
                        heapIdx[hi] = heapIdx[smallest];
                        heapF[hi] = heapF[smallest];
                        hi = smallest;
                    }
                    heapIdx[hi] = lastIdx;
                    heapF[hi] = lastF;
                }

                if (closed[cur] === stamp) continue;
                closed[cur] = stamp;
                job.expanded++;
                slice++;

                var cx = cur % w;
                var cy = (cur - cx) / w;

                // Inline goal & heuristic check
                var ch = 1e9;
                var reached = false;
                for (var gc = 0; gc < coreCount; gc++) {
                    var gdx = Math.abs(coreX[gc] - cx);
                    var gdy = Math.abs(coreY[gc] - cy);
                    if (gdx <= coreHalf[gc] && gdy <= coreHalf[gc]) {
                        reached = true;
                        break;
                    }
                    var gd = gdx + gdy;
                    if (gd < ch) ch = gd;
                }
                if (reached) {
                    foundIdx = cur;
                    break;
                }
                if (ch < job.bestNearH) {
                    job.bestNearH = ch;
                    job.bestNearIdx = cur;
                }

                var cg = gScore[cur];

                // Unrolled 4-neighbor expansion with per-job tile cost cache
                for (var dir = 0; dir < 4; dir++) {
                    var nx = cx + (dir === 0 ? 1 : (dir === 1 ? -1 : 0));
                    var ny = cy + (dir === 2 ? 1 : (dir === 3 ? -1 : 0));
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                    var nIdx = ny * w + nx;
                    if (closed[nIdx] === stamp) continue;

                    var stepCost;
                    if (cStamp[nIdx] === stamp) {
                        stepCost = cCache[nIdx];
                    } else {
                        var nt = world.tile(nx, ny);
                        if (nt == null) {
                            stepCost = -1;
                        } else {
                            stepCost = EUI8._getTileStepCost(nt, nx, ny, w, costFn, costId, enemyTeamId, enemyTeam, isLegs, isNaval);
                        }
                        cStamp[nIdx] = stamp;
                        cCache[nIdx] = stepCost;
                    }
                    if (stepCost < 0) continue;

                    var ng = cg + stepCost;
                    if (closed[nIdx] !== -stamp || ng < gScore[nIdx]) {
                        gScore[nIdx] = ng;
                        parent[nIdx] = cur;
                        closed[nIdx] = -stamp;

                        var nh = 1e9;
                        for (var hc2 = 0; hc2 < coreCount; hc2++) {
                            var nd = Math.abs(coreX[hc2] - nx) + Math.abs(coreY[hc2] - ny);
                            if (nd < nh) nh = nd;
                        }
                        var nf = ng + nh * hWeight;

                        // Inline heapPush
                        var pi = heapIdx.length;
                        heapIdx.push(nIdx);
                        heapF.push(nf);
                        while (pi > 0) {
                            var pp = (pi - 1) >> 1;
                            if (heapF[pp] <= nf) break;
                            heapIdx[pi] = heapIdx[pp];
                            heapF[pi] = heapF[pp];
                            pi = pp;
                        }
                        heapIdx[pi] = nIdx;
                        heapF[pi] = nf;
                    }
                }
            }

            // Finish job if goal reached, queue exhausted, or node budget hit
            if (foundIdx >= 0 || heapIdx.length === 0 || job.expanded >= job.maxExpand) {
                var res = { pts: [], status: "blocked", targetX: -1, targetY: -1, isEstimate: true };
                var traceEnd = foundIdx >= 0 ? foundIdx : (job.isNaval && job.bestNearIdx !== job.startIdx ? job.bestNearIdx : -1);
                if (traceEnd >= 0 && traceEnd !== job.startIdx) {
                    var rev = [];
                    var p = traceEnd;
                    var guard = 0;
                    while (p >= 0 && guard < total) {
                        var px = p % w;
                        var py = (p - px) / w;
                        rev.push(px, py);
                        if (p === job.startIdx) break;
                        p = parent[p];
                        guard++;
                    }
                    var pts = [];
                    for (var ri = rev.length - 2; ri >= 0; ri -= 2) {
                        pts.push(rev[ri], rev[ri + 1]);
                    }
                    if (pts.length >= 4) {
                        res.pts = EUI8.compressPath(pts);
                        var ex = traceEnd % w;
                        res.targetX = ex;
                        res.targetY = (traceEnd - ex) / w;
                        res.status = foundIdx >= 0 ? "fallback" : "naval_end";
                        res.isEstimate = true;
                    }
                }
                EUI8._fallbackCache[job.cacheKey] = { rev: job.rev, tr: res };
                EUI8._astarJob = null;
                EUI8.recomputePaths(false);
            }
        } catch (e) {
            EUI8._astarJob = null;
            if (!EUI8._loggedPathErr) {
                EUI8._loggedPathErr = true;
                Log.err("[Extended-UI] Incremental A* error: " + e);
            }
        }
    },

    markPathsDirty: function() {
        if (!Vars.state.isGame() || !EUI8.hasAnyPathSelected()) return;
        if (!EUI8.pathDirty) {
            EUI8.pathDirty = true;
            EUI8.pathDirtyTimer = 35; // Wait ~0.6s so rapid belt/wall bursts trigger only ONE recalculation
        }
        EUI8._nativeRecheckLeft = 6;
    },

    scheduleMinimapRedraw: function(tier, immediate) {
        if (immediate) {
            EUI8._minimapCooldown = 12;
            EUI8._minimapDirtyTier = -1;
            EUI8.applyMinimapHighlight(tier);
        } else {
            EUI8._minimapDirtyTier = tier;
        }
    },

    recomputePaths: function(forceRedraw) {
        if (!Vars.state.isGame() || Vars.world == null || Vars.world.tiles == null) return;
        try {
            if (typeof Vars.world.isGenerating === "function" && Vars.world.isGenerating()) return;
        } catch (e) {}
        if (!EUI8._pPaths) return;

        var selectedList = [];
        var selectedAirList = [];
        for (var g = 0; g < EUI8.pathCatalog.length; g++) {
            var entries = EUI8.pathCatalog[g].entries;
            for (var i = 0; i < entries.length; i++) {
                if (EUI8.selectedPaths[entries[i].key]) {
                    selectedList.push(entries[i]);
                    if (entries[i].isAir) selectedAirList.push(entries[i]);
                }
            }
        }

        if (selectedList.length === 0) {
            var hadAny = EUI8.activePaths.length > 0;
            EUI8.activePaths = [];
            EUI8._astarJob = null;
            EUI8._astarQueue.length = 0;
            EUI8.lastPathSig = "";
            EUI8.pathPendingNative = false;
            EUI8.setPathStatus("Tap tiers to compare");
            if (hadAny || forceRedraw) {
                EUI8.lastMapTier = -1;
                EUI8.scheduleMinimapRedraw(EUI8.isFullMapOpen() ? EUI8.getMapZoomTier() : 0, forceRedraw);
            }
            return;
        }

        var enemyTeam = EUI8.getWaveEnemyTeam();
        var cores = EUI8.getOpposingCores(enemyTeam);
        var spawns = EUI8.getSpawnTiles();

        if (spawns.length === 0 || cores.length === 0) {
            EUI8.activePaths = [];
            EUI8.lastPathSig = "empty";
            EUI8.pathPendingNative = false;
            EUI8.setPathStatus(spawns.length === 0 ? "No wave spawns" : "No opposing core");
            if (forceRedraw) {
                EUI8.lastMapTier = -1;
                EUI8.scheduleMinimapRedraw(EUI8.isFullMapOpen() ? EUI8.getMapZoomTier() : 0, true);
            }
            return;
        }

        var coresSigParts = [];
        for (var cs = 0; cs < cores.length; cs++) {
            coresSigParts.push(cores[cs].tileX() + "," + cores[cs].tileY());
        }
        var coresSig = coresSigParts.join("|");
        var enemyId = (enemyTeam != null && typeof enemyTeam.id === "number") ? enemyTeam.id : 2;

        // Pre-scan flagged buildings ONCE for all selected Air tiers
        var airScanData = null;
        var airEntryIdx = 0;
        if (selectedAirList.length > 0) {
            airScanData = EUI8._collectAirTargets(selectedAirList, enemyTeam);
        }

        var PF = EUI8.getPathfinderClass();
        var cNaval = (PF != null && typeof PF.costNaval === "number") ? PF.costNaval : 2;
        var results = [];
        var sigParts = [];
        var pendingAny = false;
        var queuedAny = false;
        var usedEstimate = false;
        var blockedAny = false;
        var noWaterCount = 0;
        var costGroupsSeen = {};
        var sharedNote = false;
        var fieldTraceCache = {};
        var singleAirTargetName = "";
        var airEdgeNote = false;

        for (var si = 0; si < selectedList.length; si++) {
            var entry = selectedList[si];
            if (costGroupsSeen[entry.costLabel] && !entry.isAir) {
                sharedNote = true;
            }
            costGroupsSeen[entry.costLabel] = true;

            if (entry.isAir) {
                var airSpawns = EUI8.getAirSpawns(entry.unit, spawns);
                var airBits = airScanData != null ? airScanData.flagBits[airEntryIdx] : [];
                var airCands = airScanData != null ? airScanData.targets : [];
                airEntryIdx++;

                for (var sp = 0; sp < airSpawns.length; sp++) {
                    var ast = airSpawns[sp];
                    var airTr = EUI8.traceAirPath(ast, entry.unit, airBits, airCands, cores);
                    if (airTr == null) continue;
                    if (selectedList.length === 1 && sp === 0) {
                        var hopSummary = airTr.targetName;
                        if (airTr.hopCount > 1) {
                            hopSummary += " +" + (airTr.hopCount - 1) + (airTr.truncated ? "+" : "");
                        }
                        if (airTr.reachedCore && airTr.targetName !== "Core" && airTr.targetName.indexOf("Core") !== 0) {
                            hopSummary += " -> Core";
                        }
                        singleAirTargetName = hopSummary;
                    }
                    airEdgeNote = true;
                    results.push({
                        key: entry.key,
                        group: entry.group,
                        tier: entry.tier,
                        unit: entry.unit,
                        color: entry.color,
                        rgba: entry.rgba,
                        rgb: entry.rgb,
                        costLabel: "air",
                        pts: airTr.pts,
                        midPts: airTr.midPts,
                        startWX: ast.wx,
                        startWY: ast.wy,
                        startMapX: ast.mapX,
                        startMapY: ast.mapY,
                        targetX: airTr.targetX,
                        targetY: airTr.targetY,
                        targetName: airTr.targetName,
                        spawnSrc: ast.source,
                        isAir: true
                    });
                    sigParts.push(entry.key + ":" + ast.source + ":" + airTr.pts.join(","));
                }
            } else {
                var isNaval = (entry.costId === cNaval);
                var cacheKey = String(entry.costId);
                var tracedList = fieldTraceCache[cacheKey];

                if (!tracedList) {
                    tracedList = [];
                    var liquidSpawns = [];
                    if (isNaval) {
                        for (var lsp = 0; lsp < spawns.length; lsp++) {
                            var lt = spawns[lsp];
                            if (lt.floor() != null && lt.floor().isLiquid) {
                                liquidSpawns.push(lt);
                            }
                        }
                        if (liquidSpawns.length === 0) {
                            for (var lsp2 = 0; lsp2 < spawns.length; lsp2++) {
                                var nearLiq = EUI8.findNearbyLiquidTile(spawns[lsp2], 8);
                                if (nearLiq != null) liquidSpawns.push(nearLiq);
                            }
                        }
                    }

                    var useSpawns = isNaval ? liquidSpawns : spawns;
                    if (isNaval && useSpawns.length === 0) {
                        fieldTraceCache[cacheKey] = [{ status: "no_water", pts: [] }];
                        tracedList = fieldTraceCache[cacheKey];
                    } else {
                        for (var uSp = 0; uSp < useSpawns.length; uSp++) {
                            var origin = useSpawns[uSp];
                            if (!isNaval && origin.floor() != null && origin.floor().isDeep()) continue;

                            var fbKey = enemyId + ":" + entry.costId + ":" + origin.x + "," + origin.y + ":" + coresSig;
                            var tr = EUI8.traceNativeFlowfield(origin, entry.costId, enemyTeam, cores, isNaval);

                            if (tr.status === "ok" || (tr.status === "naval_end" && tr.pts.length >= 4)) {
                                // Native Flowfield succeeded — discard any cached fallback for this route
                                if (EUI8._fallbackCache[fbKey] !== undefined) {
                                    delete EUI8._fallbackCache[fbKey];
                                }
                            } else if (tr.status === "pending" || tr.status === "blocked" || tr.status === "error" || (tr.status === "partial" && !isNaval)) {
                                if (tr.status === "pending" || tr.status === "partial") pendingAny = true;

                                // Check _fallbackCache FIRST: NEVER re-run A* if the map hasn't changed!
                                var cached = EUI8._fallbackCache[fbKey];
                                if (cached != null) {
                                    if (cached.tr.pts.length >= 4) {
                                        tr = cached.tr;
                                        usedEstimate = true;
                                    } else {
                                        tr = cached.tr;
                                    }
                                    if (cached.rev !== EUI8._mapRev) {
                                        // Stale cache after map edit: refresh smoothly in background slices
                                        EUI8._enqueueAstarJob(fbKey, origin, entry.costId, enemyTeam, cores, isNaval, EUI8._mapRev);
                                        queuedAny = true;
                                    }
                                } else {
                                    // Schedule time-sliced A* (returns immediately, 0 freeze!)
                                    EUI8._enqueueAstarJob(fbKey, origin, entry.costId, enemyTeam, cores, isNaval, EUI8._mapRev);
                                    queuedAny = true;
                                    if (tr.pts.length < 4) {
                                        tr = { pts: [], status: "pending", targetX: -1, targetY: -1, isEstimate: true };
                                    }
                                }
                            }
                            tracedList.push(tr);
                        }
                        fieldTraceCache[cacheKey] = tracedList;
                    }
                }

                var foundForEntry = false;
                for (var ti = 0; ti < tracedList.length; ti++) {
                    var itemTr = tracedList[ti];
                    if (itemTr.isEstimate) usedEstimate = true;
                    if (itemTr.status === "pending") {
                        pendingAny = true;
                        continue;
                    }
                    if (itemTr.status === "blocked") {
                        blockedAny = true;
                        continue;
                    }
                    if (itemTr.status === "no_water") {
                        noWaterCount++;
                        continue;
                    }
                    if (itemTr.pts.length >= 4) {
                        foundForEntry = true;
                        results.push({
                            key: entry.key,
                            group: entry.group,
                            tier: entry.tier,
                            unit: entry.unit,
                            color: entry.color,
                            rgba: entry.rgba,
                            rgb: entry.rgb,
                            costLabel: entry.costLabel,
                            pts: itemTr.pts,
                            startMapX: itemTr.pts[0],
                            startMapY: itemTr.pts[1],
                            targetX: itemTr.targetX,
                            targetY: itemTr.targetY,
                            isAir: false
                        });
                        var pl = itemTr.pts.length;
                        var q1 = (Math.floor(pl / 8) * 2);
                        var mid = (Math.floor(pl / 4) * 2);
                        var q3 = (Math.floor((pl * 3) / 8) * 2);
                        sigParts.push(
                            entry.key + ":" + pl + ":" +
                            itemTr.pts[0] + "," + itemTr.pts[1] + ":" +
                            itemTr.pts[q1] + "," + itemTr.pts[q1 + 1] + ":" +
                            itemTr.pts[mid] + "," + itemTr.pts[mid + 1] + ":" +
                            itemTr.pts[q3] + "," + itemTr.pts[q3 + 1] + ":" +
                            itemTr.pts[pl - 2] + "," + itemTr.pts[pl - 1]
                        );
                    }
                }
                if (!foundForEntry && isNaval && tracedList.length > 0 && tracedList[0].status !== "pending") {
                    noWaterCount++;
                }
            }
        }

        EUI8.pathPendingNative = pendingAny;
        if (queuedAny || EUI8._astarJob != null) {
            // Keep polling lightly while the incremental worker is running
        }

        var statusBits = [selectedList.length + " on", results.length + (results.length === 1 ? " path" : " paths")];
        if (singleAirTargetName.length > 0) statusBits.push("-> " + singleAirTargetName);
        if (queuedAny || EUI8._astarJob != null || EUI8._astarQueue.length > 0) {
            statusBits.push("calc...");
        } else if (usedEstimate) {
            statusBits.push("cached est");
        } else if (pendingAny) {
            statusBits.push(EUI8._nativeRecheckLeft > 0 ? "syncing..." : "no route");
        }
        if (blockedAny) statusBits.push("blocked");
        if (noWaterCount > 0) statusBits.push("no water");
        if (airEdgeNote && selectedList.length === 1) statusBits.push("src:" + EUI8._flyerLastSrc);
        if (sharedNote) statusBits.push("shared route");
        EUI8.setPathStatus(statusBits.join(" | "));

        var newSig = sigParts.join(";");
        if (forceRedraw || newSig !== EUI8.lastPathSig) {
            // Precompute overlap dash/shift indices once here instead of allocating {} inside Trigger.draw every frame
            var rLen = results.length;
            if (rLen > 1) {
                var oCntMap = {};
                var oIdxMap = {};
                for (var oi0 = 0; oi0 < rLen; oi0++) {
                    var r0 = results[oi0];
                    var rk0 = r0.costLabel + ":" + r0.pts.length + ":" + r0.pts[0] + "," + r0.pts[1] + ":" + r0.targetX + "," + r0.targetY;
                    oCntMap[rk0] = (oCntMap[rk0] || 0) + 1;
                }
                for (var oi1 = 0; oi1 < rLen; oi1++) {
                    var r1 = results[oi1];
                    var rk1 = r1.costLabel + ":" + r1.pts.length + ":" + r1.pts[0] + "," + r1.pts[1] + ":" + r1.targetX + "," + r1.targetY;
                    var dIdx = oIdxMap[rk1] || 0;
                    oIdxMap[rk1] = dIdx + 1;
                    r1.dashIdx = dIdx;
                    r1.dashCnt = oCntMap[rk1] || 1;
                }
            } else if (rLen === 1) {
                results[0].dashIdx = 0;
                results[0].dashCnt = 1;
            }
            EUI8.activePaths = results;
            EUI8.lastPathSig = newSig;
            EUI8.lastMapTier = -1;
            EUI8.scheduleMinimapRedraw(EUI8._fullMapOpen ? EUI8.getMapZoomTier() : 0, forceRedraw);
        }
    },

    togglePath: function(key) {
        if (EUI8.selectedPaths[key]) {
            EUI8.selectedPaths[key] = false;
        } else {
            EUI8.selectedPaths[key] = true;
        }
        EUI8._syncSelectedPathFlags();
        EUI8._nativeRecheckLeft = 6;
        EUI8.pathPollTimer = 0;
        EUI8.recomputePaths(true);
    },

    rebuildPathPanel: function() {
        if (EUI8.pathPanel == null) return;
        try {
            if (!EUI8.pathCatalogBuilt) EUI8.buildPathCatalog();
            EUI8.pathPanel.clearChildren();
            if (EUI8.pathCatalog.length === 0) return;

            var btnStyle = Styles.togglet != null ? Styles.togglet : Styles.defaultt;
            var labelColW = 72;
            var btnW = 44;
            var btnH = 46;
            var btnPad = 2;
            var maxTiers = 5;
            var maxCols = 1;

            for (var g = 0; g < EUI8.pathCatalog.length; g++) {
                var grp = EUI8.pathCatalog[g];
                if (grp.entries.length > maxTiers) maxTiers = grp.entries.length;
                if (grp.entries.length + 1 > maxCols) maxCols = grp.entries.length + 1;

                var grpLbl = EUI8.pathPanel.add(grp.group).width(labelColW).left().padRight(4).get();
                try {
                    grpLbl.setWrap(false);
                    grpLbl.setFontScale(0.86);
                } catch (eg) {}

                for (var i = 0; i < grp.entries.length; i++) {
                    (function(entry) {
                        var btn = new Button(btnStyle);
                        btn.margin(2);

                        var iconAdded = false;
                        try {
                            if (entry.unit.uiIcon != null) {
                                var ic = btn.image(entry.unit.uiIcon).size(19).padTop(1);
                                try { ic.scaling(Scaling.fit); } catch (es) {}
                                iconAdded = true;
                            }
                        } catch (ei) {}

                        if (!iconAdded) {
                            var fallbackLbl = btn.add(EUI8.getContentTag(entry.unit)).get();
                            try { fallbackLbl.setFontScale(0.7); } catch (ef) {}
                        }

                        btn.row();
                        var tLbl = btn.add("T" + entry.tier).padTop(1).get();
                        try {
                            tLbl.setWrap(false);
                            tLbl.setFontScale(0.70);
                        } catch (et) {}

                        btn.row();
                        try {
                            btn.image(Tex.whiteui).height(3).growX().padTop(1).color(entry.color);
                        } catch (eb) {}

                        btn.clicked(run(function() {
                            EUI8.togglePath(entry.key);
                        }));

                        var lastActive = null;
                        btn.update(run(function() {
                            var active = !!EUI8.selectedPaths[entry.key];
                            if (active !== lastActive) {
                                lastActive = active;
                                btn.setChecked(active);
                                btn.setColor(active ? entry.color : Color.white);
                            }
                        }));

                        EUI8.pathPanel.add(btn).size(btnW, btnH).pad(btnPad);
                    })(grp.entries[i]);
                }
                EUI8.pathPanel.row();
            }

            // Lock status label to the exact grid width so longer text wraps instead of stretching columns!
            var totalGridW = labelColW + 4 + maxTiers * (btnW + btnPad * 2);
            var statusLbl = EUI8.pathPanel.label(prov(function() {
                return EUI8.pathStatusDisplay;
            })).colspan(maxCols).width(totalGridW).padTop(4).left().get();
            try {
                statusLbl.setWrap(true);
                statusLbl.setFontScale(0.74);
            } catch (el) {}
        } catch (e) {
            Log.err("[Extended-UI] Failed to rebuild path panel: " + e);
        }
    },

    // Classify block type once per unique Block.id (constant across maps in a session)
    _classifyBlock: function(b, bid) {
        if (b == null) {
            if (bid >= 0) EUI8._blkKindById[bid] = 0;
            return 0;
        }
        var kind = 0;
        try {
            if (String(b.name) === "air") {
                kind = 0;
            } else if (typeof b.hasBuilding === "function" && b.hasBuilding()) {
                kind = 1;
            } else if (b.solid === true || (typeof b.isStatic === "function" && b.isStatic())) {
                kind = 2;
            }
        } catch (e) {
            kind = 0;
        }
        if (bid >= 0) EUI8._blkKindById[bid] = kind;
        return kind;
    },

    _getOrCreateResEntry: function(content, isLiquid) {
        if (content == null) return null;
        var cid = -1;
        try {
            if (typeof content.id === "number") cid = content.id;
        } catch (e) {}
        var map = isLiquid ? EUI8._scanLiqById : EUI8._scanItemById;
        if (cid >= 0 && map[cid] !== undefined) return map[cid];

        var key = (isLiquid ? "L:" : "I:") + String(content.name);
        var entry = EUI8.resByKey[key];
        if (!entry) {
            var arr = [];
            entry = { key: key, content: content, isLiquid: isLiquid, tiles: arr, cid: cid };
            EUI8.resTiles[key] = arr;
            EUI8.resByKey[key] = entry;
            if (isLiquid) {
                if (EUI8._scanLiqsFound == null) EUI8._scanLiqsFound = [];
                EUI8._scanLiqsFound.push(entry);
            } else {
                if (EUI8._scanItemsFound == null) EUI8._scanItemsFound = [];
                EUI8._scanItemsFound.push(entry);
            }
        }
        if (cid >= 0) map[cid] = entry;
        return entry;
    },

    // Returns { item: entry|null, liq: entry|null } using ID-indexed caches (minimal Java calls)
    _classifyTileDrops: function(tile, useIds) {
        var blkKind = 0;
        var bid = -1;
        var oid = -1;
        var fid = -1;
        var ovObj = null;
        var flObj = null;

        if (useIds) {
            bid = tile.blockID();
            blkKind = EUI8._blkKindById[bid];
            if (blkKind === undefined) {
                blkKind = EUI8._classifyBlock(tile.block(), bid);
            }
        } else {
            var b0 = tile.block();
            bid = (b0 != null && typeof b0.id === "number") ? b0.id : -1;
            blkKind = bid >= 0 ? EUI8._blkKindById[bid] : undefined;
            if (blkKind === undefined) {
                blkKind = EUI8._classifyBlock(b0, bid);
            }
        }

        // Solid natural terrain (StaticWall, Cliff, TreeBlock, etc.): skip floor/overlay buried ores
        if (blkKind === 2 && tile.build == null) {
            if (useIds) {
                oid = tile.overlayID();
            } else {
                ovObj = tile.overlay();
                oid = (ovObj != null && typeof ovObj.id === "number") ? ovObj.id : -1;
            }
            var pairKey = (bid >= 0 && oid >= 0) ? (bid * 65536 + oid) : -1;
            if (pairKey >= 0 && EUI8._wallDropCache[pairKey] !== undefined) {
                var cachedWd = EUI8._wallDropCache[pairKey];
                return cachedWd ? { item: cachedWd, liq: null } : null;
            }
            var wdEntry = false;
            try {
                if (typeof tile.wallDrop === "function") {
                    var wd = tile.wallDrop();
                    if (wd != null) wdEntry = EUI8._getOrCreateResEntry(wd, false);
                }
            } catch (ew) {}
            if (pairKey >= 0) EUI8._wallDropCache[pairKey] = wdEntry;
            return wdEntry ? { item: wdEntry, liq: null } : null;
        }

        // Open floor or building tile: check overlay itemDrop, floor itemDrop, and floor liquidDrop
        var itemEntry = null;
        if (useIds) {
            oid = tile.overlayID();
        } else {
            ovObj = tile.overlay();
            oid = (ovObj != null && typeof ovObj.id === "number") ? ovObj.id : -1;
        }

        if (oid >= 0 && EUI8._ovItemCache[oid] !== undefined) {
            var ovc = EUI8._ovItemCache[oid];
            if (ovc) itemEntry = ovc;
        } else {
            if (ovObj == null) ovObj = tile.overlay();
            var ovRes = false;
            try {
                if (ovObj != null && ovObj.itemDrop != null) {
                    ovRes = EUI8._getOrCreateResEntry(ovObj.itemDrop, false);
                }
            } catch (eo) {}
            if (oid >= 0) EUI8._ovItemCache[oid] = ovRes;
            if (ovRes) itemEntry = ovRes;
        }

        if (useIds) {
            fid = tile.floorID();
        } else {
            flObj = tile.floor();
            fid = (flObj != null && typeof flObj.id === "number") ? flObj.id : -1;
        }

        if (itemEntry == null) {
            if (fid >= 0 && EUI8._flItemCache[fid] !== undefined) {
                var fic = EUI8._flItemCache[fid];
                if (fic) itemEntry = fic;
            } else {
                if (flObj == null) flObj = tile.floor();
                var fiRes = false;
                try {
                    if (flObj != null && flObj.itemDrop != null) {
                        fiRes = EUI8._getOrCreateResEntry(flObj.itemDrop, false);
                    }
                } catch (efi) {}
                if (fid >= 0) EUI8._flItemCache[fid] = fiRes;
                if (fiRes) itemEntry = fiRes;
            }
        }

        var liqEntry = null;
        if (fid >= 0 && EUI8._flLiqCache[fid] !== undefined) {
            var flc = EUI8._flLiqCache[fid];
            if (flc) liqEntry = flc;
        } else {
            if (flObj == null) flObj = tile.floor();
            var flRes = false;
            try {
                if (flObj != null && flObj.liquidDrop != null) {
                    if (!(typeof flObj.liquidMultiplier === "number" && flObj.liquidMultiplier <= 0)) {
                        flRes = EUI8._getOrCreateResEntry(flObj.liquidDrop, true);
                    }
                }
            } catch (efl) {}
            if (fid >= 0) EUI8._flLiqCache[fid] = flRes;
            if (flRes) liqEntry = flRes;
        }

        if (itemEntry == null && liqEntry == null) return null;
        return { item: itemEntry, liq: liqEntry };
    },

    // Zero-string-allocation integer-grid clustering (runs lazily only for toggled resources!)
    buildGridClusters: function(coords, cell, w, h) {
        var boxes = [];
        var len = coords.length;
        if (len === 0) return boxes;

        var gw = Math.floor((w - 1) / cell) + 1;
        var gh = Math.floor((h - 1) / cell) + 1;
        var gTotal = gw * gh;

        if (EUI8._cStampArr == null || EUI8._cStampArr.length < gTotal) {
            EUI8._cStampArr = new Array(gTotal);
            EUI8._cBucketRef = new Array(gTotal);
            for (var si = 0; si < gTotal; si++) EUI8._cStampArr[si] = 0;
            EUI8._cStampId = 1;
        } else {
            EUI8._cStampId++;
            if (EUI8._cStampId > 1000000000) {
                for (var sj = 0; sj < EUI8._cStampArr.length; sj++) EUI8._cStampArr[sj] = 0;
                EUI8._cStampId = 1;
            }
        }
        var stamp = EUI8._cStampId;
        var stampArr = EUI8._cStampArr;
        var bucketRef = EUI8._cBucketRef;

        for (var i = 0; i < len; i += 2) {
            var tx = coords[i];
            var ty = coords[i + 1];
            var bx = Math.floor(tx / cell);
            var by = Math.floor(ty / cell);
            var idx = by * gw + bx;
            if (stampArr[idx] !== stamp) {
                stampArr[idx] = stamp;
                var b = { x0: tx, y0: ty, x1: tx, y1: ty, count: 1 };
                bucketRef[idx] = b;
                boxes.push(b);
            } else {
                var eb = bucketRef[idx];
                if (tx < eb.x0) eb.x0 = tx;
                if (ty < eb.y0) eb.y0 = ty;
                if (tx > eb.x1) eb.x1 = tx;
                if (ty > eb.y1) eb.y1 = ty;
                eb.count++;
            }
        }
        return boxes;
    },

    // Zero-string-allocation BFS vein clustering using flat integer stamp arrays
    buildCoarseClusters: function(coords, w, h) {
        var boxes = [];
        var len = coords.length;
        if (len === 0) return boxes;

        var totalTiles = len / 2;
        if (totalTiles > 1200) {
            return EUI8.buildGridClusters(coords, 12, w, h);
        }

        var mapTotal = w * h;
        if (EUI8._cMapStampArr == null || EUI8._cMapStampArr.length < mapTotal) {
            EUI8._cMapStampArr = new Array(mapTotal);
            EUI8._cVisStampArr = new Array(mapTotal);
            for (var mi = 0; mi < mapTotal; mi++) {
                EUI8._cMapStampArr[mi] = 0;
                EUI8._cVisStampArr[mi] = 0;
            }
            EUI8._cBfsStampId = 1;
        } else {
            EUI8._cBfsStampId++;
            if (EUI8._cBfsStampId > 1000000000) {
                for (var mj = 0; mj < EUI8._cMapStampArr.length; mj++) {
                    EUI8._cMapStampArr[mj] = 0;
                    EUI8._cVisStampArr[mj] = 0;
                }
                EUI8._cBfsStampId = 1;
            }
        }
        var stamp = EUI8._cBfsStampId;
        var mapArr = EUI8._cMapStampArr;
        var visArr = EUI8._cVisStampArr;
        var queue = EUI8._cBfsQueue;

        for (var j = 0; j < len; j += 2) {
            mapArr[coords[j + 1] * w + coords[j]] = stamp;
        }

        var dx = [-1, 0, 1, -1, 1, -1, 0, 1, -2, 2, 0, 0];
        var dy = [-1, -1, -1, 0, 0, 1, 1, 1, 0, 0, -2, 2];

        for (var m = 0; m < len; m += 2) {
            var sx = coords[m];
            var sy = coords[m + 1];
            var sIdx = sy * w + sx;
            if (visArr[sIdx] === stamp) continue;

            visArr[sIdx] = stamp;
            queue.length = 0;
            queue.push(sx, sy);
            var head = 0;
            var minX = sx, minY = sy, maxX = sx, maxY = sy, cnt = 0;

            while (head < queue.length) {
                var cx = queue[head++];
                var cy = queue[head++];
                cnt++;
                if (cx < minX) minX = cx;
                if (cy < minY) minY = cy;
                if (cx > maxX) maxX = cx;
                if (cy > maxY) maxY = cy;

                for (var d = 0; d < 12; d++) {
                    var nx = cx + dx[d];
                    var ny = cy + dy[d];
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                    var nIdx = ny * w + nx;
                    if (mapArr[nIdx] === stamp && visArr[nIdx] !== stamp) {
                        visArr[nIdx] = stamp;
                        queue.push(nx, ny);
                    }
                }
            }
            boxes.push({ x0: minX, y0: minY, x1: maxX, y1: maxY, count: cnt });
        }
        return boxes;
    },

    // Lazy cluster getter: computes Coarse (Tier 0) or Medium (Tier 1) ONLY when requested
    _getBoxes: function(key, tier) {
        var store = tier === 1 ? EUI8.resBoxesMed : EUI8.resBoxesCoarse;
        var cached = store[key];
        if (cached !== undefined) return cached;
        var coords = EUI8.resTiles[key];
        if (coords == null || coords.length === 0) {
            store[key] = [];
            return store[key];
        }
        var w = Vars.world.width();
        var h = Vars.world.height();
        var built = tier === 1
            ? EUI8.buildGridClusters(coords, 4, w, h)
            : EUI8.buildCoarseClusters(coords, w, h);
        store[key] = built;
        return built;
    },

    // Fast cached check used when clipping Tier 0/1 minimap boxes around walls
    _isTileBlockedForEntry: function(tile, entry) {
        if (tile == null) return false;
        var drops = EUI8._classifyTileDrops(tile, EUI8._scanUseIds);
        var blk = tile.block();
        var bid = (blk != null && typeof blk.id === "number") ? blk.id : -1;
        var kind = bid >= 0 ? EUI8._blkKindById[bid] : undefined;
        if (kind === undefined) kind = EUI8._classifyBlock(blk, bid);
        if (kind === 2 && tile.build == null) {
            if (entry.isLiquid) return true;
            return !(drops != null && drops.item === entry);
        }
        return false;
    },

    // Reset all per-map state in <1 ms (runs on WorldLoadEvent & ResetEvent — ZERO tile scanning!)
    _resetMapState: function() {
        EUI8.resTiles = {};
        EUI8.resBoxesMed = {};
        EUI8.resBoxesCoarse = {};
        EUI8.resList = [];
        EUI8.resByKey = {};
        EUI8.selectedKeys = {};
        EUI8._hasSelectedOre = false;
        EUI8.oreScanned = false;
        EUI8.oreScanFailed = false;
        EUI8._oreScanState = 0;
        EUI8._oreScanText = "Scanning map...";
        EUI8._scanW = 0;
        EUI8._scanH = 0;
        EUI8._scanY = 0;
        EUI8._scanX = 0;
        EUI8._scanItemsFound = null;
        EUI8._scanLiqsFound = null;
        EUI8._scanItemById = {};
        EUI8._scanLiqById = {};
        EUI8._scanBarBuilt = false;
        EUI8._ovItemCache = {};
        EUI8._flItemCache = {};
        EUI8._flLiqCache = {};
        EUI8._wallDropCache = {};
        EUI8._cStampArr = null;
        EUI8._cMapStampArr = null;
        EUI8._cVisStampArr = null;
        EUI8._cBucketRef = null;
        EUI8._cBfsQueue.length = 0;

        EUI8.pixmapFailed = false;
        EUI8.lastMapTier = -1;
        EUI8._minimapDirtyTier = -1;
        EUI8._minimapCooldown = 0;
        EUI8._zoomApplied = false;

        EUI8.pathCatalog = [];
        EUI8.pathByKey = {};
        EUI8.selectedPaths = {};
        EUI8._hasSelectedPath = false;
        EUI8._selectedPathCount = 0;
        EUI8.activePaths = [];
        EUI8.pathCatalogBuilt = false;
        EUI8.pathMenuOpen = false;
        EUI8.pathDirty = false;
        EUI8.pathRecheckCount = 0;
        EUI8.pathPendingNative = false;
        EUI8.lastPathSig = "";
        EUI8._mapRev++;
        EUI8._fallbackCache = {};
        EUI8._astarJob = null;
        EUI8._astarQueue.length = 0;
        EUI8._nativeRecheckLeft = 0;
        EUI8._visitStamp = null;
        EUI8._stampId = 0;
        EUI8._astarClosed = null;
        EUI8._astarG = null;
        EUI8._astarParent = null;
        EUI8._astarCostCache = null;
        EUI8._astarCostStampArr = null;
        EUI8._astarHeapIdx.length = 0;
        EUI8._astarHeapF.length = 0;
        EUI8._astarStamp = 0;
        EUI8._nativeCostMode = null;
        EUI8._nativeTilesRef = null;
        EUI8._costFnCache = {};
        EUI8._legsSolidFn = null;
        EUI8._legsSolidChecked = false;
        EUI8._loggedPathErr = false;
        EUI8._flyerDiagLogged = false;
        EUI8._liveAirSpawns = [];
        EUI8._liveAirByUnit = {};
        EUI8._lastWaveTime = -99999;
        EUI8._lastWaveNum = -1;
        EUI8.setPathStatus("Tap tiers to compare");

        if (EUI8.oreBar != null) {
            try { EUI8.oreBar.clearChildren(); } catch (e) {}
        }
        if (EUI8.pathPanel != null) {
            try { EUI8.pathPanel.clearChildren(); } catch (e) {}
        }
    },

    // Starts the lazy, time-sliced ore/liquid scan (triggered only when opening the full map!)
    _startOreScan: function() {
        try {
            if (!Vars.state.isGame() || Vars.world == null || Vars.world.tiles == null) return;
            try {
                if (typeof Vars.world.isGenerating === "function" && Vars.world.isGenerating()) return;
            } catch (eg) {}

            var w = Vars.world.width();
            var h = Vars.world.height();
            if (w <= 0 || h <= 0) return;

            EUI8.resTiles = {};
            EUI8.resBoxesMed = {};
            EUI8.resBoxesCoarse = {};
            EUI8.resList = [];
            EUI8.resByKey = {};
            EUI8.selectedKeys = {};
            EUI8._hasSelectedOre = false;
            EUI8._scanItemsFound = [];
            EUI8._scanLiqsFound = [];
            EUI8._scanItemById = {};
            EUI8._scanLiqById = {};
            EUI8._ovItemCache = {};
            EUI8._flItemCache = {};
            EUI8._flLiqCache = {};
            EUI8._wallDropCache = {};
            EUI8._scanW = w;
            EUI8._scanH = h;
            EUI8._scanY = 0;
            EUI8._scanX = 0;

            // Safely probe fast rawTile() and primitive short ID getters once
            EUI8._scanUseRaw = false;
            try {
                if (typeof Vars.world.rawTile === "function") {
                    var rt = Vars.world.rawTile(0, 0);
                    var st = Vars.world.tile(0, 0);
                    if (rt != null && st != null && rt.x === st.x && rt.y === st.y) {
                        EUI8._scanUseRaw = true;
                    }
                }
            } catch (er) {
                EUI8._scanUseRaw = false;
            }

            EUI8._scanUseIds = false;
            try {
                var t0 = EUI8._scanUseRaw ? Vars.world.rawTile(0, 0) : Vars.world.tile(0, 0);
                if (t0 != null && typeof t0.blockID === "function" && typeof t0.floorID === "function" && typeof t0.overlayID === "function") {
                    var bId0 = t0.blockID();
                    var fId0 = t0.floorID();
                    var oId0 = t0.overlayID();
                    if (typeof bId0 === "number" && typeof fId0 === "number" && typeof oId0 === "number") {
                        EUI8._scanUseIds = true;
                    }
                }
            } catch (eid) {
                EUI8._scanUseIds = false;
            }

            EUI8._oreScanState = 1;
            EUI8._oreScanText = "Scanning map... 0%";
            EUI8.oreScanned = false;
            EUI8.oreScanFailed = false;
            EUI8._scanBarBuilt = false;
            EUI8._showOreScanningUI();
        } catch (e) {
            EUI8._oreScanState = 2;
            EUI8.oreScanFailed = true;
            Log.err("[Extended-UI] Ore scan init failed: " + e);
        }
    },

    _showOreScanningUI: function() {
        if (EUI8.oreBar == null || EUI8._scanBarBuilt) return;
        try {
            EUI8.oreBar.clearChildren();
            var lbl = EUI8.oreBar.label(prov(function() {
                return EUI8._oreScanText;
            })).pad(2, 10, 2, 10).get();
            try { lbl.setFontScale(0.84); } catch (es) {}
            EUI8._scanBarBuilt = true;
        } catch (e) {}
    },

    // Processes rows within a small ms budget (9 ms when full map open, 2 ms in background)
    _stepOreScanWorker: function() {
        if (EUI8._oreScanState !== 1) return;
        try {
            var world = Vars.world;
            if (!Vars.state.isGame() || world == null || world.tiles == null) {
                EUI8._oreScanState = 0;
                return;
            }
            var w = EUI8._scanW;
            var h = EUI8._scanH;
            var y = EUI8._scanY;
            var x = EUI8._scanX;
            var useRaw = EUI8._scanUseRaw;
            var useIds = EUI8._scanUseIds;
            var budgetMs = EUI8._fullMapOpen ? 9 : 2;
            var startMs = EUI8._nowMs();
            var processed = 0;

            while (y < h) {
                while (x < w) {
                    var tile = useRaw ? world.rawTile(x, y) : world.tile(x, y);
                    if (tile != null) {
                        var drops = EUI8._classifyTileDrops(tile, useIds);
                        if (drops != null) {
                            if (drops.item != null) drops.item.tiles.push(x, y);
                            if (drops.liq != null) drops.liq.tiles.push(x, y);
                        }
                    }
                    x++;
                    processed++;
                    if ((processed & 127) === 0 && (EUI8._nowMs() - startMs) >= budgetMs) {
                        break;
                    }
                }
                if (x >= w) {
                    x = 0;
                    y++;
                }
                if ((EUI8._nowMs() - startMs) >= budgetMs) {
                    break;
                }
            }

            EUI8._scanY = y;
            EUI8._scanX = x;

            if (y >= h) {
                var itemsFound = EUI8._scanItemsFound || [];
                var liqsFound = EUI8._scanLiqsFound || [];
                for (var ii = 0; ii < itemsFound.length; ii++) EUI8.resList.push(itemsFound[ii]);
                for (var li = 0; li < liqsFound.length; li++) EUI8.resList.push(liqsFound[li]);
                EUI8._scanItemsFound = null;
                EUI8._scanLiqsFound = null;
                EUI8._oreScanState = 2;
                EUI8.oreScanned = true;
                EUI8.oreScanFailed = false;
                EUI8._scanBarBuilt = false;
                // Keep selectedPaths / activePaths intact if user toggled Paths during scan
                EUI8.rebuildOreBar();
            } else {
                var pct = Math.min(99, Math.floor((y / h) * 100));
                EUI8._oreScanText = "Scanning map... " + pct + "%";
            }
        } catch (e) {
            EUI8._oreScanState = 2;
            EUI8.oreScanFailed = true;
            Log.err("[Extended-UI] Resource scan failed: " + e);
            if (EUI8.oreBar != null) {
                try { EUI8.oreBar.clearChildren(); } catch (ec) {}
            }
        }
    },

    // Kept as explicit entry point for compatibility
    scanOres: function() {
        EUI8._startOreScan();
    },

    drawPixmapLine: function(putPx, x0, y0, x1, y1, colInt, thick, dashOffset, dashCount) {
        var dx = Math.abs(x1 - x0);
        var dy = Math.abs(y1 - y0);
        var sx = x0 < x1 ? 1 : -1;
        var sy = y0 < y1 ? 1 : -1;
        var err = dx - dy;
        var step = 0;
        var maxIter = dx + dy + 2;

        for (var it = 0; it < maxIter; it++) {
            var drawThis = (dashCount <= 1) || ((Math.floor(step / 6) % dashCount) === dashOffset);
            if (drawThis) {
                putPx(x0, y0, colInt);
                if (thick >= 2) {
                    putPx(x0 + 1, y0, colInt);
                    putPx(x0, y0 + 1, colInt);
                }
            }
            if (x0 === x1 && y0 === y1) break;
            var e2 = err * 2;
            if (e2 > -dy) { err -= dy; x0 += sx; }
            if (e2 < dx) { err += dx; y0 += sy; }
            step++;
        }
    },

    drawPixmapRing: function(putPx, cx, cy, rad, colInt, outlineInt) {
        for (var dx = -rad - 1; dx <= rad + 1; dx++) {
            for (var dy = -rad - 1; dy <= rad + 1; dy++) {
                var d = Math.max(Math.abs(dx), Math.abs(dy));
                if (d === rad) {
                    putPx(cx + dx, cy + dy, colInt);
                } else if (d === rad + 1) {
                    putPx(cx + dx, cy + dy, outlineInt);
                }
            }
        }
    },

    drawPixmapDiamond: function(putPx, cx, cy, rad, colInt, outlineInt) {
        for (var dx = -rad - 1; dx <= rad + 1; dx++) {
            for (var dy = -rad - 1; dy <= rad + 1; dy++) {
                var m = Math.abs(dx) + Math.abs(dy);
                if (m <= rad) {
                    putPx(cx + dx, cy + dy, colInt);
                } else if (m === rad + 1) {
                    putPx(cx + dx, cy + dy, outlineInt);
                }
            }
        }
    },

    applyMinimapHighlight: function(tier) {
        EUI8.pixmapMode = false;
        EUI8.lastMapTier = tier;
        try {
            if (EUI8.pixmapFailed) return;
            var mr = Vars.renderer != null ? Vars.renderer.minimap : null;
            if (mr == null) {
                EUI8.pixmapFailed = true;
                return;
            }

            mr.updateAll();

            var showOres = EUI8._pOres && EUI8._hasSelectedOre;
            var showPaths = EUI8._pPaths && EUI8.activePaths.length > 0;

            if (!showOres && !showPaths) {
                EUI8.lastMapTier = -1;
                EUI8.pixmapMode = true;
                return;
            }

            var pixmap = EUI8.getField(mr, "pixmap");
            var texture = mr.getTexture();
            if (pixmap == null || texture == null) {
                EUI8.pixmapFailed = true;
                return;
            }

            EUI8._initColors();
            var w = Vars.world.width();
            var h = Vars.world.height();
            var pw = pixmap.width;
            var ph = pixmap.height;
            var useRaw = typeof pixmap.setRaw === "function";

            var putPx = function(px, py, col) {
                if (px < 0 || py < 0 || px >= pw || py >= ph) return;
                if (useRaw) {
                    pixmap.setRaw(px, py, col);
                } else {
                    pixmap.set(px, py, col);
                }
            };

            // Layer 1: Ore & Liquid Highlights (wall-safe)
            if (showOres) {
                for (var rIdx = 0; rIdx < EUI8.resList.length; rIdx++) {
                    var entry = EUI8.resList[rIdx];
                    if (!EUI8.selectedKeys[entry.key]) continue;

                    EUI8.writeVividRGBA(entry.content.color);
                    var borderCol = EUI8._tmpBorderRgba;
                    var fillCol = EUI8._tmpFillRgba;

                    if (tier >= 2) {
                        var coords = EUI8.resTiles[entry.key];
                        if (coords != null) {
                            for (var ci = 0; ci < coords.length; ci += 2) {
                                putPx(coords[ci], (h - 1) - coords[ci + 1], borderCol);
                            }
                        }
                    } else {
                        var boxes = EUI8._getBoxes(entry.key, tier === 1 ? 1 : 0);
                        if (boxes != null) {
                            for (var i = 0; i < boxes.length; i++) {
                                var box = boxes[i];
                                var pad = (tier === 0 && box.x1 - box.x0 < 2 && box.y1 - box.y0 < 2) ? 1 : 0;
                                var x0 = Math.max(0, box.x0 - pad);
                                var y0 = Math.max(0, box.y0 - pad);
                                var x1 = Math.min(w - 1, box.x1 + pad);
                                var y1 = Math.min(h - 1, box.y1 + pad);

                                for (var bx = x0; bx <= x1; bx++) {
                                    for (var by = y0; by <= y1; by++) {
                                        var tileAt = Vars.world.tile(bx, by);
                                        if (EUI8._isTileBlockedForEntry(tileAt, entry)) continue;
                                        var isEdge = (bx === x0 || bx === x1 || by === y0 || by === y1);
                                        putPx(bx, (h - 1) - by, isEdge ? borderCol : fillCol);
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Layer 2: Unit Pathfinding Lines (on top of terrain & ores)
            if (showPaths) {
                var thick = (tier >= 2) ? 1 : (Math.max(w, h) >= 180 ? 2 : 1);
                var blackCol = EUI8._blackRgba;

                for (var pi = 0; pi < EUI8.activePaths.length; pi++) {
                    var ap = EUI8.activePaths[pi];
                    var pts = ap.pts;
                    if (pts == null || pts.length < 4) continue;

                    var dIdx = ap.dashIdx || 0;
                    var dCnt = ap.dashCnt || 1;

                    var pCol = ap.rgba;

                    for (var s = 0; s < pts.length - 2; s += 2) {
                        var ax = pts[s];
                        var ay = (h - 1) - pts[s + 1];
                        var bx2 = pts[s + 2];
                        var by2 = (h - 1) - pts[s + 3];
                        EUI8.drawPixmapLine(putPx, ax, ay, bx2, by2, pCol, thick, dIdx, dCnt);
                    }

                    // Hollow ring marker at Air flyer spawn origin
                    if (ap.isAir && ap.startMapX >= 0 && ap.startMapY >= 0) {
                        EUI8.drawPixmapRing(putPx, ap.startMapX, (h - 1) - ap.startMapY, tier >= 2 ? 2 : 3, pCol, blackCol);
                    }

                    // Small diamond markers at intermediate Air priority targets
                    if (ap.isAir && ap.midPts != null && ap.midPts.length > 0) {
                        var dRad = tier >= 2 ? 1 : 2;
                        for (var mi = 0; mi < ap.midPts.length; mi++) {
                            var mp = ap.midPts[mi];
                            EUI8.drawPixmapDiamond(putPx, mp.x, (h - 1) - mp.y, dRad, pCol, blackCol);
                        }
                    }

                    // Filled target marker square with dark outline
                    if (ap.targetX >= 0 && ap.targetY >= 0) {
                        var tpx = ap.targetX;
                        var tpy = (h - 1) - ap.targetY;
                        var mrRad = tier >= 2 ? 1 : 2;
                        for (var mdx = -mrRad - 1; mdx <= mrRad + 1; mdx++) {
                            for (var mdy = -mrRad - 1; mdy <= mrRad + 1; mdy++) {
                                var isOut = (Math.abs(mdx) === mrRad + 1 || Math.abs(mdy) === mrRad + 1);
                                putPx(tpx + mdx, tpy + mdy, isOut ? blackCol : pCol);
                            }
                        }
                    }
                }
            }

            texture.draw(pixmap, 0, 0);
            EUI8.pixmapMode = true;
        } catch (e) {
            EUI8.pixmapFailed = true;
            EUI8.pixmapMode = false;
            Log.err("[Extended-UI] Minimap pixmap highlight fallback: " + e);
        }
    },

    toggleResource: function(key) {
        if (EUI8.selectedKeys[key]) {
            EUI8.selectedKeys[key] = false;
        } else {
            EUI8.selectedKeys[key] = true;
        }
        EUI8._syncSelectedOreFlag();
        EUI8.pixmapFailed = false;
        EUI8.lastMapTier = -1;
        var tier = EUI8._fullMapOpen ? EUI8.getMapZoomTier() : 0;
        EUI8.scheduleMinimapRedraw(tier, true);
    },

    rebuildOreBar: function() {
        if (EUI8.oreBar == null) return;
        try {
            EUI8.oreBar.clearChildren();
            if (EUI8.resList.length === 0) return;

            var btnStyle = Styles.togglet != null ? Styles.togglet : Styles.defaultt;
            var maxPerRow = 7;

            for (var i = 0; i < EUI8.resList.length; i++) {
                if (i > 0 && i % maxPerRow === 0) {
                    EUI8.oreBar.row();
                }
                (function(entry) {
                    var label = EUI8.getContentTag(entry.content);
                    var btn = EUI8.oreBar.button(label, btnStyle, run(function() {
                        EUI8.toggleResource(entry.key);
                    })).size(44, 40).pad(2).get();

                    var lastActive = null;
                    btn.update(run(function() {
                        var active = !!EUI8.selectedKeys[entry.key];
                        if (active !== lastActive) {
                            lastActive = active;
                            btn.setChecked(active);
                            btn.setColor(active ? Pal.accent : Color.gray);
                        }
                    }));
                })(EUI8.resList[i]);
            }
        } catch (e) {
            Log.err("[Extended-UI] Failed to rebuild ore bar: " + e);
        }
    },

    powerText: "--",
    resText: "",
    hudTimer: 0
};

// Reset caches instantly on map load or exit (ZERO tile scanning during campaign world loading!)
Events.on(WorldLoadEvent, cons(function() {
    EUI8._refreshPrefs();
    EUI8._resetMapState();
}));

Events.on(ResetEvent, cons(function() {
    EUI8._resetMapState();
}));

// Map change & live wave-spawn listeners (debounced path updates + real flyer entry calibration)
(function() {
    var evNames = ["TileChangeEvent", "BlockBuildEndEvent", "BlockDestroyEvent"];
    for (var i = 0; i < evNames.length; i++) {
        try {
            var evCls = EUI8.getEventType(evNames[i]);
            if (evCls != null) {
                Events.on(evCls, cons(function() {
                    EUI8.markPathsDirty();
                }));
            }
        } catch (e) {}
    }
    try {
        var waveEv = EUI8.getEventType("WaveEvent");
        if (waveEv != null) {
            Events.on(waveEv, cons(function() {
                EUI8._lastWaveTime = Time.globalTime;
                EUI8._nativeRecheckLeft = 6;
                try { EUI8._lastWaveNum = Vars.state.wave; } catch (ew) {}
            }));
        }
    } catch (ew2) {}
    try {
        var spawnEv = EUI8.getEventType("UnitSpawnEvent");
        if (spawnEv != null) {
            Events.on(spawnEv, cons(function(ev) {
                if (ev != null && ev.unit != null) {
                    EUI8.recordLiveAirSpawn(ev.unit);
                }
            }));
        }
    } catch (es2) {}
})();

// 1. Register Settings & HUD on ClientLoadEvent
Events.on(ClientLoadEvent, cons(function() {
    EUI8._initColors();
    EUI8._initCallbacks();
    EUI8._refreshPrefs();

    try {
        Vars.ui.settings.addCategory("Extended-UI", Icon.eye, cons(function(t) {
            t.checkPref("eui8-factory-progress", true);
            t.checkPref("eui8-efficiency", true);
            t.checkPref("eui8-unit-bars", true);
            t.checkPref("eui8-power-hud", true);
            t.checkPref("eui8-resource-hud", true);
            t.checkPref("eui8-map-ores", true);
            t.checkPref("eui8-map-paths", true);
            t.checkPref("eui8-zoom", true);
        }));
    } catch (e) {
        Log.err("[Extended-UI] Failed to add settings: " + e);
    }

    // Power HUD + Resource Counter stacked directly below the minimap
    try {
        Vars.ui.hudGroup.fill(cons(function(t) {
            t.name = "eui8-hud";
            t.top().right().marginTop(148).marginRight(4);
            t.touchable = Touchable.disabled;
            t.visibility = boolp(function() {
                return Vars.state.isGame() && Vars.ui.hudfrag.shown && !EUI8._fullMapOpen;
            });

            // Row 1: Power HUD
            t.table(Tex.pane, cons(function(p) {
                p.margin(4, 10, 4, 10);
                p.visibility = boolp(function() {
                    return EUI8._pPower;
                });
                p.label(prov(function() {
                    return EUI8.powerText;
                }));
            })).right();

            t.row();

            // Row 2: Simple Core Resource Counter (just x, not x/s)
            t.table(Tex.pane, cons(function(p) {
                p.margin(4, 8, 4, 8);
                p.visibility = boolp(function() {
                    return EUI8._pRes && EUI8.resText.length > 0;
                });
                p.label(prov(function() {
                    return EUI8.resText;
                }));
            })).right().padTop(4);
        }));

        // Full-Map Ore/Liquid Filters + Collapsible Unit Pathfinding Menu at TOP (below "Minimap" title, never covers Back button)
        Vars.ui.hudGroup.fill(cons(function(t) {
            t.name = "eui8-map-ore-bar";
            t.top().marginTop(52);
            t.touchable = Touchable.childrenOnly;
            t.visibility = boolp(function() {
                var showO = EUI8._pOres && (EUI8._oreScanState === 1 || EUI8.resList.length > 0);
                return Vars.state.isGame() && EUI8._fullMapOpen && (showO || EUI8._pPaths);
            });

            // Row 1: Ore & Liquid filter bar (shows Scanning... progress while lazily scanning)
            t.table(Tex.pane, cons(function(p) {
                p.margin(4, 6, 4, 6);
                p.visibility = boolp(function() {
                    return EUI8._pOres && (EUI8._oreScanState === 1 || EUI8.resList.length > 0);
                });
                EUI8.oreBar = p;
            })).center();

            t.row();

            // Row 2: Compact "Paths" toggle button (fixed minWidth, no wrapping, only updates text on change)
            t.table(Tex.pane, cons(function(p) {
                p.margin(2, 6, 2, 6);
                p.visibility = boolp(function() {
                    return EUI8._pPaths;
                });
                var pBtn = p.button("Paths [+]", run(function() {
                    EUI8.pathMenuOpen = !EUI8.pathMenuOpen;
                    if (EUI8.pathMenuOpen && !EUI8.pathCatalogBuilt) {
                        EUI8.buildPathCatalog();
                        EUI8.rebuildPathPanel();
                    }
                })).height(34).minWidth(160).get();
                try {
                    pBtn.getLabel().setWrap(false);
                    pBtn.getLabel().setFontScale(0.88);
                } catch (el) {}

                var lastLabel = "";
                var lastHasAny = null;
                pBtn.update(run(function() {
                    var cnt = EUI8.countSelectedPaths();
                    var arrow = EUI8.pathMenuOpen ? " [-]" : " [+]";
                    var nextLabel = (cnt > 0 ? "Paths (" + cnt + ")" : "Paths") + arrow;
                    if (nextLabel !== lastLabel) {
                        lastLabel = nextLabel;
                        pBtn.setText(nextLabel);
                    }
                    var hasAny = cnt > 0;
                    if (hasAny !== lastHasAny) {
                        lastHasAny = hasAny;
                        pBtn.setColor(hasAny ? Pal.accent : Color.white);
                    }
                }));
            })).center().padTop(3);

            t.row();

            // Row 3: Expandable Unit Tier Pathfinding Panel (Ground / Legs / Air / Naval x T1-T5)
            t.table(Tex.pane, cons(function(p) {
                p.margin(6, 8, 6, 8);
                p.visibility = boolp(function() {
                    return EUI8._pPaths && EUI8.pathMenuOpen && EUI8.pathCatalog.length > 0;
                });
                EUI8.pathPanel = p;
            })).center().padTop(3);
        }));

        Log.info("[Extended-UI] HUD loaded.");
    } catch (e) {
        Log.err("[Extended-UI] Failed to build HUD: " + e);
    }
}));

// 2. Update loop for Zoom, Full-Map Zoom-Adaptive Resolution, Live Path Updates, Power HUD & Resource Counter
Events.run(Trigger.update, run(function() {
    if (!Vars.state.isGame()) return;

    // Single per-frame check for full-map open state (reused by HUD visibility callbacks)
    EUI8._fullMapOpen = EUI8.isFullMapOpen();

    // Refresh cached settings every 20 frames (~0.33s) and apply zoom only when needed
    EUI8._prefTimer++;
    if (EUI8._prefTimer >= 20) {
        EUI8._prefTimer = 0;
        EUI8._refreshPrefs();
    }

    // Lazy, time-sliced ore/liquid scan: NEVER runs during campaign world loading!
    if (EUI8._pOres) {
        if (EUI8._oreScanState === 0 && EUI8._fullMapOpen) {
            EUI8._startOreScan();
        } else if (EUI8._oreScanState === 1) {
            EUI8._stepOreScanWorker();
        }
    }

    // Detect wave advance even if WaveEvent wasn't bound on this runtime
    try {
        var curWave = Vars.state.wave;
        if (EUI8._lastWaveNum >= 0 && curWave > EUI8._lastWaveNum) {
            EUI8._lastWaveTime = Time.globalTime;
            EUI8._nativeRecheckLeft = 6;
        }
        EUI8._lastWaveNum = curWave;
    } catch (ewt) {}

    // Flush throttled minimap redraws safely
    if (EUI8._minimapCooldown > 0) EUI8._minimapCooldown--;
    if (EUI8._minimapDirtyTier >= 0 && EUI8._minimapCooldown <= 0) {
        var dt = EUI8._minimapDirtyTier;
        EUI8._minimapDirtyTier = -1;
        EUI8._minimapCooldown = 14;
        EUI8.applyMinimapHighlight(dt);
    }

    // Debounced map-edit updates, time-sliced A* worker (<=2ms/frame), and bounded native Flowfield polling
    try {
        if (EUI8._pPaths && EUI8._hasSelectedPath) {
            if (EUI8.pathDirty) {
                EUI8.pathDirtyTimer--;
                if (EUI8.pathDirtyTimer <= 0) {
                    EUI8.pathDirty = false;
                    EUI8._mapRev++;
                    EUI8._astarJob = null;
                    EUI8._astarQueue.length = 0;
                    EUI8.recomputePaths(false);
                }
            } else if (EUI8._astarJob != null || EUI8._astarQueue.length > 0) {
                EUI8._stepAstarWorker();
            } else if (!Vars.state.isPaused() && EUI8.pathPendingNative && EUI8._nativeRecheckLeft > 0) {
                EUI8.pathPollTimer++;
                if (EUI8.pathPollTimer >= 120) {
                    EUI8.pathPollTimer = 0;
                    EUI8._nativeRecheckLeft--;
                    EUI8.recomputePaths(false);
                }
            }
        } else if (EUI8._astarJob != null || EUI8._astarQueue.length > 0) {
            EUI8._astarJob = null;
            EUI8._astarQueue.length = 0;
        }
    } catch (e) {}

    // Check full-map zoom tier ~10x/sec (only when a filter or path is actually active)
    if (EUI8._hasSelectedOre || EUI8.activePaths.length > 0) {
        EUI8._zoomCheckTimer++;
        if (EUI8._zoomCheckTimer >= 6) {
            EUI8._zoomCheckTimer = 0;
            try {
                var hasOre = EUI8._hasSelectedOre && EUI8._pOres;
                var hasPath = EUI8.activePaths.length > 0 && EUI8._pPaths;
                if ((hasOre || hasPath) && !EUI8.pixmapFailed) {
                    var desiredTier = EUI8._fullMapOpen ? EUI8.getMapZoomTier() : 0;
                    if (desiredTier !== EUI8.lastMapTier) {
                        EUI8.scheduleMinimapRedraw(desiredTier, false);
                    }
                }
            } catch (e) {}
        }
    }

    // Power & core resource HUD refresh every 20 frames (~3 Hz)
    EUI8.hudTimer++;
    if (EUI8.hudTimer < 20) return;
    EUI8.hudTimer = 0;

    var team = Vars.player != null ? Vars.player.team() : Team.sharded;

    // Power HUD calculation (reuses ObjectSet and Cons — zero allocation)
    try {
        if (EUI8._pPower) {
            EUI8._initCallbacks();
            EUI8._powerGraphs.clear();
            EUI8._powerTeam = team;
            EUI8._powerNetTotal = 0;
            EUI8._powerStored = 0;
            EUI8._powerCap = 0;

            Groups.build.each(EUI8._powerBuildCons);

            var net = Math.round(EUI8._powerNetTotal);
            var netStr = (net >= 0 ? "[#84f491]+" : "[#ff6b6b]") + net + "/s[]";
            var batStr = EUI8._powerCap > 0 ? "  [#ffd37f]" + Math.round((EUI8._powerStored / EUI8._powerCap) * 100) + "%[]" : "";
            var sepWarn = EUI8._powerGraphs.size > 1 ? "  [#ff9f43](" + EUI8._powerGraphs.size + " grids)[]" : "";
            EUI8.powerText = netStr + batStr + sepWarn;
        }
    } catch (e) {}

    // Core Resource Counter (cached item list & tags, reused scratch arrays, integer formatter)
    try {
        if (EUI8._pRes) {
            var core = team != null ? team.core() : null;
            if (core != null && core.items != null) {
                if (EUI8._allItems == null) {
                    EUI8._allItems = Vars.content.items();
                    EUI8._itemTags = new Array(EUI8._allItems.size);
                    for (var ti = 0; ti < EUI8._allItems.size; ti++) {
                        EUI8._itemTags[ti] = EUI8.getContentTag(EUI8._allItems.get(ti));
                    }
                }
                var items = EUI8._allItems;
                var parts = EUI8._resParts;
                var lines = EUI8._resLines;
                parts.length = 0;
                lines.length = 0;
                for (var i = 0; i < items.size; i++) {
                    var amt = core.items.get(items.get(i));
                    if (amt > 0) {
                        parts.push(EUI8._itemTags[i] + " " + EUI8.formatCount(amt));
                    }
                }
                for (var j = 0; j < parts.length; j += 2) {
                    if (j + 1 < parts.length) {
                        lines.push(parts[j] + "   " + parts[j + 1]);
                    } else {
                        lines.push(parts[j]);
                    }
                }
                EUI8.resText = lines.join("\n");
            } else {
                EUI8.resText = "";
            }
        }
    } catch (e) {}
}));

// 3. Draw loop for Crafter/Factory Progress, Efficiency, Unit Bars, World Resource Highlights & Live Pathfinding Lines
Events.run(Trigger.draw, run(function() {
    if (!Vars.state.isGame()) return;

    var showProgress = EUI8._pProg;
    var showEff = EUI8._pEff;
    var showUnits = EUI8._pUnits;
    var showWorldOre = EUI8._pOres && EUI8._hasSelectedOre;
    var showWorldPaths = EUI8._pPaths && EUI8.activePaths.length > 0;

    if (!showProgress && !showEff && !showUnits && !showWorldOre && !showWorldPaths) return;

    try {
        EUI8._initCallbacks();
        var bounds = Core.camera.bounds(Tmp.r1);
        var ts = Vars.tilesize;
        var scl = Math.max(Scl.scl(1), 1.0);
        var tileDp = ((ts * Core.graphics.getWidth()) / Math.max(Core.camera.width, 1)) / scl;

        Draw.z(Layer.overlayUI);

        // Zoom-adaptive World Ore & Liquid Highlighting
        if (showWorldOre) {
            if (tileDp >= 16.0) {
                var w = Vars.world.width();
                var h = Vars.world.height();
                var minTx = Math.max(0, Math.floor(bounds.x / ts));
                var minTy = Math.max(0, Math.floor(bounds.y / ts));
                var maxTx = Math.min(w - 1, Math.ceil((bounds.x + bounds.width) / ts));
                var maxTy = Math.min(h - 1, Math.ceil((bounds.y + bounds.height) / ts));

                for (var tx = minTx; tx <= maxTx; tx++) {
                    for (var ty = minTy; ty <= maxTy; ty++) {
                        var tile = Vars.world.tile(tx, ty);
                        if (tile == null) continue;

                        var matchedCol = null;
                        var drops = EUI8._classifyTileDrops(tile, EUI8._scanUseIds);
                        if (drops != null) {
                            if (drops.item != null && EUI8.selectedKeys[drops.item.key]) {
                                matchedCol = drops.item.content.color;
                            } else if (drops.liq != null && EUI8.selectedKeys[drops.liq.key]) {
                                matchedCol = drops.liq.content.color;
                            }
                        }

                        if (matchedCol != null) {
                            var wx = tx * ts;
                            var wy = ty * ts;
                            Draw.color(matchedCol, 0.30);
                            Fill.square(wx, wy, ts * 0.46);
                            Draw.color(matchedCol, 0.85);
                            Lines.stroke(0.9);
                            Lines.rect(wx - ts * 0.46, wy - ts * 0.46, ts * 0.92, ts * 0.92);
                        }
                    }
                }
            } else {
                var strokeW = tileDp >= 9.0 ? 1.2 : 1.8;
                for (var rIdx = 0; rIdx < EUI8.resList.length; rIdx++) {
                    var entry = EUI8.resList[rIdx];
                    if (!EUI8.selectedKeys[entry.key]) continue;

                    var boxes = EUI8._getBoxes(entry.key, tileDp >= 9.0 ? 1 : 0);
                    if (boxes == null || boxes.length === 0) continue;

                    var col = entry.content.color;
                    for (var bi = 0; bi < boxes.length; bi++) {
                        var box = boxes[bi];
                        var rx = box.x0 * ts - ts * 0.5;
                        var ry = box.y0 * ts - ts * 0.5;
                        var rw = (box.x1 - box.x0 + 1) * ts;
                        var rh = (box.y1 - box.y0 + 1) * ts;

                        if (rx + rw < bounds.x || rx > bounds.x + bounds.width || ry + rh < bounds.y || ry > bounds.y + bounds.height) {
                            continue;
                        }
                        Draw.color(col, 0.25);
                        Fill.rect(rx + rw * 0.5, ry + rh * 0.5, rw, rh);
                        Draw.color(col, 0.9);
                        Lines.stroke(strokeW);
                        Lines.rect(rx, ry, rw, rh);
                    }
                }
            }
        }

        // World Unit Pathfinding Overlay (compressed segments, dark outline, directional arrows, flyer spawn ring & overlap offset)
        if (showWorldPaths) {
            var lineW = Mathf.clamp(1.6 / Math.max(tileDp / 14.0, 0.28), 1.4, 7.0);
            var padB = 64.0;
            var minBx = bounds.x - padB;
            var minBy = bounds.y - padB;
            var maxBx = bounds.x + bounds.width + padB;
            var maxBy = bounds.y + bounds.height + padB;

            for (var pi = 0; pi < EUI8.activePaths.length; pi++) {
                var ap = EUI8.activePaths[pi];
                var pts = ap.pts;
                if (pts == null || pts.length < 4) continue;

                var oCnt = ap.dashCnt || 1;
                var oIdx = ap.dashIdx || 0;
                var shiftPx = (oCnt > 1) ? ((oIdx - (oCnt - 1) * 0.5) * (lineW * 1.15)) : 0;

                for (var pass = 0; pass < 2; pass++) {
                    if (pass === 0) {
                        Draw.color(Color.black, 0.55);
                        Lines.stroke(lineW + 1.4);
                    } else {
                        Draw.color(ap.color, 0.92);
                        Lines.stroke(lineW);
                    }

                    for (var s = 0; s < pts.length - 2; s += 2) {
                        var x1 = (ap.isAir && s === 0 && typeof ap.startWX === "number") ? ap.startWX : (pts[s] * ts);
                        var y1 = (ap.isAir && s === 0 && typeof ap.startWY === "number") ? ap.startWY : (pts[s + 1] * ts);
                        var x2 = pts[s + 2] * ts;
                        var y2 = pts[s + 3] * ts;

                        var segDx = x2 - x1;
                        var segDy = y2 - y1;
                        var segLen = Math.sqrt(segDx * segDx + segDy * segDy);
                        if (segLen < 0.01) continue;

                        if (shiftPx !== 0) {
                            var nx = -segDy / segLen;
                            var ny = segDx / segLen;
                            x1 += nx * shiftPx;
                            y1 += ny * shiftPx;
                            x2 += nx * shiftPx;
                            y2 += ny * shiftPx;
                        }

                        if (Math.max(x1, x2) < minBx || Math.min(x1, x2) > maxBx || Math.max(y1, y2) < minBy || Math.min(y1, y2) > maxBy) {
                            continue;
                        }

                        Lines.line(x1, y1, x2, y2);

                        if (pass === 1 && segLen >= ts * 5.0) {
                            var stepDist = ap.isAir ? (ts * 10.0) : (ts * 8.0);
                            var numArr = Math.min(16, Math.floor(segLen / stepDist));
                            if (numArr >= 1) {
                                var ux = segDx / segLen;
                                var uy = segDy / segLen;
                                var aSize = lineW * 2.5;
                                for (var ai = 1; ai <= numArr; ai++) {
                                    var frac = ai / (numArr + 1);
                                    var ax = x1 + segDx * frac;
                                    var ay = y1 + segDy * frac;
                                    if (ax < minBx || ax > maxBx || ay < minBy || ay > maxBy) continue;
                                    Lines.line(ax, ay, ax - ux * aSize - uy * aSize * 0.65, ay - uy * aSize + ux * aSize * 0.65);
                                    Lines.line(ax, ay, ax - ux * aSize + uy * aSize * 0.65, ay - uy * aSize - ux * aSize * 0.65);
                                }
                            }
                        }
                    }
                }

                // Air spawn ring marker
                if (ap.isAir && typeof ap.startWX === "number") {
                    if (ap.startWX >= minBx && ap.startWX <= maxBx && ap.startWY >= minBy && ap.startWY <= maxBy) {
                        Draw.color(Color.black, 0.7);
                        Lines.stroke(lineW + 1.4);
                        Lines.circle(ap.startWX, ap.startWY, ts * 1.4);
                        Draw.color(ap.color, 0.95);
                        Lines.stroke(lineW);
                        Lines.circle(ap.startWX, ap.startWY, ts * 1.4);
                    }
                }

                // Intermediate Air priority target markers (diamonds)
                if (ap.isAir && ap.midPts != null && ap.midPts.length > 0) {
                    var dr = ts * 0.55;
                    for (var mi = 0; mi < ap.midPts.length; mi++) {
                        var mp = ap.midPts[mi];
                        var mpx = mp.x * ts;
                        var mpy = mp.y * ts;
                        if (mpx < minBx || mpx > maxBx || mpy < minBy || mpy > maxBy) continue;
                        Draw.color(Color.black, 0.72);
                        Lines.stroke(lineW + 1.3);
                        Lines.line(mpx, mpy + dr, mpx + dr, mpy);
                        Lines.line(mpx + dr, mpy, mpx, mpy - dr);
                        Lines.line(mpx, mpy - dr, mpx - dr, mpy);
                        Lines.line(mpx - dr, mpy, mpx, mpy + dr);
                        Draw.color(ap.color, 0.95);
                        Lines.stroke(lineW);
                        Lines.line(mpx, mpy + dr, mpx + dr, mpy);
                        Lines.line(mpx + dr, mpy, mpx, mpy - dr);
                        Lines.line(mpx, mpy - dr, mpx - dr, mpy);
                        Lines.line(mpx - dr, mpy, mpx, mpy + dr);
                    }
                }

                // Target marker box
                if (ap.targetX >= 0 && ap.targetY >= 0) {
                    var tgx = ap.targetX * ts;
                    var tgy = ap.targetY * ts;
                    if (tgx >= minBx && tgx <= maxBx && tgy >= minBy && tgy <= maxBy) {
                        var mHalf = ts * 0.65;
                        Draw.color(Color.black, 0.7);
                        Lines.stroke(lineW + 1.6);
                        Lines.rect(tgx - mHalf, tgy - mHalf, mHalf * 2.0, mHalf * 2.0);
                        Draw.color(ap.color, 0.95);
                        Lines.stroke(lineW);
                        Lines.rect(tgx - mHalf, tgy - mHalf, mHalf * 2.0, mHalf * 2.0);
                    }
                }
            }
        }

        // Building overlays (reuses Cons callback — ZERO per-frame Proxy allocations!)
        if (showProgress || showEff) {
            EUI8._drawBounds = bounds;
            EUI8._drawShowProg = showProgress;
            EUI8._drawShowEff = showEff;
            Groups.build.each(EUI8._drawBuildCons);
        }

        // Crash-safe Unit Health & Shield Bars (reuses Cons callback — ZERO per-frame Proxy allocations!)
        if (showUnits) {
            EUI8._drawBounds = bounds;
            Groups.unit.each(EUI8._drawUnitCons);
        }

        Draw.reset();
    } catch (e) {
        Draw.reset();
    }
}));

// 4. Fallback UI overlay ONLY if pixmap mode couldn't run
Events.run(Trigger.uiDrawEnd, run(function() {
    if (EUI8.pixmapMode) return;
    if (!Vars.state.isGame() || !EUI8._fullMapOpen) return;
    var showOres = EUI8._pOres && EUI8._hasSelectedOre;
    var showPaths = EUI8._pPaths && EUI8.activePaths.length > 0;
    if (!showOres && !showPaths) return;

    try {
        var tier = EUI8.getMapZoomTier();
        var w = Vars.world.width();
        var h = Vars.world.height();
        if (w <= 0 || h <= 0) return;

        var mf = Vars.ui.minimapfrag;
        var panx = Number(EUI8.getField(mf, "panx"));
        var pany = Number(EUI8.getField(mf, "pany"));
        var zoom = Number(EUI8.getField(mf, "zoom"));
        if (isNaN(panx)) panx = 0;
        if (isNaN(pany)) pany = 0;
        if (isNaN(zoom) || zoom <= 0) zoom = 1;

        var sw = Core.graphics.getWidth();
        var sh = Core.graphics.getHeight();
        var base = Math.min(sw, sh) * 0.9;
        var rw = w >= h ? base : base * (w / h);
        var rh = h >= w ? base : base * (h / w);
        var cx = sw / 2.0;
        var cy = sh / 2.0;

        if (showOres) {
            for (var rIdx = 0; rIdx < EUI8.resList.length; rIdx++) {
                var entry = EUI8.resList[rIdx];
                if (!EUI8.selectedKeys[entry.key]) continue;

                var boxes = EUI8._getBoxes(entry.key, tier >= 1 ? 1 : 0);
                if (boxes == null || boxes.length === 0) continue;

                var col = entry.content.color;
                for (var i = 0; i < boxes.length; i++) {
                    var box = boxes[i];
                    var x0 = cx + ((box.x0 - w / 2.0 - panx) / w) * rw * zoom;
                    var y0 = cy + ((box.y0 - h / 2.0 - pany) / h) * rh * zoom;
                    var x1 = cx + ((box.x1 + 1 - w / 2.0 - panx) / w) * rw * zoom;
                    var y1 = cy + ((box.y1 + 1 - h / 2.0 - pany) / h) * rh * zoom;

                    var bw = Math.max(x1 - x0, 6.0);
                    var bh = Math.max(y1 - y0, 6.0);
                    var bx = (x0 + x1) * 0.5;
                    var by = (y0 + y1) * 0.5;

                    if (bx + bw < 0 || bx - bw > sw || by + bh < 0 || by - bh > sh) continue;

                    Draw.color(col, 0.45);
                    Fill.rect(bx, by, bw, bh);
                    Draw.color(col, 0.95);
                    Lines.stroke(2.0);
                    Lines.rect(bx - bw * 0.5, by - bh * 0.5, bw, bh);
                }
            }
        }

        if (showPaths) {
            for (var pi = 0; pi < EUI8.activePaths.length; pi++) {
                var ap = EUI8.activePaths[pi];
                var pts = ap.pts;
                if (pts == null || pts.length < 4) continue;
                Draw.color(ap.color, 0.95);
                Lines.stroke(2.5);
                for (var s = 0; s < pts.length - 2; s += 2) {
                    var sx1 = cx + ((pts[s] - w / 2.0 - panx) / w) * rw * zoom;
                    var sy1 = cy + ((pts[s + 1] - h / 2.0 - pany) / h) * rh * zoom;
                    var sx2 = cx + ((pts[s + 2] - w / 2.0 - panx) / w) * rw * zoom;
                    var sy2 = cy + ((pts[s + 3] - h / 2.0 - pany) / h) * rh * zoom;
                    Lines.line(sx1, sy1, sx2, sy2);
                }
            }
        }
        Draw.reset();
    } catch (e) {
        Draw.reset();
    }
}));
