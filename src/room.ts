
import { DurableObject } from "cloudflare:workers";
import { GAME, PLAYER_COLORS } from "./game";
import type { Player, Projectile } from "./game";

type Phase = "lobby" | "countdown" | "playing" | "results";

interface RoomMessage {
	type: string;
	name?: string;
	x?: number;
	y?: number;
}

export class VoltRoom extends DurableObject {
	private players = new Map<WebSocket, Player>();
	private projectiles: Projectile[] = [];
	private phase: Phase = "lobby";

	private timer: ReturnType<typeof setInterval> | null = null;
	private nextProjectileId = 1;
	private matchEndsAt = 0;
	private countdownEndsAt = 0;
	private lastTick = 0;

	private readonly width = GAME.ARENA_WIDTH;
	private readonly height = GAME.ARENA_HEIGHT;

	async fetch(request: Request): Promise<Response> {

		const url = new URL(request.url);

		// Skapa rummet om det inte redan finns.
		if (url.pathname === "/create" && request.method === "POST") {
			const existing = await this.ctx.storage.get<boolean>("created");

			if (existing) {
				return new Response("Room already exists", { status: 409 });
			}

			await this.ctx.storage.put("created", true);

			return new Response("Room created", { status: 201 });
		}

		// Ingen får ansluta till ett rum som inte har skapats.
		const created = await this.ctx.storage.get<boolean>("created");

		if (!created) {
			return new Response("Room not found", { status: 404 });
		}

		if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
			return new Response("WebSocket required", { status: 426 });
		}

		if (this.players.size >= GAME.MAX_PLAYERS) {
			return new Response("Room is full", { status: 403 });
		}

		if (this.phase !== "lobby") {
			return new Response("Match already started", { status: 403 });
		}

		const pair = new WebSocketPair();
		const [client, server] = Object.values(pair);

		server.accept();


		server.addEventListener("message", (event) => {
			void this.webSocketMessage(server, event.data);
		});

		server.addEventListener("close", () => {
			this.leave(server);
		});

		server.addEventListener("error", () => {
			this.leave(server);
		});


		server.send(JSON.stringify({
			type: "connected",
			message: "Welcome to VOLT!"
		}));

		return new Response(null, {
			status: 101,
			webSocket: client
		});
	}

	async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
		if (typeof message !== "string" || message.length > 2048) return;

		let data: RoomMessage;

		try {
			data = JSON.parse(message) as RoomMessage;
		} catch {
			return;
		}

		switch (data.type) {
			case "join":
				this.join(ws, data.name);
				break;

			case "input":
				this.input(ws, data.x, data.y);
				break;

			case "shoot":
				this.shoot(ws, data.x, data.y);
				break;

			case "dash":
				this.dash(ws);
				break;

			case "start":
				this.start(ws);
				break;

			case "playAgain":
				this.playAgain(ws);
				break;
		}
	}

	async webSocketClose(ws: WebSocket) {
		this.leave(ws);
	}

	async webSocketError(ws: WebSocket) {
		this.leave(ws);
	}

	private join(ws: WebSocket, name?: string) {
		if (this.players.has(ws)) return;
		if (this.players.size >= GAME.MAX_PLAYERS) return;
		if (this.phase !== "lobby") return;

		const index = this.players.size;
		const position = this.spawnPosition(index);

		const player: Player = {
			id: crypto.randomUUID(),
			name: (name ?? "Player").trim().slice(0, 16) || "Player",
			color: PLAYER_COLORS[index % PLAYER_COLORS.length],
			isHost: index === 0,

			x: position.x,
			y: position.y,
			aimX: 1,
			aimY: 0,
			inputX: 0,
			inputY: 0,

			health: GAME.MAX_HEALTH,
			kills: 0,
			deaths: 0,
			alive: true,

			nextShot: 0,
			nextDash: 0,
			dashUntil: 0,
			respawnAt: 0,
			lastInput: 0
		};

		this.players.set(ws, player);

		this.send(ws, {
			type: "joined",
			id: player.id
		});

		this.broadcastState();
	}

	private leave(ws: WebSocket) {
		const removed = this.players.get(ws);
		if (!removed) return;

		this.players.delete(ws);

		if (removed.isHost) {
			const next = this.players.values().next().value;
			if (next) next.isHost = true;
		}

		if (this.players.size === 0) {
			this.stopTimer();
			this.projectiles = [];
			this.phase = "lobby";
		}

		this.broadcastState();
	}

	private input(ws: WebSocket, x?: number, y?: number) {
		const player = this.players.get(ws);
		if (!player || this.phase !== "playing") return;

		const direction = this.normalize(x, y);

		player.inputX = direction.x;
		player.inputY = direction.y;
		player.lastInput = Date.now();
	}

	private shoot(ws: WebSocket, x?: number, y?: number) {
		const player = this.players.get(ws);
		if (!player || !player.alive || this.phase !== "playing") return;

		const now = Date.now();

		if (now < player.nextShot) return;
		if (this.projectiles.length >= GAME.MAX_PROJECTILES) return;

		const direction = this.normalize(x, y);

		if (direction.x === 0 && direction.y === 0) return;

		player.aimX = direction.x;
		player.aimY = direction.y;
		player.nextShot = now + GAME.SHOT_COOLDOWN * 1000;

		this.projectiles.push({
			id: this.nextProjectileId++,
			ownerId: player.id,
			x: player.x + direction.x * (GAME.PLAYER_RADIUS + 12),
			y: player.y + direction.y * (GAME.PLAYER_RADIUS + 12),
			directionX: direction.x,
			directionY: direction.y,
			lifetime: GAME.SHOT_LIFETIME
		});

		this.broadcast({
			type: "shot",
			playerId: player.id,
			x: player.x,
			y: player.y
		});
	}

	private dash(ws: WebSocket) {
		const player = this.players.get(ws);
		if (!player || !player.alive || this.phase !== "playing") return;

		const now = Date.now();

		if (now < player.nextDash) return;

		const direction = this.normalize(player.inputX, player.inputY);

		if (direction.x === 0 && direction.y === 0) return;

		player.nextDash = now + GAME.DASH_COOLDOWN * 1000;
		player.dashUntil = now + GAME.DASH_DURATION * 1000;

		this.broadcast({
			type: "dash",
			playerId: player.id
		});
	}

	private start(ws: WebSocket) {
		const player = this.players.get(ws);

		if (!player?.isHost || this.phase !== "lobby") return;
		if (this.players.size < 2) return;

		this.resetPlayers();

		this.phase = "countdown";
		this.countdownEndsAt = Date.now() + 3000;

		this.startTimer();
		this.broadcastState();
	}

	private playAgain(ws: WebSocket) {
		const player = this.players.get(ws);

		if (!player?.isHost || this.phase !== "results") return;

		this.stopTimer();
		this.resetPlayers();

		this.phase = "lobby";
		this.broadcastState();
	}

	private startTimer() {
		this.stopTimer();

		this.lastTick = Date.now();

		this.timer = setInterval(() => this.tick(), 1000 / GAME.TICK_RATE);
	}

	private stopTimer() {
		if (this.timer !== null) {
			clearInterval(this.timer);
			this.timer = null;
		}
	}

	private tick() {
		const now = Date.now();
		const dt = Math.min((now - this.lastTick) / 1000, 0.1);

		this.lastTick = now;

		if (this.phase === "countdown") {
			if (now >= this.countdownEndsAt) {
				this.phase = "playing";
				this.matchEndsAt = now + GAME.MATCH_SECONDS * 1000;
			}

			this.broadcastState();
			return;
		}

		if (this.phase !== "playing") return;

		if (now >= this.matchEndsAt) {
			this.finishMatch();
			return;
		}

		this.updatePlayers(dt, now);
		this.updateProjectiles(dt, now);
		this.broadcastState();
	}

	private updatePlayers(dt: number, now: number) {
		for (const player of this.players.values()) {
			if (!player.alive) {
				if (now >= player.respawnAt) {
					const position = this.randomSpawn();

					player.x = position.x;
					player.y = position.y;
					player.health = GAME.MAX_HEALTH;
					player.alive = true;
					player.inputX = 0;
					player.inputY = 0;

					this.broadcast({
						type: "respawn",
						playerId: player.id,
						x: player.x,
						y: player.y
					});
				}

				continue;
			}

			if (now - player.lastInput > 300) {
				player.inputX = 0;
				player.inputY = 0;
			}

			const dashing = now < player.dashUntil;
			const speed = dashing ? GAME.DASH_SPEED : GAME.PLAYER_SPEED;

			player.x = this.clamp(
				player.x + player.inputX * speed * dt,
				GAME.PLAYER_RADIUS,
				this.width - GAME.PLAYER_RADIUS
			);

			player.y = this.clamp(
				player.y + player.inputY * speed * dt,
				GAME.PLAYER_RADIUS,
				this.height - GAME.PLAYER_RADIUS
			);
		}
	}

	private updateProjectiles(dt: number, now: number) {
		const remaining: Projectile[] = [];

		for (const shot of this.projectiles) {
			shot.x += shot.directionX * GAME.SHOT_SPEED * dt;
			shot.y += shot.directionY * GAME.SHOT_SPEED * dt;
			shot.lifetime -= dt;

			if (
				shot.lifetime <= 0 ||
				shot.x < 0 ||
				shot.x > this.width ||
				shot.y < 0 ||
				shot.y > this.height
			) {
				continue;
			}

			let hit = false;

			for (const player of this.players.values()) {
				if (!player.alive || player.id === shot.ownerId) continue;

				const dx = player.x - shot.x;
				const dy = player.y - shot.y;
				const radius = GAME.PLAYER_RADIUS + GAME.SHOT_RADIUS;

				if (dx * dx + dy * dy > radius * radius) continue;

				hit = true;
				player.health = Math.max(0, player.health - GAME.SHOT_DAMAGE);

				this.broadcast({
					type: "hit",
					playerId: player.id,
					x: shot.x,
					y: shot.y,
					health: player.health
				});

				if (player.health === 0) {
					player.alive = false;
					player.deaths++;
					player.respawnAt = now + GAME.RESPAWN_SECONDS * 1000;

					const killer = [...this.players.values()]
						.find(p => p.id === shot.ownerId);

					if (killer) killer.kills++;

					this.broadcast({
						type: "kill",
						victimId: player.id,
						killerId: shot.ownerId,
						x: player.x,
						y: player.y
					});
				}

				break;
			}

			if (!hit) remaining.push(shot);
		}

		this.projectiles = remaining;
	}

	private finishMatch() {
		this.stopTimer();
		this.phase = "results";

		const ranking = [...this.players.values()]
			.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);

		const winner = ranking[0];

		const winners = ranking
			.filter(p =>
				winner &&
				p.kills === winner.kills &&
				p.deaths === winner.deaths
			)
			.map(p => p.id);

		this.broadcast({
			type: "results",
			winners,
			ranking: ranking.map(p => ({
				id: p.id,
				name: p.name,
				color: p.color,
				kills: p.kills,
				deaths: p.deaths
			}))
		});

		this.broadcastState();
	}

	private resetPlayers() {
		this.projectiles = [];

		let index = 0;

		for (const player of this.players.values()) {
			const position = this.spawnPosition(index++);

			player.x = position.x;
			player.y = position.y;
			player.health = GAME.MAX_HEALTH;
			player.kills = 0;
			player.deaths = 0;
			player.alive = true;

			player.inputX = 0;
			player.inputY = 0;
			player.nextShot = 0;
			player.nextDash = 0;
			player.dashUntil = 0;
			player.respawnAt = 0;
			player.lastInput = 0;
		}
	}

	private broadcastState() {
		const now = Date.now();

		this.broadcast({
			type: "state",
			phase: this.phase,
			timeLeft: this.phase === "playing"
				? Math.max(0, Math.ceil((this.matchEndsAt - now) / 1000))
				: GAME.MATCH_SECONDS,
			countdown: this.phase === "countdown"
				? Math.max(0, Math.ceil((this.countdownEndsAt - now) / 1000))
				: 0,
			players: [...this.players.values()].map(p => ({
				id: p.id,
				name: p.name,
				color: p.color,
				isHost: p.isHost,
				x: p.x,
				y: p.y,
				aimX: p.aimX,
				aimY: p.aimY,
				health: p.health,
				kills: p.kills,
				deaths: p.deaths,
				alive: p.alive,
				dashReady: now >= p.nextDash
			})),
			projectiles: this.projectiles.map(p => ({
				id: p.id,
				ownerId: p.ownerId,
				x: p.x,
				y: p.y
			}))
		});
	}

	private broadcast(data: unknown) {
		const message = JSON.stringify(data);

		for (const ws of this.players.keys()) {
			try {
				ws.send(message);
			} catch {
				// Disconnected sockets are cleaned up by close/error events.
			}
		}
	}

	private send(ws: WebSocket, data: unknown) {
		ws.send(JSON.stringify(data));
	}

	private spawnPosition(index: number) {
		const angle = (index / GAME.MAX_PLAYERS) * Math.PI * 2;
		const radius = Math.min(this.width, this.height) * 0.32;

		return {
			x: this.width / 2 + Math.cos(angle) * radius,
			y: this.height / 2 + Math.sin(angle) * radius
		};
	}

	private randomSpawn() {
		return {
			x: 100 + Math.random() * (this.width - 200),
			y: 100 + Math.random() * (this.height - 200)
		};
	}

	private normalize(x?: number, y?: number) {
		const dx = Number.isFinite(x) ? x! : 0;
		const dy = Number.isFinite(y) ? y! : 0;

		const length = Math.hypot(dx, dy);

		if (length < 0.001) return { x: 0, y: 0 };

		return {
			x: dx / length,
			y: dy / length
		};
	}

	private clamp(value: number, min: number, max: number) {
		return Math.max(min, Math.min(max, value));
	}
}
