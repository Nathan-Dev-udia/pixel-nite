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
	
	export class Game {
	    id: string;
	    title: string;
	    executablePath: string;
	    workingDir: string;
	    args: string;
	    coverDataUrl: string;
	    emulateXInput: boolean;
	    playTimeSeconds: number;
	    lastPlayedAt: string;
	    createdAt: string;
	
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
	        this.emulateXInput = source["emulateXInput"];
	        this.playTimeSeconds = source["playTimeSeconds"];
	        this.lastPlayedAt = source["lastPlayedAt"];
	        this.createdAt = source["createdAt"];
	    }
	}
	export class GameInput {
	    title: string;
	    executablePath: string;
	    workingDir: string;
	    args: string;
	    coverDataUrl: string;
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
	        this.emulateXInput = source["emulateXInput"];
	    }
	}

}

