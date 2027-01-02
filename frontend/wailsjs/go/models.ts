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

export namespace deals {
	
	export class StoreOffer {
	    storeId: string;
	    storeName: string;
	    priceBrl: number;
	    originalPriceBrl: number;
	    discountPercent: number;
	    isPromo: boolean;
	    priceLabel: string;
	    originalLabel: string;
	    isEstimatedBrl: boolean;
	    url: string;
	    currency: string;
	
	    static createFrom(source: any = {}) {
	        return new StoreOffer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.storeId = source["storeId"];
	        this.storeName = source["storeName"];
	        this.priceBrl = source["priceBrl"];
	        this.originalPriceBrl = source["originalPriceBrl"];
	        this.discountPercent = source["discountPercent"];
	        this.isPromo = source["isPromo"];
	        this.priceLabel = source["priceLabel"];
	        this.originalLabel = source["originalLabel"];
	        this.isEstimatedBrl = source["isEstimatedBrl"];
	        this.url = source["url"];
	        this.currency = source["currency"];
	    }
	}
	export class GameDealGroup {
	    id: string;
	    title: string;
	    coverUrl: string;
	    portraitCoverUrl: string;
	    fallbackCoverUrl: string;
	    heroUrl: string;
	    steamAppId: number;
	    bestPriceBrl: number;
	    bestPriceLabel: string;
	    bestStoreName: string;
	    maxDiscountPercent: number;
	    hasDiscount: boolean;
	    offers: StoreOffer[];
	
	    static createFrom(source: any = {}) {
	        return new GameDealGroup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.coverUrl = source["coverUrl"];
	        this.portraitCoverUrl = source["portraitCoverUrl"];
	        this.fallbackCoverUrl = source["fallbackCoverUrl"];
	        this.heroUrl = source["heroUrl"];
	        this.steamAppId = source["steamAppId"];
	        this.bestPriceBrl = source["bestPriceBrl"];
	        this.bestPriceLabel = source["bestPriceLabel"];
	        this.bestStoreName = source["bestStoreName"];
	        this.maxDiscountPercent = source["maxDiscountPercent"];
	        this.hasDiscount = source["hasDiscount"];
	        this.offers = this.convertValues(source["offers"], StoreOffer);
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
	export class MediaTrailer {
	    id: number;
	    name: string;
	    thumbUrl: string;
	    hlsUrl: string;
	    mp4Url: string;
	    webmUrl: string;
	
	    static createFrom(source: any = {}) {
	        return new MediaTrailer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.thumbUrl = source["thumbUrl"];
	        this.hlsUrl = source["hlsUrl"];
	        this.mp4Url = source["mp4Url"];
	        this.webmUrl = source["webmUrl"];
	    }
	}
	export class MediaScreenshot {
	    id: number;
	    thumbUrl: string;
	    fullUrl: string;
	
	    static createFrom(source: any = {}) {
	        return new MediaScreenshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.thumbUrl = source["thumbUrl"];
	        this.fullUrl = source["fullUrl"];
	    }
	}
	export class GameMediaInfo {
	    steamAppId: number;
	    title: string;
	    shortDescription: string;
	    releaseDate: string;
	    developers: string[];
	    publishers: string[];
	    genres: string[];
	    headerImage: string;
	    heroImage: string;
	    screenshots: MediaScreenshot[];
	    trailers: MediaTrailer[];
	
	    static createFrom(source: any = {}) {
	        return new GameMediaInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.steamAppId = source["steamAppId"];
	        this.title = source["title"];
	        this.shortDescription = source["shortDescription"];
	        this.releaseDate = source["releaseDate"];
	        this.developers = source["developers"];
	        this.publishers = source["publishers"];
	        this.genres = source["genres"];
	        this.headerImage = source["headerImage"];
	        this.heroImage = source["heroImage"];
	        this.screenshots = this.convertValues(source["screenshots"], MediaScreenshot);
	        this.trailers = this.convertValues(source["trailers"], MediaTrailer);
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
	export class SteamUserReview {
	    author: string;
	    recommended: boolean;
	    hoursLabel: string;
	    datePosted: string;
	    helpfulText: string;
	    content: string;
	
	    static createFrom(source: any = {}) {
	        return new SteamUserReview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.author = source["author"];
	        this.recommended = source["recommended"];
	        this.hoursLabel = source["hoursLabel"];
	        this.datePosted = source["datePosted"];
	        this.helpfulText = source["helpfulText"];
	        this.content = source["content"];
	    }
	}
	export class SteamReviewSummary {
	    label: string;
	    percentPositive: number;
	    reviewCount: number;
	    score: number;
	    ptbrLabel: string;
	    ptbrPercentPositive: number;
	    ptbrReviewCount: number;
	
	    static createFrom(source: any = {}) {
	        return new SteamReviewSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.label = source["label"];
	        this.percentPositive = source["percentPositive"];
	        this.reviewCount = source["reviewCount"];
	        this.score = source["score"];
	        this.ptbrLabel = source["ptbrLabel"];
	        this.ptbrPercentPositive = source["ptbrPercentPositive"];
	        this.ptbrReviewCount = source["ptbrReviewCount"];
	    }
	}
	export class GameReviewsInfo {
	    steamAppId: number;
	    summary: SteamReviewSummary;
	    reviews: SteamUserReview[];
	
	    static createFrom(source: any = {}) {
	        return new GameReviewsInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.steamAppId = source["steamAppId"];
	        this.summary = this.convertValues(source["summary"], SteamReviewSummary);
	        this.reviews = this.convertValues(source["reviews"], SteamUserReview);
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

export namespace emulators {
	
	export class EmulatorPreset {
	    id: string;
	    name: string;
	    platform: string;
	    argsTemplate: string;
	    extensions: string[];
	    exeHints: string[];
	
	    static createFrom(source: any = {}) {
	        return new EmulatorPreset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.platform = source["platform"];
	        this.argsTemplate = source["argsTemplate"];
	        this.extensions = source["extensions"];
	        this.exeHints = source["exeHints"];
	    }
	}
	export class EmulatorProfile {
	    id: string;
	    name: string;
	    platform: string;
	    executablePath: string;
	    argsTemplate: string;
	    romsFolder: string;
	    extensions: string[];
	    emulateXInput: boolean;
	
	    static createFrom(source: any = {}) {
	        return new EmulatorProfile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.platform = source["platform"];
	        this.executablePath = source["executablePath"];
	        this.argsTemplate = source["argsTemplate"];
	        this.romsFolder = source["romsFolder"];
	        this.extensions = source["extensions"];
	        this.emulateXInput = source["emulateXInput"];
	    }
	}
	export class RomCandidate {
	    title: string;
	    romPath: string;
	    fileName: string;
	    sizeBytes: number;
	    alreadyAdded: boolean;
	
	    static createFrom(source: any = {}) {
	        return new RomCandidate(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.romPath = source["romPath"];
	        this.fileName = source["fileName"];
	        this.sizeBytes = source["sizeBytes"];
	        this.alreadyAdded = source["alreadyAdded"];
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
	export class BatchUpdateInput {
	    gameIds: string[];
	    setCompletionStatus?: string;
	    addTags?: string[];
	    removeTags?: string[];
	    setEmulateXInput?: boolean;
	    setPlatform?: string;
	    deleteGames?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new BatchUpdateInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.gameIds = source["gameIds"];
	        this.setCompletionStatus = source["setCompletionStatus"];
	        this.addTags = source["addTags"];
	        this.removeTags = source["removeTags"];
	        this.setEmulateXInput = source["setEmulateXInput"];
	        this.setPlatform = source["setPlatform"];
	        this.deleteGames = source["deleteGames"];
	    }
	}
	export class LaunchOption {
	    id: string;
	    name: string;
	    executablePath?: string;
	    args?: string;
	    workingDir?: string;
	
	    static createFrom(source: any = {}) {
	        return new LaunchOption(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.executablePath = source["executablePath"];
	        this.args = source["args"];
	        this.workingDir = source["workingDir"];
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
	    emulateXInputManual?: boolean;
	    playTimeSeconds: number;
	    lastPlayedAt: string;
	    createdAt: string;
	    steamAppId?: number;
	    source?: string;
	    synopsis?: string;
	    developer?: string;
	    releaseDate?: string;
	    genres?: string[];
	    coverUrl?: string;
	    squareCoverUrl?: string;
	    portraitCoverUrl?: string;
	    heroUrl?: string;
	    achievementsTotal?: number;
	    achievementsUnlocked?: number;
	    achievements?: Achievement[];
	    completionStatus?: string;
	    completionStatusManual?: boolean;
	    tags?: string[];
	    platform?: string;
	    emulatorId?: string;
	    romPath?: string;
	    launchOptions?: LaunchOption[];
	    preLaunchScript?: string;
	    postExitScript?: string;
	    removed?: boolean;
	    removedAt?: string;
	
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
	        this.emulateXInputManual = source["emulateXInputManual"];
	        this.playTimeSeconds = source["playTimeSeconds"];
	        this.lastPlayedAt = source["lastPlayedAt"];
	        this.createdAt = source["createdAt"];
	        this.steamAppId = source["steamAppId"];
	        this.source = source["source"];
	        this.synopsis = source["synopsis"];
	        this.developer = source["developer"];
	        this.releaseDate = source["releaseDate"];
	        this.genres = source["genres"];
	        this.coverUrl = source["coverUrl"];
	        this.squareCoverUrl = source["squareCoverUrl"];
	        this.portraitCoverUrl = source["portraitCoverUrl"];
	        this.heroUrl = source["heroUrl"];
	        this.achievementsTotal = source["achievementsTotal"];
	        this.achievementsUnlocked = source["achievementsUnlocked"];
	        this.achievements = this.convertValues(source["achievements"], Achievement);
	        this.completionStatus = source["completionStatus"];
	        this.completionStatusManual = source["completionStatusManual"];
	        this.tags = source["tags"];
	        this.platform = source["platform"];
	        this.emulatorId = source["emulatorId"];
	        this.romPath = source["romPath"];
	        this.launchOptions = this.convertValues(source["launchOptions"], LaunchOption);
	        this.preLaunchScript = source["preLaunchScript"];
	        this.postExitScript = source["postExitScript"];
	        this.removed = source["removed"];
	        this.removedAt = source["removedAt"];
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
	    completionStatus?: string;
	    tags?: string[];
	    platform?: string;
	    emulatorId?: string;
	    romPath?: string;
	    launchOptions?: LaunchOption[];
	    preLaunchScript?: string;
	    postExitScript?: string;
	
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
	        this.completionStatus = source["completionStatus"];
	        this.tags = source["tags"];
	        this.platform = source["platform"];
	        this.emulatorId = source["emulatorId"];
	        this.romPath = source["romPath"];
	        this.launchOptions = this.convertValues(source["launchOptions"], LaunchOption);
	        this.preLaunchScript = source["preLaunchScript"];
	        this.postExitScript = source["postExitScript"];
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

export namespace media {
	
	export class AppInfo {
	    id: string;
	    name: string;
	    subtitle: string;
	    category: string;
	    accentColor: string;
	    installed: boolean;
	    installSource: string;
	    installDetail: string;
	    canLaunch: boolean;
	    supportsGamepad: boolean;
	    aumid: string;
	    webUrl: string;
	    storeUrl: string;
	    windowTitleHint: string;
	
	    static createFrom(source: any = {}) {
	        return new AppInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.subtitle = source["subtitle"];
	        this.category = source["category"];
	        this.accentColor = source["accentColor"];
	        this.installed = source["installed"];
	        this.installSource = source["installSource"];
	        this.installDetail = source["installDetail"];
	        this.canLaunch = source["canLaunch"];
	        this.supportsGamepad = source["supportsGamepad"];
	        this.aumid = source["aumid"];
	        this.webUrl = source["webUrl"];
	        this.storeUrl = source["storeUrl"];
	        this.windowTitleHint = source["windowTitleHint"];
	    }
	}
	export class LaunchResult {
	    appId: string;
	    appName: string;
	    launchMode: string;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new LaunchResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.appId = source["appId"];
	        this.appName = source["appName"];
	        this.launchMode = source["launchMode"];
	        this.message = source["message"];
	    }
	}
	export class SessionState {
	    active: boolean;
	    appId: string;
	    appName: string;
	    launchMode: string;
	    controllerMode: boolean;
	    windowAlive: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SessionState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.active = source["active"];
	        this.appId = source["appId"];
	        this.appName = source["appName"];
	        this.launchMode = source["launchMode"];
	        this.controllerMode = source["controllerMode"];
	        this.windowAlive = source["windowAlive"];
	    }
	}

}

export namespace metadata {
	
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
	export class GameMetadata {
	    steamAppId: number;
	    title: string;
	    synopsis: string;
	    developer: string;
	    releaseDate: string;
	    genres: string[];
	    coverUrl: string;
	    squareCoverUrl?: string;
	    portraitCoverUrl?: string;
	    heroUrl: string;
	    achievementsTotal: number;
	    achievementsUnlocked: number;
	    achievements: Achievement[];
	
	    static createFrom(source: any = {}) {
	        return new GameMetadata(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.steamAppId = source["steamAppId"];
	        this.title = source["title"];
	        this.synopsis = source["synopsis"];
	        this.developer = source["developer"];
	        this.releaseDate = source["releaseDate"];
	        this.genres = source["genres"];
	        this.coverUrl = source["coverUrl"];
	        this.squareCoverUrl = source["squareCoverUrl"];
	        this.portraitCoverUrl = source["portraitCoverUrl"];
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

export namespace ondapixel {
	
	export class AudioTrackInfo {
	    id: string;
	    trackNumber: number;
	    audioIndex: number;
	    label: string;
	    language: string;
	    codec: string;
	    channels: number;
	    isDefault: boolean;
	
	    static createFrom(source: any = {}) {
	        return new AudioTrackInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.trackNumber = source["trackNumber"];
	        this.audioIndex = source["audioIndex"];
	        this.label = source["label"];
	        this.language = source["language"];
	        this.codec = source["codec"];
	        this.channels = source["channels"];
	        this.isDefault = source["isDefault"];
	    }
	}
	export class Episode {
	    id: number;
	    series_id: number;
	    season_number: number;
	    episode_number: number;
	    title: string;
	    overview: string;
	    still_path: string;
	    file_path: string;
	    duration: number;
	    current_time: number;
	    updated_at: string;
	
	    static createFrom(source: any = {}) {
	        return new Episode(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.series_id = source["series_id"];
	        this.season_number = source["season_number"];
	        this.episode_number = source["episode_number"];
	        this.title = source["title"];
	        this.overview = source["overview"];
	        this.still_path = source["still_path"];
	        this.file_path = source["file_path"];
	        this.duration = source["duration"];
	        this.current_time = source["current_time"];
	        this.updated_at = source["updated_at"];
	    }
	}
	export class FolderEntry {
	    name: string;
	    path: string;
	    hasSubdirs: boolean;
	    kind: string;
	
	    static createFrom(source: any = {}) {
	        return new FolderEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.hasSubdirs = source["hasSubdirs"];
	        this.kind = source["kind"];
	    }
	}
	export class FolderListing {
	    currentPath: string;
	    parentPath: string;
	    isRoot: boolean;
	    entries: FolderEntry[];
	
	    static createFrom(source: any = {}) {
	        return new FolderListing(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.currentPath = source["currentPath"];
	        this.parentPath = source["parentPath"];
	        this.isRoot = source["isRoot"];
	        this.entries = this.convertValues(source["entries"], FolderEntry);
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
	export class Season {
	    season_number: number;
	    episodes: Episode[];
	
	    static createFrom(source: any = {}) {
	        return new Season(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.season_number = source["season_number"];
	        this.episodes = this.convertValues(source["episodes"], Episode);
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
	export class Series {
	    id: number;
	    tmdb_id: number;
	    title: string;
	    overview: string;
	    poster_path: string;
	    backdrop_path: string;
	    rating: number;
	    genres: string;
	    release_year: string;
	    cast: string;
	    seasons: Season[];
	
	    static createFrom(source: any = {}) {
	        return new Series(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.tmdb_id = source["tmdb_id"];
	        this.title = source["title"];
	        this.overview = source["overview"];
	        this.poster_path = source["poster_path"];
	        this.backdrop_path = source["backdrop_path"];
	        this.rating = source["rating"];
	        this.genres = source["genres"];
	        this.release_year = source["release_year"];
	        this.cast = source["cast"];
	        this.seasons = this.convertValues(source["seasons"], Season);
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
	export class Movie {
	    id: number;
	    title: string;
	    file_path: string;
	    overview: string;
	    poster_path: string;
	    current_time: number;
	    duration: number;
	    updated_at: string;
	    cast: string;
	    rating: number;
	    release_date: string;
	    genres: string;
	    budget: number;
	    revenue: number;
	
	    static createFrom(source: any = {}) {
	        return new Movie(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.file_path = source["file_path"];
	        this.overview = source["overview"];
	        this.poster_path = source["poster_path"];
	        this.current_time = source["current_time"];
	        this.duration = source["duration"];
	        this.updated_at = source["updated_at"];
	        this.cast = source["cast"];
	        this.rating = source["rating"];
	        this.release_date = source["release_date"];
	        this.genres = source["genres"];
	        this.budget = source["budget"];
	        this.revenue = source["revenue"];
	    }
	}
	export class LibrarySnapshot {
	    movies: Movie[];
	    series: Series[];
	    movieFolders: string[];
	    seriesFolders: string[];
	    hasTmdbKey: boolean;
	    tmdbKeySource: string;
	    streamBaseUrl: string;
	
	    static createFrom(source: any = {}) {
	        return new LibrarySnapshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.movies = this.convertValues(source["movies"], Movie);
	        this.series = this.convertValues(source["series"], Series);
	        this.movieFolders = source["movieFolders"];
	        this.seriesFolders = source["seriesFolders"];
	        this.hasTmdbKey = source["hasTmdbKey"];
	        this.tmdbKeySource = source["tmdbKeySource"];
	        this.streamBaseUrl = source["streamBaseUrl"];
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
	export class SubtitleTrack {
	    id: string;
	    label: string;
	    language: string;
	    path: string;
	    trackNumber: number;
	    source: string;
	
	    static createFrom(source: any = {}) {
	        return new SubtitleTrack(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.label = source["label"];
	        this.language = source["language"];
	        this.path = source["path"];
	        this.trackNumber = source["trackNumber"];
	        this.source = source["source"];
	    }
	}
	export class MediaTracksInfo {
	    audioTracks: AudioTrackInfo[];
	    subtitles: SubtitleTrack[];
	    videoWidth: number;
	    videoHeight: number;
	    videoCodec: string;
	    ffmpegAvailable: boolean;
	
	    static createFrom(source: any = {}) {
	        return new MediaTracksInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.audioTracks = this.convertValues(source["audioTracks"], AudioTrackInfo);
	        this.subtitles = this.convertValues(source["subtitles"], SubtitleTrack);
	        this.videoWidth = source["videoWidth"];
	        this.videoHeight = source["videoHeight"];
	        this.videoCodec = source["videoCodec"];
	        this.ffmpegAvailable = source["ffmpegAvailable"];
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
	
	
	
	
	export class TMDBSearchResult {
	    id: number;
	    title: string;
	    original_title: string;
	    release_date: string;
	    poster_path: string;
	    overview: string;
	
	    static createFrom(source: any = {}) {
	        return new TMDBSearchResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.original_title = source["original_title"];
	        this.release_date = source["release_date"];
	        this.poster_path = source["poster_path"];
	        this.overview = source["overview"];
	    }
	}

}

export namespace plugins {
	
	export class GlobalScripts {
	    preLaunchScript: string;
	    postExitScript: string;
	
	    static createFrom(source: any = {}) {
	        return new GlobalScripts(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.preLaunchScript = source["preLaunchScript"];
	        this.postExitScript = source["postExitScript"];
	    }
	}
	export class PluginHooks {
	    onBeforeLaunch?: string;
	    onAfterExit?: string;
	
	    static createFrom(source: any = {}) {
	        return new PluginHooks(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.onBeforeLaunch = source["onBeforeLaunch"];
	        this.onAfterExit = source["onAfterExit"];
	    }
	}
	export class PluginInfo {
	    id: string;
	    name: string;
	    version: string;
	    author: string;
	    description: string;
	    enabled: boolean;
	    // Go type: PluginHooks
	    hooks: any;
	    dir: string;
	
	    static createFrom(source: any = {}) {
	        return new PluginInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.version = source["version"];
	        this.author = source["author"];
	        this.description = source["description"];
	        this.enabled = source["enabled"];
	        this.hooks = this.convertValues(source["hooks"], null);
	        this.dir = source["dir"];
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
	export class ScriptLogEntry {
	    timestamp: string;
	    event: string;
	    source: string;
	    gameTitle: string;
	    success: boolean;
	    durationMs: number;
	    output: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new ScriptLogEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.timestamp = source["timestamp"];
	        this.event = source["event"];
	        this.source = source["source"];
	        this.gameTitle = source["gameTitle"];
	        this.success = source["success"];
	        this.durationMs = source["durationMs"];
	        this.output = source["output"];
	        this.error = source["error"];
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
	export class SteamSettings {
	    steamId: string;
	    personaName: string;
	    avatarUrl: string;
	    apiKey: string;
	    lastSyncAt: string;
	
	    static createFrom(source: any = {}) {
	        return new SteamSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.steamId = source["steamId"];
	        this.personaName = source["personaName"];
	        this.avatarUrl = source["avatarUrl"];
	        this.apiKey = source["apiKey"];
	        this.lastSyncAt = source["lastSyncAt"];
	    }
	}
	export class Settings {
	    introVideoPath: string;
	    introVideoByTheme: Record<string, string>;
	    introVideoFit: string;
	    introVideoVolume: number;
	    playIntroOnFullscreen: boolean;
	    startFullscreen: boolean;
	    uiSoundsEnabled: boolean;
	    trophyNotificationsEnabled: boolean;
	    theme: string;
	    scanFolders: string[];
	    controller: ControllerSettings;
	    steam: SteamSettings;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.introVideoPath = source["introVideoPath"];
	        this.introVideoByTheme = source["introVideoByTheme"];
	        this.introVideoFit = source["introVideoFit"];
	        this.introVideoVolume = source["introVideoVolume"];
	        this.playIntroOnFullscreen = source["playIntroOnFullscreen"];
	        this.startFullscreen = source["startFullscreen"];
	        this.uiSoundsEnabled = source["uiSoundsEnabled"];
	        this.trophyNotificationsEnabled = source["trophyNotificationsEnabled"];
	        this.theme = source["theme"];
	        this.scanFolders = source["scanFolders"];
	        this.controller = this.convertValues(source["controller"], ControllerSettings);
	        this.steam = this.convertValues(source["steam"], SteamSettings);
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

export namespace steam {
	
	export class LocalAccount {
	    steamId: string;
	    accountName: string;
	    personaName: string;
	    mostRecent: boolean;
	
	    static createFrom(source: any = {}) {
	        return new LocalAccount(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.steamId = source["steamId"];
	        this.accountName = source["accountName"];
	        this.personaName = source["personaName"];
	        this.mostRecent = source["mostRecent"];
	    }
	}
	export class Profile {
	    steamId: string;
	    personaName: string;
	    avatarUrl: string;
	    profileUrl: string;
	    privacyState: string;
	
	    static createFrom(source: any = {}) {
	        return new Profile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.steamId = source["steamId"];
	        this.personaName = source["personaName"];
	        this.avatarUrl = source["avatarUrl"];
	        this.profileUrl = source["profileUrl"];
	        this.privacyState = source["privacyState"];
	    }
	}
	export class SyncOptions {
	    mode: string;
	    syncAchievements: boolean;
	    apiKey: string;
	
	    static createFrom(source: any = {}) {
	        return new SyncOptions(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mode = source["mode"];
	        this.syncAchievements = source["syncAchievements"];
	        this.apiKey = source["apiKey"];
	    }
	}
	export class SyncSummary {
	    added: number;
	    updated: number;
	    achievementsSynced: number;
	    totalSteamGames: number;
	    installedCount: number;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new SyncSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.added = source["added"];
	        this.updated = source["updated"];
	        this.achievementsSynced = source["achievementsSynced"];
	        this.totalSteamGames = source["totalSteamGames"];
	        this.installedCount = source["installedCount"];
	        this.message = source["message"];
	    }
	}

}

export namespace stores {
	
	export class ImportResult {
	    store: string;
	    added: number;
	    updated: number;
	    metadataFetched: number;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new ImportResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.store = source["store"];
	        this.added = source["added"];
	        this.updated = source["updated"];
	        this.metadataFetched = source["metadataFetched"];
	        this.message = source["message"];
	    }
	}
	export class StoreGame {
	    store: string;
	    storeAppId: string;
	    title: string;
	    launchUri: string;
	    executablePath: string;
	    workingDir: string;
	    installDir: string;
	    alreadyAdded: boolean;
	
	    static createFrom(source: any = {}) {
	        return new StoreGame(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.store = source["store"];
	        this.storeAppId = source["storeAppId"];
	        this.title = source["title"];
	        this.launchUri = source["launchUri"];
	        this.executablePath = source["executablePath"];
	        this.workingDir = source["workingDir"];
	        this.installDir = source["installDir"];
	        this.alreadyAdded = source["alreadyAdded"];
	    }
	}
	export class StoreInfo {
	    id: string;
	    name: string;
	    installed: boolean;
	    detectedCount: number;
	    description: string;
	
	    static createFrom(source: any = {}) {
	        return new StoreInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.installed = source["installed"];
	        this.detectedCount = source["detectedCount"];
	        this.description = source["description"];
	    }
	}

}

export namespace updater {
	
	export class UpdateInfo {
	    currentVersion: string;
	    latestVersion: string;
	    hasUpdate: boolean;
	    releaseUrl: string;
	    downloadUrl: string;
	    packageUrl: string;
	    checksumsUrl?: string;
	    releaseNotes: string;
	    publishedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new UpdateInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.currentVersion = source["currentVersion"];
	        this.latestVersion = source["latestVersion"];
	        this.hasUpdate = source["hasUpdate"];
	        this.releaseUrl = source["releaseUrl"];
	        this.downloadUrl = source["downloadUrl"];
	        this.packageUrl = source["packageUrl"];
	        this.checksumsUrl = source["checksumsUrl"];
	        this.releaseNotes = source["releaseNotes"];
	        this.publishedAt = source["publishedAt"];
	    }
	}

}

export namespace wishlist {
	
	export class PromoNotification {
	    id: string;
	    wishlistId: string;
	    title: string;
	    coverUrl: string;
	    storeName: string;
	    priceLabel: string;
	    originalLabel: string;
	    discountPercent: number;
	    offerUrl: string;
	    steamAppId: number;
	    createdAt: string;
	
	    static createFrom(source: any = {}) {
	        return new PromoNotification(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.wishlistId = source["wishlistId"];
	        this.title = source["title"];
	        this.coverUrl = source["coverUrl"];
	        this.storeName = source["storeName"];
	        this.priceLabel = source["priceLabel"];
	        this.originalLabel = source["originalLabel"];
	        this.discountPercent = source["discountPercent"];
	        this.offerUrl = source["offerUrl"];
	        this.steamAppId = source["steamAppId"];
	        this.createdAt = source["createdAt"];
	    }
	}
	export class WishlistItem {
	    id: string;
	    title: string;
	    coverUrl: string;
	    heroUrl: string;
	    steamAppId: number;
	    addedAt: string;
	    priceBrl: number;
	    originalPriceBrl: number;
	    discountPercent: number;
	    isPromo: boolean;
	    priceLabel: string;
	    originalLabel: string;
	    storeName: string;
	    offerUrl: string;
	    lastCheckedAt: string;
	    acknowledgedDiscount: number;
	    acknowledgedPriceBrl: number;
	
	    static createFrom(source: any = {}) {
	        return new WishlistItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.coverUrl = source["coverUrl"];
	        this.heroUrl = source["heroUrl"];
	        this.steamAppId = source["steamAppId"];
	        this.addedAt = source["addedAt"];
	        this.priceBrl = source["priceBrl"];
	        this.originalPriceBrl = source["originalPriceBrl"];
	        this.discountPercent = source["discountPercent"];
	        this.isPromo = source["isPromo"];
	        this.priceLabel = source["priceLabel"];
	        this.originalLabel = source["originalLabel"];
	        this.storeName = source["storeName"];
	        this.offerUrl = source["offerUrl"];
	        this.lastCheckedAt = source["lastCheckedAt"];
	        this.acknowledgedDiscount = source["acknowledgedDiscount"];
	        this.acknowledgedPriceBrl = source["acknowledgedPriceBrl"];
	    }
	}
	export class PromoCheckResult {
	    items: WishlistItem[];
	    notifications: PromoNotification[];
	    newNotifications: PromoNotification[];
	
	    static createFrom(source: any = {}) {
	        return new PromoCheckResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.items = this.convertValues(source["items"], WishlistItem);
	        this.notifications = this.convertValues(source["notifications"], PromoNotification);
	        this.newNotifications = this.convertValues(source["newNotifications"], PromoNotification);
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
	
	export class ToggleResult {
	    added: boolean;
	    item: WishlistItem;
	    items: WishlistItem[];
	
	    static createFrom(source: any = {}) {
	        return new ToggleResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.added = source["added"];
	        this.item = this.convertValues(source["item"], WishlistItem);
	        this.items = this.convertValues(source["items"], WishlistItem);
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
	export class WishlistInput {
	    id: string;
	    title: string;
	    coverUrl: string;
	    heroUrl: string;
	    steamAppId: number;
	    priceBrl: number;
	    originalPriceBrl: number;
	    discountPercent: number;
	    isPromo: boolean;
	    priceLabel: string;
	    originalLabel: string;
	    storeName: string;
	    offerUrl: string;
	
	    static createFrom(source: any = {}) {
	        return new WishlistInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.coverUrl = source["coverUrl"];
	        this.heroUrl = source["heroUrl"];
	        this.steamAppId = source["steamAppId"];
	        this.priceBrl = source["priceBrl"];
	        this.originalPriceBrl = source["originalPriceBrl"];
	        this.discountPercent = source["discountPercent"];
	        this.isPromo = source["isPromo"];
	        this.priceLabel = source["priceLabel"];
	        this.originalLabel = source["originalLabel"];
	        this.storeName = source["storeName"];
	        this.offerUrl = source["offerUrl"];
	    }
	}

}

