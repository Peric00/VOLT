
(() => {
	"use strict";

	const WIDTH = 1920;
	const HEIGHT = 1080;

	let canvas;
	let ctx;
	let screen;
	let hud;
	let leaderboard;
	let timerLabel;
	let countdownLabel;
	let resultPanel;
	let dashButton;

	let socketGetter = () => null;
	let idGetter = () => "";

	let phase = "lobby";
	let players = [];
	let projectiles = [];
	let particles = [];
	let myId = "";
	let timeLeft = 300;
	let countdown = 3;
	let running = false;
	let lastFrame = 0;
	let shake = 0;

	const keys = new Set();
	const pointer = { x: WIDTH / 2, y: HEIGHT / 2 };
	const movement = { x: 0, y: 0 };

	let moveTouch = null;
	let aimTouch = null;
	let moveOrigin = null;
	let aimOrigin = null;
	let lastInputSent = 0;
	

	const reducedMotion = window.matchMedia(
		"(prefers-reduced-motion: reduce)"
	).matches;

	function send(data) {
		const socket = socketGetter();

		if (socket?.readyState === WebSocket.OPEN) {
			socket.send(JSON.stringify(data));
		}
	}

	function createElement(tag, className, parent, text) {
		const element = document.createElement(tag);
		element.className = className;

		if (text !== undefined) {
			element.textContent = text;
		}

		parent.appendChild(element);
		return element;
	}

	function initialize(getSocket, getMyId) {
		socketGetter = getSocket;
		idGetter = getMyId;

		const style = document.createElement("style");

		style.textContent = `
            #voltArena {
                position: fixed;
                inset: 0;
                z-index: 20;
                overflow: hidden;
                background: #050916;
                color: white;
                font-family: Inter, system-ui, sans-serif;
                touch-action: none;
                user-select: none;
            }

            #voltArena[hidden] {
                display: none !important;
            }

            #voltCanvas {
                position: absolute;
                inset: 0;
                width: 100%;
                height: 100%;
                display: block;
            }

            .volt-hud {
                position: absolute;
                inset: 0;
                pointer-events: none;
            }

            .volt-top {
                position: absolute;
                top: 18px;
                left: 50%;
                transform: translateX(-50%);
                padding: 12px 28px;
                border: 1px solid #ffffff35;
                border-radius: 16px;
                background: #10172cdd;
                backdrop-filter: blur(18px);
                text-align: center;
                box-shadow: 0 0 35px #00d9ff20;
            }

            .volt-time {
                font-size: 28px;
                font-weight: 1000;
                letter-spacing: 3px;
                color: #91f5ff;
            }

            .volt-board {
                position: absolute;
                right: 18px;
                top: 18px;
                width: min(230px, 30vw);
                padding: 15px;
                border: 1px solid #ffffff2b;
                border-radius: 16px;
                background: #10172cdd;
                backdrop-filter: blur(18px);
            }

            .volt-board-title {
                margin-bottom: 10px;
                color: #a9b9db;
                font-size: 10px;
                font-weight: 900;
                letter-spacing: 2px;
            }

            .volt-rank {
                display: flex;
                justify-content: space-between;
                gap: 8px;
                padding: 7px 0;
                font-size: 12px;
                font-weight: 700;
            }

            .volt-rank-name {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .volt-health {
                position: absolute;
                bottom: 24px;
                left: 24px;
                padding: 12px 18px;
                border: 1px solid #ffffff2b;
                border-radius: 14px;
                background: #10172cdd;
                font-weight: 900;
                color: #91f5ff;
            }

            .volt-center {
                position: absolute;
                left: 50%;
                top: 50%;
                transform: translate(-50%, -50%);
                font-size: clamp(60px, 13vw, 160px);
                font-weight: 1000;
                font-style: italic;
                color: #8ff6ff;
                text-shadow: 0 0 55px #00d9ff;
                text-align: center;
            }

            .volt-results {
                position: absolute;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                width: min(90vw, 480px);
                padding: 32px;
                border: 1px solid #ffffff35;
                border-radius: 24px;
                background: #10172cf2;
                text-align: center;
                box-shadow: 0 0 80px #8b5cf630;
            }

            .volt-results h2 {
                color: #91f5ff;
                font-size: 36px;
            }

            .volt-dash {
                position: absolute;
                bottom: 28px;
                right: 25px;
                width: 78px;
                height: 78px;
                border: 2px solid #8ff6ff;
                border-radius: 50%;
                background: #0c213dcc;
                color: #8ff6ff;
                font-weight: 1000;
                box-shadow: 0 0 25px #00d9ff55;
                touch-action: none;
            }

            .volt-rotate {
                display: none;
                position: absolute;
                inset: 0;
                z-index: 50;
                place-items: center;
                padding: 30px;
                background: #070b1b;
                color: #91f5ff;
                text-align: center;
                font-size: 22px;
                font-weight: 900;
            }

            @media (pointer: coarse) and (orientation: portrait) {
                .volt-rotate {
                    display: grid;
                }
            }

            @media (pointer: fine) {
                .volt-dash {
                    display: none;
                }
            }
        `;

		document.head.appendChild(style);

		screen = createElement("section", "", document.body);
		screen.id = "voltArena";
		screen.hidden = true;

		canvas = createElement("canvas", "", screen);
		canvas.id = "voltCanvas";
		ctx = canvas.getContext("2d");

		hud = createElement("div", "volt-hud", screen);

		const top = createElement("div", "volt-top", hud);
		timerLabel = createElement("div", "volt-time", top, "05:00");

		const board = createElement("div", "volt-board", hud);
		createElement("div", "volt-board-title", board, "LEADERBOARD");
		leaderboard = createElement("div", "", board);

		const health = createElement("div", "volt-health", hud, "HP 100");
		health.id = "voltHealth";

		countdownLabel = createElement("div", "volt-center", hud);
		countdownLabel.hidden = true;

		resultPanel = createElement("div", "volt-results", hud);
		resultPanel.hidden = true;

		dashButton = createElement("button", "volt-dash", screen, "DASH");
		dashButton.addEventListener("pointerdown", event => {
			event.preventDefault();
			send({ type: "dash" });
		});

		createElement(
			"div",
			"volt-rotate",
			screen,
			"ROTATE YOUR PHONE TO PLAY VOLT"
		);

		window.addEventListener("keydown", event => {
			keys.add(event.key.toLowerCase());

			if (event.key === "Shift" && !event.repeat) {
				send({ type: "dash" });
			}
		});

		window.addEventListener("keyup", event => {
			keys.delete(event.key.toLowerCase());
		});

		window.addEventListener("blur", () => {
			keys.clear();
			movement.x = 0;
			movement.y = 0;
		});

		canvas.addEventListener("pointermove", event => {
			if (event.pointerType === "mouse") {
				updateMouseAim(event);
			}
		});

		canvas.addEventListener("pointerdown", event => {
			if (event.pointerType === "mouse") {
				updateMouseAim(event);
				shootToward(pointer.x, pointer.y);
				return;
			}

			canvas.setPointerCapture(event.pointerId);

			if (event.clientX < window.innerWidth / 2 && moveTouch === null) {
				moveTouch = event.pointerId;
				moveOrigin = { x: event.clientX, y: event.clientY };
			} else if (aimTouch === null) {
				aimTouch = event.pointerId;
				aimOrigin = { x: event.clientX, y: event.clientY };
			}
		});

		canvas.addEventListener("pointermove", event => {
			if (event.pointerId === moveTouch && moveOrigin) {
				const dx = event.clientX - moveOrigin.x;
				const dy = event.clientY - moveOrigin.y;
				const length = Math.max(1, Math.hypot(dx, dy));

				movement.x = dx / Math.max(length, 65);
				movement.y = dy / Math.max(length, 65);
			}

			if (event.pointerId === aimTouch && aimOrigin) {
				const dx = event.clientX - aimOrigin.x;
				const dy = event.clientY - aimOrigin.y;
				const length = Math.hypot(dx, dy);

				if (length > 5) {
					pointer.x = dx / length;
					pointer.y = dy / length;
				}
			}
		});

		function endPointer(event) {
			if (event.pointerId === moveTouch) {
				moveTouch = null;
				moveOrigin = null;
				movement.x = 0;
				movement.y = 0;
			}

			if (event.pointerId === aimTouch) {
				aimTouch = null;
				aimOrigin = null;
				shootDirection(pointer.x, pointer.y);
			}
		}

		canvas.addEventListener("pointerup", endPointer);
		canvas.addEventListener("pointercancel", endPointer);

		window.addEventListener("resize", resize);
		resize();
	}

	function resize() {
		if (!canvas) return;

		const scale = Math.min(window.devicePixelRatio || 1, 2);

		canvas.width = Math.floor(window.innerWidth * scale);
		canvas.height = Math.floor(window.innerHeight * scale);
	}

	function updateMouseAim(event) {
		const rect = canvas.getBoundingClientRect();
		const me = players.find(player => player.id === myId);

		if (!me) return;

		const point = screenToWorld(
			event.clientX - rect.left,
			event.clientY - rect.top
		);

		const dx = point.x - me.x;
		const dy = point.y - me.y;
		const length = Math.hypot(dx, dy);

		if (length > 0) {
			pointer.x = dx / length;
			pointer.y = dy / length;
		}
	}

	function shootToward(x, y) {
		shootDirection(x, y);
	}

	function shootDirection(x, y) {
		const length = Math.hypot(x, y);

		if (length < 0.01) return;

		send({
			type: "shoot",
			x: x / length,
			y: y / length
		});
	}

	function updateInput(now) {
		if (now - lastInputSent < 50) return;
		lastInputSent = now;

		let x = movement.x;
		let y = movement.y;

		if (keys.has("a") || keys.has("arrowleft")) x -= 1;
		if (keys.has("d") || keys.has("arrowright")) x += 1;
		if (keys.has("w") || keys.has("arrowup")) y -= 1;
		if (keys.has("s") || keys.has("arrowdown")) y += 1;

		const length = Math.hypot(x, y);

		if (length > 1) {
			x /= length;
			y /= length;
		}

		send({ type: "input", x, y });
	}

	function screenTransform() {
		const scale = Math.min(
			canvas.width / WIDTH,
			canvas.height / HEIGHT
		);

		return {
			scale,
			offsetX: (canvas.width - WIDTH * scale) / 2,
			offsetY: (canvas.height - HEIGHT * scale) / 2
		};
	}

	function screenToWorld(x, y) {
		const pixelRatio = canvas.width / canvas.clientWidth;
		const transform = screenTransform();

		return {
			x: (x * pixelRatio - transform.offsetX) / transform.scale,
			y: (y * pixelRatio - transform.offsetY) / transform.scale
		};
	}

	function addBurst(x, y, color, amount = 18) {
		const count = reducedMotion ? 5 : amount;

		for (let i = 0; i < count; i++) {
			const angle = Math.random() * Math.PI * 2;
			const speed = 80 + Math.random() * 350;

			particles.push({
				x,
				y,
				vx: Math.cos(angle) * speed,
				vy: Math.sin(angle) * speed,
				life: 0.4 + Math.random() * 0.5,
				maxLife: 0.9,
				color
			});
		}

		if (particles.length > 350) {
			particles.splice(0, particles.length - 350);
		}
	}

	function updateParticles(dt) {
		for (const particle of particles) {
			particle.x += particle.vx * dt;
			particle.y += particle.vy * dt;
			particle.life -= dt;
		}

		particles = particles.filter(particle => particle.life > 0);
	}

	function drawArena() {
		ctx.fillStyle = "#070d20";
		ctx.fillRect(0, 0, WIDTH, HEIGHT);

		ctx.strokeStyle = "#1c315155";
		ctx.lineWidth = 2;

		for (let x = 0; x <= WIDTH; x += 80) {
			ctx.beginPath();
			ctx.moveTo(x, 0);
			ctx.lineTo(x, HEIGHT);
			ctx.stroke();
		}

		for (let y = 0; y <= HEIGHT; y += 80) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(WIDTH, y);
			ctx.stroke();
		}

		ctx.strokeStyle = "#4feaff";
		ctx.lineWidth = 8;
		ctx.shadowBlur = 28;
		ctx.shadowColor = "#00d9ff";
		ctx.strokeRect(4, 4, WIDTH - 8, HEIGHT - 8);
		ctx.shadowBlur = 0;
	}

	function drawPlayers() {
		for (const player of players) {
			if (!player.alive) continue;

			const x = player.x;
			const y = player.y;

			ctx.shadowBlur = 32;
			ctx.shadowColor = player.color;
			ctx.fillStyle = player.color;

			ctx.beginPath();
			ctx.arc(x, y, 24, 0, Math.PI * 2);
			ctx.fill();

			ctx.shadowBlur = 0;
			ctx.strokeStyle = "#ffffffbb";
			ctx.lineWidth = 3;
			ctx.stroke();

			ctx.fillStyle = "#fff";
			ctx.font = "bold 19px Inter, sans-serif";
			ctx.textAlign = "center";
			ctx.fillText(player.name, x, y - 47);

			ctx.fillStyle = "#17223b";
			ctx.fillRect(x - 36, y - 39, 72, 7);

			ctx.fillStyle = player.health > 30 ? "#34d399" : "#fb7185";
			ctx.fillRect(x - 36, y - 39, 72 * player.health / 100, 7);

			if (player.id === myId) {
				ctx.strokeStyle = "#ffffff99";
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.arc(x, y, 33, 0, Math.PI * 2);
				ctx.stroke();
			}
		}
	}

	function drawProjectiles() {
		for (const projectile of projectiles) {
			const owner = players.find(p => p.id === projectile.ownerId);
			const color = owner?.color || "#8ff6ff";

			ctx.shadowBlur = 28;
			ctx.shadowColor = color;
			ctx.fillStyle = "#ffffff";

			ctx.beginPath();
			ctx.arc(projectile.x, projectile.y, 9, 0, Math.PI * 2);
			ctx.fill();

			ctx.shadowBlur = 0;
		}
	}

	function drawParticles() {
		for (const particle of particles) {
			ctx.globalAlpha = Math.max(
				0,
				Math.min(1, particle.life / particle.maxLife)
			);

			ctx.fillStyle = particle.color;
			ctx.beginPath();
			ctx.arc(particle.x, particle.y, 5, 0, Math.PI * 2);
			ctx.fill();
		}

		ctx.globalAlpha = 1;
	}

	function drawJoystick() {
		if (!moveOrigin || !canvas.clientWidth) return;

		const ratio = canvas.width / canvas.clientWidth;

		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

		ctx.strokeStyle = "#8ff6ff88";
		ctx.lineWidth = 3;

		ctx.beginPath();
		ctx.arc(moveOrigin.x, moveOrigin.y, 65, 0, Math.PI * 2);
		ctx.stroke();

		ctx.fillStyle = "#8ff6ff88";
		ctx.beginPath();
		ctx.arc(
			moveOrigin.x + movement.x * 55,
			moveOrigin.y + movement.y * 55,
			24,
			0,
			Math.PI * 2
		);
		ctx.fill();
	}

	function render(now) {
		if (!running) return;

		const dt = Math.min((now - lastFrame) / 1000 || 0, 0.05);
		lastFrame = now;

		if (phase === "playing") {
			updateInput(now);
		}

		updateParticles(dt);

		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);

		const transform = screenTransform();

		ctx.save();
		ctx.translate(transform.offsetX, transform.offsetY);
		ctx.scale(transform.scale, transform.scale);

		if (shake > 0 && !reducedMotion) {
			ctx.translate(
				(Math.random() - 0.5) * shake,
				(Math.random() - 0.5) * shake
			);
			shake = Math.max(0, shake - dt * 45);
		}

		drawArena();
		drawProjectiles();
		drawPlayers();
		drawParticles();

		ctx.restore();

		if (phase === "playing") {
			drawJoystick();
		}

		requestAnimationFrame(render);
	}

	function updateLeaderboard() {
		leaderboard.replaceChildren();

		const ranking = [...players].sort(
			(a, b) => b.kills - a.kills || a.deaths - b.deaths
		);



		function updateLeaderboard() {
			leaderboard.replaceChildren();

			const ranking = [...players].sort(
				(a, b) => b.kills - a.kills || a.deaths - b.deaths
			);

			for (const player of ranking) {
				const row = createElement("div", "volt-rank", leaderboard);

				const name = createElement(
					"span",
					"volt-rank-name",
					row,
					player.name
				);

				name.style.color = player.color;

				createElement(
					"span",
					"",
					row,
					`${player.kills} KILLS / ${player.deaths} DEATHS`
				);
			}
		}


	}

	function handle(message) {
		if (message.type === "state") {
			phase = message.phase;
			players = message.players || [];
			projectiles = message.projectiles || [];
			timeLeft = message.timeLeft ?? 300;
			countdown = message.countdown ?? 0;
			myId = idGetter();

			if (phase === "countdown" || phase === "playing" ||
				phase === "results") {
				show();
			}

			const minutes = Math.floor(timeLeft / 60);
			const seconds = timeLeft % 60;

			timerLabel.textContent =
				`${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

			countdownLabel.hidden = phase !== "countdown";
			countdownLabel.textContent = countdown > 0 ? countdown : "VOLT!";

			const me = players.find(player => player.id === myId);

			document.getElementById("voltHealth").textContent =
				`HP ${me?.health ?? 0}`;

			dashButton.disabled = !me?.dashReady;

			updateLeaderboard();
		}

		if (message.type === "hit") {
			addBurst(message.x, message.y, "#8ff6ff", 12);
			shake = 7;
		}

		if (message.type === "kill") {
			const victim = players.find(p => p.id === message.victimId);
			addBurst(message.x, message.y, victim?.color || "#a855f7", 40);
			shake = 18;
		}

		if (message.type === "respawn") {
			addBurst(message.x, message.y, "#34d399", 24);
		}

		if (message.type === "results") {
			showResults(message);
		}
	}

	function showResults(message) {
		resultPanel.replaceChildren();

		createElement("h2", "", resultPanel, "MATCH OVER");

		const winners = message.ranking.filter(
			player => message.winners.includes(player.id)
		);

		createElement(
			"p",
			"",
			resultPanel,
			`WINNER: ${winners.map(p => p.name).join(" & ") || "NONE"}`
		);

		for (const player of message.ranking) {
			createElement(
				"p",
				"",
				resultPanel,
				`${player.name} — ${player.kills} K / ${player.deaths} D`
			);
		}

		const me = players.find(p => p.id === myId);

		if (me?.isHost) {
			const button = createElement(
				"button",
				"btn primary",
				resultPanel,
				"PLAY AGAIN"
			);

			button.addEventListener("click", () => {
				send({ type: "playAgain" });
				hide();
			});
		} else {
			createElement(
				"p",
				"",
				resultPanel,
				"Waiting for host..."
			);
		}

		resultPanel.hidden = false;
	}

	function show() {
		screen.hidden = false;

		if (!running) {
			running = true;
			lastFrame = performance.now();
			requestAnimationFrame(render);
		}
	}

	function hide() {
		screen.hidden = true;
		running = false;
		resultPanel.hidden = true;
		particles = [];
		keys.clear();
	}

	window.voltArena = {
		initialize,
		handle,
		show,
		hide
	};
})();
