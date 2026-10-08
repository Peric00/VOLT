
export const GAME = {
	MAX_PLAYERS: 8,

	MAX_HEALTH: 100,
	SHOT_DAMAGE: 25,

	MATCH_SECONDS: 300,
	RESPAWN_SECONDS: 3,

	ARENA_WIDTH: 1920,
	ARENA_HEIGHT: 1080,

	PLAYER_RADIUS: 24,
	PLAYER_SPEED: 320,

	DASH_SPEED: 1000,
	DASH_DURATION: 0.18,
	DASH_COOLDOWN: 3,

	SHOT_SPEED: 1050,
	SHOT_RADIUS: 9,
	SHOT_LIFETIME: 1.5,
	SHOT_COOLDOWN: 0.6,

	TICK_RATE: 20,
	MAX_PROJECTILES: 128
} as const;

export interface Player {
	id: string;
	name: string;
	color: string;
	isHost: boolean;

	x: number;
	y: number;
	aimX: number;
	aimY: number;
	inputX: number;
	inputY: number;

	health: number;
	kills: number;
	deaths: number;
	alive: boolean;

	nextShot: number;
	nextDash: number;
	dashUntil: number;
	respawnAt: number;
	lastInput: number;
}

export interface Projectile {
	id: number;
	ownerId: string;
	x: number;
	y: number;
	directionX: number;
	directionY: number;
	lifetime: number;
}

export const PLAYER_COLORS = [
	"#22D3EE",
	"#A855F7",
	"#F43F5E",
	"#FACC15",
	"#34D399",
	"#FB923C",
	"#60A5FA",
	"#E879F9"
] as const;
