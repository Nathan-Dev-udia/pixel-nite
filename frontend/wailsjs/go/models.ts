export namespace captures {
	
	export class Capture {
	    id: string;
	    gameId: string;
	    gameTitle: string;
	    fileName: string;
	    width: number;
	    height: number;
	    createdAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Capture(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.gameId = source["gameId"];
	        this.gameTitle = source["gameTitle"];
	        this.fileName = source["fileName"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.createdAt = source["createdAt"];
	    }
	}

}

export namespace inputbridge {
	
	export class ControllerTelemetry {
	    name: string;
	    kind: string;
	    batteryPercent: number;
	    batteryLabel: string;
	    isCharging: boolean;
	    isWired: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ControllerTelemetry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.kind = source["kind"];
	        this.batteryPercent = source["batteryPercent"];
	        this.batteryLabel = source["batteryLabel"];
	        this.isCharging = source["isCharging"];
	        this.isWired = source["isWired"];
	    }
	}
	export class Status {
	    vigemInstalled: boolean;
	    hidHideInstalled: boolean;
	    sidecarAvailable: boolean;
	    sidecarPath: string;
	    activeGameId: string;
	    mode: string;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.vigemInstalled = source["vigemInstalled"];
	        this.hidHideInstalled = source["hidHideInstalled"];
	        this.sidecarAvailable = source["sidecarAvailable"];
	        this.sidecarPath = source["sidecarPath"];
	        this.activeGameId = source["activeGameId"];
	        this.mode = source["mode"];
	        this.message = source["message"];
	    }
	}

}

export namespace library {
	
	export class Achievement {
	    apiName?: string;
	    name: string;
	    description?: string;
	    iconUrl: string;
	    hidden?: boolean;
	    unlocked: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Achievement(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.apiName = source["apiName"];
	        this.name = source["name"];
	        this.description = source["description"];
	        this.iconUrl = source["iconUrl"];
	        this.hidden = source["hidden"];
	        this.unlocked = source["unlocked"];
	    }
	}
	export class Game {
	    id: string;
	    title: string;
	    executablePath: string;
	    workingDir: string;
	    args: string;
	    coverDataUrl: string;
	    heroDataUrl?: string;
	    emulateXInput: boolean;
	    playTimeSeconds: number;
	    lastPlayedAt: string;
	    createdAt: string;
	    steamAppId?: number;
	    synopsis?: string;
	    developer?: string;
	    releaseDate?: string;
	    genres?: string[];
	    coverUrl?: string;
	    heroUrl?: string;
	    achievementsTotal?: number;
	    achievementsUnlocked?: number;
	    achievements?: Achievement[];
	
	    static createFrom(source: any = {}) {
	        return new Game(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.executablePath = source["executablePath"];
	        this.workingDir = source["workingDir"];
	        this.args = source["args"];
	        this.coverDataUrl = source["coverDataUrl"];
	        this.heroDataUrl = source["heroDataUrl"];
	        this.emulateXInput = source["emulateXInput"];
	        this.playTimeSeconds = source["playTimeSeconds"];
	        this.lastPlayedAt = source["lastPlayedAt"];
	        this.createdAt = source["createdAt"];
	        this.steamAppId = source["steamAppId"];
	        this.synopsis = source["synopsis"];
	        this.developer = source["developer"];
	        this.releaseDate = source["releaseDate"];
	        this.genres = source["genres"];
	        this.coverUrl = source["coverUrl"];
	        this.heroUrl = source["heroUrl"];
	        this.achievementsTotal = source["achievementsTotal"];
	        this.achievementsUnlocked = source["achievementsUnlocked"];
	        this.achievements = this.convertValues(source["achievements"], Achievement);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class GameInput {
	    title: string;
	    executablePath: string;
	    workingDir: string;
	    args: string;
	    coverDataUrl: string;
	    heroDataUrl?: string;
	    emulateXInput: boolean;
	
	    static createFrom(source: any = {}) {
	        return new GameInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.executablePath = source["executablePath"];
	        this.workingDir = source["workingDir"];
	        this.args = source["args"];
	        this.coverDataUrl = source["coverDataUrl"];
	        this.heroDataUrl = source["heroDataUrl"];
	        this.emulateXInput = source["emulateXInput"];
	    }
	}

}

export namespace metadata {
	
	export class SearchResult {
	    appId: number;
	    name: string;
	    tinyImage: string;
	
	    static createFrom(source: any = {}) {
	        return new SearchResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.appId = source["appId"];
	        this.name = source["name"];
	        this.tinyImage = source["tinyImage"];
	    }
	}

}

export namespace scanner {
	
	export class Candidate {
	    title: string;
	    executablePath: string;
	    workingDir: string;
	    folderName: string;
	    relativePath: string;
	    fileName: string;
	    sizeBytes: number;
	    likelyGame: boolean;
	    recommended: boolean;
	    filteredReason?: string;
	    alreadyAdded: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Candidate(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.executablePath = source["executablePath"];
	        this.workingDir = source["workingDir"];
	        this.folderName = source["folderName"];
	        this.relativePath = source["relativePath"];
	        this.fileName = source["fileName"];
	        this.sizeBytes = source["sizeBytes"];
	        this.likelyGame = source["likelyGame"];
	        this.recommended = source["recommended"];
	        this.filteredReason = source["filteredReason"];
	        this.alreadyAdded = source["alreadyAdded"];
	    }
	}
	export class ScanResult {
	    rootDir: string;
	    candidates: Candidate[];
	    totalScanned: number;
	    filteredCount: number;
	    alreadyInLib: number;
	
	    static createFrom(source: any = {}) {
	        return new ScanResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.rootDir = source["rootDir"];
	        this.candidates = this.convertValues(source["candidates"], Candidate);
	        this.totalScanned = source["totalScanned"];
	        this.filteredCount = source["filteredCount"];
	        this.alreadyInLib = source["alreadyInLib"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace settings {
	
	export class ControllerSettings {
	    lightbarMode: string;
	    lightbarColor: string;
	    leftStickDeadzone: number;
	    rightStickDeadzone: number;
	    triggerDeadzone: number;
	    invertLeftY: boolean;
	    invertRightY: boolean;
	    swapFaceButtons: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ControllerSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.lightbarMode = source["lightbarMode"];
	        this.lightbarColor = source["lightbarColor"];
	        this.leftStickDeadzone = source["leftStickDeadzone"];
	        this.rightStickDeadzone = source["rightStickDeadzone"];
	        this.triggerDeadzone = source["triggerDeadzone"];
	        this.invertLeftY = source["invertLeftY"];
	        this.invertRightY = source["invertRightY"];
	        this.swapFaceButtons = source["swapFaceButtons"];
	    }
	}
	export class Settings {
	    introVideoPath: string;
	    introVideoByTheme: Record<string, string>;
	    introVideoFit: string;
	    playIntroOnFullscreen: boolean;
	    theme: string;
	    scanFolders: string[];
	    controller: ControllerSettings;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.introVideoPath = source["introVideoPath"];
	        this.introVideoByTheme = source["introVideoByTheme"];
	        this.introVideoFit = source["introVideoFit"];
	        this.playIntroOnFullscreen = source["playIntroOnFullscreen"];
	        this.theme = source["theme"];
	        this.scanFolders = source["scanFolders"];
	        this.controller = this.convertValues(source["controller"], ControllerSettings);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

