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
	    name: string;
	    iconUrl: string;
	    unlocked: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Achievement(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.iconUrl = source["iconUrl"];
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

export namespace settings {
	
	export class Settings {
	    introVideoPath: string;
	    introVideoFit: string;
	    playIntroOnFullscreen: boolean;
	    theme: string;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.introVideoPath = source["introVideoPath"];
	        this.introVideoFit = source["introVideoFit"];
	        this.playIntroOnFullscreen = source["playIntroOnFullscreen"];
	        this.theme = source["theme"];
	    }
	}

}

